import { api } from './api.js';
import { store, refreshData } from './store.js';
import {
  attachMoneyInputs,
  confirmDialog,
  dateField,
  esc,
  faNum,
  field,
  formValues,
  invoiceBadge,
  money,
  openFormModal,
  openModal,
  openPrint,
  parseAmount,
  toFa,
  toast,
} from './ui.js';
import { icon } from './icons.js';
import { PAYMENT_METHODS } from '/shared/constants.js';
import {
  currentPeriod,
  formatJalali,
  formatPeriod,
  periodDates,
  shiftPeriod,
  todayISO,
} from '/shared/jalaali.js';

const methodOptions = Object.entries(PAYMENT_METHODS).map(([value, label]) => ({ value, label }));
const accountOptions = (selected) => store.data.accounts.map((account) => ({
  value: account.id,
  label: `${account.name}${account.type === 'bank' ? ' — بانکی' : ' — نقدی'}`,
}));

function categoryOptions(selected) {
  return store.data.categories.map((category) => ({ value: category.id, label: category.title }));
}

export function periodChoices({ from = -11, to = 1 } = {}) {
  const base = currentPeriod();
  const choices = [];
  for (let i = from; i <= to; i += 1) {
    const period = shiftPeriod(base, i);
    choices.push({ value: period, label: formatPeriod(period) });
  }
  return choices.reverse();
}

function setDateField(form, name, iso) {
  const hidden = form.querySelector(`input[name="${name}"]`);
  if (!hidden) return;
  hidden.value = iso;
  const display = hidden.closest('[data-date-field]')?.querySelector('[data-date-display]');
  if (display) display.value = formatJalali(iso, 'numeric');
}

function invoiceOptionsFor(unitId, selected = '') {
  const ledger = store.ledger(unitId);
  const rows = (ledger?.timelineRows || []).filter((row) => row.remaining >= 1 || row.id === selected);
  const options = [{ value: '', label: 'بدون فاکتور — تخصیص خودکار به بدهی‌ها' }];
  for (const row of rows) {
    options.push({
      value: row.id,
      label: `${formatPeriod(row.period)} — مانده ${faNum(row.remaining)} ${store.currency}`,
    });
  }
  return options;
}

function invoiceSelect(unitId, selected = '') {
  return invoiceOptionsFor(unitId, selected).map((option) => (
    `<option value="${option.value}" data-remaining="${(store.ledger(unitId)?.timelineRows.find((row) => row.id === option.value)?.remaining) || 0}" ${option.value === selected ? 'selected' : ''}>${option.label}</option>`
  )).join('');
}

export function openUnitForm(unit = null) {
  const isEdit = Boolean(unit);
  openFormModal({
    title: isEdit ? `ویرایش واحد ${toFa(unit.number)}` : 'افزودن واحد جدید',
    subtitle: isEdit ? 'اطلاعات مالک، ساکن و شارژ واحد را ویرایش کنید' : 'مشخصات واحد و مالک را وارد کنید',
    size: 'lg',
    submitLabel: isEdit ? 'ذخیره تغییرات' : 'افزودن واحد',
    body: `
      <div class="form-grid">
        ${field({ label: 'شماره واحد', name: 'number', value: unit?.number || '', required: true, placeholder: 'مثلاً ۵' })}
        ${field({ label: 'طبقه', name: 'floor', type: 'number', value: unit?.floor ?? 1, min: 0 })}
        ${field({ label: 'متراژ (مترمربع)', name: 'area', type: 'number', value: unit?.area ?? '', min: 0, attrs: 'step="0.1"' })}
        ${field({ label: 'تعداد ساکن', name: 'residents', type: 'number', value: unit?.residents ?? 0, min: 0 })}
        <div class="form-section-title">مالک</div>
        ${field({ label: 'نام مالک', name: 'ownerName', value: unit?.ownerName || '', required: true, placeholder: 'نام و نام خانوادگی' })}
        ${field({ label: 'موبایل مالک', name: 'ownerPhone', value: unit?.ownerPhone || '', placeholder: '0912…', attrs: 'dir="ltr"' })}
        <div class="form-section-title">ساکن / مستأجر</div>
        ${field({ label: 'نام ساکن', name: 'tenantName', value: unit?.tenantName || '', placeholder: 'در صورت خالی بودن، مالک ساکن است' })}
        ${field({ label: 'موبایل ساکن', name: 'tenantPhone', value: unit?.tenantPhone || '', placeholder: '0912…', attrs: 'dir="ltr"' })}
        <div class="form-section-title">مالی</div>
        ${field({ label: 'شارژ ماهانه', name: 'monthlyCharge', type: 'money', value: unit?.monthlyCharge ?? store.settings.defaultCharge, required: true, hint: 'مبلغ پیش‌فرض برای صدور خودکار شارژ ماهانه' })}
        ${field({ label: 'مانده اولیه (بدهی پیشین)', name: 'openingBalance', type: 'money', value: unit?.openingBalance ?? 0, hint: 'اگر واحد از قبل بدهی دارد، مبلغ را وارد کنید' })}
        ${field({ label: 'وضعیت واحد', name: 'status', type: 'select', value: unit?.status || 'active', options: [{ value: 'active', label: 'فعال' }, { value: 'inactive', label: 'غیرفعال' }] })}
        ${field({ label: 'یادداشت', name: 'note', type: 'textarea', value: unit?.note || '', full: true, placeholder: 'شماره پارکینگ، انباری، توضیحات…' })}
      </div>
    `,
    onSubmit: async (form) => {
      const values = formValues(form);
      if (!values.number) throw new Error('شماره واحد را وارد کنید');
      if (!values.ownerName) throw new Error('نام مالک را وارد کنید');
      const payload = {
        number: values.number,
        floor: Number(values.floor) || 0,
        area: Number(String(values.area).replace(',', '.')) || 0,
        residents: Number(values.residents) || 0,
        monthlyCharge: parseAmount(values.monthlyCharge),
        openingBalance: parseAmount(values.openingBalance),
        ownerName: values.ownerName,
        ownerPhone: values.ownerPhone,
        tenantName: values.tenantName,
        tenantPhone: values.tenantPhone,
        status: values.status,
        note: values.note,
      };
      if (isEdit) await api.put(`/api/units/${unit.id}`, payload);
      else await api.post('/api/units', payload);
      toast(isEdit ? 'اطلاعات واحد ذخیره شد' : 'واحد جدید اضافه شد', 'success');
      await refreshData();
    },
  });
}

export function openPaymentForm({ unitId = '', invoiceId = '', amount = null } = {}) {
  if (!store.data.units.length) {
    toast('ابتدا حداقل یک واحد به ساختمان اضافه کنید', 'warning', 'واحدی وجود ندارد');
    return;
  }
  const firstUnit = unitId || store.data.units[0]?.id || '';
  const ledger = firstUnit ? store.ledger(firstUnit) : null;
  const firstInvoice = invoiceId || '';
  const remaining = (ledger?.timelineRows.find((row) => row.id === firstInvoice)?.remaining) ?? null;
  const defaultAmount = amount ?? remaining ?? '';
  const defaultAccount = store.data.accounts.find((account) => account.type === 'bank')?.id || store.data.accounts[0]?.id;
  const preUnitOptions = store.data.units.map((unit) => ({
    value: unit.id,
    label: `واحد ${toFa(unit.number)} — ${unit.ownerName || 'بدون مالک'}`,
    selected: unit.id === firstUnit,
  }));

  const modal = openFormModal({
    title: 'ثبت پرداخت',
    subtitle: 'پرداخت واحد را ثبت و به بدهی‌ها تخصیص دهید',
    submitLabel: 'ثبت پرداخت',
    body: `
      <div class="form-grid">
        ${field({ label: 'واحد', name: 'unitId', type: 'select', value: firstUnit, options: preUnitOptions, required: true })}
        ${field({ label: 'بابت فاکتور', name: 'invoiceId', type: 'select', value: firstInvoice, options: [{ value: '', label: 'انتخاب کنید…' }], hint: 'پرداخت به‌صورت خودکار از قدیمی‌ترین بدهی تسویه می‌شود' })}
        ${field({ label: 'مبلغ پرداخت', name: 'amount', type: 'money', value: defaultAmount, required: true })}
        ${dateField({ label: 'تاریخ پرداخت', name: 'date', value: todayISO(), required: true })}
        ${field({ label: 'روش پرداخت', name: 'method', type: 'select', value: 'transfer', options: methodOptions })}
        ${field({ label: 'حساب دریافت', name: 'accountId', type: 'select', value: defaultAccount, options: accountOptions(), required: true })}
        ${field({ label: 'شماره رسید', name: 'receiptNo', placeholder: 'خودکار', attrs: 'dir="ltr" inputmode="numeric"', hint: 'خالی بماند، شماره رسید خودکار صادر می‌شود' })}
        ${field({ label: 'توضیحات', name: 'note', type: 'textarea', full: true, placeholder: 'مثلاً واریز به حساب بانکی ساختمان' })}
      </div>
      <div class="form-hint-box">${icon('shield', 16)}<span>مبلغ پرداخت پس از ثبت، در موجودی صندوق و مانده واحد اعمال می‌شود. امکان چاپ رسید از فهرست پرداخت‌ها وجود دارد.</span></div>
    `,
    onSubmit: async (form) => {
      const values = formValues(form);
      const payload = {
        unitId: values.unitId,
        invoiceId: values.invoiceId || null,
        amount: parseAmount(values.amount),
        date: values.date,
        method: values.method,
        accountId: values.accountId,
        receiptNo: values.receiptNo ? Number(values.receiptNo) : undefined,
        note: values.note,
      };
      if (!payload.unitId) throw new Error('واحد را انتخاب کنید');
      if (payload.amount <= 0) throw new Error('مبلغ پرداخت باید بزرگ‌تر از صفر باشد');
      const result = await api.post('/api/payments', payload);
      toast(`پرداخت با رسید شماره ${toFa(result.payment.receiptNo)} ثبت شد`, 'success');
      await refreshData();
    },
  });

  const form = modal.root.querySelector('form');
  const unitSelect = form.querySelector('select[name="unitId"]');
  const invoiceSelectEl = form.querySelector('select[name="invoiceId"]');
  const amountInput = form.querySelector('input[name="amount"]');

  const refreshInvoices = (selected = '') => {
    invoiceSelectEl.innerHTML = invoiceSelect(unitSelect.value, selected);
    const chosen = invoiceSelectEl.selectedOptions[0];
    if (chosen?.value && chosen.dataset.remaining && Number(chosen.dataset.remaining) > 0) {
      amountInput.value = Number(chosen.dataset.remaining).toLocaleString('en-US');
    }
  };

  unitSelect.addEventListener('change', () => {
    refreshInvoices();
    amountInput.value = '';
  });
  invoiceSelectEl.addEventListener('change', () => {
    const option = invoiceSelectEl.selectedOptions[0];
    const remainingValue = Number(option?.dataset?.remaining || 0);
    if (remainingValue > 0) amountInput.value = remainingValue.toLocaleString('en-US');
  });
  refreshInvoices(firstInvoice);
}

export function openExpenseForm(expense = null) {
  const isEdit = Boolean(expense);
  const defaultCategory = expense?.categoryId || store.data.categories[0]?.id;
  const defaultAccount = expense?.accountId || store.data.accounts.find((account) => account.type === 'cash')?.id || store.data.accounts[0]?.id;
  openFormModal({
    title: isEdit ? 'ویرایش هزینه' : 'ثبت هزینه جدید',
    subtitle: 'هزینه‌های ساختمان را برای گزارش‌های مالی ثبت کنید',
    submitLabel: isEdit ? 'ذخیره تغییرات' : 'ثبت هزینه',
    body: `
      <div class="form-grid">
        ${field({ label: 'عنوان هزینه', name: 'title', value: expense?.title || '', required: true, full: true, placeholder: 'مثلاً تعمیر آسانسور' })}
        ${field({ label: 'دسته‌بندی', name: 'categoryId', type: 'select', value: defaultCategory, options: categoryOptions(), required: true })}
        ${field({ label: 'مبلغ', name: 'amount', type: 'money', value: expense?.amount ?? '', required: true })}
        ${dateField({ label: 'تاریخ هزینه', name: 'date', value: expense?.date || todayISO(), required: true })}
        ${field({ label: 'حساب پرداخت', name: 'accountId', type: 'select', value: defaultAccount, options: accountOptions(), required: true })}
        ${field({ label: 'دریافت‌کننده', name: 'payee', value: expense?.payee || '', placeholder: 'نام شرکت یا شخص' })}
        ${field({ label: 'توضیحات', name: 'note', type: 'textarea', value: expense?.note || '', full: true, placeholder: 'جزئیات هزینه…' })}
      </div>
    `,
    onSubmit: async (form) => {
      const values = formValues(form);
      const payload = {
        title: values.title,
        categoryId: values.categoryId,
        amount: parseAmount(values.amount),
        date: values.date,
        accountId: values.accountId,
        payee: values.payee,
        note: values.note,
      };
      if (!payload.title) throw new Error('عنوان هزینه را وارد کنید');
      if (payload.amount <= 0) throw new Error('مبلغ هزینه باید بزرگ‌تر از صفر باشد');
      if (isEdit) await api.put(`/api/expenses/${expense.id}`, payload);
      else await api.post('/api/expenses', payload);
      toast(isEdit ? 'هزینه ویرایش شد' : 'هزینه با موفقیت ثبت شد', 'success');
      await refreshData();
    },
  });
}

export function openTransferForm() {
  if (store.data.accounts.length < 2) {
    toast('برای انتقال وجه، حداقل دو حساب لازم است', 'warning');
    return;
  }
  const cash = store.data.accounts.find((account) => account.type === 'cash');
  const bank = store.data.accounts.find((account) => account.type === 'bank');
  openFormModal({
    title: 'انتقال بین حساب‌ها',
    subtitle: 'جابه‌جایی وجه بین صندوق نقدی و حساب بانکی',
    submitLabel: 'ثبت انتقال',
    body: `
      <div class="form-grid">
        ${field({ label: 'از حساب', name: 'fromId', type: 'select', value: bank?.id || store.data.accounts[0]?.id, options: accountOptions(), required: true })}
        ${field({ label: 'به حساب', name: 'toId', type: 'select', value: cash?.id || store.data.accounts[1]?.id, options: accountOptions(), required: true })}
        ${field({ label: 'مبلغ انتقال', name: 'amount', type: 'money', value: '', required: true })}
        ${dateField({ label: 'تاریخ انتقال', name: 'date', value: todayISO(), required: true })}
        ${field({ label: 'توضیحات', name: 'note', type: 'textarea', full: true, placeholder: 'مثلاً برداشت نقدی برای پرداخت هزینه' })}
      </div>
    `,
    onSubmit: async (form) => {
      const values = formValues(form);
      const payload = {
        fromId: values.fromId,
        toId: values.toId,
        amount: parseAmount(values.amount),
        date: values.date,
        note: values.note,
      };
      if (payload.fromId === payload.toId) throw new Error('حساب مبدأ و مقصد باید متفاوت باشند');
      if (payload.amount <= 0) throw new Error('مبلغ انتقال باید بزرگ‌تر از صفر باشد');
      await api.post('/api/transfers', payload);
      toast('انتقال بین حساب‌ها ثبت شد', 'success');
      await refreshData();
    },
  });
}

function extraItemRow() {
  const row = document.createElement('div');
  row.className = 'item-row';
  row.innerHTML = `
    <input class="input" data-extra-title placeholder="عنوان هزینه جانبی (مثلاً شارژ پارکینگ)" type="text">
    <input class="input money-input" data-extra-amount placeholder="مبلغ" inputmode="numeric" dir="ltr" type="text" data-money>
    <button type="button" class="icon-btn danger" data-remove-item aria-label="حذف ردیف">${icon('trash', 15)}</button>
  `;
  attachMoneyInputs(row);
  row.querySelector('[data-remove-item]').addEventListener('click', () => row.remove());
  return row;
}

export function openGenerateChargesForm(selectedPeriod = currentPeriod()) {
  if (!store.data.units.length) {
    toast('ابتدا حداقل یک واحد به ساختمان اضافه کنید', 'warning', 'واحدی وجود ندارد');
    return;
  }
  const dueDay = store.settings.dueDay || 10;
  const period = selectedPeriod || currentPeriod();
  const dueDate = periodDates(period, dueDay).date;
  const activeUnits = store.data.units.filter((unit) => unit.status !== 'inactive' && Number(unit.monthlyCharge) > 0);
  const baseTotal = activeUnits.reduce((sum, unit) => sum + Number(unit.monthlyCharge || 0), 0);

  const modal = openFormModal({
    title: 'صدور شارژ دوره‌ای',
    subtitle: 'برای همه واحدهای فعال فاکتور شارژ صادر می‌شود',
    submitLabel: 'صدور شارژ',
    size: 'md',
    body: `
      <div class="form-grid">
        ${field({ label: 'دوره', name: 'period', type: 'select', value: period, options: periodChoices({ from: -11, to: 1 }) })}
        ${dateField({ label: 'تاریخ صدور', name: 'issueDate', value: todayISO(), required: true })}
        ${dateField({ label: 'مهلت پرداخت', name: 'dueDate', value: dueDate, required: true })}
        ${field({ label: 'عنوان فاکتور', name: 'invoiceTitle', value: 'شارژ ماهانه', hint: 'مبلغ شارژ از پرونده هر واحد خوانده می‌شود' })}
        <div class="field full">
          <label>هزینه‌های جانبی (اختیاری)</label>
          <div class="items-editor" id="extra-items"></div>
          <button type="button" class="btn btn-ghost btn-sm" id="add-extra" style="align-self:flex-start;margin-top:8px">${icon('plus', 15)} افزودن ردیف</button>
        </div>
        <div class="field full">
          <label class="check-line"><input type="checkbox" name="includeInactive"> صدور برای واحدهای غیرفعال نیز انجام شود</label>
        </div>
      </div>
      <div class="items-total"><span>جمع تخمینی شارژ پایه</span><strong id="charge-preview">${faNum(baseTotal)} ${store.currency}</strong></div>
      <div class="form-hint-box">${icon('alert', 16)}<span>برای واحدهایی که قبلاً در این دوره فاکتور دارند، فاکتور جدید صادر نمی‌شود و در گزارش نهایی مشخص می‌گردد.</span></div>
    `,
    onSubmit: async (form) => {
      const values = formValues(form);
      const extraItems = [...form.querySelectorAll('#extra-items .item-row')].map((row) => ({
        title: row.querySelector('[data-extra-title]').value.trim(),
        amount: parseAmount(row.querySelector('[data-extra-amount]').value),
      })).filter((item) => item.title && item.amount > 0);
      const result = await api.post('/api/invoices/generate', {
        period: values.period,
        issueDate: values.issueDate,
        dueDate: values.dueDate,
        extraItems,
        includeInactive: Boolean(form.querySelector('input[name="includeInactive"]').checked),
      });
      toast(`شارژ ${formatPeriod(values.period)} برای ${faNum(result.created)} واحد صادر شد`, 'success');
      if (result.skipped?.length) toast(`${faNum(result.skipped.length)} واحد از قبل فاکتور داشت`, 'info', 'توجه');
      window.dispatchEvent(new CustomEvent('payam:period-changed', { detail: { period: values.period } }));
      await refreshData();
    },
  });

  const form = modal.root.querySelector('form');
  const container = form.querySelector('#extra-items');
  const preview = form.querySelector('#charge-preview');
  const includeInactive = form.querySelector('input[name="includeInactive"]');
  const periodSelect = form.querySelector('select[name="period"]');

  const updatePreview = () => {
    let units = store.data.units.filter((unit) => Number(unit.monthlyCharge) > 0);
    if (!includeInactive.checked) units = units.filter((unit) => unit.status !== 'inactive');
    const base = units.reduce((sum, unit) => sum + Number(unit.monthlyCharge), 0);
    const extras = [...container.querySelectorAll('.item-row')]
      .reduce((sum, row) => sum + parseAmount(row.querySelector('[data-extra-amount]').value), 0);
    preview.textContent = `${faNum(base + extras * units.length)} ${store.currency}`;
  };

  form.querySelector('#add-extra').addEventListener('click', () => {
    container.appendChild(extraItemRow());
    updatePreview();
  });
  includeInactive.addEventListener('change', updatePreview);
  container.addEventListener('input', updatePreview);
  periodSelect.addEventListener('change', () => {
    const nextDate = periodDates(periodSelect.value, dueDay).date;
    setDateField(form, 'dueDate', nextDate);
  });
}

function invoiceItemRow(item = { title: '', amount: '' }) {
  const row = document.createElement('div');
  row.className = 'item-row';
  row.innerHTML = `
    <input class="input" data-item-title type="text" placeholder="عنوان (مثلاً شارژ ماهانه)" value="${esc(item.title || '')}">
    <input class="input money-input" data-item-amount type="text" inputmode="numeric" dir="ltr" placeholder="مبلغ" value="${item.amount ? Number(item.amount).toLocaleString('en-US') : ''}" data-money>
    <button type="button" class="icon-btn danger" data-remove-item aria-label="حذف">${icon('trash', 15)}</button>
  `;
  attachMoneyInputs(row);
  row.querySelector('[data-remove-item]').addEventListener('click', () => row.remove());
  return row;
}

export function openInvoiceEditForm(invoice) {
  const unit = store.unit(invoice.unitId);
  const modal = openFormModal({
    title: `ویرایش فاکتور ${toFa(invoice.number)}`,
    subtitle: `واحد ${toFa(unit?.number || '')} — ${formatPeriod(invoice.period)}`,
    submitLabel: 'ذخیره تغییرات',
    size: 'md',
    body: `
      <div class="form-grid">
        ${dateField({ label: 'تاریخ صدور', name: 'issueDate', value: invoice.issueDate, required: true })}
        ${dateField({ label: 'مهلت پرداخت', name: 'dueDate', value: invoice.dueDate, required: true })}
        <div class="field full">
          <label>ردیف‌های فاکتور</label>
          <div class="items-editor" id="invoice-items"></div>
          <button type="button" class="btn btn-ghost btn-sm" id="add-invoice-item" style="align-self:flex-start;margin-top:8px">${icon('plus', 15)} افزودن ردیف</button>
        </div>
        ${field({ label: 'توضیحات', name: 'note', type: 'textarea', value: invoice.note || '', full: true })}
      </div>
      <div class="items-total"><span>جمع فاکتور</span><strong id="invoice-total">${faNum(invoice.items.reduce((sum, item) => sum + Number(item.amount || 0), 0))} ${store.currency}</strong></div>
    `,
    onSubmit: async (form) => {
      const values = formValues(form);
      const items = [...form.querySelectorAll('#invoice-items .item-row')].map((row) => ({
        title: row.querySelector('[data-item-title]').value.trim(),
        amount: parseAmount(row.querySelector('[data-item-amount]').value),
      })).filter((item) => item.title);
      if (!items.length) throw new Error('حداقل یک ردیف با عنوان وارد کنید');
      if (items.some((item) => item.amount <= 0)) throw new Error('مبلغ همه ردیف‌ها باید بزرگ‌تر از صفر باشد');
      await api.put(`/api/invoices/${invoice.id}`, {
        items,
        issueDate: values.issueDate,
        dueDate: values.dueDate,
        note: values.note,
      });
      toast('فاکتور ویرایش شد', 'success');
      await refreshData();
    },
  });

  const form = modal.root.querySelector('form');
  const container = form.querySelector('#invoice-items');
  const totalEl = form.querySelector('#invoice-total');
  const updateTotal = () => {
    const total = [...container.querySelectorAll('.item-row')]
      .reduce((sum, row) => sum + parseAmount(row.querySelector('[data-item-amount]').value), 0);
    totalEl.textContent = `${faNum(total)} ${store.currency}`;
  };
  for (const item of invoice.items) container.appendChild(invoiceItemRow(item));
  if (!invoice.items.length) container.appendChild(invoiceItemRow());
  form.querySelector('#add-invoice-item').addEventListener('click', () => {
    container.appendChild(invoiceItemRow());
    updateTotal();
  });
  container.addEventListener('input', updateTotal);
}

export async function openInvoiceDetails(invoiceId) {
  const invoice = store.invoice(invoiceId);
  if (!invoice) {
    toast('فاکتور پیدا نشد', 'error');
    return;
  }
  const unit = store.unit(invoice.unitId);
  const ledger = store.ledger(invoice.unitId);
  const row = ledger?.timelineRows.find((item) => item.id === invoice.id);
  const status = row?.status || 'unpaid';
  const paid = row?.paid || 0;
  const remaining = row?.remaining ?? invoice.items.reduce((sum, item) => sum + Number(item.amount || 0), 0);

  const modal = openModal({
    title: `فاکتور شماره ${toFa(invoice.number)}`,
    subtitle: `واحد ${toFa(unit?.number || '—')} — ${formatPeriod(invoice.period)}`,
    size: 'md',
    body: `
      <div class="invoice-detail">
        <div class="invoice-summary">
          <div><span>مالک واحد</span><strong>${esc(unit?.ownerName || '—')}</strong></div>
          <div><span>تاریخ صدور</span><strong>${formatJalali(invoice.issueDate)}</strong></div>
          <div><span>مهلت پرداخت</span><strong>${formatJalali(invoice.dueDate)}</strong></div>
          <div><span>وضعیت</span><strong>${invoiceBadge(status)}</strong></div>
        </div>
        <div class="table-wrap" style="margin:16px 0 0">
          <table class="data" style="min-width:100%">
            <thead><tr><th>شرح</th><th>مبلغ</th></tr></thead>
            <tbody>
              ${invoice.items.map((item) => `<tr><td>${esc(item.title)}</td><td class="num">${money(item.amount, store.currency)}</td></tr>`).join('')}
            </tbody>
          </table>
        </div>
        <div class="invoice-totals">
          <div><span>مبلغ کل</span><strong>${money(invoice.items.reduce((sum, item) => sum + Number(item.amount || 0), 0), store.currency)}</strong></div>
          <div><span>پرداخت‌شده</span><strong class="tone-credit">${money(paid, store.currency)}</strong></div>
          <div><span>مانده</span><strong class="${remaining > 0 ? 'tone-debt' : 'tone-credit'}">${money(remaining, store.currency)}</strong></div>
        </div>
        ${invoice.note ? `<p class="invoice-note">${esc(invoice.note)}</p>` : ''}
      </div>
    `,
    footer: `
      <button type="button" class="btn btn-ghost btn-sm" data-print>${icon('print', 15)} چاپ فاکتور</button>
      <span class="foot-spacer"></span>
      <button type="button" class="btn btn-ghost btn-sm" data-edit>${icon('edit', 15)} ویرایش</button>
      <button type="button" class="btn btn-ghost btn-sm danger" data-delete>${icon('trash', 15)} حذف</button>
      ${remaining > 0 ? `<button type="button" class="btn btn-primary btn-sm" data-pay>${icon('card', 15)} ثبت پرداخت</button>` : ''}
    `,
  });

  modal.footer.querySelector('[data-print]').addEventListener('click', () => openPrint(`/print/invoice/${invoice.id}`));
  modal.footer.querySelector('[data-edit]').addEventListener('click', () => {
    modal.close();
    setTimeout(() => openInvoiceEditForm(invoice), 240);
  });
  modal.footer.querySelector('[data-delete]').addEventListener('click', async () => {
    const confirmed = await confirmDialog({
      title: 'حذف فاکتور',
      message: `فاکتور شماره ${toFa(invoice.number)} حذف شود؟ این عملیات قابل بازگشت نیست.`,
      confirmLabel: 'حذف فاکتور',
    });
    if (!confirmed) return;
    try {
      await api.del(`/api/invoices/${invoice.id}`);
      toast('فاکتور حذف شد', 'success');
      modal.close();
      await refreshData();
    } catch (error) {
      toast(error.message, 'error');
    }
  });
  modal.footer.querySelector('[data-pay]')?.addEventListener('click', () => {
    modal.close();
    setTimeout(() => openPaymentForm({ unitId: invoice.unitId, invoiceId: invoice.id, amount: remaining }), 240);
  });
}


export function openInvoiceCreateForm(defaultPeriod = currentPeriod()) {
  if (!store.data.units.length) {
    toast('ابتدا حداقل یک واحد به ساختمان اضافه کنید', 'warning', 'واحدی وجود ندارد');
    return;
  }
  const firstUnit = store.data.units[0]?.id || '';
  const dueDay = store.settings.dueDay || 10;
  const initialPeriod = defaultPeriod || currentPeriod();
  const modal = openFormModal({
    title: 'ثبت فاکتور جدید',
    subtitle: 'صدور فاکتور برای یک واحد مشخص',
    submitLabel: 'ثبت فاکتور',
    size: 'md',
    body: `
      <div class="form-grid">
        ${field({ label: 'واحد', name: 'unitId', type: 'select', value: firstUnit, options: store.data.units.map((unit) => ({ value: unit.id, label: `واحد ${toFa(unit.number)} — ${unit.ownerName || 'بدون مالک'}` })), required: true })}
        ${field({ label: 'دوره', name: 'period', type: 'select', value: initialPeriod, options: periodChoices({ from: -11, to: 1 }) })}
        ${dateField({ label: 'تاریخ صدور', name: 'issueDate', value: todayISO(), required: true })}
        ${dateField({ label: 'مهلت پرداخت', name: 'dueDate', value: periodDates(initialPeriod, dueDay).date, required: true })}
        <div class="field full">
          <label>ردیف‌های فاکتور</label>
          <div class="items-editor" id="new-invoice-items"></div>
          <button type="button" class="btn btn-ghost btn-sm" id="add-new-invoice-item" style="align-self:flex-start;margin-top:8px">${icon('plus', 15)} افزودن ردیف</button>
        </div>
        ${field({ label: 'توضیحات', name: 'note', type: 'textarea', full: true })}
      </div>
      <div class="items-total"><span>جمع فاکتور</span><strong id="new-invoice-total">۰ ${store.currency}</strong></div>
    `,
    onSubmit: async (form) => {
      const values = formValues(form);
      const items = [...form.querySelectorAll('#new-invoice-items .item-row')].map((row) => ({
        title: row.querySelector('[data-item-title]').value.trim(),
        amount: parseAmount(row.querySelector('[data-item-amount]').value),
      })).filter((item) => item.title);
      if (!values.unitId) throw new Error('واحد را انتخاب کنید');
      if (!items.length) throw new Error('حداقل یک ردیف با عنوان وارد کنید');
      if (items.some((item) => item.amount <= 0)) throw new Error('مبلغ همه ردیف‌ها باید بزرگ‌تر از صفر باشد');
      await api.post('/api/invoices', {
        unitId: values.unitId,
        period: values.period,
        issueDate: values.issueDate,
        dueDate: values.dueDate,
        items,
        note: values.note,
      });
      toast('فاکتور با موفقیت ثبت شد', 'success');
      window.dispatchEvent(new CustomEvent('payam:period-changed', { detail: { period: values.period } }));
      await refreshData();
    },
  });

  const form = modal.root.querySelector('form');
  const container = form.querySelector('#new-invoice-items');
  const totalEl = form.querySelector('#new-invoice-total');
  const unitSelect = form.querySelector('select[name="unitId"]');
  const periodSelect = form.querySelector('select[name="period"]');

  const updateTotal = () => {
    const total = [...container.querySelectorAll('.item-row')]
      .reduce((sum, row) => sum + parseAmount(row.querySelector('[data-item-amount]').value), 0);
    totalEl.textContent = `${faNum(total)} ${store.currency}`;
  };

  const addRow = (item) => {
    container.appendChild(invoiceItemRow(item));
    updateTotal();
  };

  addRow({ title: 'شارژ ماهانه', amount: store.unit(firstUnit)?.monthlyCharge || '' });
  form.querySelector('#add-new-invoice-item').addEventListener('click', () => addRow({ title: '', amount: '' }));
  container.addEventListener('input', updateTotal);
  unitSelect.addEventListener('change', () => {
    const rows = container.querySelectorAll('.item-row');
    if (rows.length === 1) {
      const amountInput = rows[0].querySelector('[data-item-amount]');
      if (!parseAmount(amountInput.value)) {
        amountInput.value = Number(store.unit(unitSelect.value)?.monthlyCharge || 0).toLocaleString('en-US');
        updateTotal();
      }
    }
  });
  periodSelect.addEventListener('change', () => {
    setDateField(form, 'dueDate', periodDates(periodSelect.value, dueDay).date);
  });
}

export function openPaymentEditForm(payment) {
  const modal = openFormModal({
    title: `ویرایش پرداخت — رسید ${toFa(payment.receiptNo)}`,
    subtitle: 'مشخصات پرداخت را اصلاح کنید',
    submitLabel: 'ذخیره تغییرات',
    body: `
      <div class="form-grid">
        ${field({ label: 'واحد', name: 'unitId', type: 'select', value: payment.unitId, options: store.data.units.map((unit) => ({ value: unit.id, label: `واحد ${toFa(unit.number)} — ${unit.ownerName || 'بدون مالک'}` })), required: true })}
        ${field({ label: 'بابت فاکتور', name: 'invoiceId', type: 'select', value: payment.invoiceId || '', options: [{ value: '', label: 'تخصیص خودکار' }], hint: 'در صورت تغییر واحد، فاکتور باید متعلق به همان واحد باشد' })}
        ${field({ label: 'مبلغ پرداخت', name: 'amount', type: 'money', value: payment.amount, required: true })}
        ${dateField({ label: 'تاریخ پرداخت', name: 'date', value: payment.date, required: true })}
        ${field({ label: 'روش پرداخت', name: 'method', type: 'select', value: payment.method, options: methodOptions })}
        ${field({ label: 'حساب دریافت', name: 'accountId', type: 'select', value: payment.accountId, options: accountOptions(), required: true })}
        ${field({ label: 'شماره رسید', name: 'receiptNo', value: payment.receiptNo, attrs: 'dir="ltr" inputmode="numeric"', required: true })}
        ${field({ label: 'توضیحات', name: 'note', type: 'textarea', value: payment.note || '', full: true })}
      </div>
    `,
    onSubmit: async (form) => {
      const values = formValues(form);
      const payload = {
        unitId: values.unitId,
        invoiceId: values.invoiceId || null,
        amount: parseAmount(values.amount),
        date: values.date,
        method: values.method,
        accountId: values.accountId,
        receiptNo: Number(values.receiptNo),
        note: values.note,
      };
      if (payload.amount <= 0) throw new Error('مبلغ پرداخت باید بزرگ‌تر از صفر باشد');
      await api.put(`/api/payments/${payment.id}`, payload);
      toast('پرداخت ویرایش شد', 'success');
      await refreshData();
    },
  });

  const form = modal.root.querySelector('form');
  const unitSelect = form.querySelector('select[name="unitId"]');
  const invoiceSelectEl = form.querySelector('select[name="invoiceId"]');
  invoiceSelectEl.innerHTML = invoiceSelect(unitSelect.value, payment.invoiceId || '');
  unitSelect.addEventListener('change', () => {
    invoiceSelectEl.innerHTML = invoiceSelect(unitSelect.value, '');
  });
}
