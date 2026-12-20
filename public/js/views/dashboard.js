import { store } from '../store.js';
import {
  compact,
  emptyState,
  esc,
  faNum,
  money,
  timeAgo,
  toFa,
  trendChip,
} from '../ui.js';
import { barChart, donutChart, ringChart } from '../charts.js';
import { icon } from '../icons.js';
import { expenseBreakdown, monthlySeries } from '/shared/calc.js';
import { currentPeriod, formatPeriod, periodOfISO } from '/shared/jalaali.js';
import {
  openExpenseForm,
  openGenerateChargesForm,
  openPaymentForm,
} from '../forms.js';

export const title = 'داشبورد مدیریت';
export const subtitle = 'نمای کلی وضعیت مالی ساختمان';

const ACTIVITY_ICONS = {
  payment: 'check-circle',
  expense: 'receipt',
  invoice: 'file',
  unit: 'building',
  fund: 'vault',
  settings: 'sliders',
};

function statCard({ label, value, unit, iconName, tone = '', foot = '', trend = '' }) {
  return `<section class="card stat-card ${tone ? `tone-${tone}` : ''}">
    <div class="stat-top">
      <span class="stat-label">${esc(label)}</span>
      <span class="stat-icon ${tone}">${icon(iconName, 19)}</span>
    </div>
    <div class="stat-value">${value}${unit ? ` <span class="money-unit">${esc(unit)}</span>` : ''}</div>
    <div class="stat-foot">${trend}${foot}</div>
  </section>`;
}

export function render(root) {
  const db = store.data;
  const totals = store.totals;
  const period = currentPeriod();
  const series = monthlySeries(db, 6);
  const breakdown = expenseBreakdown(db, [period]);
  const currency = store.currency;

  const periodInvoices = [];
  for (const ledger of totals.ledgers.values()) {
    for (const row of ledger.timelineRows) {
      if (row.period === period) periodInvoices.push(row);
    }
  }
  const paidInvoices = periodInvoices.filter((row) => row.remaining < 1).length;
  const debtors = totals.debtors.slice(0, 5);

  root.innerHTML = `
    <div class="stat-grid">
      ${statCard({
        label: 'موجودی صندوق و حساب‌ها',
        value: compact(totals.fundBalance),
        unit: currency,
        iconName: 'wallet',
        foot: `<span class="soft-chip">${icon('check-circle', 13)} ${faNum(totals.accounts.size)} حساب فعال</span>`,
      })}
      ${statCard({
        label: 'مطالبات از واحدها',
        value: compact(totals.receivable),
        unit: currency,
        iconName: 'receipt',
        tone: 'rose',
        foot: totals.overdue > 0
          ? `<span class="badge badge-danger"><i></i>معوق ${compact(totals.overdue)}</span><span>${faNum(totals.debtors.length)} واحد بدهکار</span>`
          : `<span>${faNum(totals.debtors.length)} واحد بدهکار</span>`,
      })}
      ${statCard({
        label: 'وصول این ماه',
        value: compact(totals.current.collected),
        unit: currency,
        iconName: 'card',
        tone: 'violet',
        trend: trendChip(totals.collectedChange),
        foot: `<span>${formatPeriod(period)} — ${faNum(totals.current.paymentCount)} پرداخت</span>`,
      })}
      ${statCard({
        label: 'هزینه این ماه',
        value: compact(totals.current.spent),
        unit: currency,
        iconName: 'receipt',
        tone: 'amber',
        trend: trendChip(totals.expenseChange, { invert: true }),
        foot: `<span>${faNum(db.expenses.filter((expense) => periodOfISO(expense.date) === period).length)} ردیف ثبت‌شده</span>`,
      })}
    </div>

    <div class="grid grid-2-1 mb-18">
      <section class="card">
        <div class="card-head">
          <div>
            <h3>روند دریافتی و هزینه</h3>
            <p class="card-sub">مقایسه ۶ ماه اخیر</p>
          </div>
          <div class="chart-legend">
            <span><i class="legend-dot" style="background:#0f766e"></i> دریافتی</span>
            <span><i class="legend-dot" style="background:#f59e0b"></i> هزینه</span>
            <a class="card-link" href="#/reports">گزارش کامل ${icon('chevron-left', 13)}</a>
          </div>
        </div>
        ${barChart(series, { currency })}
      </section>

      <section class="card collection-card">
        <div class="card-head">
          <div>
            <h3>نرخ وصول شارژ</h3>
            <p class="card-sub">${formatPeriod(period)}</p>
          </div>
          <span class="soft-chip">${faNum(paidInvoices)} از ${faNum(periodInvoices.length)} فاکتور</span>
        </div>
        ${ringChart(totals.collectionRate, { label: 'وصول دوره' })}
        <div class="collection-stats">
          <div class="collection-row"><span>کل شارژ صادرشده</span><strong>${money(totals.totalInvoiced, currency)}</strong></div>
          <div class="collection-row"><span>وصول‌شده</span><strong class="tone-credit">${money(totals.collectedForPeriod, currency)}</strong></div>
          <div class="collection-row"><span>مانده این دوره</span><strong class="tone-debt">${money(Math.max(0, totals.totalInvoiced - totals.collectedForPeriod), currency)}</strong></div>
        </div>
        <a class="btn btn-soft btn-block" style="margin-top:14px" href="#/charges">${icon('file', 16)} مشاهده و مدیریت شارژها</a>
      </section>
    </div>

    <div class="grid grid-2-1 mb-18">
      <section class="card">
        <div class="card-head">
          <div>
            <h3>بیشترین بدهی‌ها</h3>
            <p class="card-sub">واحدهایی که بیشترین مانده بدهی را دارند</p>
          </div>
          <a class="card-link" href="#/reports">همه بدهی‌ها ${icon('chevron-left', 13)}</a>
        </div>
        ${debtors.length ? `<div class="table-wrap desktop-table">
          <table class="data">
            <thead>
              <tr><th>واحد و مالک</th><th>مانده بدهی</th><th>معوق</th><th>وضعیت</th><th></th></tr>
            </thead>
            <tbody>
              ${debtors.map(({ unit, ledger }) => `
                <tr class="clickable" data-unit="${unit.id}">
                  <td>
                    <div class="debtor-name">
                      <span class="unit-avatar">${esc(toFa(unit.number))}</span>
                      <div>
                        <div class="uc-title">${esc(unit.ownerName || 'بدون مالک')}</div>
                        <div class="uc-sub">${esc(unit.tenantName ? `ساکن: ${unit.tenantName}` : `طبقه ${faNum(unit.floor)} — ${faNum(unit.area)} متر`)}</div>
                      </div>
                    </div>
                  </td>
                  <td class="num">${money(ledger.balance, currency)}</td>
                  <td>${ledger.overdueAmount > 0
                    ? `<span class="badge badge-danger"><i></i>${compact(ledger.overdueAmount)}</span>`
                    : '<span class="badge badge-success"><i></i>در مهلت</span>'}</td>
                  <td>${ledger.unpaidCount > 0 ? `<span class="soft-chip">${faNum(ledger.unpaidCount)} فاکتور باقی‌مانده</span>` : '—'}</td>
                  <td>
                    <button class="icon-btn sm" type="button" data-pay="${unit.id}" aria-label="ثبت پرداخت" title="ثبت پرداخت">${icon('card', 15)}</button>
                  </td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
        <div class="mobile-cards debt-cards">
          ${debtors.map(({ unit, ledger }) => `
            <div class="record-card clickable" data-unit="${unit.id}">
              <div class="record-card-top">
                <div class="debtor-name">
                  <span class="unit-avatar">${esc(toFa(unit.number))}</span>
                  <div>
                    <div class="uc-title">${esc(unit.ownerName || 'بدون مالک')}</div>
                    <div class="uc-sub">واحد ${esc(toFa(unit.number))} — طبقه ${faNum(unit.floor)}</div>
                  </div>
                </div>
                <div class="record-amount tone-debt">${money(ledger.balance, currency)}</div>
              </div>
              <div class="record-card-meta">
                ${ledger.overdueAmount > 0
                  ? `<span class="badge badge-danger"><i></i>معوق ${compact(ledger.overdueAmount)}</span>`
                  : '<span class="badge badge-success"><i></i>در مهلت</span>'}
                <span class="soft-chip">${faNum(ledger.unpaidCount)} فاکتور باقی‌مانده</span>
              </div>
              <div class="record-card-actions">
                <button class="btn btn-soft btn-sm" type="button" data-pay="${unit.id}">${icon('card', 14)} ثبت پرداخت</button>
                <a class="btn btn-ghost btn-sm" href="#/units/${unit.id}">${icon('eye', 14)} پرونده واحد</a>
              </div>
            </div>
          `).join('')}
        </div>` : emptyState({
          iconName: 'check-circle',
          title: 'هیچ واحد بدهکاری وجود ندارد',
          desc: 'همه واحدها شارژ خود را پرداخت کرده‌اند.',
        })}
      </section>

      <section class="card">
        <div class="card-head">
          <div>
            <h3>ترکیب هزینه‌ها</h3>
            <p class="card-sub">${formatPeriod(period)}</p>
          </div>
          <a class="card-link" href="#/expenses" aria-label="مشاهده هزینه‌ها" title="مشاهده هزینه‌ها">${icon('chevron-left', 13)}</a>
        </div>
        ${breakdown.items.length ? `
          <div class="donut-layout">
            ${donutChart(breakdown.items, breakdown.total, { size: 168, label: 'هزینه دوره', currency })}
            <div class="legend-list">
              ${breakdown.items.slice(0, 5).map((item) => `
                <div class="legend-row">
                  <i class="legend-dot" style="background:${item.color}"></i>
                  <span class="legend-title">${esc(item.title)}</span>
                  <span class="legend-value">${compact(item.amount)}</span>
                  <span class="legend-share">${faNum(Math.round(item.share))}٪</span>
                </div>
              `).join('')}
            </div>
          </div>
        ` : emptyState({
          iconName: 'receipt',
          title: 'هزینه‌ای ثبت نشده',
          desc: 'برای این ماه هنوز هزینه‌ای ثبت نشده است.',
          action: `<button class="btn btn-primary btn-sm" type="button" data-quick="expense">${icon('plus', 15)} ثبت هزینه</button>`,
        })}
      </section>
    </div>

    <div class="grid grid-2-1">
      <section class="card">
        <div class="card-head">
          <div>
            <h3>دسترسی سریع</h3>
            <p class="card-sub">عملیات پرکاربرد روزانه</p>
          </div>
        </div>
        <div class="quick-grid">
          <button class="quick-tile" type="button" data-quick="pay">
            <span class="qt-icon">${icon('card', 18)}</span>
            <div class="qt-text"><strong>ثبت پرداخت</strong><span class="qt-sub">دریافت شارژ از واحدها</span></div>
          </button>
          <button class="quick-tile violet" type="button" data-quick="charges">
            <span class="qt-icon">${icon('file', 18)}</span>
            <div class="qt-text"><strong>صدور شارژ</strong><span class="qt-sub">فاکتور ماهانه واحدها</span></div>
          </button>
          <button class="quick-tile amber" type="button" data-quick="expense">
            <span class="qt-icon">${icon('receipt', 18)}</span>
            <div class="qt-text"><strong>ثبت هزینه</strong><span class="qt-sub">هزینه‌های ساختمان</span></div>
          </button>
          <a class="quick-tile rose" href="#/reports">
            <span class="qt-icon">${icon('chart', 18)}</span>
            <div class="qt-text"><strong>گزارش مالی</strong><span class="qt-sub">تحلیل درآمد و هزینه</span></div>
          </a>
        </div>
      </section>

      <section class="card">
        <div class="card-head">
          <div>
            <h3>آخرین فعالیت‌ها</h3>
            <p class="card-sub">رویدادهای اخیر ساختمان</p>
          </div>
        </div>
        ${(db.activity || []).length ? `<div class="activity-list">
          ${(db.activity || []).slice(0, 5).map((item) => `
            <div class="activity-item">
              <span class="activity-icon ${esc(item.type)}">${icon(ACTIVITY_ICONS[item.type] || 'clock', 16)}</span>
              <div class="activity-body">
                <strong>${esc(item.title)}</strong>
                ${item.note ? `<p>${esc(item.note)}</p>` : ''}
              </div>
              <span class="activity-time">${timeAgo(item.at)}</span>
            </div>
          `).join('')}
        </div>` : emptyState({ iconName: 'clock', title: 'فعالیتی ثبت نشده', desc: 'با ثبت اولین پرداخت یا هزینه، رویدادها اینجا نمایش داده می‌شوند.' })}
      </section>
    </div>
  `;

  root.querySelectorAll('[data-pay]').forEach((button) => {
    button.addEventListener('click', (event) => {
      event.stopPropagation();
      openPaymentForm({ unitId: button.dataset.pay });
    });
  });

  root.querySelectorAll('[data-unit]').forEach((row) => {
    row.addEventListener('click', () => {
      window.location.hash = `#/units/${row.dataset.unit}`;
    });
  });

  root.querySelectorAll('[data-quick]').forEach((button) => {
    button.addEventListener('click', () => {
      const action = button.dataset.quick;
      if (action === 'pay') openPaymentForm();
      else if (action === 'expense') openExpenseForm();
      else if (action === 'charges') {
        window.location.hash = '#/charges';
        setTimeout(() => openGenerateChargesForm(), 220);
      }
    });
  });

}
