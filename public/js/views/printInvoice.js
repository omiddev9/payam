import { store } from '../store.js';
import { esc, faNum, invoiceBadge, toFa } from '../ui.js';
import { logoMark } from '../icons.js';
import { numberToPersianWords } from '/shared/format.js';
import { formatJalali, formatPeriod } from '/shared/jalaali.js';

export const title = 'چاپ فاکتور';
export const subtitle = '';

function sheetHeader(docTitle, docNumber, dateIso, extra = '') {
  const building = store.building;
  return `<header class="print-header">
    <div class="print-brand">
      ${logoMark(46)}
      <div>
        <h1>${esc(building.name)}</h1>
        <p>${esc(building.address || '')}</p>
        <p>${building.managerName ? `مدیر ساختمان: ${esc(building.managerName)}` : ''}${building.managerPhone ? ` — ${esc(building.managerPhone)}` : ''}</p>
      </div>
    </div>
    <div class="print-doc">
      <h2>${docTitle}</h2>
      <p>شماره: <strong>${toFa(docNumber)}</strong></p>
      <p>تاریخ: <strong>${formatJalali(dateIso)}</strong></p>
      ${extra}
    </div>
  </header>`;
}

function toolbar(label = 'چاپ') {
  return `<div class="print-toolbar no-print">
    <a class="btn btn-ghost btn-sm" href="#/">بازگشت به برنامه</a>
    <button class="btn btn-primary btn-sm" type="button" data-print>${label}</button>
  </div>`;
}

function footer() {
  const building = store.building;
  return `<footer class="print-footer">
    <span>${esc(building.name)} — ${esc(building.address || '')}</span>
    <span>صادرشده توسط پایام | مدیریت ساختمان</span>
  </footer>`;
}

export function render(root, params) {
  const invoice = store.invoice(params.id);
  if (!invoice) {
    root.innerHTML = `<div class="print-sheet"><p>فاکتور مورد نظر پیدا نشد.</p></div>`;
    return;
  }
  const unit = store.unit(invoice.unitId);
  const ledger = store.ledger(invoice.unitId);
  const row = ledger?.timelineRows.find((item) => item.id === invoice.id);
  const total = invoice.items.reduce((sum, item) => sum + Number(item.amount || 0), 0);
  const paid = row?.paid || 0;
  const remaining = row?.remaining ?? total;
  const status = row?.status || 'unpaid';
  const currency = store.currency;

  root.innerHTML = `
    ${toolbar('چاپ فاکتور')}
    <article class="print-sheet">
      ${sheetHeader('فاکتور شارژ', invoice.number, invoice.issueDate, `<p>وضعیت: ${invoiceBadge(status)}</p>`)}
      <div class="print-meta">
        <div class="print-meta-row"><span>دوره صورت‌حساب</span><strong>${formatPeriod(invoice.period)}</strong></div>
        <div class="print-meta-row"><span>مهلت پرداخت</span><strong>${formatJalali(invoice.dueDate)}</strong></div>
        <div class="print-meta-row"><span>واحد</span><strong>واحد ${esc(toFa(unit?.number || '—'))} — طبقه ${faNum(unit?.floor ?? 0)}</strong></div>
        <div class="print-meta-row"><span>مالک</span><strong>${esc(unit?.ownerName || '—')}</strong></div>
        <div class="print-meta-row"><span>ساکن</span><strong>${esc(unit?.tenantName || '—')}</strong></div>
        <div class="print-meta-row"><span>متراژ</span><strong>${faNum(unit?.area ?? 0)} مترمربع</strong></div>
      </div>

      <table class="print-table">
        <thead><tr><th style="width:44px">#</th><th>شرح</th><th style="width:150px">مبلغ (${esc(currency)})</th></tr></thead>
        <tbody>
          ${invoice.items.map((item, index) => `<tr>
            <td>${faNum(index + 1)}</td>
            <td>${esc(item.title)}</td>
            <td class="num">${faNum(item.amount)}</td>
          </tr>`).join('')}
        </tbody>
      </table>

      <div class="print-total">
        <div class="print-total-row"><span>جمع کل</span><strong>${faNum(total)} ${esc(currency)}</strong></div>
        <div class="print-total-row"><span>پرداخت‌شده</span><strong>${faNum(paid)} ${esc(currency)}</strong></div>
        <div class="print-total-row main"><span>مانده قابل پرداخت</span><strong>${faNum(remaining)} ${esc(currency)}</strong></div>
      </div>

      <div class="print-words">مبلغ کل به حروف: <strong>${numberToPersianWords(total)} ${esc(currency)}</strong></div>
      ${invoice.note ? `<p style="font-size:10px;color:#6b7c8c;margin-top:10px;line-height:1.9">توضیحات: ${esc(invoice.note)}</p>` : ''}

      <div class="print-signatures">
        <div class="print-signature">امضای مدیر ساختمان</div>
        <div class="print-signature">امضای پرداخت‌کننده</div>
      </div>
      ${footer()}
    </article>
  `;

  document.title = `فاکتور ${toFa(invoice.number)} | ${store.building.name}`;
  root.querySelector('[data-print]')?.addEventListener('click', () => window.print());
}
