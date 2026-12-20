import { toFa } from './format.js';

export const JALALI_MONTHS = [
  'فروردین', 'اردیبهشت', 'خرداد', 'تیر', 'مرداد', 'شهریور',
  'مهر', 'آبان', 'آذر', 'دی', 'بهمن', 'اسفند',
];

export const WEEKDAYS_SHORT = ['ش', 'ی', 'د', 'س', 'چ', 'پ', 'ج'];
export const WEEKDAYS = ['شنبه', 'یکشنبه', 'دوشنبه', 'سه‌شنبه', 'چهارشنبه', 'پنجشنبه', 'جمعه'];

const BREAKS = [-61, 9, 38, 199, 426, 686, 756, 818, 1111, 1181, 1210, 1635, 2060, 2097, 2192, 2262, 2324, 2394, 2456, 3178];

const div = (a, b) => Math.trunc(a / b);
const mod = (a, b) => a - Math.trunc(a / b) * b;

function jalCal(jy, withoutLeap = false) {
  const bl = BREAKS.length;
  const gy = jy + 621;
  let leapJ = -14;
  let jp = BREAKS[0];
  let jump = 0;

  if (jy < jp || jy >= BREAKS[bl - 1]) throw new Error('سال شمسی نامعتبر است');

  for (let i = 1; i < bl; i += 1) {
    const jm = BREAKS[i];
    jump = jm - jp;
    if (jy < jm) break;
    leapJ += div(jump, 33) * 8 + div(mod(jump, 33), 4);
    jp = jm;
  }

  let n = jy - jp;
  leapJ += div(n, 33) * 8 + div(mod(n, 33) + 3, 4);
  if (mod(jump, 33) === 4 && jump - n === 4) leapJ += 1;

  const leapG = div(gy, 4) - div((div(gy, 100) + 1) * 3, 4) - 150;
  const march = 20 + leapJ - leapG;

  let leap = 0;
  if (!withoutLeap) {
    if (jump - n < 6) n = n - jump + div(jump + 4, 33) * 33;
    leap = mod(mod(n + 1, 33) - 1, 4);
    if (leap === -1) leap = 4;
  }

  return { leap, gy, march };
}

function g2d(gy, gm, gd) {
  let d = div((gy + div(gm - 8, 6) + 100100) * 1461, 4)
    + div(153 * mod(gm + 9, 12) + 2, 5)
    + gd - 34840408;
  d = d - div(div(gy + 100100 + div(gm - 8, 6), 100) * 3, 4) + 752;
  return d;
}

function d2g(jdn) {
  let j = 4 * jdn + 139361631;
  j = j + div(div(4 * jdn + 183187720, 146097) * 3, 4) * 4 - 3908;
  const i = div(mod(j, 1461), 4) * 5 + 308;
  const gd = div(mod(i, 153), 5) + 1;
  const gm = mod(div(i, 153), 12) + 1;
  const gy = div(j, 1461) - 100100 + div(8 - gm, 6);
  return { gy, gm, gd };
}

function j2d(jy, jm, jd) {
  const r = jalCal(jy, true);
  return g2d(r.gy, 3, r.march) + (jm - 1) * 31 - div(jm, 7) * (jm - 7) + jd - 1;
}

function d2j(jdn) {
  const gy = d2g(jdn).gy;
  let jy = gy - 621;
  const r = jalCal(jy, false);
  const jdn1f = g2d(gy, 3, r.march);
  let k = jdn - jdn1f;

  if (k >= 0) {
    if (k <= 185) {
      return { jy, jm: 1 + div(k, 31), jd: mod(k, 31) + 1 };
    }
    k -= 186;
  } else {
    jy -= 1;
    k += 179;
    if (r.leap === 1) k += 1;
  }
  return { jy, jm: 7 + div(k, 30), jd: mod(k, 30) + 1 };
}

export function isLeapJalaliYear(jy) {
  return jalCal(jy).leap === 0;
}

export function jalaaliMonthLength(jy, jm) {
  if (jm <= 6) return 31;
  if (jm <= 11) return 30;
  return isLeapJalaliYear(jy) ? 30 : 29;
}

export function toJalaali(gy, gm, gd) {
  if (gy instanceof Date) {
    return d2j(g2d(gy.getFullYear(), gy.getMonth() + 1, gy.getDate()));
  }
  return d2j(g2d(gy, gm, gd));
}

export function toGregorian(jy, jm, jd) {
  return d2g(j2d(jy, jm, jd));
}

const pad = (n) => String(n).padStart(2, '0');

export function todayISO() {
  const now = new Date();
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

export function isoFromJalali(jy, jm, jd) {
  const g = toGregorian(jy, jm, jd);
  return `${g.gy}-${pad(g.gm)}-${pad(g.gd)}`;
}

export function jalaliFromISO(iso) {
  const [gy, gm, gd] = String(iso).split('-').map(Number);
  return toJalaali(gy, gm, gd);
}

export function todayJalali() {
  return jalaliFromISO(todayISO());
}

export function currentPeriod() {
  const { jy, jm } = todayJalali();
  return `${jy}-${pad(jm)}`;
}

export function periodOfISO(iso) {
  const { jy, jm } = jalaliFromISO(iso);
  return `${jy}-${pad(jm)}`;
}

export function shiftPeriod(period, delta) {
  const [jy, jm] = String(period).split('-').map(Number);
  const total = jy * 12 + (jm - 1) + delta;
  const year = Math.floor(total / 12);
  const month = mod(total, 12) + 1;
  return `${year}-${pad(month)}`;
}

export function periodDates(period, day = 1) {
  const [jy, jm] = String(period).split('-').map(Number);
  const safeDay = Math.min(Math.max(day, 1), jalaaliMonthLength(jy, jm));
  const start = isoFromJalali(jy, jm, 1);
  const date = isoFromJalali(jy, jm, safeDay);
  const end = isoFromJalali(jy, jm, jalaaliMonthLength(jy, jm));
  return { start, end, date };
}

export function formatPeriod(period) {
  const [jy, jm] = String(period).split('-').map(Number);
  return `${JALALI_MONTHS[jm - 1]} ${toFa(jy)}`;
}

export function formatPeriodShort(period) {
  const [jy, jm] = String(period).split('-').map(Number);
  return `${toFa(jy)}/${toFa(pad(jm))}`;
}

export function formatJalali(iso, style = 'long') {
  if (!iso) return '—';
  const { jy, jm, jd } = jalaliFromISO(iso);
  if (style === 'numeric') return `${toFa(jy)}/${toFa(pad(jm))}/${toFa(pad(jd))}`;
  if (style === 'short') return `${toFa(jd)} ${JALALI_MONTHS[jm - 1]}`;
  return `${toFa(jd)} ${JALALI_MONTHS[jm - 1]} ${toFa(jy)}`;
}

export function formatWeekday(iso) {
  if (!iso) return '';
  const [gy, gm, gd] = String(iso).split('-').map(Number);
  const day = new Date(Date.UTC(gy, gm - 1, gd)).getUTCDay();
  return WEEKDAYS[(day + 1) % 7];
}

export function daysBetween(fromISO, toISO) {
  const a = Date.parse(`${fromISO}T00:00:00Z`);
  const b = Date.parse(`${toISO}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return 0;
  return Math.round((b - a) / 86_400_000);
}

export function jalaliMonthGrid(jy, jm) {
  const firstISO = isoFromJalali(jy, jm, 1);
  const [gy, gm, gd] = firstISO.split('-').map(Number);
  const jsDay = new Date(Date.UTC(gy, gm - 1, gd)).getUTCDay();
  const leading = (jsDay + 1) % 7;
  const days = jalaaliMonthLength(jy, jm);
  const cells = [];
  for (let i = 0; i < leading; i += 1) cells.push(null);
  for (let d = 1; d <= days; d += 1) cells.push(d);
  while (cells.length % 7 !== 0) cells.push(null);
  return cells;
}

export function validateJalaliInput(value) {
  const text = String(value || '').trim()
    .replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)));
  const match = text.match(/^(\d{4})[/\-](\d{1,2})[/\-](\d{1,2})$/);
  if (!match) return null;
  const jy = Number(match[1]);
  const jm = Number(match[2]);
  const jd = Number(match[3]);
  if (jm < 1 || jm > 12) return null;
  if (jd < 1 || jd > jalaaliMonthLength(jy, jm)) return null;
  return { jy, jm, jd, iso: isoFromJalali(jy, jm, jd) };
}
