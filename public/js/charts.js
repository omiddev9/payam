import { faNum, faMoney, compactMoney } from '/shared/format.js';
import { formatPeriodShort } from '/shared/jalaali.js';

let gradientCounter = 0;

function shortMoney(value) {
  const n = Math.abs(Number(value) || 0);
  if (n >= 1_000_000_000) return `${faNum((n / 1_000_000_000).toFixed(1))} میلیارد`;
  if (n >= 1_000_000) return `${faNum((n / 1_000_000).toFixed(n >= 10_000_000 ? 0 : 1))}م`;
  if (n >= 1_000) return `${faNum(Math.round(n / 1_000))}ه`;
  return faNum(n);
}

function niceMax(value) {
  if (value <= 0) return 1_000_000;
  const magnitude = 10 ** Math.floor(Math.log10(value));
  const normalized = value / magnitude;
  const step = normalized <= 1 ? 1 : normalized <= 2 ? 2 : normalized <= 5 ? 5 : 10;
  return step * magnitude;
}

export function barChart(series, { height = 280, currency = 'تومان' } = {}) {
  if (!series.length) return '<div class="chart-empty">داده‌ای برای نمایش نیست</div>';
  if (!series.some((item) => Number(item.collected) > 0 || Number(item.spent) > 0)) {
    return '<div class="chart-empty">برای این بازه هنوز دریافتی یا هزینه‌ای ثبت نشده است</div>';
  }
  const narrow = typeof window !== 'undefined' && window.innerWidth < 700;
  const width = narrow ? 440 : 760;
  if (narrow) height = 235;
  const box = narrow
    ? { top: 16, right: 8, bottom: 34, left: 44 }
    : { top: 20, right: 12, bottom: 42, left: 58 };
  const plotWidth = width - box.left - box.right;
  const plotHeight = height - box.top - box.bottom;
  const rawMax = Math.max(1, ...series.flatMap((item) => [item.collected, item.spent]));
  const max = niceMax(rawMax * 1.12);
  const groupWidth = plotWidth / series.length;
  const barWidth = Math.min(narrow ? 18 : 30, groupWidth * 0.28);
  const gap = 4;
  const uid = `chart-${++gradientCounter}`;
  const ticks = [0, 0.25, 0.5, 0.75, 1];

  const gridLines = ticks.map((tick) => {
    const y = box.top + plotHeight - tick * plotHeight;
    return `<line x1="${box.left}" y1="${y}" x2="${width - box.right}" y2="${y}" class="chart-grid" vector-effect="non-scaling-stroke"/>
      <text x="${box.left - 10}" y="${y + 4}" class="chart-axis-label" text-anchor="end">${shortMoney(max * tick)}</text>`;
  }).join('');

  const groups = series.map((item, index) => {
    const center = box.left + index * groupWidth + groupWidth / 2;
    const collectedHeight = Math.max(2, (item.collected / max) * plotHeight);
    const spentHeight = Math.max(2, (item.spent / max) * plotHeight);
    const x1 = center - barWidth - gap / 2;
    const x2 = center + gap / 2;
    return `
      <g class="bar-group">
        <rect x="${x1}" y="${box.top + plotHeight - collectedHeight}" width="${barWidth}" height="${collectedHeight}" rx="5" fill="url(#${uid}-income)">
          <title>${escAttr(formatPeriodShort(item.period))} — دریافتی: ${escAttr(faMoney(item.collected))} ${currency}</title>
        </rect>
        <rect x="${x2}" y="${box.top + plotHeight - spentHeight}" width="${barWidth}" height="${spentHeight}" rx="5" fill="url(#${uid}-expense)">
          <title>${escAttr(formatPeriodShort(item.period))} — هزینه: ${escAttr(faMoney(item.spent))} ${currency}</title>
        </rect>
        <text x="${center}" y="${height - 16}" class="chart-x-label" text-anchor="middle">${escAttr(formatPeriodShort(item.period))}</text>
      </g>
    `;
  }).join('');

  return `<div class="chart-wrap">
    <svg viewBox="0 0 ${width} ${height}" class="chart-svg" role="img" aria-label="نمودار درآمد و هزینه">
      <defs>
        <linearGradient id="${uid}-income" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stop-color="#14b8a6"/><stop offset="1" stop-color="#0f766e"/>
        </linearGradient>
        <linearGradient id="${uid}-expense" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stop-color="#fbbf24"/><stop offset="1" stop-color="#f59e0b"/>
        </linearGradient>
      </defs>
      ${gridLines}
      ${groups}
    </svg>
  </div>`;
}

function escAttr(value) {
  return String(value ?? '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
}

export function donutChart(items, total, { size = 200, label = 'جمع هزینه‌ها', currency = 'تومان' } = {}) {
  if (!items.length || total <= 0) return '<div class="chart-empty">داده‌ای برای نمایش نیست</div>';
  const radius = 62;
  const stroke = 22;
  const circumference = 2 * Math.PI * radius;
  let offset = 0;
  const gap = items.length > 1 ? 3 : 0;
  const segments = items.map((item) => {
    const length = Math.max(0, (item.share / 100) * circumference - gap);
    const dash = `${length} ${circumference - length}`;
    const seg = `<circle cx="100" cy="100" r="${radius}" fill="none" stroke="${item.color}" stroke-width="${stroke}" stroke-dasharray="${dash}" stroke-dashoffset="${-offset}" transform="rotate(-90 100 100)">
      <title>${escAttr(item.title)}: ${escAttr(faMoney(item.amount))} ${currency}</title>
    </circle>`;
    offset += (item.share / 100) * circumference;
    return seg;
  }).join('');

  return `<div class="donut-wrap" style="--donut-size:${size}px">
    <svg viewBox="0 0 200 200" class="donut-svg" role="img" aria-label="${escAttr(label)}">
      <circle cx="100" cy="100" r="${radius}" fill="none" stroke="var(--surface-3)" stroke-width="${stroke}"/>
      ${segments}
      <text x="100" y="94" text-anchor="middle" class="donut-value">${escAttr(compactMoney(total))}</text>
      <text x="100" y="116" text-anchor="middle" class="donut-label">${escAttr(label)}</text>
    </svg>
  </div>`;
}

export function ringChart(percent, { label = 'نرخ وصول', size = 170 } = {}) {
  const value = Math.max(0, Math.min(100, Number(percent) || 0));
  const radius = 58;
  const stroke = 13;
  const circumference = 2 * Math.PI * radius;
  const dash = (value / 100) * circumference;
  return `<div class="ring-wrap" style="--ring-size:${size}px">
    <svg viewBox="0 0 160 160" class="ring-svg" role="img" aria-label="${escAttr(label)}">
      <defs>
        <linearGradient id="ring-grad" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stop-color="#2dd4bf"/><stop offset="1" stop-color="#0f766e"/>
        </linearGradient>
      </defs>
      <circle cx="80" cy="80" r="${radius}" fill="none" stroke="var(--surface-3)" stroke-width="${stroke}"/>
      ${value > 0 ? `<circle cx="80" cy="80" r="${radius}" fill="none" stroke="url(#ring-grad)" stroke-width="${stroke}" stroke-linecap="round"
        stroke-dasharray="${dash} ${circumference - dash}" transform="rotate(-90 80 80)"/>` : ''}
      <text x="80" y="78" text-anchor="middle" class="ring-value">${faNum(Math.round(value))}٪</text>
      <text x="80" y="100" text-anchor="middle" class="ring-label">${escAttr(label)}</text>
    </svg>
  </div>`;
}

export function sparkline(values, { width = 120, height = 36, color = 'var(--primary)' } = {}) {
  if (!values.length) return '';
  const max = Math.max(...values);
  const min = Math.min(...values);
  const span = max - min || 1;
  const step = width / Math.max(1, values.length - 1);
  const points = values.map((value, index) => `${(index * step).toFixed(1)},${(height - 4 - ((value - min) / span) * (height - 8)).toFixed(1)}`).join(' ');
  return `<svg class="sparkline" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" aria-hidden="true">
    <polyline points="${points}" fill="none" stroke="${color}" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>
  </svg>`;
}
