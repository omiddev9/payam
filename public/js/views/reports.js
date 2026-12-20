import { store } from '../store.js';
import {
  compact,
  emptyState,
  esc,
  faNum,
  money,
  toFa,
} from '../ui.js';
import { icon } from '../icons.js';
import { barChart, donutChart, ringChart } from '../charts.js';
import { agingBuckets, expenseBreakdown, monthlySeries } from '/shared/calc.js';
import {
  currentPeriod,
  formatJalali,
  formatPeriod,
  periodOfISO,
  shiftPeriod,
  todayISO,
} from '/shared/jalaali.js';

export const title = 'گزارش‌های مالی';
export const subtitle = 'تحلیل درآمد، هزینه، وصولی و بدهی‌های ساختمان';

const state = { period: currentPeriod() };

function periodOptions() {
  const values = new Set(store.data.invoices.map((invoice) => invoice.period));
  for (const payment of store.data.payments) values.add(periodOfISO(payment.date));
  for (const expense of store.data.expenses) values.add(periodOfISO(expense.date));
  for (let i = 0; i < 12; i += 1) values.add(shiftPeriod(currentPeriod(), -i));
  return [...values].sort().reverse();
}

export function render(root) {
  const currency = store.currency;
  const options = periodOptions();
  if (!options.includes(state.period)) state.period = options[0] || currentPeriod();
  const period = state.period;
  const totals = store.totals;
  const series = monthlySeries(store.data, 6, period);
  const breakdown = expenseBreakdown(store.data, [period]);
  const aging = agingBuckets(totals.ledgers, store.data.units);

  let invoiced = 0;
  let paid = 0;
  let invoiceCount = 0;
  let paidInvoiceCount = 0;
  for (const ledger of totals.ledgers.values()) {
    for (const row of ledger.timelineRows) {
      if (row.period !== period) continue;
      invoiceCount += 1;
      invoiced += row.total;
      paid += Math.min(row.paid, row.total);
      if (row.remaining < 1) paidInvoiceCount += 1;
    }
  }
  const remaining = Math.max(0, invoiced - paid);
  const rate = invoiced > 0 ? Math.round((paid / invoiced) * 100) : 0;
  const collected = store.data.payments
    .filter((payment) => periodOfISO(payment.date) === period)
    .reduce((sum, payment) => sum + payment.amount, 0);
  const spent = store.data.expenses
    .filter((expense) => periodOfISO(expense.date) === period)
    .reduce((sum, expense) => sum + expense.amount, 0);

  const maxBucket = Math.max(1, ...aging.buckets.map((bucket) => bucket.amount));
  const performance = store.data.units.map((unit) => {
    const ledger = store.ledger(unit.id);
    return {
      unit,
      invoiced: ledger?.totalInvoiced || 0,
      paid: ledger?.totalPaid || 0,
      balance: ledger?.balance || 0,
      rate: ledger && ledger.totalInvoiced > 0 ? Math.min(100, (ledger.totalPaid / ledger.totalInvoiced) * 100) : 100,
      overdue: ledger?.overdueAmount || 0,
    };
  }).sort((a, b) => b.balance - a.balance);

  root.innerHTML = `
    <div class="report-print-head">
      <div>
        <h1>${esc(store.building.name)} — گزارش مالی ${formatPeriod(period)}</h1>
        <p>${esc(store.building.address || '')} ${store.building.managerName ? `| مدیر: ${esc(store.building.managerName)}` : ''}</p>
      </div>
      <div style="text-align:end">
        <p>تاریخ گزارش: ${formatJalali(todayISO())}</p>
        <p>پایام — مدیریت ساختمان</p>
      </div>
    </div>

    <div class="view-actions no-print">
      <div class="actions-left">
        <label class="filter-label">دوره گزارش:</label>
        <select class="select-sm" data-period>
          ${options.map((item) => `<option value="${item}" ${item === period ? 'selected' : ''}>${formatPeriod(item)}</option>`).join('')}
        </select>
      </div>
      <div class="actions-right">
        <button class="btn btn-ghost" type="button" data-print>${icon('print', 16)} چاپ گزارش</button>
      </div>
    </div>

    <div class="stat-grid">
      <section class="card stat-card">
        <div class="stat-top"><span class="stat-label">وصولی دوره</span><span class="stat-icon">${icon('card', 19)}</span></div>
        <div class="stat-value">${compact(collected)} <span class="money-unit">${esc(currency)}</span></div>
        <div class="stat-foot"><span>${faNum(store.data.payments.filter((payment) => periodOfISO(payment.date) === period).length)} پرداخت ثبت‌شده</span></div>
      </section>
      <section class="card stat-card tone-amber">
        <div class="stat-top"><span class="stat-label">هزینه‌های دوره</span><span class="stat-icon amber">${icon('receipt', 19)}</span></div>
        <div class="stat-value">${compact(spent)} <span class="money-unit">${esc(currency)}</span></div>
        <div class="stat-foot"><span>${faNum(store.data.expenses.filter((expense) => periodOfISO(expense.date) === period).length)} ردیف هزینه</span></div>
      </section>
      <section class="card stat-card">
        <div class="stat-top"><span class="stat-label">تراز نقدی دوره</span><span class="stat-icon violet">${icon('chart', 19)}</span></div>
        <div class="stat-value ${collected - spent < 0 ? 'tone-debt' : 'tone-credit'}">${compact(collected - spent)} <span class="money-unit">${esc(currency)}</span></div>
        <div class="stat-foot"><span>${collected - spent < 0 ? 'کسری نقدی' : 'مازاد نقدی'} در این دوره</span></div>
      </section>
      <section class="card stat-card">
        <div class="stat-top"><span class="stat-label">شارژ صادرشده دوره</span><span class="stat-icon">${icon('file', 19)}</span></div>
        <div class="stat-value">${compact(invoiced)} <span class="money-unit">${esc(currency)}</span></div>
        <div class="stat-foot"><span>${faNum(invoiceCount)} فاکتور — ${faNum(rate)}٪ وصول</span></div>
      </section>
    </div>

    <div class="report-grid">
      <section class="card">
        <div class="card-head">
          <div><h3>روند دریافتی و هزینه</h3><p class="card-sub">۶ ماه منتهی به ${formatPeriod(period)}</p></div>
          <div class="chart-legend">
            <span><i class="legend-dot" style="background:#0f766e"></i> دریافتی</span>
            <span><i class="legend-dot" style="background:#f59e0b"></i> هزینه</span>
          </div>
        </div>
        ${barChart(series, { currency })}
      </section>

      <section class="card">
        <div class="card-head">
          <div><h3>وضعیت وصول شارژ</h3><p class="card-sub">${formatPeriod(period)}</p></div>
          <span class="badge ${rate >= 75 ? 'badge-success' : rate >= 40 ? 'badge-warning' : 'badge-danger'}"><i></i>${faNum(rate)}٪</span>
        </div>
        ${ringChart(rate, { label: 'وصول دوره' })}
        <div class="collection-stats">
          <div class="collection-row"><span>کل شارژ صادرشده</span><strong>${money(invoiced, currency)}</strong></div>
          <div class="collection-row"><span>وصول‌شده</span><strong class="tone-credit">${money(paid, currency)}</strong></div>
          <div class="collection-row"><span>مانده</span><strong class="tone-debt">${money(remaining, currency)}</strong></div>
          <div class="collection-row"><span>فاکتور تسویه‌شده</span><strong>${faNum(paidInvoiceCount)} از ${faNum(invoiceCount)}</strong></div>
        </div>
      </section>
    </div>

    <div class="report-grid">
      <section class="card">
        <div class="card-head">
          <div><h3>تفکیک هزینه‌ها</h3><p class="card-sub">${formatPeriod(period)} — ${money(breakdown.total, currency)}</p></div>
        </div>
        ${breakdown.items.length ? `<div class="donut-layout">
          ${donutChart(breakdown.items, breakdown.total, { size: 178, label: 'هزینه دوره', currency })}
          <div class="legend-list">
            ${breakdown.items.map((item) => `
              <div class="legend-row">
                <i class="legend-dot" style="background:${item.color}"></i>
                <span class="legend-title">${esc(item.title)}</span>
                <span class="legend-value">${faNum(item.amount)}</span>
                <span class="legend-share">${faNum(Math.round(item.share))}٪</span>
              </div>
            `).join('')}
          </div>
        </div>` : emptyState({ iconName: 'receipt', title: 'هزینه‌ای ثبت نشده', desc: 'برای این دوره هزینه‌ای وجود ندارد.' })}
      </section>

      <section class="card">
        <div class="card-head">
          <div><h3>سنی بدهی‌ها</h3><p class="card-sub">فاکتورهای پرداخت‌نشده بر اساس تأخیر</p></div>
          <span class="badge badge-danger"><i></i>${compact(aging.buckets.reduce((sum, bucket) => sum + bucket.amount, 0))}</span>
        </div>
        <div class="aging-list">
          ${aging.buckets.map((bucket, index) => `
            <div class="aging-row">
              <div class="aging-top">
                <span>${bucket.label} <small class="muted">(${faNum(bucket.count)} فاکتور)</small></span>
                <strong>${money(bucket.amount, currency)}</strong>
              </div>
              <div class="aging-bar"><span class="${index >= 3 ? 'danger' : index >= 1 ? 'warn' : ''}" style="width:${Math.round((bucket.amount / maxBucket) * 100)}%"></span></div>
            </div>
          `).join('')}
        </div>
      </section>
    </div>

    <section class="card mb-18">
      <div class="card-head">
        <div><h3>کارنامه مالی واحدها</h3><p class="card-sub">عملکرد تجمعی از ابتدا تا امروز</p></div>
        <span class="soft-chip">${icon('building', 13)} ${faNum(store.data.units.length)} واحد</span>
      </div>
      ${performance.length ? `<div class="table-wrap">
        <table class="data perf-table">
          <thead><tr><th>واحد</th><th>مالک</th><th>کل شارژ</th><th>پرداخت‌شده</th><th>مانده</th><th>نرخ وصول</th><th>معوق</th><th></th></tr></thead>
          <tbody>
            ${performance.map((item) => `
              <tr class="clickable" data-unit="${item.unit.id}">
                <td><span class="unit-avatar">${esc(toFa(item.unit.number))}</span></td>
                <td>
                  <div class="uc-title">${esc(item.unit.ownerName || '—')}</div>
                  <div class="uc-sub">${item.unit.tenantName ? `ساکن: ${esc(item.unit.tenantName)}` : `طبقه ${faNum(item.unit.floor)}`}</div>
                </td>
                <td class="num">${faNum(item.invoiced)}</td>
                <td class="num tone-credit">${faNum(item.paid)}</td>
                <td class="num ${item.balance > 0 ? 'tone-debt' : ''}">${faNum(Math.abs(item.balance))}</td>
                <td>
                  <div class="perf-cell">
                    <div class="progress" style="flex:1"><span style="width:${Math.round(item.rate)}%" class="${item.rate < 40 ? 'danger' : item.rate < 75 ? 'warn' : ''}"></span></div>
                    <small>${faNum(Math.round(item.rate))}٪</small>
                  </div>
                </td>
                <td>${item.overdue > 0 ? `<span class="badge badge-danger"><i></i>${compact(item.overdue)}</span>` : '<span class="badge badge-success"><i></i>ندارد</span>'}</td>
                <td><a class="icon-btn sm" href="#/units/${item.unit.id}" title="پرونده واحد" aria-label="پرونده واحد">${icon('eye', 15)}</a></td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>` : emptyState({ iconName: 'building', title: 'واحدی ثبت نشده', desc: 'برای مشاهده کارنامه، ابتدا واحدها را اضافه کنید.' })}
    </section>

    <section class="card no-print">
      <div class="card-head">
        <div><h3>خروجی گزارش‌ها</h3><p class="card-sub">دریافت فایل CSV سازگار با اکسل</p></div>
        <span class="soft-chip">${formatPeriod(period)}</span>
      </div>
      <div class="export-grid">
        <a class="export-item" href="/api/export/csv?type=payments&period=${period}" download>
          ${icon('card', 18)}
          <div><strong>پرداخت‌های دوره</strong><span>CSV — ${formatPeriod(period)}</span></div>
        </a>
        <a class="export-item" href="/api/export/csv?type=expenses&period=${period}" download>
          ${icon('receipt', 18)}
          <div><strong>هزینه‌های دوره</strong><span>CSV — ${formatPeriod(period)}</span></div>
        </a>
        <a class="export-item" href="/api/export/csv?type=invoices&period=${period}" download>
          ${icon('file', 18)}
          <div><strong>فاکتورهای دوره</strong><span>CSV — ${formatPeriod(period)}</span></div>
        </a>
        <a class="export-item" href="/api/export/csv?type=balances" download>
          ${icon('building', 18)}
          <div><strong>مانده همه واحدها</strong><span>CSV — وضعیت تجمعی</span></div>
        </a>
        <a class="export-item" href="/api/export" download>
          ${icon('database', 18)}
          <div><strong>پشتیبان کامل</strong><span>JSON — همه داده‌ها</span></div>
        </a>
      </div>
    </section>
  `;

  root.querySelector('[data-period]').addEventListener('change', (event) => {
    state.period = event.target.value;
    render(root);
  });
  root.querySelector('[data-print]').addEventListener('click', () => window.print());
  root.querySelectorAll('[data-unit]').forEach((row) => {
    row.addEventListener('click', () => {
      window.location.hash = `#/units/${row.dataset.unit}`;
    });
  });
}
