import { store, subscribe } from './store.js';
import { errorState } from './ui.js';
import { toFa } from '/shared/format.js';
import { icon, logoMark } from './icons.js';
import { formatJalali, formatWeekday, todayISO } from '/shared/jalaali.js';
import { openPaymentForm } from './forms.js';
import * as Dashboard from './views/dashboard.js';
import * as Units from './views/units.js';
import * as UnitDetail from './views/unitDetail.js';
import * as Charges from './views/charges.js';
import * as Payments from './views/payments.js';
import * as Expenses from './views/expenses.js';
import * as Fund from './views/fund.js';
import * as Reports from './views/reports.js';
import * as Settings from './views/settings.js';
import * as PrintInvoice from './views/printInvoice.js';
import * as PrintReceipt from './views/printReceipt.js';

const outlet = document.getElementById('view');
const sidebar = document.getElementById('sidebar');
const scrim = document.getElementById('sidebar-scrim');
const sidebarContent = document.getElementById('sidebar-content');
const titleEl = document.getElementById('page-title');
const subtitleEl = document.getElementById('page-subtitle');
const themeButton = document.getElementById('theme-toggle');
const quickPay = document.getElementById('quick-pay');

document.getElementById('menu-btn').innerHTML = icon('menu', 20);

const NAV = [
  {
    section: 'مدیریت',
    items: [
      { key: 'dashboard', label: 'داشبورد', iconName: 'dashboard', href: '#/' },
      { key: 'units', label: 'واحدها', iconName: 'building', href: '#/units' },
      { key: 'charges', label: 'شارژها و فاکتورها', iconName: 'file', href: '#/charges', badge: true },
      { key: 'payments', label: 'پرداخت‌ها', iconName: 'card', href: '#/payments' },
    ],
  },
  {
    section: 'مالی',
    items: [
      { key: 'expenses', label: 'هزینه‌ها', iconName: 'receipt', href: '#/expenses' },
      { key: 'fund', label: 'صندوق و حساب‌ها', iconName: 'vault', href: '#/fund' },
      { key: 'reports', label: 'گزارش‌ها', iconName: 'chart', href: '#/reports' },
    ],
  },
  {
    section: 'سیستم',
    items: [
      { key: 'settings', label: 'تنظیمات', iconName: 'sliders', href: '#/settings' },
    ],
  },
];

const ROUTES = {
  dashboard: Dashboard,
  units: Units,
  unit: UnitDetail,
  charges: Charges,
  payments: Payments,
  expenses: Expenses,
  fund: Fund,
  reports: Reports,
  settings: Settings,
  printInvoice: PrintInvoice,
  printReceipt: PrintReceipt,
};

function applyTheme(theme) {
  document.documentElement.dataset.theme = theme;
  themeButton.innerHTML = icon(theme === 'dark' ? 'sun' : 'moon', 18);
  themeButton.setAttribute('aria-label', theme === 'dark' ? 'پوسته روشن' : 'پوسته تاریک');
}

function initTheme() {
  const saved = localStorage.getItem('payam-theme');
  const theme = saved === 'dark' ? 'dark' : 'light';
  applyTheme(theme);
  themeButton.addEventListener('click', () => {
    const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    localStorage.setItem('payam-theme', next);
    applyTheme(next);
  });
}

function overdueInvoiceCount() {
  let count = 0;
  for (const ledger of store.totals.ledgers.values()) {
    count += ledger.timelineRows.filter((row) => row.remaining > 0 && row.overdueDays > 0).length;
  }
  return count;
}

function renderSidebar(activeKey) {
  const building = store.building;
  const manager = building.managerName || 'مدیر ساختمان';
  const overdue = overdueInvoiceCount();

  sidebarContent.innerHTML = `
    <div class="brand">
      ${logoMark(44)}
      <div class="brand-text">
        <h1>پایام</h1>
        <p>مدیریت هوشمند ساختمان</p>
      </div>
    </div>
    <nav class="nav">
      ${NAV.map((section) => `
        <p class="nav-label">${section.section}</p>
        ${section.items.map((item) => `
          <a class="nav-item ${item.key === activeKey ? 'active' : ''}" href="${item.href}" data-nav>
            ${icon(item.iconName, 19)}
            <span>${item.label}</span>
            ${item.badge && overdue > 0 ? `<span class="nav-badge" title="${overdue} فاکتور معوق">${faNum(overdue)}</span>` : ''}
          </a>
        `).join('')}
      `).join('')}
    </nav>
    <div class="sidebar-spacer"></div>
    <div class="sidebar-building">
      <span class="sb-icon">${icon('building', 18)}</span>
      <div>
        <strong>${escHtml(building.name)}</strong>
        <span>${escHtml(manager)}</span>
      </div>
    </div>
    <div class="sidebar-foot">
      <span><i class="dot"></i>ذخیره‌سازی محلی</span>
      <span>نسخه ۱٫۰</span>
    </div>
  `;

  sidebarContent.querySelectorAll('[data-nav]').forEach((link) => {
    link.addEventListener('click', closeSidebar);
  });
}

function escHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function faNum(value) {
  const digits = '۰۱۲۳۴۵۶۷۸۹';
  return String(value).replace(/\d/g, (digit) => digits[Number(digit)]);
}

function closeSidebar() {
  document.body.classList.remove('sidebar-open');
  scrim.hidden = true;
}

function openSidebar() {
  document.body.classList.add('sidebar-open');
  scrim.hidden = false;
}

function parseRoute() {
  const raw = (window.location.hash || '#/').replace(/^#\/?/, '');
  const [pathname] = raw.split('?');
  const parts = pathname.split('/').filter(Boolean);
  if (!parts.length) return { key: 'dashboard', view: Dashboard, params: {}, activeKey: 'dashboard' };
  if (parts[0] === 'units') {
    if (parts[1]) return { key: 'unit', view: UnitDetail, params: { id: parts[1] }, activeKey: 'units' };
    return { key: 'units', view: Units, params: {}, activeKey: 'units' };
  }
  if (parts[0] === 'print' && parts[1] === 'invoice' && parts[2]) {
    return { key: 'printInvoice', view: PrintInvoice, params: { id: parts[2] }, activeKey: '' };
  }
  if (parts[0] === 'print' && parts[1] === 'receipt' && parts[2]) {
    return { key: 'printReceipt', view: PrintReceipt, params: { id: parts[2] }, activeKey: '' };
  }
  const simple = {
    charges: { key: 'charges', view: Charges, activeKey: 'charges' },
    payments: { key: 'payments', view: Payments, activeKey: 'payments' },
    expenses: { key: 'expenses', view: Expenses, activeKey: 'expenses' },
    fund: { key: 'fund', view: Fund, activeKey: 'fund' },
    reports: { key: 'reports', view: Reports, activeKey: 'reports' },
    settings: { key: 'settings', view: Settings, activeKey: 'settings' },
  };
  if (simple[parts[0]]) return { ...simple[parts[0]], params: {} };
  return { key: 'dashboard', view: Dashboard, params: {}, activeKey: 'dashboard' };
}

let renderToken = 0;
let currentKey = '';

async function renderRoute({ preserveScroll = false } = {}) {
  const route = parseRoute();
  const token = ++renderToken;
  const isPrint = route.key.startsWith('print');
  const previousScroll = window.scrollY;
  const routeChanged = currentKey !== route.key + JSON.stringify(route.params);
  currentKey = route.key + JSON.stringify(route.params);

  document.body.classList.toggle('print-mode', isPrint);
  if (!isPrint) renderSidebar(route.activeKey);

  if (!isPrint) {
    titleEl.textContent = route.view.title || 'پایام';
    subtitleEl.textContent = route.view.subtitle || store.building.name;
  } else {
    titleEl.textContent = route.view.title || 'چاپ';
    subtitleEl.textContent = '';
  }

  try {
    await route.view.render(outlet, route.params);
    if (token !== renderToken) return;

    if (route.key === 'unit') {
      const unit = store.unit(route.params.id);
      if (unit) {
        titleEl.textContent = `پرونده واحد ${toFa(unit.number)}`;
        subtitleEl.textContent = unit.ownerName ? `مالک: ${unit.ownerName}` : 'جزئیات واحد';
      }
    }
    if (!isPrint) document.title = `${route.view.title || 'داشبورد'} | پایام — مدیریت ساختمان`;

    if (preserveScroll && !routeChanged) window.scrollTo(0, previousScroll);
    else window.scrollTo(0, 0);
  } catch (error) {
    if (token !== renderToken) return;
    console.error(error);
    errorState(outlet, error.message || 'بارگذاری صفحه انجام نشد', () => renderRoute());
  }
}

document.getElementById('menu-btn').addEventListener('click', openSidebar);
scrim.addEventListener('click', closeSidebar);
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && document.body.classList.contains('sidebar-open')) closeSidebar();
});
window.addEventListener('resize', () => {
  if (window.innerWidth > 1120) closeSidebar();
});

document.getElementById('today-chip').innerHTML = `${icon('calendar', 15)} <span>${formatWeekday(todayISO())} ${formatJalali(todayISO())}</span>`;

document.querySelector('.btn-icon-slot[data-icon="plus"]').innerHTML = icon('plus', 16);
quickPay.addEventListener('click', () => openPaymentForm());

async function boot() {
  initTheme();
  try {
    await store.load();
  } catch (error) {
    errorState(outlet, 'ارتباط با سرور برقرار نشد. مطمئن شوید نرم‌افزار در حال اجراست.', () => window.location.reload());
    return;
  }
  subscribe(() => renderRoute({ preserveScroll: true }));
  await renderRoute();
}

window.addEventListener('hashchange', () => renderRoute());

boot();
