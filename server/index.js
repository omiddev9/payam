import express from 'express';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import {
  DATA_DIR,
  DB_FILE,
  ROOT,
  backupFile,
  createBackup,
  deleteBackup,
  getDB,
  importDBFromObject,
  initStore,
  listBackups,
  mutate,
  readBackup,
  replaceDB,
  storageInfo,
} from './store.js';
import { createDemoDB, createEmptyDB } from './seed.js';
import { buildLedgers, invoiceTotal } from '../shared/calc.js';
import { faNum, toEnDigits, toFa } from '../shared/format.js';
import {
  currentPeriod,
  formatPeriod,
  jalaliFromISO,
  periodDates,
  todayISO,
} from '../shared/jalaali.js';
import { PAYMENT_METHODS, UNIT_STATUS } from '../shared/constants.js';

const PORT = Number(process.env.PORT) || 3000;
const HOST = process.env.HOST || '127.0.0.1';
const PUBLIC_DIR = path.join(ROOT, 'public');
const SHARED_DIR = path.join(ROOT, 'shared');

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '20mb' }));
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'same-origin');
  next();
});
app.use(express.static(PUBLIC_DIR, {
  setHeaders(res, filePath) {
    if (filePath.includes(`${path.sep}fonts${path.sep}`)) {
      res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    } else {
      res.setHeader('Cache-Control', 'no-cache');
    }
  },
}));
app.use('/shared', express.static(SHARED_DIR, { setHeaders: (res) => res.setHeader('Cache-Control', 'no-cache') }));

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

const fail = (message, status = 400) => {
  throw new HttpError(status, message);
};
const text = (value, max = 200) => String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
const int = (value, fallback = 0) => {
  const n = Number(toEnDigits(value).replace(/[^\d.-]/g, ''));
  return Number.isFinite(n) ? Math.round(n) : fallback;
};
const amount = (value, label = 'مبلغ', { allowZero = false } = {}) => {
  const n = int(value, 0);
  if (n < 0) fail(`${label} نمی‌تواند منفی باشد`);
  if (!allowZero && n <= 0) fail(`${label} باید بزرگ‌تر از صفر باشد`);
  if (Math.abs(n) > 1e15) fail(`${label} بیش از حد بزرگ است`);
  return n;
};
const isoDate = (value, label = 'تاریخ') => {
  const str = String(value || '');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(str) || !Number.isFinite(Date.parse(`${str}T00:00:00Z`))) {
    fail(`${label} معتبر نیست`);
  }
  return str;
};
const periodValue = (value) => {
  const str = String(value || '');
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(str)) fail('دوره باید به شکل ۱۴۰۵-۰۸ باشد');
  return str;
};
const idOf = (value) => String(value || '').slice(0, 64);

function uid(prefix) {
  return `${prefix}_${randomUUID().replace(/-/g, '').slice(0, 10)}`;
}

function log(db, type, title, note = '') {
  db.activity = Array.isArray(db.activity) ? db.activity : [];
  db.activity.unshift({ id: uid('act'), at: new Date().toISOString(), type, title, note });
  db.activity = db.activity.slice(0, 80);
}

function nextNumber(records, field, start) {
  const max = records.reduce((value, record) => Math.max(value, Number(record[field]) || 0), start - 1);
  return max + 1;
}

function findUnit(db, unitId) {
  const unit = db.units.find((item) => item.id === unitId);
  if (!unit) fail('واحد انتخاب‌شده پیدا نشد', 404);
  return unit;
}

function findAccount(db, accountId) {
  const account = db.accounts.find((item) => item.id === accountId);
  if (!account) fail('حساب انتخاب‌شده پیدا نشد');
  return account;
}

function findCategory(db, categoryId) {
  const category = db.categories.find((item) => item.id === categoryId);
  if (!category) fail('دسته‌بندی انتخاب‌شده پیدا نشد');
  return category;
}

function parseItems(items, { required = true } = {}) {
  if (!Array.isArray(items)) {
    if (required) fail('حداقل یک ردیف برای فاکتور لازم است');
    return [];
  }
  if (required && !items.length) fail('حداقل یک ردیف برای فاکتور لازم است');
  return items.slice(0, 25).map((item) => {
    const title = text(item?.title, 80);
    if (!title) fail('عنوان ردیف فاکتور الزامی است');
    return { title, amount: amount(item?.amount, `مبلغ «${title}»`) };
  });
}

const csvCell = (value) => {
  let str = String(value ?? '');
  if (/^[=+\-@\t\r]/.test(str)) str = `'${str}`;
  return /[",\n]/.test(str) ? `"${str.replace(/"/g, '""')}"` : str;
};

const jalaliFileDate = (iso = todayISO()) => {
  const { jy, jm, jd } = jalaliFromISO(iso);
  return `${jy}-${String(jm).padStart(2, '0')}-${String(jd).padStart(2, '0')}`;
};

const csvDate = (iso) => {
  if (!iso) return '';
  const { jy, jm, jd } = jalaliFromISO(iso);
  return `${jy}/${String(jm).padStart(2, '0')}/${String(jd).padStart(2, '0')}`;
};

app.get('/api/health', (req, res) => res.json({
  ok: true,
  app: 'payam',
  version: '1.0.0',
  port: PORT,
  dataDir: DATA_DIR,
}));

app.get('/api/bootstrap', (req, res) => {
  res.json({
    ...getDB(),
    meta: {
      today: todayISO(),
      period: currentPeriod(),
      now: new Date().toISOString(),
      dataDir: DATA_DIR,
      version: '1.0.0',
    },
  });
});

app.put('/api/building', async (req, res) => {
  const body = req.body || {};
  const name = text(body.name, 120);
  if (!name) fail('نام ساختمان الزامی است');
  const saved = await mutate((db) => {
    db.building = {
      ...db.building,
      name,
      address: text(body.address, 250),
      city: text(body.city, 80),
      managerName: text(body.managerName, 80),
      managerPhone: text(body.managerPhone, 30),
      managerEmail: text(body.managerEmail, 120),
      notes: text(body.notes, 500),
    };
    log(db, 'settings', 'اطلاعات ساختمان به‌روزرسانی شد');
    return db.building;
  });
  res.json({ ok: true, building: saved });
});

app.put('/api/settings', async (req, res) => {
  const body = req.body || {};
  const dueDay = int(body.dueDay, 10);
  if (dueDay < 1 || dueDay > 28) fail('مهلت پرداخت باید بین ۱ تا ۲۸ ماه باشد');
  const defaultCharge = amount(body.defaultCharge, 'شارژ پیش‌فرض', { allowZero: true });
  const saved = await mutate((db) => {
    db.settings = {
      ...db.settings,
      currency: text(body.currency, 20) || 'تومان',
      defaultCharge,
      dueDay,
      invoicePrefix: text(body.invoicePrefix, 5) || 'ش',
    };
    log(db, 'settings', 'تنظیمات مالی به‌روزرسانی شد');
    return db.settings;
  });
  res.json({ ok: true, settings: saved });
});

app.post('/api/units', async (req, res) => {
  const body = req.body || {};
  const number = text(body.number, 20);
  if (!number) fail('شماره واحد الزامی است');
  const saved = await mutate((db) => {
    if (db.units.some((unit) => unit.number === number)) fail('واحدی با این شماره وجود دارد', 409);
    const unit = {
      id: uid('unit'),
      number,
      floor: int(body.floor, 0),
      area: Math.max(0, Number(toEnDigits(body.area)) || 0),
      residents: Math.max(0, int(body.residents, 0)),
      monthlyCharge: amount(body.monthlyCharge, 'شارژ ماهانه', { allowZero: true }),
      ownerName: text(body.ownerName, 80),
      ownerPhone: text(body.ownerPhone, 30),
      tenantName: text(body.tenantName, 80),
      tenantPhone: text(body.tenantPhone, 30),
      status: body.status === 'inactive' ? 'inactive' : 'active',
      openingBalance: amount(body.openingBalance, 'مانده اولیه', { allowZero: true }),
      note: text(body.note, 300),
      createdAt: new Date().toISOString(),
    };
    if (!unit.ownerName) fail('نام مالک الزامی است');
    db.units.push(unit);
    log(db, 'unit', `واحد ${number} ثبت شد`, unit.ownerName);
    return unit;
  });
  res.status(201).json({ ok: true, unit: saved });
});

app.put('/api/units/:id', async (req, res) => {
  const unitId = idOf(req.params.id);
  const body = req.body || {};
  const number = text(body.number, 20);
  if (!number) fail('شماره واحد الزامی است');
  const saved = await mutate((db) => {
    const unit = findUnit(db, unitId);
    if (db.units.some((item) => item.id !== unitId && item.number === number)) fail('واحدی با این شماره وجود دارد', 409);
    const ownerName = text(body.ownerName, 80);
    if (!ownerName) fail('نام مالک الزامی است');
    Object.assign(unit, {
      number,
      floor: int(body.floor, unit.floor),
      area: Math.max(0, Number(toEnDigits(body.area)) || 0),
      residents: Math.max(0, int(body.residents, 0)),
      monthlyCharge: amount(body.monthlyCharge, 'شارژ ماهانه', { allowZero: true }),
      ownerName,
      ownerPhone: text(body.ownerPhone, 30),
      tenantName: text(body.tenantName, 80),
      tenantPhone: text(body.tenantPhone, 30),
      status: body.status === 'inactive' ? 'inactive' : 'active',
      openingBalance: amount(body.openingBalance, 'مانده اولیه', { allowZero: true }),
      note: text(body.note, 300),
    });
    log(db, 'unit', `واحد ${number} ویرایش شد`, ownerName);
    return unit;
  });
  res.json({ ok: true, unit: saved });
});

app.delete('/api/units/:id', async (req, res) => {
  const unitId = idOf(req.params.id);
  const result = await mutate((db) => {
    const unit = findUnit(db, unitId);
    if (db.invoices.some((invoice) => invoice.unitId === unitId) || db.payments.some((payment) => payment.unitId === unitId)) {
      fail('برای این واحد فاکتور یا پرداخت ثبت شده است؛ به‌جای حذف، وضعیت آن را «غیرفعال» کنید', 409);
    }
    db.units = db.units.filter((item) => item.id !== unitId);
    log(db, 'unit', `واحد ${toFa(unit.number)} حذف شد`);
    return unit;
  });
  res.json({ ok: true, unit: result });
});

app.post('/api/invoices', async (req, res) => {
  const body = req.body || {};
  const unitId = idOf(body.unitId);
  const period = periodValue(body.period);
  const issueDate = isoDate(body.issueDate, 'تاریخ صدور');
  const dueDate = isoDate(body.dueDate, 'مهلت پرداخت');
  if (dueDate < issueDate) fail('مهلت پرداخت نمی‌تواند قبل از تاریخ صدور باشد');
  const items = parseItems(body.items);
  const saved = await mutate((db) => {
    const unit = findUnit(db, unitId);
    if (db.invoices.some((invoice) => invoice.unitId === unitId && invoice.period === period)) {
      fail(`برای واحد ${toFa(unit.number)} در دوره ${formatPeriod(period)} قبلاً فاکتور صادر شده است`, 409);
    }
    const invoice = {
      id: uid('inv'),
      number: nextNumber(db.invoices, 'number', 1001),
      unitId,
      period,
      issueDate,
      dueDate,
      items,
      note: text(body.note, 300),
      createdAt: new Date().toISOString(),
    };
    db.invoices.push(invoice);
    log(db, 'invoice', `فاکتور واحد ${toFa(unit.number)} صادر شد`, formatPeriod(period));
    return invoice;
  });
  res.status(201).json({ ok: true, invoice: saved });
});

app.post('/api/invoices/generate', async (req, res) => {
  const body = req.body || {};
  const period = periodValue(body.period);
  const issueDate = body.issueDate ? isoDate(body.issueDate, 'تاریخ صدور') : todayISO();
  const dueDate = body.dueDate ? isoDate(body.dueDate, 'مهلت پرداخت') : periodDates(period, getDB().settings.dueDay).date;
  const extraItems = parseItems(body.extraItems || [], { required: false });
  const includeInactive = Boolean(body.includeInactive);
  const saved = await mutate((db) => {
    if (dueDate < issueDate) fail('مهلت پرداخت نمی‌تواند قبل از تاریخ صدور باشد');
    const targets = db.units.filter((unit) => (includeInactive || unit.status !== 'inactive')
      && (Number(unit.monthlyCharge) > 0 || extraItems.length > 0));
    if (!targets.length) fail('واحدی برای صدور شارژ وجود ندارد');
    const created = [];
    const skipped = [];
    for (const unit of targets) {
      if (db.invoices.some((invoice) => invoice.unitId === unit.id && invoice.period === period)) {
        skipped.push(unit.number);
        continue;
      }
      const items = [];
      if (Number(unit.monthlyCharge) > 0) items.push({ title: 'شارژ ماهانه', amount: Number(unit.monthlyCharge) });
      items.push(...extraItems);
      const invoice = {
        id: uid('inv'),
        number: nextNumber(db.invoices, 'number', 1001),
        unitId: unit.id,
        period,
        issueDate,
        dueDate,
        items,
        note: text(body.note, 300),
        createdAt: new Date().toISOString(),
      };
      db.invoices.push(invoice);
      created.push(invoice);
    }
    if (!created.length) fail(`برای همه واحدها در دوره ${formatPeriod(period)} فاکتور صادر شده است`, 409);
    log(db, 'invoice', `شارژ ${formatPeriod(period)} صادر شد`, `${created.length} واحد${skipped.length ? ` — ${skipped.length} واحد از قبل داشت` : ''}`);
    return { created: created.length, skipped, total: created.reduce((sum, invoice) => sum + invoiceTotal(invoice), 0) };
  });
  res.status(201).json({ ok: true, ...saved });
});

app.put('/api/invoices/:id', async (req, res) => {
  const invoiceId = idOf(req.params.id);
  const body = req.body || {};
  const saved = await mutate((db) => {
    const invoice = db.invoices.find((item) => item.id === invoiceId);
    if (!invoice) fail('فاکتور پیدا نشد', 404);
    const items = parseItems(body.items);
    const issueDate = isoDate(body.issueDate ?? invoice.issueDate, 'تاریخ صدور');
    const dueDate = isoDate(body.dueDate ?? invoice.dueDate, 'مهلت پرداخت');
    if (dueDate < issueDate) fail('مهلت پرداخت نمی‌تواند قبل از تاریخ صدور باشد');
    Object.assign(invoice, { items, issueDate, dueDate, note: text(body.note, 300) });
    log(db, 'invoice', `فاکتور شماره ${toFa(invoice.number)} ویرایش شد`);
    return invoice;
  });
  res.json({ ok: true, invoice: saved });
});

app.delete('/api/invoices/:id', async (req, res) => {
  const invoiceId = idOf(req.params.id);
  const result = await mutate((db) => {
    const invoice = db.invoices.find((item) => item.id === invoiceId);
    if (!invoice) fail('فاکتور پیدا نشد', 404);
    if (db.payments.some((payment) => payment.invoiceId === invoiceId)) {
      fail('برای این فاکتور پرداخت ثبت شده است؛ ابتدا پرداخت‌ها را حذف یا ویرایش کنید', 409);
    }
    db.invoices = db.invoices.filter((item) => item.id !== invoiceId);
    log(db, 'invoice', `فاکتور شماره ${toFa(invoice.number)} حذف شد`);
    return invoice;
  });
  res.json({ ok: true, invoice: result });
});

const PAYMENT_METHOD_KEYS = Object.keys(PAYMENT_METHODS);

app.post('/api/payments', async (req, res) => {
  const body = req.body || {};
  const unitId = idOf(body.unitId);
  const accountId = idOf(body.accountId);
  const date = isoDate(body.date, 'تاریخ پرداخت');
  const value = amount(body.amount, 'مبلغ پرداخت');
  const method = PAYMENT_METHOD_KEYS.includes(body.method) ? body.method : 'cash';
  const invoiceId = body.invoiceId ? idOf(body.invoiceId) : null;
  const saved = await mutate((db) => {
    const unit = findUnit(db, unitId);
    findAccount(db, accountId);
    if (invoiceId) {
      const invoice = db.invoices.find((item) => item.id === invoiceId);
      if (!invoice || invoice.unitId !== unitId) fail('فاکتور انتخاب‌شده به این واحد تعلق ندارد');
    }
    let receiptNo = Number(body.receiptNo) > 0 ? Math.round(Number(body.receiptNo)) : nextNumber(db.payments, 'receiptNo', 5001);
    if (db.payments.some((payment) => payment.receiptNo === receiptNo)) fail('شماره رسید تکراری است', 409);
    const payment = {
      id: uid('pay'),
      receiptNo,
      unitId,
      invoiceId,
      date,
      amount: value,
      method,
      accountId,
      note: text(body.note, 300),
      createdAt: new Date().toISOString(),
    };
    db.payments.push(payment);
    log(db, 'payment', `پرداخت واحد ${toFa(unit.number)} ثبت شد`, `${faNum(value)} ${db.settings.currency}`);
    return payment;
  });
  res.status(201).json({ ok: true, payment: saved });
});

app.put('/api/payments/:id', async (req, res) => {
  const paymentId = idOf(req.params.id);
  const body = req.body || {};
  const saved = await mutate((db) => {
    const payment = db.payments.find((item) => item.id === paymentId);
    if (!payment) fail('پرداخت پیدا نشد', 404);
    const unitId = body.unitId ? idOf(body.unitId) : payment.unitId;
    const unit = findUnit(db, unitId);
    const accountId = body.accountId ? idOf(body.accountId) : payment.accountId;
    findAccount(db, accountId);
    const invoiceId = body.invoiceId === null || body.invoiceId === '' ? null : (body.invoiceId ? idOf(body.invoiceId) : payment.invoiceId);
    if (invoiceId) {
      const invoice = db.invoices.find((item) => item.id === invoiceId);
      if (!invoice || invoice.unitId !== unitId) fail('فاکتور انتخاب‌شده به این واحد تعلق ندارد');
    }
    const receiptNo = body.receiptNo ? Math.round(Number(body.receiptNo)) : payment.receiptNo;
    if (db.payments.some((item) => item.id !== paymentId && item.receiptNo === receiptNo)) fail('شماره رسید تکراری است', 409);
    Object.assign(payment, {
      unitId,
      accountId,
      invoiceId,
      date: body.date ? isoDate(body.date, 'تاریخ پرداخت') : payment.date,
      amount: body.amount !== undefined ? amount(body.amount, 'مبلغ پرداخت') : payment.amount,
      method: PAYMENT_METHOD_KEYS.includes(body.method) ? body.method : payment.method,
      receiptNo,
      note: body.note !== undefined ? text(body.note, 300) : payment.note,
    });
    log(db, 'payment', `پرداخت واحد ${toFa(unit.number)} ویرایش شد`, `رسید ${toFa(payment.receiptNo)}`);
    return payment;
  });
  res.json({ ok: true, payment: saved });
});

app.delete('/api/payments/:id', async (req, res) => {
  const paymentId = idOf(req.params.id);
  const result = await mutate((db) => {
    const payment = db.payments.find((item) => item.id === paymentId);
    if (!payment) fail('پرداخت پیدا نشد', 404);
    db.payments = db.payments.filter((item) => item.id !== paymentId);
    const unit = db.units.find((item) => item.id === payment.unitId);
    log(db, 'payment', `پرداخت واحد ${toFa(unit?.number || '—')} حذف شد`, `رسید ${toFa(payment.receiptNo)}`);
    return payment;
  });
  res.json({ ok: true, payment: result });
});

app.post('/api/expenses', async (req, res) => {
  const body = req.body || {};
  const date = isoDate(body.date, 'تاریخ هزینه');
  const title = text(body.title, 120);
  if (!title) fail('عنوان هزینه الزامی است');
  const categoryId = idOf(body.categoryId);
  const accountId = idOf(body.accountId);
  const saved = await mutate((db) => {
    findCategory(db, categoryId);
    findAccount(db, accountId);
    const expense = {
      id: uid('exp'),
      date,
      categoryId,
      title,
      amount: amount(body.amount, 'مبلغ هزینه'),
      accountId,
      payee: text(body.payee, 100),
      note: text(body.note, 300),
      createdAt: new Date().toISOString(),
    };
    db.expenses.push(expense);
    log(db, 'expense', `هزینه «${title}» ثبت شد`, `${faNum(expense.amount)} ${db.settings.currency}`);
    return expense;
  });
  res.status(201).json({ ok: true, expense: saved });
});

app.put('/api/expenses/:id', async (req, res) => {
  const expenseId = idOf(req.params.id);
  const body = req.body || {};
  const saved = await mutate((db) => {
    const expense = db.expenses.find((item) => item.id === expenseId);
    if (!expense) fail('هزینه پیدا نشد', 404);
    const title = text(body.title ?? expense.title, 120);
    if (!title) fail('عنوان هزینه الزامی است');
    const categoryId = body.categoryId ? idOf(body.categoryId) : expense.categoryId;
    const accountId = body.accountId ? idOf(body.accountId) : expense.accountId;
    findCategory(db, categoryId);
    findAccount(db, accountId);
    Object.assign(expense, {
      title,
      categoryId,
      accountId,
      date: body.date ? isoDate(body.date, 'تاریخ هزینه') : expense.date,
      amount: body.amount !== undefined ? amount(body.amount, 'مبلغ هزینه') : expense.amount,
      payee: body.payee !== undefined ? text(body.payee, 100) : expense.payee,
      note: body.note !== undefined ? text(body.note, 300) : expense.note,
    });
    log(db, 'expense', `هزینه «${title}» ویرایش شد`);
    return expense;
  });
  res.json({ ok: true, expense: saved });
});

app.delete('/api/expenses/:id', async (req, res) => {
  const expenseId = idOf(req.params.id);
  const result = await mutate((db) => {
    const expense = db.expenses.find((item) => item.id === expenseId);
    if (!expense) fail('هزینه پیدا نشد', 404);
    db.expenses = db.expenses.filter((item) => item.id !== expenseId);
    log(db, 'expense', `هزینه «${expense.title}» حذف شد`);
    return expense;
  });
  res.json({ ok: true, expense: result });
});

app.post('/api/categories', async (req, res) => {
  const body = req.body || {};
  const title = text(body.title, 60);
  if (!title) fail('عنوان دسته‌بندی الزامی است');
  const color = /^#[0-9a-f]{6}$/i.test(body.color || '') ? body.color : '#64748b';
  const saved = await mutate((db) => {
    if (db.categories.some((category) => category.title === title)) fail('این دسته‌بندی وجود دارد', 409);
    const category = { id: uid('cat'), title, color };
    db.categories.push(category);
    log(db, 'settings', `دسته‌بندی «${title}» اضافه شد`);
    return category;
  });
  res.status(201).json({ ok: true, category: saved });
});

app.put('/api/categories/:id', async (req, res) => {
  const categoryId = idOf(req.params.id);
  const body = req.body || {};
  const title = text(body.title, 60);
  if (!title) fail('عنوان دسته‌بندی الزامی است');
  const saved = await mutate((db) => {
    const category = findCategory(db, categoryId);
    if (db.categories.some((item) => item.id !== categoryId && item.title === title)) fail('این دسته‌بندی وجود دارد', 409);
    category.title = title;
    if (/^#[0-9a-f]{6}$/i.test(body.color || '')) category.color = body.color;
    log(db, 'settings', `دسته‌بندی «${title}» ویرایش شد`);
    return category;
  });
  res.json({ ok: true, category: saved });
});

app.delete('/api/categories/:id', async (req, res) => {
  const categoryId = idOf(req.params.id);
  const result = await mutate((db) => {
    const category = findCategory(db, categoryId);
    if (db.categories.length <= 1) fail('حداقل یک دسته‌بندی باید باقی بماند', 409);
    if (db.expenses.some((expense) => expense.categoryId === categoryId)) {
      fail('این دسته‌بندی در هزینه‌ها استفاده شده و قابل حذف نیست', 409);
    }
    db.categories = db.categories.filter((item) => item.id !== categoryId);
    log(db, 'settings', `دسته‌بندی «${category.title}» حذف شد`);
    return category;
  });
  res.json({ ok: true, category: result });
});

app.post('/api/accounts', async (req, res) => {
  const body = req.body || {};
  const name = text(body.name, 80);
  if (!name) fail('نام حساب الزامی است');
  const type = body.type === 'bank' ? 'bank' : 'cash';
  const saved = await mutate((db) => {
    const account = {
      id: uid('acc'),
      name,
      type,
      openingBalance: amount(body.openingBalance, 'موجودی اولیه', { allowZero: true }),
      note: text(body.note, 200),
    };
    db.accounts.push(account);
    log(db, 'settings', `حساب «${name}» اضافه شد`);
    return account;
  });
  res.status(201).json({ ok: true, account: saved });
});

app.put('/api/accounts/:id', async (req, res) => {
  const accountId = idOf(req.params.id);
  const body = req.body || {};
  const name = text(body.name, 80);
  if (!name) fail('نام حساب الزامی است');
  const saved = await mutate((db) => {
    const account = findAccount(db, accountId);
    Object.assign(account, {
      name,
      type: body.type === 'bank' ? 'bank' : (body.type === 'cash' ? 'cash' : account.type),
      openingBalance: body.openingBalance !== undefined ? amount(body.openingBalance, 'موجودی اولیه', { allowZero: true }) : account.openingBalance,
      note: body.note !== undefined ? text(body.note, 200) : account.note,
    });
    log(db, 'settings', `حساب «${name}» ویرایش شد`);
    return account;
  });
  res.json({ ok: true, account: saved });
});

app.delete('/api/accounts/:id', async (req, res) => {
  const accountId = idOf(req.params.id);
  const result = await mutate((db) => {
    const account = findAccount(db, accountId);
    if (db.accounts.length <= 1) fail('حداقل یک حساب باید باقی بماند', 409);
    const used = db.payments.some((payment) => payment.accountId === accountId)
      || db.expenses.some((expense) => expense.accountId === accountId)
      || db.transfers.some((transfer) => transfer.fromId === accountId || transfer.toId === accountId);
    if (used) fail('این حساب در تراکنش‌ها استفاده شده و قابل حذف نیست', 409);
    db.accounts = db.accounts.filter((item) => item.id !== accountId);
    log(db, 'settings', `حساب «${account.name}» حذف شد`);
    return account;
  });
  res.json({ ok: true, account: result });
});

app.post('/api/transfers', async (req, res) => {
  const body = req.body || {};
  const fromId = idOf(body.fromId);
  const toId = idOf(body.toId);
  if (fromId === toId) fail('حساب مبدأ و مقصد باید متفاوت باشند');
  const date = isoDate(body.date, 'تاریخ انتقال');
  const saved = await mutate((db) => {
    const from = findAccount(db, fromId);
    const to = findAccount(db, toId);
    const transfer = {
      id: uid('trf'),
      date,
      fromId,
      toId,
      amount: amount(body.amount, 'مبلغ انتقال'),
      note: text(body.note, 200),
      createdAt: new Date().toISOString(),
    };
    db.transfers.push(transfer);
    log(db, 'fund', 'انتقال بین حساب‌ها ثبت شد', `${from.name} ← ${to.name}`);
    return transfer;
  });
  res.status(201).json({ ok: true, transfer: saved });
});

app.delete('/api/transfers/:id', async (req, res) => {
  const transferId = idOf(req.params.id);
  const result = await mutate((db) => {
    const transfer = db.transfers.find((item) => item.id === transferId);
    if (!transfer) fail('انتقال پیدا نشد', 404);
    db.transfers = db.transfers.filter((item) => item.id !== transferId);
    log(db, 'fund', 'انتقال بین حساب‌ها حذف شد');
    return transfer;
  });
  res.json({ ok: true, transfer: result });
});

app.get('/api/backups', async (req, res) => {
  const [backups, info] = await Promise.all([listBackups(), storageInfo()]);
  res.json({ backups, storage: info });
});

app.post('/api/backups', async (req, res) => {
  const name = await createBackup('manual');
  res.status(201).json({ ok: true, name });
});

app.get('/api/backups/:name/download', async (req, res) => {
  const file = await backupFile(req.params.name);
  res.download(file);
});

app.post('/api/backups/:name/restore', async (req, res) => {
  const next = await readBackup(req.params.name);
  await createBackup('before-restore');
  await replaceDB(next);
  await mutate((db) => {
    log(db, 'settings', 'داده‌ها از نسخه پشتیبان بازیابی شد');
    return true;
  });
  res.json({ ok: true });
});

app.delete('/api/backups/:name', async (req, res) => {
  await deleteBackup(req.params.name);
  res.json({ ok: true });
});

app.get('/api/export', async (req, res) => {
  const stamp = jalaliFileDate();
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="payam-backup-${stamp}.json"`);
  res.send(JSON.stringify(getDB(), null, 2));
});

app.get('/api/export/csv', async (req, res) => {
  const db = getDB();
  const type = String(req.query.type || '');
  const period = req.query.period ? periodValue(req.query.period) : null;
  const ledgers = buildLedgers(db);
  const unitMap = new Map(db.units.map((unit) => [unit.id, unit]));
  const accountMap = new Map(db.accounts.map((account) => [account.id, account]));
  const categoryMap = new Map(db.categories.map((category) => [category.id, category]));
  const periodOf = (iso) => {
    const { jy, jm } = jalaliFromISO(iso);
    return `${jy}-${String(jm).padStart(2, '0')}`;
  };
  const rows = [];
  let filename = 'export.csv';

  if (type === 'payments') {
    rows.push(['شماره رسید', 'تاریخ', 'واحد', 'مبلغ (تومان)', 'روش پرداخت', 'حساب', 'یادداشت']);
    for (const payment of db.payments.filter((item) => !period || periodOf(item.date) === period).sort((a, b) => a.date.localeCompare(b.date))) {
      const unit = unitMap.get(payment.unitId);
      rows.push([
        payment.receiptNo,
        csvDate(payment.date),
        unit?.number || '',
        payment.amount,
        PAYMENT_METHODS[payment.method] || payment.method,
        accountMap.get(payment.accountId)?.name || '',
        payment.note || '',
      ]);
    }
    filename = `payments-${period || jalaliFileDate()}.csv`;
  } else if (type === 'expenses') {
    rows.push(['تاریخ', 'عنوان', 'دسته‌بندی', 'مبلغ (تومان)', 'حساب', 'دریافت‌کننده', 'یادداشت']);
    for (const expense of db.expenses.filter((item) => !period || periodOf(item.date) === period).sort((a, b) => a.date.localeCompare(b.date))) {
      rows.push([
        csvDate(expense.date),
        expense.title,
        categoryMap.get(expense.categoryId)?.title || '',
        expense.amount,
        accountMap.get(expense.accountId)?.name || '',
        expense.payee || '',
        expense.note || '',
      ]);
    }
    filename = `expenses-${period || jalaliFileDate()}.csv`;
  } else if (type === 'balances') {
    rows.push(['واحد', 'طبقه', 'متراژ', 'مالک', 'ساکن', 'بدهی (تومان)', 'بستانکاری (تومان)', 'وضعیت']);
    for (const unit of db.units) {
      const ledger = ledgers.get(unit.id);
      rows.push([
        unit.number,
        unit.floor,
        unit.area,
        unit.ownerName || '',
        unit.tenantName || '',
        Math.max(0, ledger?.balance || 0),
        Math.max(0, -(ledger?.balance || 0)),
        UNIT_STATUS[unit.status] || '',
      ]);
    }
    filename = `balances-${jalaliFileDate()}.csv`;
  } else if (type === 'invoices') {
    rows.push(['شماره فاکتور', 'دوره', 'واحد', 'تاریخ صدور', 'مهلت پرداخت', 'مبلغ (تومان)', 'پرداخت‌شده', 'مانده', 'وضعیت']);
    for (const invoice of db.invoices.filter((item) => !period || item.period === period).sort((a, b) => a.period.localeCompare(b.period) || a.number - b.number)) {
      const unit = unitMap.get(invoice.unitId);
      const ledger = ledgers.get(invoice.unitId);
      const row = ledger?.timelineRows.find((item) => item.id === invoice.id);
      rows.push([
        invoice.number,
        invoice.period,
        unit?.number || '',
        csvDate(invoice.issueDate),
        csvDate(invoice.dueDate),
        invoiceTotal(invoice),
        row?.paid || 0,
        row?.remaining ?? invoiceTotal(invoice),
        row?.status || 'unpaid',
      ]);
    }
    filename = `invoices-${period || jalaliFileDate()}.csv`;
  } else if (type === 'transfers') {
    rows.push(['تاریخ', 'از حساب', 'به حساب', 'مبلغ (تومان)', 'یادداشت']);
    for (const transfer of db.transfers.sort((a, b) => a.date.localeCompare(b.date))) {
      rows.push([
        csvDate(transfer.date),
        accountMap.get(transfer.fromId)?.name || '',
        accountMap.get(transfer.toId)?.name || '',
        transfer.amount,
        transfer.note || '',
      ]);
    }
    filename = `transfers-${jalaliFileDate()}.csv`;
  } else {
    fail('نوع خروجی نامعتبر است');
  }

  const csv = `\uFEFF${rows.map((row) => row.map(csvCell).join(',')).join('\r\n')}`;
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  res.send(csv);
});

app.post('/api/import', async (req, res) => {
  const incoming = req.body?.data && typeof req.body.data === 'object' ? req.body.data : req.body;
  if (!incoming || typeof incoming !== 'object' || !Array.isArray(incoming.units) || !Array.isArray(incoming.invoices)) {
    fail('فایل پشتیبان معتبر نیست');
  }
  let next;
  try {
    next = importDBFromObject(incoming);
  } catch (error) {
    fail(error.message || 'فایل پشتیبان معتبر نیست');
  }
  await createBackup('before-import');
  await replaceDB(next);
  await mutate((db) => {
    log(db, 'settings', 'داده‌ها از فایل پشتیبان بازیابی شد');
    return true;
  });
  res.json({ ok: true });
});

app.post('/api/reset', async (req, res) => {
  const mode = req.body?.mode === 'empty' ? 'empty' : 'demo';
  await createBackup('before-reset');
  const next = mode === 'empty' ? createEmptyDB() : createDemoDB();
  await replaceDB(next);
  res.json({ ok: true, mode });
});

app.use('/api', (req, res) => res.status(404).json({ error: 'مسیر مورد نظر پیدا نشد' }));

app.use((err, req, res, next) => {
  if (err instanceof HttpError) {
    if (err.status >= 500) console.error(err);
    return res.status(err.status).json({ error: err.message });
  }
  if (err?.type === 'entity.too.large') {
    return res.status(413).json({ error: 'حجم داده ارسالی بیش از حد مجاز است' });
  }
  if (err?.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'داده ارسالی JSON معتبر نیست' });
  }
  if (err?.code === 'ENOENT') {
    return res.status(404).json({ error: 'فایل مورد نظر پیدا نشد' });
  }
  const status = Number(err?.status);
  if (Number.isInteger(status) && status >= 400 && status < 500) {
    return res.status(status).json({ error: err.message || 'درخواست نامعتبر است' });
  }
  console.error(err);
  return res.status(500).json({ error: 'خطای داخلی سرور رخ داد' });
});

try {
  await initStore();
} catch (error) {
  console.error('راه‌اندازی ناموفق بود:', error.message);
  process.exit(1);
}

const parentPid = Number(process.env.PAYAM_PARENT_PID);
if (parentPid) {
  setInterval(() => {
    try {
      process.kill(parentPid, 0);
    } catch {
      process.exit(0);
    }
  }, 5000).unref();
}

const server = app.listen(PORT, HOST, () => {
  const db = getDB();
  console.log('');
  console.log('  پایام — نرم‌افزار مدیریت ساختمان');
  console.log(`  آدرس: http://${HOST === '0.0.0.0' ? 'localhost' : HOST}:${PORT}`);
  console.log(`  ساختمان: ${db.building.name} | ${db.units.length} واحد`);
  console.log(`  داده‌ها: ${DB_FILE}`);
  console.log('');
});

process.on('SIGINT', () => {
  console.log('\nخداحافظ!');
  server.close(() => process.exit(0));
});
