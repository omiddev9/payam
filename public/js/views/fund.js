import { api } from '../api.js';
import { store, refreshData } from '../store.js';
import {
  confirmDialog,
  emptyState,
  esc,
  faNum,
  money,
  pagination,
  bindPagination,
  toFa,
  toast,
} from '../ui.js';
import { icon } from '../icons.js';
import { currentPeriod, formatJalali, periodOfISO, shiftPeriod, formatPeriod } from '/shared/jalaali.js';
import { openTransferForm } from '../forms.js';

export const title = 'صندوق و حساب‌ها';
export const subtitle = 'گردش نقدی، موجودی حساب‌ها و انتقال وجه';

const state = { account: 'all', period: 'all', page: 1 };
const PAGE_SIZE = 20;

function periodOptions() {
  const values = new Set();
  for (const payment of store.data.payments) values.add(periodOfISO(payment.date));
  for (const expense of store.data.expenses) values.add(periodOfISO(expense.date));
  for (const transfer of store.data.transfers) values.add(periodOfISO(transfer.date));
  for (let i = 0; i < 12; i += 1) values.add(shiftPeriod(currentPeriod(), -i));
  return [...values].sort().reverse();
}

function buildEntries() {
  const entries = [];
  for (const payment of store.data.payments) {
    const unit = store.unit(payment.unitId);
    entries.push({
      key: `pay-${payment.id}`,
      date: payment.date,
      createdAt: payment.createdAt,
      title: `دریافت شارژ از واحد ${toFa(unit?.number || '—')}`,
      sub: unit?.ownerName || '',
      type: 'payment',
      accountId: payment.accountId,
      amount: payment.amount,
      ref: payment.id,
    });
  }
  for (const expense of store.data.expenses) {
    entries.push({
      key: `exp-${expense.id}`,
      date: expense.date,
      createdAt: expense.createdAt,
      title: expense.title,
      sub: expense.payee || store.category(expense.categoryId)?.title || '',
      type: 'expense',
      accountId: expense.accountId,
      amount: -expense.amount,
      ref: expense.id,
    });
  }
  for (const transfer of store.data.transfers) {
    const from = store.account(transfer.fromId);
    const to = store.account(transfer.toId);
    entries.push({
      key: `trf-out-${transfer.id}`,
      date: transfer.date,
      createdAt: transfer.createdAt,
      title: `انتقال به ${to?.name || '—'}`,
      sub: transfer.note || 'انتقال بین حساب‌ها',
      type: 'transfer',
      accountId: transfer.fromId,
      amount: -transfer.amount,
      ref: transfer.id,
    });
    entries.push({
      key: `trf-in-${transfer.id}`,
      date: transfer.date,
      createdAt: transfer.createdAt,
      title: `انتقال از ${from?.name || '—'}`,
      sub: transfer.note || 'انتقال بین حساب‌ها',
      type: 'transfer',
      accountId: transfer.toId,
      amount: transfer.amount,
      ref: transfer.id,
    });
  }
  return entries.sort((a, b) => String(b.date).localeCompare(String(a.date)) || String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
}

export function render(root) {
  const currency = store.currency;
  const accounts = [...store.totals.accounts.values()];
  const totalBalance = accounts.reduce((sum, account) => sum + account.balance, 0);
  const options = periodOptions();

  const allEntries = buildEntries();
  const accountFiltered = allEntries
    .filter((entry) => state.account === 'all' || entry.accountId === state.account)
    .filter((entry) => state.period === 'all' || periodOfISO(entry.date) === state.period);
  const inflow = accountFiltered.filter((entry) => entry.amount > 0).reduce((sum, entry) => sum + entry.amount, 0);
  const outflow = accountFiltered.filter((entry) => entry.amount < 0).reduce((sum, entry) => sum + Math.abs(entry.amount), 0);
  const pager = pagination({ total: accountFiltered.length, page: state.page, pageSize: PAGE_SIZE, label: 'تراکنش' });
  state.page = pager.page;
  const pageItems = accountFiltered.slice((pager.page - 1) * PAGE_SIZE, pager.page * PAGE_SIZE);
  const accountIn = (id) => allEntries.filter((entry) => entry.accountId === id && entry.amount > 0).reduce((sum, entry) => sum + entry.amount, 0);
  const accountOut = (id) => allEntries.filter((entry) => entry.accountId === id && entry.amount < 0).reduce((sum, entry) => sum + Math.abs(entry.amount), 0);

  root.innerHTML = `
    <div class="view-actions">
      <div class="actions-left">
        <span class="soft-chip">${icon('vault', 13)} موجودی کل: ${money(totalBalance, currency)}</span>
        <span class="soft-chip">${icon('check-circle', 13)} ${faNum(accounts.length)} حساب</span>
      </div>
      <div class="actions-right">
        <button class="btn btn-primary" type="button" data-transfer>${icon('refresh', 16)} انتقال بین حساب‌ها</button>
      </div>
    </div>

    <div class="accounts-grid">
      ${accounts.map((account) => `
        <section class="account-card">
          <div class="account-head">
            <span class="stat-icon ${account.type === 'bank' ? 'violet' : ''}">${icon(account.type === 'bank' ? 'bank' : 'vault', 18)}</span>
            <div>
              <h3>${esc(account.name)}</h3>
              <span>${account.type === 'bank' ? 'حساب بانکی' : 'صندوق نقدی'}</span>
            </div>
          </div>
          <div class="account-balance">${faNum(account.balance)} <small>${esc(currency)}</small></div>
          <div class="account-flows">
            <span>ورودی: <b class="flow-in">${faNum(accountIn(account.id))}</b></span>
            <span>خروجی: <b class="flow-out">${faNum(accountOut(account.id))}</b></span>
          </div>
          <div class="account-flows"><span>موجودی اولیه: ${faNum(account.openingBalance)} ${esc(currency)}</span></div>
        </section>
      `).join('')}
    </div>

    <div class="toolbar">
      <select class="select-sm" data-period>
        <option value="all" ${state.period === 'all' ? 'selected' : ''}>همه دوره‌ها</option>
        ${options.map((period) => `<option value="${period}" ${period === state.period ? 'selected' : ''}>${formatPeriod(period)}</option>`).join('')}
      </select>
      <select class="select-sm" data-account>
        <option value="all" ${state.account === 'all' ? 'selected' : ''}>همه حساب‌ها</option>
        ${accounts.map((account) => `<option value="${account.id}" ${account.id === state.account ? 'selected' : ''}>${esc(account.name)}</option>`).join('')}
      </select>
      <div class="spacer"></div>
      <span class="soft-chip">ورودی: <b class="flow-in">${faNum(inflow)}</b></span>
      <span class="soft-chip">خروجی: <b class="flow-out">${faNum(outflow)}</b></span>
      <span class="soft-chip">خالص: <b class="${inflow - outflow >= 0 ? 'flow-in' : 'flow-out'}">${faNum(inflow - outflow)}</b></span>
    </div>

    <section class="card">
      <div class="table-wrap desktop-table">
        <table class="data">
          <thead><tr><th>تاریخ</th><th>شرح</th><th>نوع</th><th>حساب</th><th>مبلغ</th><th></th></tr></thead>
          <tbody id="fund-body"></tbody>
        </table>
      </div>
      <div class="mobile-cards" id="fund-cards"></div>
      ${pager.html}
    </section>
  `;

  const tbody = root.querySelector('#fund-body');
  const cards = root.querySelector('#fund-cards');
  const emptyMarkup = () => emptyState({
    iconName: 'vault',
    title: 'تراکنشی در این بازه وجود ندارد',
    desc: 'با ثبت پرداخت، هزینه یا انتقال بین حساب‌ها، گردش صندوق اینجا نمایش داده می‌شود.',
    action: `<button class="btn btn-primary btn-sm" type="button" data-add-inline>${icon('plus', 15)} ثبت پرداخت</button>`,
  });
  const goPayments = () => { window.location.hash = '#/payments'; };
  if (!accountFiltered.length) {
    const empty = emptyMarkup();
    tbody.innerHTML = `<tr><td colspan="6">${empty}</td></tr>`;
    cards.innerHTML = empty;
    tbody.querySelector('[data-add-inline]')?.addEventListener('click', goPayments);
    cards.querySelector('[data-add-inline]')?.addEventListener('click', goPayments);
  } else {
    const typeMeta = {
      payment: { label: 'واریز شارژ', cls: 'badge-success' },
      expense: { label: 'هزینه', cls: 'badge-warning' },
      transfer: { label: 'انتقال', cls: 'badge-info' },
    };
    tbody.innerHTML = pageItems.map((entry) => {
      const meta = typeMeta[entry.type];
      return `<tr>
        <td class="nowrap">${formatJalali(entry.date, 'short')}</td>
        <td>
          <div class="uc-title">${esc(entry.title)}</div>
          ${entry.sub ? `<div class="uc-sub">${esc(entry.sub)}</div>` : ''}
        </td>
        <td><span class="badge ${meta.cls}"><i></i>${meta.label}</span></td>
        <td>${esc(store.account(entry.accountId)?.name || '—')}</td>
        <td class="num ${entry.amount > 0 ? 'tx-in' : 'tx-out'}">${entry.amount > 0 ? '+' : '−'}${faNum(Math.abs(entry.amount))}</td>
        <td>
          <div class="row-actions">
            ${entry.type === 'transfer' ? `<button class="icon-btn sm danger" type="button" data-delete-transfer="${entry.ref}" title="حذف انتقال" aria-label="حذف انتقال">${icon('trash', 15)}</button>` : ''}
          </div>
        </td>
      </tr>`;
    }).join('');
    cards.innerHTML = pageItems.map((entry) => {
      const meta = typeMeta[entry.type];
      return `<div class="record-card">
        <div class="record-card-top">
          <div>
            <div class="uc-title">${esc(entry.title)}</div>
            <div class="uc-sub">${formatJalali(entry.date, 'short')} • ${esc(store.account(entry.accountId)?.name || '—')}</div>
          </div>
          <div class="record-amount ${entry.amount > 0 ? 'tx-in' : 'tx-out'}">${entry.amount > 0 ? '+' : '−'}${faNum(Math.abs(entry.amount))} <span class="money-unit">${esc(currency)}</span></div>
        </div>
        <div class="record-card-meta">
          <span class="badge ${meta.cls}"><i></i>${meta.label}</span>
          ${entry.sub ? `<span class="soft-chip">${esc(entry.sub)}</span>` : ''}
        </div>
        ${entry.type === 'transfer' ? `<div class="record-card-actions"><button class="btn btn-ghost btn-sm tone-debt" type="button" data-delete-transfer="${entry.ref}">${icon('trash', 14)} حذف انتقال</button></div>` : ''}
      </div>`;
    }).join('');

    const bindDelete = (scope) => {
      scope.querySelectorAll('[data-delete-transfer]').forEach((button) => {
        button.addEventListener('click', async () => {
          const transfer = store.data.transfers.find((item) => item.id === button.dataset.deleteTransfer);
          if (!transfer) return;
          const confirmed = await confirmDialog({
            title: 'حذف انتقال',
            message: `انتقال به مبلغ ${money(transfer.amount, currency)} حذف شود؟ موجودی دو حساب تغییر می‌کند.`,
            confirmLabel: 'حذف انتقال',
          });
          if (!confirmed) return;
          try {
            await api.del(`/api/transfers/${transfer.id}`);
            toast('انتقال حذف شد', 'success');
            await refreshData();
          } catch (error) {
            toast(error.message, 'error');
          }
        });
      });
    };
    bindDelete(tbody);
    bindDelete(cards);
  }

  root.querySelector('[data-transfer]').addEventListener('click', () => openTransferForm());
  root.querySelector('[data-period]').addEventListener('change', (event) => {
    state.period = event.target.value;
    state.page = 1;
    render(root);
  });
  root.querySelector('[data-account]').addEventListener('change', (event) => {
    state.account = event.target.value;
    state.page = 1;
    render(root);
  });
  bindPagination(root, (page) => {
    state.page = page;
    render(root);
  });
}
