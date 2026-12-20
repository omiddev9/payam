import { api } from '../api.js';
import { store, refreshData } from '../store.js';
import {
  confirmDialog,
  esc,
  faNum,
  field,
  toFa,
  formatFileSize,
  formValues,
  money,
  openFormModal,
  toast,
} from '../ui.js';
import { icon } from '../icons.js';
import { ACCOUNT_TYPES } from '/shared/constants.js';
import { formatJalali } from '/shared/jalaali.js';

export const title = 'تنظیمات';
export const subtitle = 'اطلاعات ساختمان، دسته‌بندی‌ها، حساب‌ها و پشتیبان‌گیری';

const BACKUP_LABELS = {
  auto: 'خودکار',
  manual: 'دستی',
  'before-import': 'قبل از بازیابی فایل',
  'before-reset': 'قبل از بازنشانی',
  'before-restore': 'قبل از بازیابی نسخه',
  'first-run': 'اولین اجرا',
};

function localISODate(iso) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return String(iso || '').slice(0, 10);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function formatTime(iso) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return `${toFa(String(date.getHours()).padStart(2, '0'))}:${toFa(String(date.getMinutes()).padStart(2, '0'))}`;
}

function backupLabel(name) {
  const trimmed = name.replace(/\.json$/, '');
  const suffix = trimmed.split('-').slice(-2).join('-');
  if (trimmed.endsWith('first-run')) return BACKUP_LABELS['first-run'];
  if (trimmed.endsWith('before-import')) return BACKUP_LABELS['before-import'];
  if (trimmed.endsWith('before-reset')) return BACKUP_LABELS['before-reset'];
  if (trimmed.endsWith('before-restore')) return BACKUP_LABELS['before-restore'];
  if (trimmed.endsWith('auto')) return BACKUP_LABELS.auto;
  if (trimmed.endsWith('manual')) return BACKUP_LABELS.manual;
  return suffix;
}

function categoryForm(category = null) {
  const isEdit = Boolean(category);
  openFormModal({
    title: isEdit ? 'ویرایش دسته‌بندی' : 'افزودن دسته‌بندی',
    submitLabel: isEdit ? 'ذخیره' : 'افزودن',
    size: 'sm',
    body: `<div class="form-grid">
      ${field({ label: 'عنوان دسته‌بندی', name: 'title', value: category?.title || '', required: true, full: true, placeholder: 'مثلاً تعمیرات' })}
      ${field({ label: 'رنگ', name: 'color', type: 'color', value: category?.color || '#0f766e', full: true })}
    </div>`,
    onSubmit: async (form) => {
      const values = formValues(form);
      if (!values.title) throw new Error('عنوان دسته‌بندی را وارد کنید');
      if (isEdit) await api.put(`/api/categories/${category.id}`, values);
      else await api.post('/api/categories', values);
      toast(isEdit ? 'دسته‌بندی ویرایش شد' : 'دسته‌بندی اضافه شد', 'success');
      await refreshData();
    },
  });
}

function accountForm(account = null) {
  const isEdit = Boolean(account);
  openFormModal({
    title: isEdit ? 'ویرایش حساب' : 'افزودن حساب',
    subtitle: 'صندوق نقدی یا حساب بانکی ساختمان',
    submitLabel: isEdit ? 'ذخیره' : 'افزودن',
    size: 'sm',
    body: `<div class="form-grid">
      ${field({ label: 'نام حساب', name: 'name', value: account?.name || '', required: true, full: true, placeholder: 'مثلاً حساب بانک ملت' })}
      ${field({ label: 'نوع حساب', name: 'type', type: 'select', value: account?.type || 'bank', options: Object.entries(ACCOUNT_TYPES).map(([value, label]) => ({ value, label })) })}
      ${field({ label: 'موجودی اولیه', name: 'openingBalance', type: 'money', value: account?.openingBalance ?? 0 })}
      ${field({ label: 'توضیحات', name: 'note', type: 'textarea', value: account?.note || '', full: true })}
    </div>`,
    onSubmit: async (form) => {
      const values = formValues(form);
      if (!values.name) throw new Error('نام حساب را وارد کنید');
      const payload = { ...values, openingBalance: Number(String(values.openingBalance).replace(/[^\d.-]/g, '')) || 0 };
      if (isEdit) await api.put(`/api/accounts/${account.id}`, payload);
      else await api.post('/api/accounts', payload);
      toast(isEdit ? 'حساب ویرایش شد' : 'حساب اضافه شد', 'success');
      await refreshData();
    },
  });
}

export async function render(root) {
  const building = store.building;
  const settings = store.settings;
  const accounts = [...store.totals.accounts.values()];
  const dataDir = store.meta?.dataDir || 'data';
  const backupsResponse = await api.get('/api/backups').catch(() => ({ backups: [], storage: { size: 0, backupCount: 0 } }));
  const backups = backupsResponse.backups || [];
  const storage = backupsResponse.storage || {};

  root.innerHTML = `
    <div class="settings-grid">
      <div class="settings-stack">
        <section class="card settings-card">
          <div class="card-head">
            <div><h3>اطلاعات ساختمان</h3><p class="card-sub">این اطلاعات در فاکتورها و گزارش‌های چاپی استفاده می‌شود</p></div>
            <span class="stat-icon">${icon('building', 18)}</span>
          </div>
          <form class="settings-form" data-building-form>
            <div class="form-grid">
              ${field({ label: 'نام ساختمان', name: 'name', value: building.name, required: true })}
              ${field({ label: 'شهر', name: 'city', value: building.city || '' })}
              ${field({ label: 'نشانی', name: 'address', value: building.address || '', full: true })}
              ${field({ label: 'نام مدیر', name: 'managerName', value: building.managerName || '' })}
              ${field({ label: 'شماره تماس مدیر', name: 'managerPhone', value: building.managerPhone || '', attrs: 'dir="ltr"' })}
              ${field({ label: 'ایمیل', name: 'managerEmail', type: 'email', value: building.managerEmail || '', attrs: 'dir="ltr"' })}
              ${field({ label: 'یادداشت', name: 'notes', type: 'textarea', value: building.notes || '', full: true })}
            </div>
            <div class="settings-actions"><button class="btn btn-primary" type="submit">${icon('check', 16)} ذخیره اطلاعات</button></div>
          </form>
        </section>

        <section class="card settings-card">
          <div class="card-head">
            <div><h3>تنظیمات مالی</h3><p class="card-sub">پیش‌فرض‌های صدور شارژ و واحد پول</p></div>
            <span class="stat-icon violet">${icon('sliders', 18)}</span>
          </div>
          <form class="settings-form" data-settings-form>
            <div class="form-grid">
              ${field({ label: 'واحد پول', name: 'currency', value: settings.currency || 'تومان', required: true })}
              ${field({ label: 'شارژ ماهانه پیش‌فرض', name: 'defaultCharge', type: 'money', value: settings.defaultCharge ?? 0, hint: 'برای واحدهای جدید استفاده می‌شود' })}
              ${field({ label: 'روز مهلت پرداخت', name: 'dueDay', type: 'number', value: settings.dueDay ?? 10, min: 1, max: 28, hint: 'بین ۱ تا ۲۸ هر ماه شمسی' })}
              ${field({ label: 'پیش‌شماره فاکتور', name: 'invoicePrefix', value: settings.invoicePrefix || 'ش' })}
            </div>
            <div class="settings-actions"><button class="btn btn-primary" type="submit">${icon('check', 16)} ذخیره تنظیمات</button></div>
          </form>
        </section>

        <section class="card settings-card">
          <div class="card-head">
            <div><h3>داده‌ها و پشتیبان‌گیری</h3><p class="card-sub">ذخیره‌سازی محلی در فایل JSON با نسخه پشتیبان خودکار</p></div>
            <span class="stat-icon">${icon('database', 18)}</span>
          </div>
          <div class="toolbar" style="margin-bottom:12px">
            <button class="btn btn-primary btn-sm" type="button" data-backup-now>${icon('shield', 15)} پشتیبان‌گیری الان</button>
            <a class="btn btn-ghost btn-sm" href="/api/export" download>${icon('download', 15)} دانلود کامل JSON</a>
            <button class="btn btn-ghost btn-sm" type="button" data-import>${icon('upload', 15)} بازیابی از فایل</button>
            <input type="file" accept=".json,application/json" data-import-file hidden>
          </div>
          <div class="storage-bar">
            <span class="badge badge-success"><i></i>ذخیره‌سازی محلی</span>
            <span>حجم داده: ${formatFileSize(storage.size || 0)}</span>
            <span>${faNum(storage.backupCount || backups.length)} نسخه پشتیبان</span>
            ${storage.modifiedAt ? `<span>آخرین تغییر: ${formatJalali(localISODate(storage.modifiedAt))}</span>` : ''}
          </div>
          <div class="backup-list" style="margin-top:12px">
            ${backups.length ? backups.map((backup) => `
              <div class="backup-item">
                <span class="backup-icon">${icon('database', 15)}</span>
                <div class="backup-info">
                  <strong>${esc(backupLabel(backup.name))} — ${formatJalali(localISODate(backup.createdAt))}، ساعت ${formatTime(backup.createdAt)}</strong>
                  <span class="backup-filename" title="${esc(backup.name)}">${esc(backup.name)} — ${formatFileSize(backup.size)}</span>
                </div>
                <div class="row-actions">
                  <a class="icon-btn sm" href="/api/backups/${encodeURIComponent(backup.name)}/download" title="دانلود" aria-label="دانلود">${icon('download', 14)}</a>
                  <button class="icon-btn sm" type="button" data-restore="${esc(backup.name)}" title="بازیابی" aria-label="بازیابی">${icon('refresh', 14)}</button>
                  <button class="icon-btn sm danger" type="button" data-delete-backup="${esc(backup.name)}" title="حذف" aria-label="حذف">${icon('trash', 14)}</button>
                </div>
              </div>
            `).join('') : '<p class="hint">هنوز نسخه پشتیبانی ساخته نشده است.</p>'}
          </div>
          <p class="hint" style="margin-top:10px">پیش از هر تغییر، یک نسخه پشتیبان خودکار (حداکثر هر ۳۰ دقیقه) و پیش از بازیابی یا بازنشانی، نسخه دستی ساخته می‌شود. فایل‌ها در پوشه data/backups نگهداری می‌شوند.</p>
        </section>

        <section class="card settings-card danger-zone">
          <div class="card-head">
            <div><h3>منطقه خطر</h3><p class="card-sub">عملیات زیر داده‌ها را تغییر می‌دهند؛ با احتیاط استفاده کنید</p></div>
            <span class="stat-icon rose">${icon('alert', 18)}</span>
          </div>
          <div class="danger-row">
            <div><strong>بازنشانی به داده‌های نمونه</strong><span>داده‌های فعلی جایگزین نمونه اولیه می‌شوند (پشتیبان گرفته می‌شود).</span></div>
            <button class="btn btn-ghost btn-sm" type="button" data-reset-demo>${icon('refresh', 15)} بازنشانی نمونه</button>
          </div>
          <div class="danger-row">
            <div><strong>پاک کردن همه داده‌ها</strong><span>واحدها، فاکتورها، پرداخت‌ها و هزینه‌ها حذف می‌شوند. این عملیات قابل بازگشت نیست.</span></div>
            <button class="btn btn-danger btn-sm" type="button" data-reset-empty>${icon('trash', 15)} پاک کردن همه</button>
          </div>
        </section>
      </div>

      <div class="settings-stack">
        <section class="card settings-card">
          <div class="card-head">
            <div><h3>دسته‌بندی هزینه‌ها</h3><p class="card-sub">${faNum(store.data.categories.length)} دسته‌بندی</p></div>
            <button class="icon-btn sm" type="button" data-add-category title="افزودن" aria-label="افزودن">${icon('plus', 16)}</button>
          </div>
          <div class="settings-list">
            ${store.data.categories.map((category) => `
              <div class="settings-list-item">
                <i class="cat-dot" style="background:${esc(category.color)}"></i>
                <span class="name">${esc(category.title)}</span>
                <button class="icon-btn sm" type="button" data-edit-category="${category.id}" title="ویرایش" aria-label="ویرایش">${icon('edit', 14)}</button>
                <button class="icon-btn sm danger" type="button" data-delete-category="${category.id}" title="حذف" aria-label="حذف">${icon('trash', 14)}</button>
              </div>
            `).join('')}
          </div>
        </section>

        <section class="card settings-card">
          <div class="card-head">
            <div><h3>حساب‌ها</h3><p class="card-sub">${faNum(accounts.length)} حساب فعال</p></div>
            <button class="icon-btn sm" type="button" data-add-account title="افزودن" aria-label="افزودن">${icon('plus', 16)}</button>
          </div>
          <div class="settings-list">
            ${accounts.map((account) => `
              <div class="settings-list-item">
                <span class="stat-icon" style="width:30px;height:30px;border-radius:9px">${icon(account.type === 'bank' ? 'bank' : 'vault', 15)}</span>
                <span class="name">${esc(account.name)}<span class="meta" style="display:block">${account.type === 'bank' ? 'بانکی' : 'نقدی'} — ${money(account.balance, store.currency)}</span></span>
                <button class="icon-btn sm" type="button" data-edit-account="${account.id}" title="ویرایش" aria-label="ویرایش">${icon('edit', 14)}</button>
                <button class="icon-btn sm danger" type="button" data-delete-account="${account.id}" title="حذف" aria-label="حذف">${icon('trash', 14)}</button>
              </div>
            `).join('')}
          </div>
        </section>

        <section class="card settings-card">
          <div class="card-head">
            <div><h3>درباره پایام</h3><p class="card-sub">نسخه ۱٫۰٫۰</p></div>
            <span class="stat-icon">${icon('sparkles', 18)}</span>
          </div>
          <div class="info-list">
            <div class="info-row"><span class="info-label">${icon('home', 14)} ساختمان</span><span class="info-value">${esc(building.name)}</span></div>
            <div class="info-row"><span class="info-label">${icon('users', 14)} مدیر</span><span class="info-value">${esc(building.managerName || '—')}</span></div>
            <div class="info-row"><span class="info-label">${icon('database', 14)} محل داده‌ها</span><span class="info-value" dir="ltr" style="text-align:left;overflow-wrap:anywhere">${esc(dataDir)}/db.json</span></div>
            <div class="info-row"><span class="info-label">${icon('shield', 14)} دسترسی</span><span class="info-value">فقط روی همین سیستم (127.0.0.1)</span></div>
          </div>
          <p class="hint" style="margin-top:10px">پایام یک نرم‌افزار مدیریت ساختمان است برای واحدها، شارژ ماهانه، پرداخت‌ها، هزینه‌ها، صندوق و گزارش‌های مالی. داده‌ها به‌صورت محلی و بدون نیاز به اینترنت ذخیره می‌شوند.</p>
        </section>
      </div>
    </div>
  `;

  const buildingForm = root.querySelector('[data-building-form]');
  buildingForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    const values = formValues(buildingForm);
    if (!values.name) {
      toast('نام ساختمان را وارد کنید', 'error');
      return;
    }
    try {
      await api.put('/api/building', values);
      toast('اطلاعات ساختمان ذخیره شد', 'success');
      await refreshData();
    } catch (error) {
      toast(error.message, 'error');
    }
  });

  const settingsForm = root.querySelector('[data-settings-form]');
  settingsForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    const values = formValues(settingsForm);
    try {
      await api.put('/api/settings', {
        ...values,
        defaultCharge: Number(String(values.defaultCharge).replace(/[^\d.-]/g, '')) || 0,
        dueDay: Number(values.dueDay) || 10,
      });
      toast('تنظیمات مالی ذخیره شد', 'success');
      await refreshData();
    } catch (error) {
      toast(error.message, 'error');
    }
  });

  root.querySelector('[data-add-category]').addEventListener('click', () => categoryForm());
  root.querySelectorAll('[data-edit-category]').forEach((button) => {
    button.addEventListener('click', () => {
      const category = store.category(button.dataset.editCategory);
      if (category) categoryForm(category);
    });
  });
  root.querySelectorAll('[data-delete-category]').forEach((button) => {
    button.addEventListener('click', async () => {
      const category = store.category(button.dataset.deleteCategory);
      if (!category) return;
      const confirmed = await confirmDialog({
        title: 'حذف دسته‌بندی',
        message: `دسته‌بندی «${category.title}» حذف شود؟ اگر در هزینه‌ها استفاده شده باشد، حذف انجام نمی‌شود.`,
        confirmLabel: 'حذف',
      });
      if (!confirmed) return;
      try {
        await api.del(`/api/categories/${category.id}`);
        toast('دسته‌بندی حذف شد', 'success');
        await refreshData();
      } catch (error) {
        toast(error.message, 'error');
      }
    });
  });

  root.querySelector('[data-add-account]').addEventListener('click', () => accountForm());
  root.querySelectorAll('[data-edit-account]').forEach((button) => {
    button.addEventListener('click', () => {
      const account = store.account(button.dataset.editAccount);
      if (account) accountForm(account);
    });
  });
  root.querySelectorAll('[data-delete-account]').forEach((button) => {
    button.addEventListener('click', async () => {
      const account = store.account(button.dataset.deleteAccount);
      if (!account) return;
      const confirmed = await confirmDialog({
        title: 'حذف حساب',
        message: `حساب «${account.name}» حذف شود؟ حساب‌هایی که تراکنش دارند قابل حذف نیستند.`,
        confirmLabel: 'حذف حساب',
      });
      if (!confirmed) return;
      try {
        await api.del(`/api/accounts/${account.id}`);
        toast('حساب حذف شد', 'success');
        await refreshData();
      } catch (error) {
        toast(error.message, 'error');
      }
    });
  });

  root.querySelector('[data-backup-now]').addEventListener('click', async () => {
    try {
      await api.post('/api/backups', {});
      toast('نسخه پشتیبان ساخته شد', 'success');
      await refreshData();
    } catch (error) {
      toast(error.message, 'error');
    }
  });

  const importInput = root.querySelector('[data-import-file]');
  root.querySelector('[data-import]').addEventListener('click', () => importInput.click());
  importInput.addEventListener('change', async () => {
    const file = importInput.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const data = JSON.parse(text);
      if (!data || !Array.isArray(data.units) || !Array.isArray(data.invoices)) {
        throw new Error('فایل انتخاب‌شده مربوط به پایام نیست');
      }
      const confirmed = await confirmDialog({
        title: 'بازیابی داده‌ها',
        message: 'داده‌های فعلی با محتوای این فایل جایگزین می‌شوند. از وضعیت فعلی به‌صورت خودکار پشتیبان گرفته می‌شود. ادامه می‌دهید؟',
        confirmLabel: 'بازیابی',
        tone: 'primary',
      });
      if (!confirmed) {
        importInput.value = '';
        return;
      }
      await api.post('/api/import', data);
      toast('داده‌ها از فایل بازیابی شد', 'success');
      importInput.value = '';
      await refreshData();
    } catch (error) {
      toast(error.message, 'error');
      importInput.value = '';
    }
  });

  root.querySelectorAll('[data-restore]').forEach((button) => {
    button.addEventListener('click', async () => {
      const name = button.dataset.restore;
      const confirmed = await confirmDialog({
        title: 'بازیابی نسخه پشتیبان',
        message: `نسخه «${name}» بازیابی شود؟ داده‌های فعلی ابتدا پشتیبان‌گیری می‌شوند.`,
        confirmLabel: 'بازیابی',
        tone: 'primary',
      });
      if (!confirmed) return;
      try {
        await api.post(`/api/backups/${encodeURIComponent(name)}/restore`, {});
        toast('داده‌ها بازیابی شد', 'success');
        await refreshData();
      } catch (error) {
        toast(error.message, 'error');
      }
    });
  });

  root.querySelectorAll('[data-delete-backup]').forEach((button) => {
    button.addEventListener('click', async () => {
      const name = button.dataset.deleteBackup;
      const confirmed = await confirmDialog({
        title: 'حذف نسخه پشتیبان',
        message: `فایل «${name}» حذف شود؟`,
        confirmLabel: 'حذف فایل',
      });
      if (!confirmed) return;
      try {
        await api.del(`/api/backups/${encodeURIComponent(name)}`);
        toast('نسخه پشتیبان حذف شد', 'success');
        await refreshData();
      } catch (error) {
        toast(error.message, 'error');
      }
    });
  });

  root.querySelector('[data-reset-demo]').addEventListener('click', async () => {
    const confirmed = await confirmDialog({
      title: 'بازنشانی داده‌های نمونه',
      message: 'همه داده‌های فعلی با داده‌های نمونه جایگزین می‌شوند. ابتدا یک نسخه پشتیبان ساخته می‌شود. ادامه می‌دهید؟',
      confirmLabel: 'بازنشانی',
      tone: 'primary',
    });
    if (!confirmed) return;
    try {
      await api.post('/api/reset', { mode: 'demo' });
      toast('داده‌های نمونه بازنشانی شد', 'success');
      await refreshData();
    } catch (error) {
      toast(error.message, 'error');
    }
  });

  root.querySelector('[data-reset-empty]').addEventListener('click', async () => {
    const confirmed = await confirmDialog({
      title: 'پاک کردن همه داده‌ها',
      message: 'همه واحدها، فاکتورها، پرداخت‌ها و هزینه‌ها پاک می‌شوند. این عملیات فقط با بازیابی نسخه پشتیبان قابل بازگشت است. مطمئن هستید؟',
      confirmLabel: 'بله، همه را پاک کن',
    });
    if (!confirmed) return;
    try {
      await api.post('/api/reset', { mode: 'empty' });
      toast('همه داده‌ها پاک شد', 'success');
      await refreshData();
    } catch (error) {
      toast(error.message, 'error');
    }
  });
}
