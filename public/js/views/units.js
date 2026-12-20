import { api } from '../api.js';
import { store, refreshData } from '../store.js';
import {
  balanceChip,
  confirmDialog,
  emptyState,
  esc,
  faNum,
  money,
  toFa,
  toast,
  unitStatusBadge,
} from '../ui.js';
import { icon } from '../icons.js';
import { openUnitForm } from '../forms.js';
import { toEnDigits } from '/shared/format.js';

export const title = 'واحدها';
export const subtitle = 'مدیریت واحدها، مالکان و ساکنان ساختمان';

const state = { search: '', filter: 'all' };

function matches(unit) {
  const ledger = store.ledger(unit.id);
  const query = toEnDigits(state.search).trim().toLowerCase();
  if (state.filter === 'active' && unit.status === 'inactive') return false;
  if (state.filter === 'inactive' && unit.status !== 'inactive') return false;
  if (state.filter === 'debt' && !(ledger && ledger.balance > 0)) return false;
  if (state.filter === 'vacant' && Number(unit.residents) > 0) return false;
  if (!query) return true;
  return [unit.number, unit.ownerName, unit.ownerPhone, unit.tenantName, unit.tenantPhone, unit.note]
    .filter(Boolean)
    .some((value) => toEnDigits(String(value)).toLowerCase().includes(query));
}

function rowHtml(unit) {
  const ledger = store.ledger(unit.id);
  const balance = ledger?.balance || 0;
  return `<tr class="clickable" data-nav="units/${unit.id}">
    <td>
      <div class="unit-cell">
        <span class="unit-avatar ${unit.status === 'inactive' ? 'neutral' : (balance > 0 ? 'rose' : '')}">${esc(toFa(unit.number))}</span>
        <div>
          <div class="uc-title">واحد ${esc(toFa(unit.number))}</div>
          <div class="uc-sub">مالک: ${esc(unit.ownerName || '—')}</div>
          ${unit.tenantName ? `<div class="uc-sub">ساکن: ${esc(unit.tenantName)}</div>` : ''}
        </div>
      </div>
    </td>
    <td>
      <div class="uc-title">طبقه ${faNum(unit.floor)}</div>
      <div class="uc-sub">${faNum(unit.area)} متر — ${faNum(unit.residents)} نفر</div>
    </td>
    <td class="num">${money(unit.monthlyCharge, store.currency)}</td>
    <td>${balanceChip(balance, store.currency)}</td>
    <td>${unitStatusBadge(unit.status)}</td>
    <td>
      <div class="row-actions">
        <a class="icon-btn sm" href="#/units/${unit.id}" aria-label="پرونده واحد" title="پرونده واحد">${icon('eye', 15)}</a>
        <button class="icon-btn sm" type="button" data-edit="${unit.id}" aria-label="ویرایش" title="ویرایش">${icon('edit', 15)}</button>
        <button class="icon-btn sm danger" type="button" data-delete="${unit.id}" aria-label="حذف" title="حذف">${icon('trash', 15)}</button>
      </div>
    </td>
  </tr>`;
}

function cardHtml(unit) {
  const ledger = store.ledger(unit.id);
  const balance = ledger?.balance || 0;
  return `<div class="unit-card" data-nav="units/${unit.id}">
    <div class="unit-card-head">
      <span class="unit-avatar ${unit.status === 'inactive' ? 'neutral' : (balance > 0 ? 'rose' : '')}">${esc(toFa(unit.number))}</span>
      <div class="unit-card-info">
        <div class="uc-title">واحد ${esc(toFa(unit.number))} — ${esc(unit.ownerName || '—')}</div>
        <div class="unit-card-meta">
          <span>${icon('map-pin', 11)} طبقه ${faNum(unit.floor)}</span>
          <span>${icon('home', 11)} ${faNum(unit.area)} متر</span>
          <span>${icon('users', 11)} ${faNum(unit.residents)} نفر</span>
          ${unit.tenantName ? `<span>ساکن: ${esc(unit.tenantName)}</span>` : ''}
        </div>
      </div>
      ${unitStatusBadge(unit.status)}
    </div>
    <div class="unit-card-foot">
      <span class="unit-card-charge">شارژ ماهانه: <strong>${faNum(unit.monthlyCharge)}</strong> ${esc(store.currency)}</span>
      ${balanceChip(balance, store.currency)}
      <div class="row-actions">
        <a class="icon-btn sm" href="#/units/${unit.id}" aria-label="پرونده واحد" title="پرونده واحد">${icon('eye', 15)}</a>
        <button class="icon-btn sm" type="button" data-edit="${unit.id}" aria-label="ویرایش" title="ویرایش">${icon('edit', 15)}</button>
        <button class="icon-btn sm danger" type="button" data-delete="${unit.id}" aria-label="حذف" title="حذف">${icon('trash', 15)}</button>
      </div>
    </div>
  </div>`;
}

export function render(root) {
  const units = store.data.units;
  const total = units.length;
  const active = units.filter((unit) => unit.status !== 'inactive').length;
  const debtors = units.filter((unit) => (store.ledger(unit.id)?.balance || 0) > 0).length;
  const vacant = units.filter((unit) => Number(unit.residents) === 0).length;

  root.innerHTML = `
    <div class="view-actions">
      <div class="actions-left">
        <div class="search-box">
          ${icon('search', 17)}
          <input type="search" data-search placeholder="جستجوی واحد، مالک یا ساکن…" value="${esc(state.search)}">
        </div>
        <div class="chip-tabs" data-filters>
          <button class="chip-tab" data-filter="all" type="button">همه <span class="count">${faNum(total)}</span></button>
          <button class="chip-tab" data-filter="active" type="button">فعال <span class="count">${faNum(active)}</span></button>
          <button class="chip-tab" data-filter="debt" type="button">بدهکار <span class="count">${faNum(debtors)}</span></button>
          <button class="chip-tab" data-filter="vacant" type="button">خالی <span class="count">${faNum(vacant)}</span></button>
        </div>
      </div>
      <div class="actions-right">
        <a class="btn btn-ghost btn-sm" href="/api/export/csv?type=balances" download>${icon('download', 15)} خروجی CSV</a>
        <button class="btn btn-primary" type="button" data-add>${icon('plus', 16)} افزودن واحد</button>
      </div>
    </div>

    <section class="card">
      <div class="table-wrap units-table-wrap">
        <table class="data units-table">
          <thead>
            <tr>
              <th>واحد</th>
              <th>طبقه و متراژ</th>
              <th>شارژ ماهانه</th>
              <th>مانده حساب</th>
              <th>وضعیت</th>
              <th></th>
            </tr>
          </thead>
          <tbody id="units-body"></tbody>
        </table>
      </div>
      <div class="units-cards" id="units-cards"></div>
      <div class="table-foot">
        <span id="units-count"></span>
        <span>برای مشاهده پرونده مالی هر واحد روی سطر کلیک کنید.</span>
      </div>
    </section>
  `;

  const tbody = root.querySelector('#units-body');
  const cards = root.querySelector('#units-cards');
  const countEl = root.querySelector('#units-count');

  const paint = () => {
    const filtered = units.filter(matches);
    const bindRows = (scope) => {
      scope.querySelectorAll('[data-nav]').forEach((row) => {
        row.addEventListener('click', (event) => {
          if (event.target.closest('button, a')) return;
          window.location.hash = `#/${row.dataset.nav}`;
        });
      });
      scope.querySelectorAll('[data-edit]').forEach((button) => {
        button.addEventListener('click', (event) => {
          event.stopPropagation();
          const unit = store.unit(button.dataset.edit);
          if (unit) openUnitForm(unit);
        });
      });
      scope.querySelectorAll('[data-delete]').forEach((button) => {
        button.addEventListener('click', async (event) => {
          event.stopPropagation();
          const unit = store.unit(button.dataset.delete);
          if (!unit) return;
          const confirmed = await confirmDialog({
            title: 'حذف واحد',
            message: `واحد ${toFa(unit.number)} با مالک «${unit.ownerName}» حذف شود؟ اگر سابقه مالی دارد، حذف انجام نمی‌شود.`,
            confirmLabel: 'حذف واحد',
          });
          if (!confirmed) return;
          try {
            await api.del(`/api/units/${unit.id}`);
            toast(`واحد ${toFa(unit.number)} حذف شد`, 'success');
            await refreshData();
          } catch (error) {
            toast(error.message, 'error');
          }
        });
      });
    };

    if (!units.length) {
      const empty = emptyState({
        iconName: 'building',
        title: 'هنوز واحدی ثبت نشده است',
        desc: 'برای شروع، واحدها و مالکان ساختمان را اضافه کنید.',
        action: `<button class="btn btn-primary btn-sm" type="button" data-add-inline>${icon('plus', 15)} افزودن اولین واحد</button>`,
      });
      tbody.innerHTML = `<tr><td colspan="6">${empty}</td></tr>`;
      cards.innerHTML = empty;
      tbody.querySelector('[data-add-inline]')?.addEventListener('click', () => openUnitForm());
      cards.querySelector('[data-add-inline]')?.addEventListener('click', () => openUnitForm());
      countEl.textContent = '';
      return;
    }
    if (!filtered.length) {
      const empty = emptyState({
        iconName: 'search',
        title: 'نتیجه‌ای پیدا نشد',
        desc: 'عبارت جستجو یا فیلتر را تغییر دهید.',
      });
      tbody.innerHTML = `<tr><td colspan="6">${empty}</td></tr>`;
      cards.innerHTML = empty;
      countEl.textContent = '';
      return;
    }

    tbody.innerHTML = filtered.map(rowHtml).join('');
    cards.innerHTML = filtered.map(cardHtml).join('');
    countEl.textContent = `${faNum(filtered.length)} واحد از ${faNum(units.length)} واحد نمایش داده می‌شود`;
    bindRows(tbody);
    bindRows(cards);
  };

  const paintFilters = () => {
    root.querySelectorAll('[data-filter]').forEach((button) => {
      button.classList.toggle('active', button.dataset.filter === state.filter);
    });
  };

  root.querySelectorAll('[data-filter]').forEach((button) => {
    button.addEventListener('click', () => {
      state.filter = button.dataset.filter;
      paintFilters();
      paint();
    });
  });

  root.querySelector('[data-search]').addEventListener('input', (event) => {
    state.search = event.target.value;
    paint();
  });

  root.querySelector('[data-add]').addEventListener('click', () => openUnitForm());

  paintFilters();
  paint();
}
