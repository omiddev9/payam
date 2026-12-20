import { randomUUID } from 'node:crypto';
import {
  currentPeriod,
  formatPeriod,
  periodDates,
  shiftPeriod,
  todayISO,
} from '../shared/jalaali.js';

const uid = (prefix) => `${prefix}_${randomUUID().replace(/-/g, '').slice(0, 10)}`;

const pad = (n) => String(n).padStart(2, '0');

export function addDays(iso, days) {
  const [gy, gm, gd] = iso.split('-').map(Number);
  const date = new Date(Date.UTC(gy, gm - 1, gd + days));
  return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`;
}

const defaultCategories = () => [
  { id: 'cat_security', title: 'نگهبانی و سرایدار', color: '#6366f1' },
  { id: 'cat_cleaning', title: 'نظافت', color: '#14b8a6' },
  { id: 'cat_repair', title: 'تعمیرات', color: '#f59e0b' },
  { id: 'cat_utility', title: 'آب، برق و گاز مشترک', color: '#0ea5e9' },
  { id: 'cat_elevator', title: 'آسانسور', color: '#8b5cf6' },
  { id: 'cat_garden', title: 'فضای سبز', color: '#22c55e' },
  { id: 'cat_other', title: 'سایر', color: '#64748b' },
];

const defaultAccounts = () => [
  { id: 'acc_cash', name: 'صندوق نقدی', type: 'cash', openingBalance: 0, note: '' },
  { id: 'acc_bank', name: 'حساب بانکی', type: 'bank', openingBalance: 0, note: '' },
];

const defaultBuilding = () => ({
  name: 'مجتمع مسکونی پارسیان',
  address: 'تهران، خیابان ولیعصر، کوچه بهار، پلاک ۱۲',
  city: 'تهران',
  managerName: 'رضا محمدی',
  managerPhone: '09121234567',
  managerEmail: '',
  notes: 'ساختمان ۸ واحدی با پارکینگ و انباری',
});

const defaultSettings = () => ({
  currency: 'تومان',
  defaultCharge: 2_500_000,
  dueDay: 10,
  invoicePrefix: 'ش',
});

export function createEmptyDB() {
  return {
    schemaVersion: 1,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    building: defaultBuilding(),
    settings: defaultSettings(),
    units: [],
    invoices: [],
    payments: [],
    expenses: [],
    transfers: [],
    categories: defaultCategories(),
    accounts: defaultAccounts(),
    activity: [],
  };
}

const unitSeeds = [
  { number: '1', floor: 1, area: 78, residents: 2, monthlyCharge: 2_300_000, ownerName: 'علی رضایی', ownerPhone: '09121234501', tenantName: '', tenantPhone: '', note: 'پارکینگ ۱ — انباری ۱' },
  { number: '2', floor: 1, area: 92, residents: 4, monthlyCharge: 2_600_000, ownerName: 'مریم حسینی', ownerPhone: '09121234502', tenantName: '', tenantPhone: '', note: 'پارکینگ ۲ — انباری ۲' },
  { number: '3', floor: 2, area: 88, residents: 3, monthlyCharge: 2_500_000, ownerName: 'محمد کریمی', ownerPhone: '09121234503', tenantName: '', tenantPhone: '', note: 'پارکینگ ۳ — انباری ۳' },
  { number: '4', floor: 2, area: 105, residents: 4, monthlyCharge: 2_900_000, ownerName: 'سعید احمدی', ownerPhone: '09121234504', tenantName: 'فرهاد نیک‌پور', tenantPhone: '09121234544', note: 'واحد اجاره‌ای — پارکینگ ۴' },
  { number: '5', floor: 3, area: 81, residents: 2, monthlyCharge: 2_400_000, ownerName: 'زهرا موسوی', ownerPhone: '09121234505', tenantName: '', tenantPhone: '', note: 'پارکینگ ۵ — انباری ۵' },
  { number: '6', floor: 3, area: 97, residents: 3, monthlyCharge: 2_700_000, ownerName: 'امیر تهرانی', ownerPhone: '09121234506', tenantName: '', tenantPhone: '', note: 'پارکینگ ۶ — انباری ۶' },
  { number: '7', floor: 4, area: 110, residents: 5, monthlyCharge: 3_100_000, ownerName: 'نگار شریفی', ownerPhone: '09121234507', tenantName: '', tenantPhone: '', note: 'پنتهوس — پارکینگ ۷ و ۸' },
  { number: '8', floor: 4, area: 84, residents: 0, monthlyCharge: 2_300_000, ownerName: 'حسین نادری', ownerPhone: '09121234508', tenantName: '', tenantPhone: '', note: 'واحد خالی — در حال فروش' },
];

export function createDemoDB() {
  const db = createEmptyDB();
  db.building.notes = 'ساختمان ۸ واحدی با پارکینگ و انباری — مدیریت: رضا محمدی';
  db.createdAt = new Date().toISOString();

  db.accounts = [
    { id: 'acc_cash', name: 'صندوق نقدی', type: 'cash', openingBalance: 12_000_000, note: 'نقد نزد مدیر ساختمان' },
    { id: 'acc_bank', name: 'حساب بانکی', type: 'bank', openingBalance: 65_000_000, note: 'بانک ملت — حساب مشترک ساختمان' },
  ];

  db.units = unitSeeds.map((seed, index) => ({
    id: `unit_${index + 1}`,
    number: seed.number,
    floor: seed.floor,
    area: seed.area,
    residents: seed.residents,
    monthlyCharge: seed.monthlyCharge,
    ownerName: seed.ownerName,
    ownerPhone: seed.ownerPhone,
    tenantName: seed.tenantName,
    tenantPhone: seed.tenantPhone,
    status: 'active',
    openingBalance: 0,
    note: seed.note,
    createdAt: new Date(Date.now() - (40 - index) * 86_400_000).toISOString(),
  }));

  const settings = db.settings;
  const period = currentPeriod();
  const periods = [shiftPeriod(period, -5), shiftPeriod(period, -4), shiftPeriod(period, -3), shiftPeriod(period, -2), shiftPeriod(period, -1), period];
  const today = todayISO();
  let invoiceNumber = 1001;
  let receiptNumber = 5001;

  const pattern = {
    0: [1, 1, 1, 1, 1, 1],
    1: [1, 1, 1, 1, 1, 1],
    2: [1, 1, 1, 1, 0.5, 1],
    3: [1, 1, 1, 1, 1, 0.4],
    4: [1, 1, 1, 0.5, 1, 1],
    5: [1, 1, 1, 0, 0.5, 0],
    6: [1, 0, 0, 0, 0, 0],
    7: [1, 1, 0, 0, 0, 0],
  };

  periods.forEach((periodKey, periodIndex) => {
    const { start, date: dueDate } = periodDates(periodKey, settings.dueDay);
    const isCurrent = periodIndex === periods.length - 1;
    db.units.forEach((unit, unitIndex) => {
      const invoiceId = uid('inv');
      const invoice = {
        id: invoiceId,
        number: invoiceNumber,
        unitId: unit.id,
        period: periodKey,
        issueDate: start,
        dueDate,
        items: [
          { title: 'شارژ ماهانه', amount: unit.monthlyCharge },
          { title: 'سهم هزینه‌های مشترک', amount: 0 },
        ].filter((item) => item.amount > 0),
        note: '',
        createdAt: `${start}T08:00:00.000Z`,
      };
      invoiceNumber += 1;
      db.invoices.push(invoice);

      const ratio = pattern[unitIndex][periodIndex];
      if (ratio <= 0) return;

      const amount = ratio === 1 ? unit.monthlyCharge : Math.round((unit.monthlyCharge * ratio) / 100_000) * 100_000;
      const paymentDate = isCurrent ? today : addDays(dueDate, -3);
      const methods = ['transfer', 'card', 'cash'];
      db.payments.push({
        id: uid('pay'),
        receiptNo: receiptNumber,
        unitId: unit.id,
        invoiceId,
        date: paymentDate,
        amount,
        method: methods[(unitIndex + periodIndex) % methods.length],
        accountId: (unitIndex + periodIndex) % 4 === 0 ? 'acc_cash' : 'acc_bank',
        note: ratio === 1 ? '' : 'پرداخت علی‌الحساب',
        createdAt: `${paymentDate}T10:30:00.000Z`,
      });
      receiptNumber += 1;
    });
  });

  const expense = (periodIndex, day, categoryId, title, amount, accountId, payee, note = '') => {
    const periodKey = periods[periodIndex];
    const isCurrent = periodIndex === periods.length - 1;
    const { start, date } = periodDates(periodKey, day);
    const usedDate = isCurrent ? today : date;
    db.expenses.push({
      id: uid('exp'),
      date: usedDate,
      categoryId,
      title,
      amount,
      accountId,
      payee,
      note,
      createdAt: `${Math.max(usedDate, start)}T12:00:00.000Z`,
    });
  };

  periods.forEach((periodKey, index) => {
    const growth = index * 60_000;
    expense(index, 3, 'cat_security', 'حقوق نگهبان و سرایدار', 8_000_000, 'acc_bank', 'شرکت خدمات حافظ');
    expense(index, 5, 'cat_cleaning', 'نظافت ماهانه مشاعات', 3_500_000 + growth, 'acc_cash', 'خدمات نظافت پاک');
    expense(index, 9, 'cat_utility', 'برق مشترک', 1_800_000 + growth, 'acc_bank', 'اداره برق');
    if (index % 2 === 0) expense(index, 12, 'cat_elevator', 'سرویس دوره‌ای آسانسور', 2_500_000, 'acc_bank', 'شرکت آسانسور پارس');
    if (index < 3) expense(index, 15, 'cat_garden', 'نگهداری فضای سبز', 1_200_000, 'acc_cash', 'باغبان');
    if (index === 1) expense(index, 18, 'cat_repair', 'تعمیر پمپ آب', 4_500_000, 'acc_bank', 'تاسیسات مهر');
  });

  const now = Date.now();
  db.activity = [
    { id: uid('act'), at: new Date(now - 25 * 60_000).toISOString(), type: 'payment', title: 'پرداخت واحد ۲ ثبت شد', note: `${formatPeriod(period)} — ${(2_600_000).toLocaleString('fa-IR')} تومان` },
    { id: uid('act'), at: new Date(now - 3 * 3_600_000).toISOString(), type: 'expense', title: 'هزینه نظافت ماهانه ثبت شد', note: 'خدمات نظافت پاک' },
    { id: uid('act'), at: new Date(now - 26 * 3_600_000).toISOString(), type: 'invoice', title: `شارژ ${formatPeriod(period)} صادر شد`, note: 'برای ۸ واحد' },
    { id: uid('act'), at: new Date(now - 2 * 86_400_000).toISOString(), type: 'expense', title: 'حقوق نگهبان پرداخت شد', note: 'شرکت خدمات حافظ' },
    { id: uid('act'), at: new Date(now - 4 * 86_400_000).toISOString(), type: 'unit', title: 'اطلاعات واحد ۴ به‌روزرسانی شد', note: 'ثبت مستأجر جدید' },
  ];

  db.updatedAt = new Date().toISOString();
  return db;
}
