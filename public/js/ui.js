import {
  esc,
  faNum,
  faMoney,
  parseAmount,
  toFa,
} from '/shared/format.js';
import {
  JALALI_MONTHS,
  WEEKDAYS_SHORT,
  formatJalali,
  isoFromJalali,
  jalaliFromISO,
  jalaliMonthGrid,
  todayISO,
} from '/shared/jalaali.js';
import { INVOICE_STATUS, PAYMENT_METHODS } from '/shared/constants.js';
import { icon } from './icons.js';

export { esc, faNum, faMoney, parseAmount, toFa };

export function money(value, currency = 'تومان') {
  return `<span class="money-amount">${faMoney(value)}</span> <span class="money-unit">${esc(currency)}</span>`;
}

export function moneyPlain(value) {
  return `<span class="money-amount">${faMoney(value)}</span>`;
}

export function compact(value) {
  const n = Number(value) || 0;
  const abs = Math.abs(n);
  if (abs >= 1_000_000_000) return `${faNum((n / 1_000_000_000).toFixed(1))} میلیارد`;
  if (abs >= 1_000_000) return `${faNum((n / 1_000_000).toFixed(1))} میلیون`;
  if (abs >= 1_000) return `${faNum(Math.round(n / 1_000))} هزار`;
  return faNum(n);
}

export function trendChip(value, { invert = false } = {}) {
  const n = Number(value) || 0;
  if (Math.abs(n) < 0.5) return `<span class="trend flat">${icon('minus', 13)} بدون تغییر</span>`;
  const positive = n > 0;
  const good = invert ? !positive : positive;
  return `<span class="trend ${good ? 'good' : 'bad'}">
    ${icon(positive ? 'arrow-up' : 'arrow-down', 13)}
    ${faNum(Math.abs(n).toFixed(0))}٪
  </span>`;
}

export function invoiceBadge(status) {
  const meta = {
    paid: { label: INVOICE_STATUS.paid, cls: 'success' },
    partial: { label: INVOICE_STATUS.partial, cls: 'warning' },
    unpaid: { label: INVOICE_STATUS.unpaid, cls: 'danger' },
  }[status] || { label: 'نامشخص', cls: 'neutral' };
  return `<span class="badge badge-${meta.cls}"><i></i>${meta.label}</span>`;
}

export function unitStatusBadge(status) {
  return status === 'inactive'
    ? '<span class="badge badge-neutral"><i></i>غیرفعال</span>'
    : '<span class="badge badge-success"><i></i>فعال</span>';
}

export function methodLabel(method) {
  return PAYMENT_METHODS[method] || method || '—';
}

export function balanceChip(balance, currency = 'تومان') {
  if (Math.abs(balance) < 1) {
    return '<span class="balance-chip settled">تسویه</span>';
  }
  if (balance > 0) {
    return `<span class="balance-chip debt">${faMoney(balance)} <small>${esc(currency)} بدهکار</small></span>`;
  }
  return `<span class="balance-chip credit">${faMoney(-balance)} <small>${esc(currency)} بستانکار</small></span>`;
}

export function timeAgo(iso) {
  if (!iso) return '';
  const diff = Date.now() - Date.parse(iso);
  const minutes = Math.max(0, Math.round(diff / 60_000));
  if (minutes < 1) return 'همین حالا';
  if (minutes < 60) return `${faNum(minutes)} دقیقه پیش`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${faNum(hours)} ساعت پیش`;
  const days = Math.round(hours / 24);
  if (days === 1) return 'دیروز';
  if (days < 7) return `${faNum(days)} روز پیش`;
  return formatJalali(String(iso).slice(0, 10), 'short');
}

export function formatFileSize(bytes) {
  const n = Number(bytes) || 0;
  if (n >= 1024 * 1024) return `${faNum((n / (1024 * 1024)).toFixed(1))} مگابایت`;
  if (n >= 1024) return `${faNum(Math.round(n / 1024))} کیلوبایت`;
  return `${faNum(n)} بایت`;
}

const TOAST_ICONS = {
  success: 'check-circle',
  error: 'alert',
  info: 'clock',
  warning: 'alert',
};

export function toast(message, type = 'success', title = '') {
  const root = document.getElementById('toast-root');
  if (!root) return;
  const item = document.createElement('div');
  item.className = `toast toast-${type}`;
  item.innerHTML = `
    <span class="toast-icon">${icon(TOAST_ICONS[type] || 'check-circle', 20)}</span>
    <div class="toast-body">
      ${title ? `<strong>${esc(title)}</strong>` : ''}
      <p>${esc(message)}</p>
    </div>
    <button class="toast-close" type="button" aria-label="بستن">${icon('x', 16)}</button>
    <span class="toast-progress"></span>
  `;
  root.appendChild(item);
  requestAnimationFrame(() => item.classList.add('show'));
  const remove = () => {
    item.classList.remove('show');
    setTimeout(() => item.remove(), 250);
  };
  const timer = setTimeout(remove, type === 'error' ? 6000 : 4000);
  item.querySelector('.toast-close').addEventListener('click', () => {
    clearTimeout(timer);
    remove();
  });
}

function trapFocus(container) {
  container.addEventListener('keydown', (event) => {
    if (event.key !== 'Tab') return;
    const layers = document.querySelectorAll('.modal-layer');
    if (layers[layers.length - 1] !== container) return;
    const focusable = container.querySelectorAll('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])');
    const items = [...focusable].filter((node) => !node.disabled && node.offsetParent !== null);
    if (!items.length) return;
    const first = items[0];
    const last = items[items.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  });
}

export function openModal({ title, subtitle = '', body = '', footer = '', size = 'md', onMount, onClose }) {
  const root = document.getElementById('modal-root');
  const layer = document.createElement('div');
  layer.className = 'modal-layer';
  layer.innerHTML = `
    <div class="modal-backdrop" data-close></div>
    <section class="modal modal-${size}" role="dialog" aria-modal="true" aria-label="${esc(title)}">
      <header class="modal-head">
        <div>
          <h2>${esc(title)}</h2>
          ${subtitle ? `<p>${esc(subtitle)}</p>` : ''}
        </div>
        <button class="icon-btn modal-close" type="button" data-close aria-label="بستن">${icon('x', 18)}</button>
      </header>
      <div class="modal-body">${body}</div>
      ${footer ? `<footer class="modal-foot">${footer}</footer>` : ''}
    </section>
  `;
  root.appendChild(layer);
  const previousFocus = document.activeElement;
  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    layer.classList.remove('show');
    document.removeEventListener('keydown', onKey, true);
    onClose?.();
    setTimeout(() => {
      layer.remove();
      if (!document.querySelector('.modal-layer')) document.body.classList.remove('modal-open');
      if (previousFocus?.focus) previousFocus.focus();
    }, 220);
  };
  const onKey = (event) => {
    if (event.key !== 'Escape') return;
    const layers = document.querySelectorAll('.modal-layer');
    if (layers[layers.length - 1] !== layer) return;
    event.stopPropagation();
    close();
  };
  document.addEventListener('keydown', onKey, true);
  trapFocus(layer);
  layer.querySelectorAll('[data-close]').forEach((node) => node.addEventListener('click', close));
  document.body.classList.add('modal-open');
  requestAnimationFrame(() => {
    layer.classList.add('show');
    const target = layer.querySelector('[autofocus]') || layer.querySelector('input:not([type="hidden"]), select, textarea, button');
    target?.focus();
  });
  const api = { close, layer, root: layer.querySelector('.modal-body'), footer: layer.querySelector('.modal-foot') };
  onMount?.(api);
  return api;
}

export function openFormModal({
  title,
  subtitle = '',
  body,
  submitLabel = 'ذخیره',
  size = 'md',
  onSubmit,
  extraFooter = '',
  submitTone = '',
}) {
  const formId = `app-form-${Date.now()}-${Math.round(Math.random() * 1000)}`;
  const modal = openModal({
    title,
    subtitle,
    size,
    body: `
      <form class="app-form" id="${formId}" novalidate autocomplete="off">
        <div class="form-error" hidden></div>
        ${body}
      </form>
    `,
    footer: `
      <button type="button" class="btn btn-ghost" data-close>انصراف</button>
      <span class="foot-spacer"></span>
      ${extraFooter}
      <button type="submit" form="${formId}" class="btn ${submitTone === 'danger' ? 'btn-danger' : 'btn-primary'}">${submitLabel}</button>
    `,
  });
  const form = modal.root.querySelector('form');
  const errorBox = form.querySelector('.form-error');
  const submitButton = modal.footer.querySelector('button[type="submit"]');
  modal.footer.querySelectorAll('[data-close]').forEach((node) => node.addEventListener('click', modal.close));
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    errorBox.hidden = true;
    const original = submitButton.innerHTML;
    submitButton.disabled = true;
    submitButton.innerHTML = '<span class="spinner spinner-sm"></span> در حال ذخیره…';
    try {
      await onSubmit(form, modal);
      modal.close();
    } catch (error) {
      errorBox.textContent = error.message || 'ذخیره اطلاعات انجام نشد';
      errorBox.hidden = false;
      errorBox.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    } finally {
      submitButton.disabled = false;
      submitButton.innerHTML = original;
    }
  });
  attachFormEnhancements(form);
  return modal;
}

export function confirmDialog({
  title = 'تایید عملیات',
  message,
  confirmLabel = 'تایید',
  cancelLabel = 'انصراف',
  tone = 'danger',
}) {
  return new Promise((resolve) => {
    let settled = false;
    openModal({
      title,
      size: 'sm',
      body: `
        <div class="confirm-body tone-${tone}">
          <span class="confirm-icon">${icon(tone === 'danger' ? 'alert' : 'check-circle', 24)}</span>
          <p>${esc(message)}</p>
        </div>
      `,
      footer: `
        <button type="button" class="btn btn-ghost" data-cancel>${esc(cancelLabel)}</button>
        <button type="button" class="btn ${tone === 'danger' ? 'btn-danger' : 'btn-primary'}" data-confirm>${esc(confirmLabel)}</button>
      `,
      onMount(api) {
        api.footer.querySelector('[data-cancel]').addEventListener('click', () => {
          settled = true;
          resolve(false);
          api.close();
        });
        api.footer.querySelector('[data-confirm]').addEventListener('click', () => {
          settled = true;
          resolve(true);
          api.close();
        });
      },
      onClose() {
        if (!settled) resolve(false);
      },
    });
  });
}

export function field({
  label,
  name,
  type = 'text',
  value = '',
  placeholder = '',
  required = false,
  hint = '',
  options = [],
  full = false,
  attrs = '',
  min,
  max,
}) {
  const labelHtml = `<label for="field-${name}">${esc(label)}${required ? '<span class="req">*</span>' : ''}</label>`;
  const hintHtml = hint ? `<small class="hint">${hint}</small>` : '';
  let input = '';
  if (type === 'select') {
    input = `<select class="input" id="field-${name}" name="${name}" ${required ? 'required' : ''} ${attrs}>
      ${options.map((option) => `<option value="${esc(option.value)}" ${String(option.value) === String(value) ? 'selected' : ''}>${esc(option.label)}</option>`).join('')}
    </select>`;
  } else if (type === 'textarea') {
    input = `<textarea class="input" id="field-${name}" name="${name}" rows="3" placeholder="${esc(placeholder)}" ${required ? 'required' : ''} ${attrs}>${esc(value)}</textarea>`;
  } else if (type === 'money') {
    const numeric = parseAmount(value);
    const shown = numeric ? numeric.toLocaleString('en-US') : '';
    input = `<input class="input money-input" id="field-${name}" name="${name}" type="text" inputmode="numeric" dir="ltr" value="${shown}" placeholder="${esc(placeholder || '0')}" data-money ${required ? 'required' : ''} ${attrs}>`;
  } else {
    input = `<input class="input" id="field-${name}" name="${name}" type="${type}" value="${esc(value)}" placeholder="${esc(placeholder)}" ${min !== undefined ? `min="${min}"` : ''} ${max !== undefined ? `max="${max}"` : ''} ${required ? 'required' : ''} ${attrs}>`;
  }
  return `<div class="field ${full ? 'full' : ''}">${labelHtml}${input}${hintHtml}</div>`;
}

export function dateField({ label, name, value = todayISO(), required = false, hint = '', full = false }) {
  const display = value ? formatJalali(value, 'numeric') : '';
  return `<div class="field ${full ? 'full' : ''}">
    <label>${esc(label)}${required ? '<span class="req">*</span>' : ''}</label>
    <div class="date-input" data-date-field>
      <span class="date-input-icon">${icon('calendar', 18)}</span>
      <input type="text" class="input date-display" value="${esc(display)}" placeholder="انتخاب تاریخ" readonly data-date-display aria-label="${esc(label)}">
      <input type="hidden" name="${name}" value="${esc(value)}">
      <button type="button" class="date-input-btn" data-date-toggle aria-label="تقویم">${icon('chevron-down', 16)}</button>
    </div>
    ${hint ? `<small class="hint">${hint}</small>` : ''}
  </div>`;
}

export function emptyState({ iconName = 'receipt', title, desc = '', action = '' }) {
  return `<div class="empty-state">
    <span class="empty-icon">${icon(iconName, 28)}</span>
    <h3>${esc(title)}</h3>
    ${desc ? `<p>${esc(desc)}</p>` : ''}
    ${action ? `<div class="empty-action">${action}</div>` : ''}
  </div>`;
}

export function sectionHeader(title, subtitle = '', action = '') {
  return `<div class="card-head">
    <div>
      <h3>${esc(title)}</h3>
      ${subtitle ? `<p class="card-sub">${esc(subtitle)}</p>` : ''}
    </div>
    ${action}
  </div>`;
}

export function formValues(form) {
  const values = {};
  const data = new FormData(form);
  for (const [key, value] of data.entries()) {
    values[key] = typeof value === 'string' ? value.trim() : value;
  }
  return values;
}

export function attachMoneyInputs(scope = document) {
  scope.querySelectorAll('input[data-money]').forEach((input) => {
    if (input.dataset.bound) return;
    input.dataset.bound = '1';
    input.addEventListener('focus', () => {
      const value = parseAmount(input.value);
      input.value = value ? String(value) : '';
      input.select();
    });
    input.addEventListener('blur', () => {
      const value = parseAmount(input.value);
      input.value = value ? value.toLocaleString('en-US') : '';
    });
    input.addEventListener('input', () => {
      input.value = input.value.replace(/[^\d,.-]/g, '');
    });
  });
}

let dateState = { field: null, year: 0, month: 0 };

function positionDatePopover(field) {
  const popover = document.getElementById('datepop');
  const rect = field.getBoundingClientRect();
  popover.hidden = false;
  popover.style.visibility = 'hidden';
  const width = popover.offsetWidth || 292;
  const height = popover.offsetHeight || 340;
  let left = rect.right - width;
  left = Math.max(8, Math.min(left, window.innerWidth - width - 8));
  let top = rect.bottom + 8;
  if (top + height > window.innerHeight - 8) top = Math.max(8, rect.top - height - 8);
  popover.style.left = `${left}px`;
  popover.style.top = `${top}px`;
  popover.style.visibility = 'visible';
}

function renderDatePopover() {
  const popover = document.getElementById('datepop');
  if (!dateState.field) return;
  const hidden = dateState.field.querySelector('input[type="hidden"]');
  const selected = hidden.value ? jalaliFromISO(hidden.value) : null;
  const cells = jalaliMonthGrid(dateState.year, dateState.month);
  const today = jalaliFromISO(todayISO());
  const isCurrentMonth = today.jy === dateState.year && today.jm === dateState.month;

  popover.innerHTML = `
    <div class="datepop-head">
      <button type="button" class="datepop-nav" data-nav="-1" aria-label="ماه قبل">${icon('chevron-right', 16)}</button>
      <div class="datepop-title">
        <strong>${JALALI_MONTHS[dateState.month - 1]}</strong>
        <span>${toFa(dateState.year)}</span>
      </div>
      <button type="button" class="datepop-nav" data-nav="1" aria-label="ماه بعد">${icon('chevron-left', 16)}</button>
    </div>
    <div class="datepop-week">${WEEKDAYS_SHORT.map((day, index) => `<span class="${index === 6 ? 'weekend' : ''}">${day}</span>`).join('')}</div>
    <div class="datepop-grid">
      ${cells.map((day, index) => {
        if (!day) return '<span></span>';
        const isSelected = selected && selected.jy === dateState.year && selected.jm === dateState.month && selected.jd === day;
        const isToday = isCurrentMonth && today.jd === day;
        return `<button type="button" class="datepop-day ${isSelected ? 'selected' : ''} ${isToday ? 'today' : ''} ${index % 7 === 6 ? 'weekend' : ''}" data-day="${day}">${toFa(day)}</button>`;
      }).join('')}
    </div>
    <div class="datepop-foot">
      <button type="button" class="btn btn-ghost btn-sm" data-today>امروز</button>
    </div>
  `;
}

function closeDatePopover() {
  const popover = document.getElementById('datepop');
  if (!popover || popover.hidden) return;
  popover.hidden = true;
  dateState.field = null;
}

function selectDate(iso) {
  const field = dateState.field;
  if (!field) return;
  const hidden = field.querySelector('input[type="hidden"]');
  const display = field.querySelector('[data-date-display]');
  hidden.value = iso;
  display.value = formatJalali(iso, 'numeric');
  hidden.dispatchEvent(new Event('change', { bubbles: true }));
  closeDatePopover();
}

function ensureDatePopover() {
  const popover = document.getElementById('datepop');
  if (!popover || popover.dataset.ready) return;
  popover.dataset.ready = '1';
  popover.addEventListener('click', (event) => {
    event.stopPropagation();
    const nav = event.target.closest('[data-nav]');
    if (nav) {
      const delta = Number(nav.dataset.nav);
      let month = dateState.month + delta;
      let year = dateState.year;
      if (month < 1) { month = 12; year -= 1; }
      if (month > 12) { month = 1; year += 1; }
      dateState.month = month;
      dateState.year = year;
      renderDatePopover();
      return;
    }
    const day = event.target.closest('[data-day]');
    if (day) {
      selectDate(isoFromJalali(dateState.year, dateState.month, Number(day.dataset.day)));
      return;
    }
    if (event.target.closest('[data-today]')) selectDate(todayISO());
  });
  document.addEventListener('click', (event) => {
    if (popover.hidden) return;
    if (event.target.closest('#datepop') || event.target.closest('[data-date-field]')) return;
    closeDatePopover();
  });
  window.addEventListener('resize', closeDatePopover);
  window.addEventListener('scroll', closeDatePopover, true);
}

export function attachDatePickers(scope = document) {
  ensureDatePopover();
  scope.querySelectorAll('[data-date-field]').forEach((field) => {
    if (field.dataset.bound) return;
    field.dataset.bound = '1';
    field.addEventListener('click', (event) => {
      event.preventDefault();
      const hidden = field.querySelector('input[type="hidden"]');
      const iso = hidden.value || todayISO();
      const { jy, jm } = jalaliFromISO(iso);
      dateState = { field, year: jy, month: jm };
      renderDatePopover();
      positionDatePopover(field);
    });
  });
}

export function attachFormEnhancements(scope = document) {
  attachMoneyInputs(scope);
  attachDatePickers(scope);
}

export function setLoading(element, label = 'در حال بارگذاری…') {
  element.innerHTML = `<div class="boot-loading"><div class="spinner"></div><p>${esc(label)}</p></div>`;
}

export function errorState(element, message, retry) {
  element.innerHTML = `<div class="error-state">
    <span class="error-icon">${icon('alert', 26)}</span>
    <h3>مشکلی پیش آمد</h3>
    <p>${esc(message)}</p>
    <button class="btn btn-primary" data-retry>تلاش دوباره</button>
  </div>`;
  element.querySelector('[data-retry]')?.addEventListener('click', retry);
}

export function openPrint(route) {
  window.open(`${window.location.origin}/#${route}`, '_blank', 'noopener');
}


export function pagination({ total, page = 1, pageSize = 15, label = 'ردیف' }) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const current = Math.min(Math.max(1, Number(page) || 1), pages);
  const start = total ? (current - 1) * pageSize + 1 : 0;
  const end = Math.min(total, current * pageSize);
  const numbers = [];
  let from = Math.max(1, current - 2);
  const to = Math.min(pages, from + 4);
  from = Math.max(1, to - 4);
  for (let i = from; i <= to; i += 1) numbers.push(i);
  return {
    page: current,
    pages,
    start,
    end,
    html: `<div class="table-foot">
      <span>نمایش ${faNum(start)} تا ${faNum(end)} از ${faNum(total)} ${label}</span>
      ${pages > 1 ? `<div class="pager">
        <button type="button" class="pager-btn" data-page="${current - 1}" ${current === 1 ? 'disabled' : ''} aria-label="صفحه قبل">${icon('chevron-right', 14)}</button>
        ${numbers.map((number) => `<button type="button" class="pager-btn ${number === current ? 'active' : ''}" data-page="${number}">${faNum(number)}</button>`).join('')}
        <button type="button" class="pager-btn" data-page="${current + 1}" ${current === pages ? 'disabled' : ''} aria-label="صفحه بعد">${icon('chevron-left', 14)}</button>
      </div>` : `<span>صفحه ${faNum(current)} از ${faNum(pages)}</span>`}
    </div>`,
  };
}

export function bindPagination(root, onPage) {
  root.querySelectorAll('[data-page]').forEach((button) => {
    button.addEventListener('click', () => {
      if (button.disabled) return;
      onPage(Number(button.dataset.page));
    });
  });
}
