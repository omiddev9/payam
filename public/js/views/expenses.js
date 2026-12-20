import { api } from '../api.js';
import { store, refreshData } from '../store.js';
import {
  compact,
  confirmDialog,
  emptyState,
  esc,
  faNum,
  money,
  pagination,
  bindPagination,
  toast,
} from '../ui.js';
import { icon } from '../icons.js';
import { currentPeriod, formatJalali, formatPeriod, periodOfISO, shiftPeriod } from '/shared/jalaali.js';
import { openExpenseForm } from '../forms.js';

export const title = 'هزینه‌ها';
export const subtitle = 'ثبت و دسته‌بندی هزینه‌های جاری ساختمان';

const state = { search: '', period: 'all', category: 'all', page: 1 };
const PAGE_SIZE = 15;

function periodOptions() {
  const values = new Set(store.data.expenses.map((expense) => periodOfISO(expense.date)));
  for (let i = 0; i < 12; i += 1) values.add(shiftPeriod(currentPeriod(), -i));
  return [...values].sort().reverse();
}

export function render(root) {
  const currency = store.currency;
  const periodOpts = periodOptions();
  const query = state.search.trim().toLowerCase();

  const filtered = store.data.expenses
    .filter((expense) => state.period === 'all' || periodOfISO(expense.date) === state.period)
    .filter((expense) => state.category === 'all' || expense.categoryId === state.category)
    .filter((expense) => {
      if (!query) return true;
      return [expense.title, expense.payee, expense.note, store.category(expense.categoryId)?.title]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(query));
    })
    .sort((a, b) => String(b.date).localeCompare(String(a.date)) || String(b.createdAt || '').localeCompare(String(a.createdAt || '')));

  const total = filtered.reduce((sum, expense) => sum + expense.amount, 0);
  const pager = pagination({ total: filtered.length, page: state.page, pageSize: PAGE_SIZE, label: 'هزینه' });
  state.page = pager.page;
  const pageItems = filtered.slice((pager.page - 1) * PAGE_SIZE, pager.page * PAGE_SIZE);
  const top = (() => {
    const map = new Map();
    for (const expense of filtered) map.set(expense.categoryId, (map.get(expense.categoryId) || 0) + expense.amount);
    const entries = [...map.entries()].sort((a, b) => b[1] - a[1]);
    if (!entries.length) return null;
    return { category: store.category(entries[0][0]), amount: entries[0][1], share: total ? Math.round((entries[0][1] / total) * 100) : 0 };
  })();

  root.innerHTML = `
    <div class="view-actions">
      <div class="actions-left">
        <div class="search-box">
          ${icon('search', 17)}
          <input type="search" data-search placeholder="جستجوی عنوان، دریافت‌کننده…" value="${esc(state.search)}">
        </div>
      </div>
      <div class="actions-right">
        <a class="btn btn-ghost btn-sm" href="/api/export/csv?type=expenses${state.period !== 'all' ? `&period=${state.period}` : ''}" download>${icon('download', 15)} خروجی CSV</a>
        <button class="btn btn-primary" type="button" data-add>${icon('plus', 16)} ثبت هزینه</button>
      </div>
    </div>

    <div class="stat-grid cols-3">
      <section class="card stat-card tone-amber">
        <div class="stat-top"><span class="stat-label">جمع هزینه‌های نمایش‌داده‌شده</span><span class="stat-icon amber">${icon('receipt', 19)}</span></div>
        <div class="stat-value">${money(total, currency)}</div>
        <div class="stat-foot"><span>${faNum(filtered.length)} ردیف هزینه ${state.period !== 'all' ? `در ${formatPeriod(state.period)}` : 'در کل'}</span></div>
      </section>
      <section class="card stat-card">
        <div class="stat-top"><span class="stat-label">بیشترین دسته هزینه</span><span class="stat-icon violet">${icon('chart', 19)}</span></div>
        <div class="stat-value" style="font-size:16px">${top ? esc(top.category?.title || 'دسته‌بندی‌نشده') : '—'}</div>
        <div class="stat-foot">${top ? `<span class="badge badge-warning"><i></i>${faNum(top.share)}٪ از هزینه‌ها</span><span>${compact(top.amount)} ${esc(currency)}</span>` : '<span>هنوز هزینه‌ای ثبت نشده</span>'}</div>
      </section>
      <section class="card stat-card">
        <div class="stat-top"><span class="stat-label">میانگین هر هزینه</span><span class="stat-icon">${icon('wallet', 19)}</span></div>
        <div class="stat-value">${money(filtered.length ? Math.round(total / filtered.length) : 0, currency)}</div>
        <div class="stat-foot"><span>در ${faNum(new Set(filtered.map((expense) => expense.categoryId)).size)} دسته‌بندی</span></div>
      </section>
    </div>

    <div class="toolbar">
      <select class="select-sm" data-period>
        <option value="all" ${state.period === 'all' ? 'selected' : ''}>همه دوره‌ها</option>
        ${periodOpts.map((period) => `<option value="${period}" ${period === state.period ? 'selected' : ''}>${formatPeriod(period)}</option>`).join('')}
      </select>
      <select class="select-sm" data-category>
        <option value="all" ${state.category === 'all' ? 'selected' : ''}>همه دسته‌بندی‌ها</option>
        ${store.data.categories.map((category) => `<option value="${category.id}" ${category.id === state.category ? 'selected' : ''}>${esc(category.title)}</option>`).join('')}
      </select>
      <div class="spacer"></div>
      <span class="soft-chip">${icon('receipt', 13)} ${faNum(filtered.length)} ردیف</span>
    </div>

    <section class="card">
      <div class="table-wrap desktop-table">
        <table class="data">
          <thead>
            <tr><th>تاریخ</th><th>عنوان هزینه</th><th>دسته‌بندی</th><th>دریافت‌کننده</th><th>حساب</th><th>مبلغ</th><th></th></tr>
          </thead>
          <tbody id="expenses-body"></tbody>
        </table>
      </div>
      <div class="mobile-cards" id="expenses-cards"></div>
      ${pager.html}
    </section>
  `;

  const tbody = root.querySelector('#expenses-body');
  const cards = root.querySelector('#expenses-cards');
  const emptyMarkup = () => emptyState({
    iconName: 'receipt',
    title: store.data.expenses.length ? 'نتیجه‌ای پیدا نشد' : 'هنوز هزینه‌ای ثبت نشده',
    desc: store.data.expenses.length ? 'فیلترها یا عبارت جستجو را تغییر دهید.' : 'هزینه‌های ساختمان را ثبت کنید تا گزارش‌های مالی دقیق باشند.',
    action: store.data.expenses.length ? '' : `<button class="btn btn-primary btn-sm" type="button" data-add-inline>${icon('plus', 15)} ثبت اولین هزینه</button>`,
  });
  const cardHtml = (expense) => {
    const category = store.category(expense.categoryId);
    return `<div class="record-card">
      <div class="record-card-top">
        <div>
          <div class="uc-title">${esc(expense.title)}</div>
          <div class="uc-sub">${formatJalali(expense.date, 'short')} • ${esc(category?.title || 'دسته‌بندی‌نشده')}</div>
        </div>
        <div class="record-amount">${money(expense.amount, currency)}</div>
      </div>
      <div class="record-card-meta">
        <span class="soft-chip"><i class="cat-dot" style="background:${esc(category?.color || '#94a3b8')}"></i>${esc(category?.title || 'دسته‌بندی‌نشده')}</span>
        ${expense.payee ? `<span class="soft-chip">${esc(expense.payee)}</span>` : ''}
        <span class="soft-chip">${esc(store.account(expense.accountId)?.name || '—')}</span>
      </div>
      ${expense.note ? `<div class="record-card-note">${esc(expense.note)}</div>` : ''}
      <div class="record-card-actions">
        <button class="btn btn-ghost btn-sm" type="button" data-edit="${expense.id}">${icon('edit', 14)} ویرایش</button>
        <button class="btn btn-ghost btn-sm tone-debt" type="button" data-delete="${expense.id}">${icon('trash', 14)} حذف</button>
      </div>
    </div>`;
  };

  const paint = () => {
    if (!filtered.length) {
      const empty = emptyMarkup();
      tbody.innerHTML = `<tr><td colspan="7">${empty}</td></tr>`;
      cards.innerHTML = empty;
      tbody.querySelector('[data-add-inline]')?.addEventListener('click', () => openExpenseForm());
      cards.querySelector('[data-add-inline]')?.addEventListener('click', () => openExpenseForm());
      return;
    }

    tbody.innerHTML = pageItems.map((expense) => {
      const category = store.category(expense.categoryId);
      return `<tr>
        <td class="nowrap">${formatJalali(expense.date, 'short')}</td>
        <td>
          <div class="uc-title">${esc(expense.title)}</div>
          ${expense.note ? `<div class="uc-sub">${esc(expense.note)}</div>` : ''}
        </td>
        <td>
          <span class="cat-cell"><i class="cat-dot" style="background:${esc(category?.color || '#94a3b8')}"></i>${esc(category?.title || 'دسته‌بندی‌نشده')}</span>
        </td>
        <td>${esc(expense.payee || '—')}</td>
        <td>${esc(store.account(expense.accountId)?.name || '—')}</td>
        <td class="num">${money(expense.amount, currency)}</td>
        <td>
          <div class="row-actions">
            <button class="icon-btn sm" type="button" data-edit="${expense.id}" title="ویرایش" aria-label="ویرایش">${icon('edit', 15)}</button>
            <button class="icon-btn sm danger" type="button" data-delete="${expense.id}" title="حذف" aria-label="حذف">${icon('trash', 15)}</button>
          </div>
        </td>
      </tr>`;
    }).join('');
    cards.innerHTML = pageItems.map(cardHtml).join('');

    const bindActions = (scope) => {
    scope.querySelectorAll('[data-edit]').forEach((button) => {
      button.addEventListener('click', () => {
        const expense = store.expense(button.dataset.edit);
        if (expense) openExpenseForm(expense);
      });
    });
    scope.querySelectorAll('[data-delete]').forEach((button) => {
      button.addEventListener('click', async () => {
        const expense = store.expense(button.dataset.delete);
        if (!expense) return;
        const confirmed = await confirmDialog({
          title: 'حذف هزینه',
          message: `هزینه «${expense.title}» به مبلغ ${money(expense.amount, currency)} حذف شود؟ موجودی صندوق تغییر می‌کند.`,
          confirmLabel: 'حذف هزینه',
        });
        if (!confirmed) return;
        try {
          await api.del(`/api/expenses/${expense.id}`);
          toast('هزینه حذف شد', 'success');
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

  const refocus = () => {
    const next = root.querySelector('[data-search]');
    if (next) {
      next.focus();
      next.setSelectionRange(state.search.length, state.search.length);
    }
  };

  root.querySelector('[data-add]').addEventListener('click', () => openExpenseForm());
  root.querySelector('[data-search]').addEventListener('input', (event) => {
    state.search = event.target.value;
    state.page = 1;
    render(root);
    refocus();
  });
  root.querySelector('[data-period]').addEventListener('change', (event) => {
    state.period = event.target.value;
    state.page = 1;
    render(root);
  });
  root.querySelector('[data-category]').addEventListener('change', (event) => {
    state.category = event.target.value;
    state.page = 1;
    render(root);
  });

  paint();
  bindPagination(root, (page) => {
    state.page = page;
    render(root);
  });
  void compact;
}
