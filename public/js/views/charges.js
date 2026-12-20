import { store } from '../store.js';
import {
  compact,
  emptyState,
  esc,
  faNum,
  invoiceBadge,
  money,
  openPrint,
  toFa,
} from '../ui.js';
import { icon } from '../icons.js';
import { invoiceTotal } from '/shared/calc.js';
import { currentPeriod, formatJalali, formatPeriod } from '/shared/jalaali.js';
import { toEnDigits } from '/shared/format.js';
import {
  openGenerateChargesForm,
  openInvoiceCreateForm,
  openInvoiceDetails,
  openPaymentForm,
  periodChoices,
} from '../forms.js';

export const title = 'شارژها و فاکتورها';
export const subtitle = 'صدور شارژ دوره‌ای، پیگیری وصول و مدیریت فاکتورها';

const state = {
  period: currentPeriod(),
  status: 'all',
  search: '',
};

window.addEventListener('payam:period-changed', (event) => {
  if (event.detail?.period) state.period = event.detail.period;
});

function periodOptions() {
  const values = new Set(store.data.invoices.map((invoice) => invoice.period));
  for (const choice of periodChoices({ from: -11, to: 0 })) values.add(choice.value);
  return [...values].sort().reverse();
}

function periodRows(period) {
  const rows = [];
  for (const unit of store.data.units) {
    const ledger = store.ledger(unit.id);
    for (const row of ledger?.timelineRows || []) {
      if (row.period === period) rows.push({ unit, ledger, row });
    }
  }
  return rows.sort((a, b) => String(a.unit.number).localeCompare(String(b.unit.number), 'fa', { numeric: true }));
}

function matchesSearch(item) {
  const query = toEnDigits(state.search).trim().toLowerCase();
  if (!query) return true;
  return [item.unit.number, item.unit.ownerName, item.unit.tenantName, String(item.unit.floor)]
    .filter(Boolean)
    .some((value) => toEnDigits(String(value)).toLowerCase().includes(query));
}

export function render(root) {
  const options = periodOptions();
  if (!options.includes(state.period)) state.period = options[0] || currentPeriod();
  const rows = periodRows(state.period);
  const currency = store.currency;

  const totalInvoiced = rows.reduce((sum, item) => sum + item.row.total, 0);
  const totalPaid = rows.reduce((sum, item) => sum + item.row.paid, 0);
  const remaining = rows.reduce((sum, item) => sum + item.row.remaining, 0);
  const rate = totalInvoiced > 0 ? Math.round((totalPaid / totalInvoiced) * 100) : 0;
  const counts = {
    all: rows.length,
    paid: rows.filter((item) => item.row.status === 'paid').length,
    partial: rows.filter((item) => item.row.status === 'partial').length,
    unpaid: rows.filter((item) => item.row.status === 'unpaid').length,
  };

  root.innerHTML = `
    <div class="view-actions">
      <div class="actions-left">
        <label class="filter-label">دوره:</label>
        <select class="select-sm" data-period>
          ${options.map((period) => `<option value="${period}" ${period === state.period ? 'selected' : ''}>${formatPeriod(period)}</option>`).join('')}
        </select>
        <span class="soft-chip">${icon('clock', 13)} مهلت پرداخت روز ${faNum(store.settings.dueDay)} هر ماه</span>
      </div>
      <div class="actions-right">
        <a class="btn btn-ghost btn-sm" href="/api/export/csv?type=invoices&period=${state.period}" download>${icon('download', 15)} خروجی CSV</a>
        <button class="btn btn-ghost" type="button" data-create>${icon('plus', 16)} فاکتور دستی</button>
        <button class="btn btn-primary" type="button" data-generate>${icon('file', 16)} صدور شارژ دوره</button>
      </div>
    </div>

    <div class="stat-grid">
      <section class="card stat-card">
        <div class="stat-top"><span class="stat-label">کل شارژ صادرشده</span><span class="stat-icon">${icon('file', 19)}</span></div>
        <div class="stat-value">${compact(totalInvoiced)} <span class="money-unit">${esc(currency)}</span></div>
        <div class="stat-foot"><span>${faNum(counts.all)} فاکتور در ${formatPeriod(state.period)}</span></div>
      </section>
      <section class="card stat-card">
        <div class="stat-top"><span class="stat-label">وصول‌شده</span><span class="stat-icon">${icon('check-circle', 19)}</span></div>
        <div class="stat-value">${compact(totalPaid)} <span class="money-unit">${esc(currency)}</span></div>
        <div class="stat-foot"><span>${faNum(counts.paid)} فاکتور کاملاً تسویه</span></div>
      </section>
      <section class="card stat-card tone-rose">
        <div class="stat-top"><span class="stat-label">مانده قابل وصول</span><span class="stat-icon rose">${icon('clock', 19)}</span></div>
        <div class="stat-value">${compact(remaining)} <span class="money-unit">${esc(currency)}</span></div>
        <div class="stat-foot">${counts.partial + counts.unpaid > 0 ? `<span class="badge badge-danger"><i></i>${faNum(counts.unpaid + counts.partial)} فاکتور باز</span>` : '<span class="badge badge-success"><i></i>همه تسویه شده</span>'}</div>
      </section>
      <section class="card stat-card">
        <div class="stat-top"><span class="stat-label">نرخ وصول دوره</span><span class="stat-icon violet">${icon('chart', 19)}</span></div>
        <div class="stat-value">${faNum(rate)}٪</div>
        <div class="stat-foot"><div class="progress" style="flex:1"><span style="width:${rate}%" class="${rate < 40 ? 'danger' : rate < 75 ? 'warn' : ''}"></span></div></div>
      </section>
    </div>

    <div class="toolbar">
      <div class="chip-tabs" data-status>
        <button class="chip-tab" type="button" data-status-value="all">همه <span class="count">${faNum(counts.all)}</span></button>
        <button class="chip-tab" type="button" data-status-value="paid">تسویه‌شده <span class="count">${faNum(counts.paid)}</span></button>
        <button class="chip-tab" type="button" data-status-value="partial">پرداخت جزئی <span class="count">${faNum(counts.partial)}</span></button>
        <button class="chip-tab" type="button" data-status-value="unpaid">پرداخت‌نشده <span class="count">${faNum(counts.unpaid)}</span></button>
      </div>
      <div class="spacer"></div>
      <div class="search-box">
        ${icon('search', 17)}
        <input type="search" data-search placeholder="جستجوی واحد یا مالک…" value="${esc(state.search)}">
      </div>
    </div>

    <section class="card">
      <div class="table-wrap desktop-table">
        <table class="data">
          <thead>
            <tr>
              <th>فاکتور</th>
              <th>واحد و مالک</th>
              <th>مبلغ</th>
              <th>پرداخت‌شده</th>
              <th>مانده</th>
              <th>مهلت</th>
              <th>وضعیت</th>
              <th></th>
            </tr>
          </thead>
          <tbody id="charges-body"></tbody>
        </table>
      </div>
      <div class="mobile-cards" id="charges-cards"></div>
      <div class="table-foot">
        <span id="charges-count"></span>
        <span>${formatPeriod(state.period)} — ${faNum(counts.all)} فاکتور</span>
      </div>
    </section>
  `;

  const tbody = root.querySelector('#charges-body');
  const cards = root.querySelector('#charges-cards');
  const countEl = root.querySelector('#charges-count');
  const noInvoiceMarkup = () => emptyState({
    iconName: 'file',
    title: `برای ${formatPeriod(state.period)} فاکتوری صادر نشده`,
    desc: 'با یک کلیک برای همه واحدهای فعال شارژ صادر کنید یا فاکتور یک واحد خاص را ثبت کنید.',
    action: `<div class="btn-group"><button class="btn btn-primary btn-sm" type="button" data-generate-inline>${icon('file', 15)} صدور شارژ دوره</button><button class="btn btn-ghost btn-sm" type="button" data-create-inline>${icon('plus', 15)} فاکتور دستی</button></div>`,
  });
  const cardHtml = ({ unit, row }) => `<div class="record-card clickable" data-invoice="${row.id}">
    <div class="record-card-top">
      <div class="unit-cell">
        <span class="unit-avatar ${row.remaining > 0 ? 'rose' : ''}">${esc(toFa(unit.number))}</span>
        <div>
          <div class="uc-title">${esc(unit.ownerName || 'بدون مالک')}</div>
          <div class="uc-sub">واحد ${esc(toFa(unit.number))} • #${esc(toFa(row.number))} • ${formatPeriod(row.period)}</div>
        </div>
      </div>
      ${invoiceBadge(row.status)}
    </div>
    <div class="record-money-grid">
      <span>مبلغ کل<strong>${faNum(row.total)}</strong></span>
      <span>پرداخت‌شده<strong class="tone-credit">${faNum(row.paid)}</strong></span>
      <span>مانده<strong class="${row.remaining > 0 ? 'tone-debt' : ''}">${faNum(row.remaining)}</strong></span>
      <span>مهلت<strong>${formatJalali(row.dueDate, 'short')}</strong></span>
    </div>
    ${row.overdueDays > 0 ? `<div class="record-card-note tone-debt">${faNum(row.overdueDays)} روز تأخیر از مهلت پرداخت</div>` : ''}
    <div class="record-card-actions">
      <button class="btn btn-ghost btn-sm" type="button" data-print="${row.id}">${icon('print', 14)} چاپ</button>
      ${row.remaining > 0 ? `<button class="btn btn-soft btn-sm" type="button" data-pay="${row.id}">${icon('card', 14)} پرداخت</button>` : ''}
      <button class="btn btn-ghost btn-sm" type="button" data-view="${row.id}">${icon('eye', 14)} جزئیات</button>
    </div>
  </div>`;

  const paintStatus = () => {
    root.querySelectorAll('[data-status-value]').forEach((button) => {
      button.classList.toggle('active', button.dataset.statusValue === state.status);
    });
  };

  const paint = () => {
    const filtered = rows
      .filter((item) => state.status === 'all' || item.row.status === state.status)
      .filter(matchesSearch);

    if (!rows.length) {
      const empty = noInvoiceMarkup();
      tbody.innerHTML = `<tr><td colspan="8">${empty}</td></tr>`;
      cards.innerHTML = empty;
      tbody.querySelector('[data-generate-inline]')?.addEventListener('click', () => openGenerateChargesForm(state.period));
      tbody.querySelector('[data-create-inline]')?.addEventListener('click', () => openInvoiceCreateForm(state.period));
      cards.querySelector('[data-generate-inline]')?.addEventListener('click', () => openGenerateChargesForm(state.period));
      cards.querySelector('[data-create-inline]')?.addEventListener('click', () => openInvoiceCreateForm(state.period));
      countEl.textContent = '';
      return;
    }

    if (!filtered.length) {
      const empty = emptyState({ iconName: 'search', title: 'نتیجه‌ای پیدا نشد', desc: 'فیلتر وضعیت یا عبارت جستجو را تغییر دهید.' });
      tbody.innerHTML = `<tr><td colspan="8">${empty}</td></tr>`;
      cards.innerHTML = empty;
      countEl.textContent = '';
      return;
    }

    tbody.innerHTML = filtered.map(({ unit, row }) => `
      <tr class="clickable" data-invoice="${row.id}">
        <td>
          <div class="uc-title">#${toFa(row.number)}</div>
          <div class="uc-sub">${formatPeriod(row.period)}</div>
        </td>
        <td>
          <div class="unit-cell">
            <span class="unit-avatar ${row.remaining > 0 ? 'rose' : ''}">${esc(toFa(unit.number))}</span>
            <div>
              <div class="uc-title">${esc(unit.ownerName || 'بدون مالک')}</div>
              <div class="uc-sub">${esc(unit.tenantName ? `ساکن: ${unit.tenantName}` : `طبقه ${faNum(unit.floor)}`)}</div>
            </div>
          </div>
        </td>
        <td class="num">${money(row.total, currency)}</td>
        <td class="num tone-credit">${faNum(row.paid)}</td>
        <td class="num ${row.remaining > 0 ? 'tone-debt' : ''}">${faNum(row.remaining)}</td>
        <td class="nowrap">${formatJalali(row.dueDate, 'short')}${row.overdueDays > 0 ? `<div class="uc-sub tone-debt">${faNum(row.overdueDays)} روز تأخیر</div>` : ''}</td>
        <td>${invoiceBadge(row.status)}</td>
        <td>
          <div class="row-actions">
            <button class="icon-btn sm" type="button" data-print="${row.id}" title="چاپ فاکتور" aria-label="چاپ فاکتور">${icon('print', 15)}</button>
            ${row.remaining > 0 ? `<button class="icon-btn sm" type="button" data-pay="${row.id}" title="ثبت پرداخت" aria-label="ثبت پرداخت">${icon('card', 15)}</button>` : ''}
            <button class="icon-btn sm" type="button" data-view="${row.id}" title="جزئیات" aria-label="جزئیات">${icon('eye', 15)}</button>
          </div>
        </td>
      </tr>
    `).join('');

    cards.innerHTML = filtered.map(cardHtml).join('');
    countEl.textContent = `${faNum(filtered.length)} فاکتور از ${faNum(rows.length)} فاکتور نمایش داده می‌شود`;

    const bindActions = (scope) => {
      scope.querySelectorAll('[data-invoice]').forEach((rowEl) => {
        rowEl.addEventListener('click', (event) => {
          if (event.target.closest('button')) return;
          openInvoiceDetails(rowEl.dataset.invoice);
        });
      });
      scope.querySelectorAll('[data-print]').forEach((button) => {
        button.addEventListener('click', (event) => {
          event.stopPropagation();
          openPrint(`/print/invoice/${button.dataset.print}`);
        });
      });
      scope.querySelectorAll('[data-pay]').forEach((button) => {
        button.addEventListener('click', (event) => {
          event.stopPropagation();
          const item = rows.find((entry) => entry.row.id === button.dataset.pay);
          if (!item) return;
          openPaymentForm({ unitId: item.unit.id, invoiceId: item.row.id, amount: item.row.remaining });
        });
      });
      scope.querySelectorAll('[data-view]').forEach((button) => {
        button.addEventListener('click', (event) => {
          event.stopPropagation();
          openInvoiceDetails(button.dataset.view);
        });
      });
    };
    bindActions(tbody);
    bindActions(cards);
  };

  root.querySelector('[data-period]').addEventListener('change', (event) => {
    state.period = event.target.value;
    render(root);
  });

  root.querySelectorAll('[data-status-value]').forEach((button) => {
    button.addEventListener('click', () => {
      state.status = button.dataset.statusValue;
      paintStatus();
      paint();
    });
  });

  root.querySelector('[data-search]').addEventListener('input', (event) => {
    state.search = event.target.value;
    paint();
  });

  root.querySelector('[data-generate]').addEventListener('click', () => openGenerateChargesForm(state.period));
  root.querySelector('[data-create]').addEventListener('click', () => openInvoiceCreateForm(state.period));

  paintStatus();
  paint();
}
