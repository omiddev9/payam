import { store } from '../store.js';
import {
  balanceChip,
  emptyState,
  esc,
  faNum,
  invoiceBadge,
  methodLabel,
  money,
  openPrint,
  toFa,
  unitStatusBadge,
} from '../ui.js';
import { icon } from '../icons.js';
import { unitStatement } from '/shared/calc.js';
import { formatJalali, formatPeriod } from '/shared/jalaali.js';
import { openInvoiceDetails, openPaymentForm, openUnitForm } from '../forms.js';

export const title = 'پرونده واحد';
export const subtitle = 'صورت‌حساب، فاکتورها و پرداخت‌های واحد';

const tabsState = new Map();
const TABS = [
  { key: 'statement', label: 'صورت‌حساب' },
  { key: 'invoices', label: 'فاکتورها' },
  { key: 'payments', label: 'پرداخت‌ها' },
];

function statementHtml(statement, unit) {
  const { entries, ledger } = statement;
  if (!entries.length && !(unit.openingBalance > 0)) {
    return emptyState({
      iconName: 'file',
      title: 'هنوز تراکنشی برای این واحد ثبت نشده',
      desc: 'با صدور شارژ یا ثبت پرداخت، صورت‌حساب واحد ساخته می‌شود.',
    });
  }
  return `<div class="table-wrap">
    <table class="data statement-table" style="min-width:640px">
      <thead><tr><th>تاریخ</th><th>شرح</th><th>بدهکار</th><th>بستانکار</th><th>مانده</th></tr></thead>
      <tbody>
        ${entries.map((entry) => `
          <tr>
            <td>${formatJalali(entry.date, 'short')}</td>
            <td>
              <div class="entry-title">${esc(entry.title)}</div>
              ${entry.description ? `<div class="entry-desc">${esc(entry.description)}</div>` : ''}
            </td>
            <td class="num">${entry.debit ? `<span class="debit">${faNum(entry.debit)}</span>` : '—'}</td>
            <td class="num">${entry.credit ? `<span class="credit">${faNum(entry.credit)}</span>` : '—'}</td>
            <td class="num">${faNum(entry.balance)}</td>
          </tr>
        `).join('')}
        ${unit.openingBalance > 0 ? `<tr>
          <td>—</td>
          <td><div class="entry-title">مانده از دوره‌های قبل</div></td>
          <td class="num"><span class="debit">${faNum(unit.openingBalance)}</span></td>
          <td class="num">—</td>
          <td class="num">${faNum(unit.openingBalance)}</td>
        </tr>` : ''}
      </tbody>
    </table>
  </div>
  <div class="table-foot">
    <span>${faNum(entries.length)} تراکنش</span>
    <span>مانده نهایی: <strong>${money(ledger.balance, store.currency)}</strong></span>
  </div>`;
}

function invoicesHtml(ledger) {
  if (!ledger.rows.length) {
    return emptyState({ iconName: 'receipt', title: 'فاکتوری برای این واحد صادر نشده', desc: 'از صفحه شارژها می‌توانید برای دوره جاری فاکتور صادر کنید.' });
  }
  return `<div class="table-wrap">
    <table class="data">
      <thead><tr><th>دوره</th><th>شماره</th><th>مبلغ</th><th>پرداخت‌شده</th><th>مانده</th><th>وضعیت</th><th>مهلت</th><th></th></tr></thead>
      <tbody>
        ${ledger.rows.map((row) => `
          <tr class="clickable" data-invoice="${row.id}">
            <td>${formatPeriod(row.period)}</td>
            <td class="num">${toFa(row.number)}</td>
            <td class="num">${money(row.total, store.currency)}</td>
            <td class="num tone-credit">${faNum(row.paid)}</td>
            <td class="num ${row.remaining > 0 ? 'tone-debt' : ''}">${faNum(row.remaining)}</td>
            <td>${invoiceBadge(row.status)}</td>
            <td class="nowrap">${formatJalali(row.dueDate, 'short')}</td>
            <td>
              <div class="row-actions">
                <button class="icon-btn sm" type="button" data-print="${row.id}" title="چاپ فاکتور" aria-label="چاپ فاکتور">${icon('print', 15)}</button>
                ${row.remaining > 0 ? `<button class="icon-btn sm" type="button" data-pay="${row.id}" title="ثبت پرداخت" aria-label="ثبت پرداخت">${icon('card', 15)}</button>` : ''}
              </div>
            </td>
          </tr>
        `).join('')}
      </tbody>
    </table>
  </div>`;
}

function paymentsHtml(ledger) {
  if (!ledger.payments.length) {
    return emptyState({ iconName: 'card', title: 'پرداختی برای این واحد ثبت نشده', desc: 'پس از ثبت پرداخت، رسید و سابقه آن در این بخش نمایش داده می‌شود.' });
  }
  return `<div class="table-wrap">
    <table class="data">
      <thead><tr><th>رسید</th><th>تاریخ</th><th>مبلغ</th><th>روش</th><th>حساب</th><th>توضیحات</th><th></th></tr></thead>
      <tbody>
        ${ledger.payments.map((payment) => `
          <tr>
            <td class="num">${toFa(payment.receiptNo)}</td>
            <td class="nowrap">${formatJalali(payment.date, 'short')}</td>
            <td class="num">${money(payment.amount, store.currency)}</td>
            <td>${esc(methodLabel(payment.method))}</td>
            <td>${esc(store.account(payment.accountId)?.name || '—')}</td>
            <td class="muted">${esc(payment.note || '—')}</td>
            <td><div class="row-actions"><button class="icon-btn sm" type="button" data-receipt="${payment.id}" title="چاپ رسید" aria-label="چاپ رسید">${icon('print', 15)}</button></div></td>
          </tr>
        `).join('')}
      </tbody>
    </table>
  </div>`;
}

export function render(root, params) {
  const unit = store.unit(params.id);
  if (!unit) {
    root.innerHTML = emptyState({
      iconName: 'building',
      title: 'واحد پیدا نشد',
      desc: 'این واحد حذف شده یا آدرس آن درست نیست.',
      action: '<a class="btn btn-primary btn-sm" href="#/units">بازگشت به واحدها</a>',
    });
    return;
  }

  const statement = unitStatement(unit, store.data.invoices, store.data.payments);
  const ledger = statement.ledger;
  const tab = tabsState.get(unit.id) || 'statement';
  const balanceTone = ledger.balance > 0 ? 'tone-debt' : ledger.balance < 0 ? 'tone-credit' : '';
  const balanceLabel = ledger.balance > 0 ? 'بدهکار' : ledger.balance < 0 ? 'بستانکار' : 'تسویه';

  root.innerHTML = `
    <a class="back-link" href="#/units">${icon('chevron-right', 14)} بازگشت به فهرست واحدها</a>

    <section class="card mb-18">
      <div class="unit-hero">
        <div class="unit-hero-main">
          <div class="unit-hero-avatar">${esc(toFa(unit.number))}</div>
          <div>
            <h2>واحد ${esc(toFa(unit.number))} ${unitStatusBadge(unit.status)}</h2>
            <div class="unit-hero-meta">
              <span>${icon('map-pin', 13)} طبقه ${faNum(unit.floor)}</span>
              <span>${icon('home', 13)} ${faNum(unit.area)} مترمربع</span>
              <span>${icon('users', 13)} ${faNum(unit.residents)} ساکن</span>
              <span>${icon('phone', 13)} ${esc(unit.ownerPhone || '—')}</span>
            </div>
            <div class="unit-hero-meta">
              <span>مالک: <strong>${esc(unit.ownerName || '—')}</strong></span>
              ${unit.tenantName ? `<span>ساکن: <strong>${esc(unit.tenantName)}</strong></span>` : ''}
            </div>
          </div>
        </div>
        <div class="unit-hero-actions">
          <button class="btn btn-ghost" type="button" data-edit>${icon('edit', 16)} ویرایش واحد</button>
          <button class="btn btn-primary" type="button" data-pay>${icon('card', 16)} ثبت پرداخت</button>
        </div>
      </div>

      <div class="mini-stats">
        <div class="mini-stat"><span>مجموع شارژها</span><strong>${money(ledger.totalInvoiced, store.currency)}</strong></div>
        <div class="mini-stat"><span>مجموع پرداخت‌ها</span><strong class="tone-credit">${money(ledger.totalPaid, store.currency)}</strong></div>
        <div class="mini-stat"><span>مانده حساب</span><strong class="${balanceTone}">${money(Math.abs(ledger.balance), store.currency)}</strong></div>
        <div class="mini-stat"><span>بدهی معوق</span><strong class="${ledger.overdueAmount > 0 ? 'tone-debt' : ''}">${money(ledger.overdueAmount, store.currency)}</strong></div>
      </div>
    </section>

    <div class="grid grid-2-1">
      <section class="card">
        <div class="tabs" data-tabs>
          ${TABS.map((item) => `<button class="tab ${item.key === tab ? 'active' : ''}" type="button" data-tab="${item.key}">${item.label}</button>`).join('')}
        </div>
        <div id="unit-tab-content"></div>
      </section>

      <div class="settings-stack">
        <section class="card">
          <div class="card-head"><div><h3>وضعیت حساب</h3><p class="card-sub">مانده فعلی این واحد</p></div></div>
          <div class="account-balance ${balanceTone}">${faNum(Math.abs(ledger.balance))} <small>${esc(store.currency)} ${balanceLabel}</small></div>
          <div class="collection-stats" style="margin-top:12px">
            <div class="collection-row"><span>شارژ ماهانه</span><strong>${money(unit.monthlyCharge, store.currency)}</strong></div>
            <div class="collection-row"><span>شارژ پرداخت‌نشده</span><strong>${faNum(ledger.unpaidCount)} فاکتور</strong></div>
            <div class="collection-row"><span>مانده اولیه</span><strong>${money(unit.openingBalance || 0, store.currency)}</strong></div>
            <div class="collection-row"><span>بستانکاری</span><strong class="tone-credit">${money(ledger.credit, store.currency)}</strong></div>
          </div>
          <div style="margin-top:12px">${balanceChip(ledger.balance, store.currency)}</div>
        </section>

        <section class="card">
          <div class="card-head"><div><h3>مشخصات و تماس</h3><p class="card-sub">اطلاعات ثبت‌شده واحد</p></div></div>
          <div class="info-list">
            <div class="info-row"><span class="info-label">${icon('users', 14)} مالک</span><span class="info-value">${esc(unit.ownerName || '—')}</span></div>
            <div class="info-row"><span class="info-label">${icon('phone', 14)} موبایل مالک</span><span class="info-value" dir="ltr">${esc(unit.ownerPhone || '—')}</span></div>
            <div class="info-row"><span class="info-label">${icon('home', 14)} ساکن</span><span class="info-value">${esc(unit.tenantName || '—')}</span></div>
            <div class="info-row"><span class="info-label">${icon('phone', 14)} موبایل ساکن</span><span class="info-value" dir="ltr">${esc(unit.tenantPhone || '—')}</span></div>
            <div class="info-row"><span class="info-label">${icon('building', 14)} طبقه / متراژ</span><span class="info-value">${faNum(unit.floor)} / ${faNum(unit.area)} متر</span></div>
            <div class="info-row"><span class="info-label">${icon('file', 14)} یادداشت</span><span class="info-value">${esc(unit.note || '—')}</span></div>
          </div>
        </section>
      </div>
    </div>
  `;

  const content = root.querySelector('#unit-tab-content');

  const paintTab = () => {
    const active = tabsState.get(unit.id) || 'statement';
    root.querySelectorAll('[data-tab]').forEach((button) => {
      button.classList.toggle('active', button.dataset.tab === active);
    });
    if (active === 'invoices') content.innerHTML = invoicesHtml(ledger);
    else if (active === 'payments') content.innerHTML = paymentsHtml(ledger);
    else content.innerHTML = statementHtml(statement, unit);

    content.querySelectorAll('[data-invoice]').forEach((row) => {
      row.addEventListener('click', (event) => {
        if (event.target.closest('button')) return;
        openInvoiceDetails(row.dataset.invoice);
      });
    });
    content.querySelectorAll('[data-print]').forEach((button) => {
      button.addEventListener('click', (event) => {
        event.stopPropagation();
        openPrint(`/print/invoice/${button.dataset.print}`);
      });
    });
    content.querySelectorAll('[data-pay]').forEach((button) => {
      button.addEventListener('click', (event) => {
        event.stopPropagation();
        const invoiceId = button.dataset.pay || null;
        const row = invoiceId ? ledger.timelineRows.find((item) => item.id === invoiceId) : null;
        openPaymentForm({ unitId: unit.id, invoiceId: invoiceId || '', amount: row?.remaining ?? null });
      });
    });
    content.querySelectorAll('[data-receipt]').forEach((button) => {
      button.addEventListener('click', () => openPrint(`/print/receipt/${button.dataset.receipt}`));
    });
  };

  root.querySelectorAll('[data-tab]').forEach((button) => {
    button.addEventListener('click', () => {
      tabsState.set(unit.id, button.dataset.tab);
      paintTab();
    });
  });

  root.querySelector('[data-edit]').addEventListener('click', () => openUnitForm(unit));
  root.querySelector('[data-pay]').addEventListener('click', () => openPaymentForm({ unitId: unit.id }));

  paintTab();
}
