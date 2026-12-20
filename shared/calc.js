import {
  currentPeriod,
  daysBetween,
  formatPeriod,
  periodOfISO,
  shiftPeriod,
  todayISO,
} from './jalaali.js';

export function invoiceTotal(invoice) {
  return (invoice.items || []).reduce((sum, item) => sum + (Number(item.amount) || 0), 0);
}

export function unitLedger(unit, invoices, payments) {
  const invs = invoices
    .filter((inv) => inv.unitId === unit.id)
    .sort((a, b) => String(a.period).localeCompare(String(b.period)) || String(a.issueDate).localeCompare(String(b.issueDate)));

  const pays = payments
    .filter((p) => p.unitId === unit.id)
    .sort((a, b) => String(a.date).localeCompare(String(b.date)) || String(a.createdAt || '').localeCompare(String(b.createdAt || '')));

  const invoiceIds = new Set(invs.map((inv) => inv.id));
  const paidByInvoice = new Map();
  const unlinked = [];

  for (const pay of pays) {
    if (pay.invoiceId && invoiceIds.has(pay.invoiceId)) {
      paidByInvoice.set(pay.invoiceId, (paidByInvoice.get(pay.invoiceId) || 0) + pay.amount);
    } else {
      unlinked.push(pay);
    }
  }

  let spill = 0;
  const rows = invs.map((invoice) => {
    const total = invoiceTotal(invoice);
    let paid = paidByInvoice.get(invoice.id) || 0;
    if (paid > total) {
      spill += paid - total;
      paid = total;
    }
    return {
      ...invoice,
      total,
      paid,
      remaining: Math.max(0, total - paid),
      status: 'unpaid',
    };
  });

  let pool = unlinked.reduce((sum, p) => sum + p.amount, 0) + spill;
  for (const row of rows) {
    if (pool <= 0) break;
    const take = Math.min(pool, row.remaining);
    row.paid += take;
    row.remaining -= take;
    pool -= take;
  }

  const today = todayISO();
  for (const row of rows) {
    row.status = row.remaining < 1 ? 'paid' : row.paid > 0 ? 'partial' : 'unpaid';
    row.overdueDays = row.remaining > 0 && row.dueDate < today
      ? Math.max(0, daysBetween(row.dueDate, today))
      : 0;
  }

  const totalInvoiced = rows.reduce((sum, row) => sum + row.total, 0);
  const totalPaid = pays.reduce((sum, pay) => sum + pay.amount, 0);
  const openingBalance = Number(unit.openingBalance) || 0;
  const balance = openingBalance + totalInvoiced - totalPaid;
  const overdueAmount = rows.reduce((sum, row) => sum + (row.overdueDays > 0 ? row.remaining : 0), 0);
  const maxOverdueDays = rows.reduce((max, row) => Math.max(max, row.overdueDays), 0);

  return {
    unitId: unit.id,
    rows: rows.slice().reverse(),
    timelineRows: rows,
    payments: pays.slice().reverse(),
    totalInvoiced,
    totalPaid,
    openingBalance,
    balance,
    credit: balance < 0 ? -balance : 0,
    overdueAmount,
    maxOverdueDays,
    unpaidCount: rows.filter((row) => row.remaining >= 1).length,
    paidCount: rows.filter((row) => row.remaining < 1).length,
  };
}

export function buildLedgers(db) {
  const map = new Map();
  for (const unit of db.units) {
    map.set(unit.id, unitLedger(unit, db.invoices, db.payments));
  }
  return map;
}

export function buildAccounts(db) {
  const map = new Map();
  for (const account of db.accounts) {
    map.set(account.id, {
      ...account,
      openingBalance: Number(account.openingBalance) || 0,
      flow: 0,
      balance: Number(account.openingBalance) || 0,
    });
  }
  for (const payment of db.payments) {
    const account = map.get(payment.accountId);
    if (account) account.flow += Number(payment.amount) || 0;
  }
  for (const expense of db.expenses) {
    const account = map.get(expense.accountId);
    if (account) account.flow -= Number(expense.amount) || 0;
  }
  for (const transfer of db.transfers || []) {
    const from = map.get(transfer.fromId);
    const to = map.get(transfer.toId);
    if (from) from.flow -= Number(transfer.amount) || 0;
    if (to) to.flow += Number(transfer.amount) || 0;
  }
  for (const account of map.values()) {
    account.balance = account.openingBalance + account.flow;
  }
  return map;
}

export function unitBalanceSummary(ledger) {
  if (ledger.balance > 0) return { tone: 'debt', label: 'بدهکار', amount: ledger.balance };
  if (ledger.balance < 0) return { tone: 'credit', label: 'بستانکار', amount: -ledger.balance };
  return { tone: 'settled', label: 'تسویه', amount: 0 };
}

export function monthStats(db, period) {
  const payments = db.payments.filter((p) => periodOfISO(p.date) === period);
  const expenses = db.expenses.filter((e) => periodOfISO(e.date) === period);
  const invoices = db.invoices.filter((inv) => inv.period === period);
  return {
    period,
    collected: payments.reduce((sum, p) => sum + p.amount, 0),
    spent: expenses.reduce((sum, e) => sum + e.amount, 0),
    invoiced: invoices.reduce((sum, inv) => sum + invoiceTotal(inv), 0),
    invoiceCount: invoices.length,
    paymentCount: payments.length,
  };
}

export function monthlySeries(db, count = 6, endPeriod = currentPeriod()) {
  const periods = [];
  for (let i = count - 1; i >= 0; i -= 1) periods.push(shiftPeriod(endPeriod, -i));
  return periods.map((period) => monthStats(db, period));
}

export function computeTotals(db) {
  const ledgers = buildLedgers(db);
  const accounts = buildAccounts(db);
  const period = currentPeriod();
  const previous = shiftPeriod(period, -1);
  const current = monthStats(db, period);
  const prev = monthStats(db, previous);

  let receivable = 0;
  let credit = 0;
  let overdue = 0;
  const debtors = [];

  for (const ledger of ledgers.values()) {
    const unit = db.units.find((u) => u.id === ledger.unitId);
    if (ledger.balance > 0) {
      receivable += ledger.balance;
      debtors.push({ unit, ledger });
    }
    if (ledger.balance < 0) credit += -ledger.balance;
    overdue += ledger.overdueAmount;
  }

  debtors.sort((a, b) => b.ledger.balance - a.ledger.balance);

  const fundBalance = [...accounts.values()].reduce((sum, account) => sum + account.balance, 0);
  const activeUnits = db.units.filter((u) => u.status !== 'inactive').length;

  const totalInvoiced = current.invoiced;
  let collectedForPeriod = 0;
  for (const ledger of ledgers.values()) {
    for (const row of ledger.timelineRows) {
      if (row.period === period) collectedForPeriod += Math.min(row.paid, row.total);
    }
  }
  const collectionRate = totalInvoiced > 0 ? Math.min(100, (collectedForPeriod / totalInvoiced) * 100) : 0;

  return {
    ledgers,
    accounts,
    period,
    previousPeriod: previous,
    current,
    previous: prev,
    receivable,
    credit,
    overdue,
    fundBalance,
    debtors,
    unitCount: db.units.length,
    activeUnits,
    totalInvoiced,
    collectedForPeriod,
    collectionRate,
    expenseChange: prev.spent > 0 ? ((current.spent - prev.spent) / prev.spent) * 100 : 0,
    collectedChange: prev.collected > 0 ? ((current.collected - prev.collected) / prev.collected) * 100 : 0,
  };
}

export function expenseBreakdown(db, periods = null) {
  const allowed = periods ? new Set(periods) : null;
  const totals = new Map();
  let grand = 0;
  for (const expense of db.expenses) {
    if (allowed && !allowed.has(periodOfISO(expense.date))) continue;
    const amount = Number(expense.amount) || 0;
    grand += amount;
    const key = expense.categoryId || 'other';
    totals.set(key, (totals.get(key) || 0) + amount);
  }
  const categories = db.categories || [];
  const colors = ['#0f766e', '#f59e0b', '#6366f1', '#ec4899', '#14b8a6', '#f97316', '#8b5cf6', '#64748b', '#e11d48', '#22c55e'];
  const items = [...totals.entries()]
    .map(([id, amount], index) => {
      const category = categories.find((c) => c.id === id);
      return {
        id,
        title: category?.title || 'دسته‌بندی‌نشده',
        color: category?.color || colors[index % colors.length],
        amount,
        share: grand > 0 ? (amount / grand) * 100 : 0,
      };
    })
    .sort((a, b) => b.amount - a.amount);
  return { total: grand, items };
}

export function agingBuckets(ledgers, units) {
  const unitMap = new Map(units.map((u) => [u.id, u]));
  const buckets = [
    { key: 'current', label: 'در مهلت', amount: 0, count: 0 },
    { key: 'd30', label: '۱ تا ۳۰ روز', amount: 0, count: 0 },
    { key: 'd60', label: '۳۱ تا ۶۰ روز', amount: 0, count: 0 },
    { key: 'd90', label: '۶۱ تا ۹۰ روز', amount: 0, count: 0 },
    { key: 'over90', label: 'بیش از ۹۰ روز', amount: 0, count: 0 },
  ];
  const rows = [];
  for (const ledger of ledgers.values()) {
    const unit = unitMap.get(ledger.unitId);
    for (const row of ledger.timelineRows) {
      if (row.remaining < 1) continue;
      const bucket = row.overdueDays === 0
        ? buckets[0]
        : row.overdueDays <= 30
          ? buckets[1]
          : row.overdueDays <= 60
            ? buckets[2]
            : row.overdueDays <= 90
              ? buckets[3]
              : buckets[4];
      bucket.amount += row.remaining;
      bucket.count += 1;
      rows.push({ unit, invoice: row, bucket: bucket.key });
    }
  }
  rows.sort((a, b) => b.invoice.overdueDays - a.invoice.overdueDays || b.invoice.remaining - a.invoice.remaining);
  return { buckets, rows };
}

export function unitStatement(unit, invoices, payments) {
  const ledger = unitLedger(unit, invoices, payments);
  const entries = [];

  for (const invoice of ledger.timelineRows) {
    entries.push({
      date: invoice.issueDate,
      createdAt: invoice.createdAt,
      kind: 'charge',
      title: `شارژ ${formatPeriod(invoice.period)}`,
      description: (invoice.items || []).map((item) => item.title).join('، '),
      debit: invoice.total,
      credit: 0,
      period: invoice.period,
      invoiceId: invoice.id,
    });
  }

  for (const payment of ledger.payments) {
    entries.push({
      date: payment.date,
      createdAt: payment.createdAt,
      kind: 'payment',
      title: 'پرداخت',
      description: payment.note || '',
      debit: 0,
      credit: payment.amount,
      method: payment.method,
      receiptNo: payment.receiptNo,
      paymentId: payment.id,
    });
  }

  entries.sort((a, b) => String(a.date).localeCompare(String(b.date)) || String(a.createdAt || '').localeCompare(String(b.createdAt || '')));

  let running = Number(unit.openingBalance) || 0;
  const withBalance = entries.map((entry) => {
    running += entry.debit - entry.credit;
    return { ...entry, balance: running };
  });

  return { ledger, entries: withBalance.slice().reverse(), balance: ledger.balance };
}

export function invoiceStatus(invoice, ledger) {
  if (!ledger) return { key: 'unpaid', label: 'پرداخت‌نشده' };
  const row = ledger.timelineRows.find((item) => item.id === invoice.id);
  if (!row || row.remaining < 1) return { key: 'paid', label: 'تسویه‌شده', row };
  if (row.paid > 0) return { key: 'partial', label: 'پرداخت جزئی', row };
  return { key: 'unpaid', label: 'پرداخت‌نشده', row };
}
