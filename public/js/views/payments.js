import { api } from '../api.js';
import { store, refreshData } from '../store.js';
import {
  confirmDialog,
  emptyState,
  esc,
  faNum,
  methodLabel,
  money,
  openPrint,
  pagination,
  bindPagination,
  toFa,
  toast,
} from '../ui.js';
import { icon } from '../icons.js';
import { currentPeriod, formatJalali, formatPeriod, periodOfISO, shiftPeriod } from '/shared/jalaali.js';
import { PAYMENT_METHODS } from '/shared/constants.js';
import { toEnDigits } from '/shared/format.js';
import { openPaymentEditForm, openPaymentForm } from '../forms.js';

export const title = 'پرداخت‌ها';
export const subtitle = 'ثبت دریافت شارژ، صدور رسید و پیگیری وصولی‌ها';

const state = { search: '', period: 'all', method: 'all', page: 1 };
const PAGE_SIZE = 15;

function periodOptions() {
  const values = new Set(store.data.payments.map((payment) => periodOfISO(payment.date)));
  for (let i = 0; i < 12; i += 1) values.add(shiftPeriod(currentPeriod(), -i));
  return [...values].sort().reverse();
}

export function render(root) {
  const currency = store.currency;
  const methods = Object.entries(PAYMENT_METHODS);
  const options = periodOptions();
  const query = toEnDigits(state.search).trim().toLowerCase();

  const filtered = store.data.payments
    .filter((payment) => state.period === 'all' || periodOfISO(payment.date) === state.period)
    .filter((payment) => state.method === 'all' || payment.method === state.method)
    .filter((payment) => {
      if (!query) return true;
      const unit = store.unit(payment.unitId);
      return [payment.receiptNo, payment.note, unit?.number, unit?.ownerName, unit?.tenantName]
        .filter(Boolean)
        .some((value) => toEnDigits(String(value)).toLowerCase().includes(query));
    })
    .sort((a, b) => String(b.date).localeCompare(String(a.date)) || String(b.createdAt || '').localeCompare(String(a.createdAt || '')));

  const total = filtered.reduce((sum, payment) => sum + payment.amount, 0);
  const average = filtered.length ? Math.round(total / filtered.length) : 0;
  const unitCount = new Set(filtered.map((payment) => payment.unitId)).size;
  const pager = pagination({ total: filtered.length, page: state.page, pageSize: PAGE_SIZE, label: 'پرداخت' });
  state.page = pager.page;
  const pageItems = filtered.slice((pager.page - 1) * PAGE_SIZE, pager.page * PAGE_SIZE);

  root.innerHTML = `
    <div class="view-actions">
      <div class="actions-left">
        <div class="search-box">
          ${icon('search', 17)}
          <input type="search" data-search placeholder="جستجوی رسید، واحد یا مالک…" value="${esc(state.search)}">
        </div>
      </div>
      <div class="actions-right">
        <a class="btn btn-ghost btn-sm" href="/api/export/csv?type=payments${state.period !== 'all' ? `&period=${state.period}` : ''}" download>${icon('download', 15)} خروجی CSV</a>
        <button class="btn btn-primary" type="button" data-add>${icon('plus', 16)} ثبت پرداخت</button>
      </div>
    </div>

    <div class="stat-grid cols-3">
      <section class="card stat-card">
        <div class="stat-top"><span class="stat-label">جمع پرداخت‌های نمایش‌داده‌شده</span><span class="stat-icon">${icon('card', 19)}</span></div>
        <div class="stat-value">${money(total, currency)}</div>
        <div class="stat-foot"><span>${faNum(filtered.length)} پرداخت ${state.period !== 'all' ? `در ${formatPeriod(state.period)}` : 'در کل'}</span></div>
      </section>
      <section class="card stat-card">
        <div class="stat-top"><span class="stat-label">میانگین هر پرداخت</span><span class="stat-icon violet">${icon('chart', 19)}</span></div>
        <div class="stat-value">${money(average, currency)}</div>
        <div class="stat-foot"><span>از ${faNum(unitCount)} واحد مختلف</span></div>
      </section>
      <section class="card stat-card">
        <div class="stat-top"><span class="stat-label">آخرین پرداخت ثبت‌شده</span><span class="stat-icon">${icon('clock', 19)}</span></div>
        <div class="stat-value" style="font-size:17px">${filtered.length ? formatJalali(filtered[0].date) : '—'}</div>
        <div class="stat-foot"><span>${filtered.length ? `رسید ${faNum(filtered[0].receiptNo)} — ${esc(store.unit(filtered[0].unitId)?.ownerName || '')}` : 'هنوز پرداختی ثبت نشده'}</span></div>
      </section>
    </div>

    <div class="toolbar">
      <select class="select-sm" data-period>
        <option value="all" ${state.period === 'all' ? 'selected' : ''}>همه دوره‌ها</option>
        ${options.map((period) => `<option value="${period}" ${period === state.period ? 'selected' : ''}>${formatPeriod(period)}</option>`).join('')}
      </select>
      <select class="select-sm" data-method>
        <option value="all" ${state.method === 'all' ? 'selected' : ''}>همه روش‌های پرداخت</option>
        ${methods.map(([value, label]) => `<option value="${value}" ${value === state.method ? 'selected' : ''}>${label}</option>`).join('')}
      </select>
      <div class="spacer"></div>
      <span class="soft-chip">${icon('check-circle', 13)} ${faNum(filtered.length)} ردیف</span>
    </div>

    <section class="card">
      <div class="table-wrap desktop-table">
        <table class="data">
          <thead>
            <tr><th>رسید</th><th>تاریخ</th><th>واحد</th><th>بابت</th><th>مبلغ</th><th>روش</th><th>حساب</th><th>توضیحات</th><th></th></tr>
          </thead>
          <tbody id="payments-body"></tbody>
        </table>
      </div>
      <div class="mobile-cards" id="payments-cards"></div>
      ${pager.html}
    </section>
  `;

  const tbody = root.querySelector('#payments-body');
  const cards = root.querySelector('#payments-cards');
  const emptyMarkup = () => emptyState({
    iconName: 'card',
    title: store.data.payments.length ? 'نتیجه‌ای پیدا نشد' : 'هنوز پرداختی ثبت نشده',
    desc: store.data.payments.length ? 'فیلترها یا عبارت جستجو را تغییر دهید.' : 'اولین پرداخت واحد را ثبت کنید تا رسید صادر شود.',
    action: store.data.payments.length ? '' : `<button class="btn btn-primary btn-sm" type="button" data-add-inline>${icon('plus', 15)} ثبت پرداخت</button>`,
  });
  const cardHtml = (payment) => {
    const unit = store.unit(payment.unitId);
    const invoice = payment.invoiceId ? store.invoice(payment.invoiceId) : null;
    return `<div class="record-card">
      <div class="record-card-top">
        <div>
          <div class="uc-title">${esc(unit?.ownerName || '—')}</div>
          <div class="uc-sub">واحد ${esc(toFa(unit?.number || '—'))} • رسید ${esc(toFa(payment.receiptNo))}</div>
        </div>
        <div class="record-amount">${money(payment.amount, currency)}</div>
      </div>
      <div class="record-card-meta">
        <span class="soft-chip">${formatJalali(payment.date, 'short')}</span>
        <span class="soft-chip">${esc(methodLabel(payment.method))}</span>
        <span class="soft-chip">${esc(store.account(payment.accountId)?.name || '—')}</span>
        ${invoice ? `<span class="soft-chip">${formatPeriod(invoice.period)}</span>` : '<span class="soft-chip">تخصیص خودکار</span>'}
      </div>
      ${payment.note ? `<div class="record-card-note">${esc(payment.note)}</div>` : ''}
      <div class="record-card-actions">
        <button class="btn btn-ghost btn-sm" type="button" data-receipt="${payment.id}">${icon('print', 14)} رسید</button>
        <button class="btn btn-ghost btn-sm" type="button" data-edit="${payment.id}">${icon('edit', 14)} ویرایش</button>
        <button class="btn btn-ghost btn-sm tone-debt" type="button" data-delete="${payment.id}">${icon('trash', 14)} حذف</button>
      </div>
    </div>`;
  };

  const paint = () => {
    if (!filtered.length) {
      const empty = emptyMarkup();
      tbody.innerHTML = `<tr><td colspan="9">${empty}</td></tr>`;
      cards.innerHTML = empty;
      tbody.querySelector('[data-add-inline]')?.addEventListener('click', () => openPaymentForm());
      cards.querySelector('[data-add-inline]')?.addEventListener('click', () => openPaymentForm());
      return;
    }

    tbody.innerHTML = pageItems.map((payment) => {
      const unit = store.unit(payment.unitId);
      const invoice = payment.invoiceId ? store.invoice(payment.invoiceId) : null;
      return `<tr>
        <td class="num">${toFa(payment.receiptNo)}</td>
        <td class="nowrap">${formatJalali(payment.date, 'short')}</td>
        <td>
          <div class="unit-cell">
            <span class="unit-avatar">${esc(toFa(unit?.number || '?'))}</span>
            <div><div class="uc-title">${esc(unit?.ownerName || '—')}</div><div class="uc-sub">واحد ${esc(toFa(unit?.number || '—'))}</div></div>
          </div>
        </td>
        <td>${invoice ? formatPeriod(invoice.period) : '<span class="muted">تخصیص خودکار</span>'}</td>
        <td class="num">${money(payment.amount, currency)}</td>
        <td><span class="soft-chip">${esc(methodLabel(payment.method))}</span></td>
        <td>${esc(store.account(payment.accountId)?.name || '—')}</td>
        <td class="muted">${esc(payment.note || '—')}</td>
        <td>
          <div class="row-actions">
            <button class="icon-btn sm" type="button" data-receipt="${payment.id}" title="چاپ رسید" aria-label="چاپ رسید">${icon('print', 15)}</button>
            <button class="icon-btn sm" type="button" data-edit="${payment.id}" title="ویرایش" aria-label="ویرایش">${icon('edit', 15)}</button>
            <button class="icon-btn sm danger" type="button" data-delete="${payment.id}" title="حذف" aria-label="حذف">${icon('trash', 15)}</button>
          </div>
        </td>
      </tr>`;
    }).join('');
    cards.innerHTML = pageItems.map(cardHtml).join('');

    const bindActions = (scope) => {
    scope.querySelectorAll('[data-receipt]').forEach((button) => {
      button.addEventListener('click', () => openPrint(`/print/receipt/${button.dataset.receipt}`));
    });
    scope.querySelectorAll('[data-edit]').forEach((button) => {
      button.addEventListener('click', () => {
        const payment = store.payment(button.dataset.edit);
        if (payment) openPaymentEditForm(payment);
      });
    });
    scope.querySelectorAll('[data-delete]').forEach((button) => {
      button.addEventListener('click', async () => {
        const payment = store.payment(button.dataset.delete);
        if (!payment) return;
        const confirmed = await confirmDialog({
          title: 'حذف پرداخت',
          message: `پرداخت با رسید ${toFa(payment.receiptNo)} به مبلغ ${money(payment.amount, currency)} حذف شود؟ موجودی صندوق و مانده واحد تغییر می‌کند.`,
          confirmLabel: 'حذف پرداخت',
        });
        if (!confirmed) return;
        try {
          await api.del(`/api/payments/${payment.id}`);
          toast('پرداخت حذف شد', 'success');
          await refreshData();
        } catch (error) {
          toast(error.message, 'error');
        }
      });
    });
    };
    bindActions(tbody);
    bindActions(cards);
  };

  root.querySelector('[data-add]').addEventListener('click', () => openPaymentForm());
  root.querySelector('[data-search]').addEventListener('input', (event) => {
    state.search = event.target.value;
    state.page = 1;
    render(root);
    const next = root.querySelector('[data-search]');
    if (next) {
      next.focus();
      next.setSelectionRange(state.search.length, state.search.length);
    }
  });
  root.querySelector('[data-period]').addEventListener('change', (event) => {
    state.period = event.target.value;
    state.page = 1;
    render(root);
  });
  root.querySelector('[data-method]').addEventListener('change', (event) => {
    state.method = event.target.value;
    state.page = 1;
    render(root);
  });

  paint();
  bindPagination(root, (page) => {
    state.page = page;
    render(root);
  });
}
