import { store } from '../store.js';
import { esc, faNum, methodLabel, toFa } from '../ui.js';
import { logoMark } from '../icons.js';
import { numberToPersianWords } from '/shared/format.js';
import { formatJalali, formatPeriod } from '/shared/jalaali.js';

export const title = 'چاپ رسید';
export const subtitle = '';

export function render(root, params) {
  const payment = store.payment(params.id);
  if (!payment) {
    root.innerHTML = `<div class="print-sheet"><p>رسید مورد نظر پیدا نشد.</p></div>`;
    return;
  }
  const unit = store.unit(payment.unitId);
  const invoice = payment.invoiceId ? store.invoice(payment.invoiceId) : null;
  const account = store.account(payment.accountId);
  const building = store.building;
  const currency = store.currency;

  root.innerHTML = `
    <div class="print-toolbar no-print">
      <a class="btn btn-ghost btn-sm" href="#/">بازگشت به برنامه</a>
      <button class="btn btn-primary btn-sm" type="button" data-print>چاپ رسید</button>
    </div>
    <article class="print-sheet">
      <header class="print-header">
        <div class="print-brand">
          ${logoMark(46)}
          <div>
            <h1>${esc(building.name)}</h1>
            <p>${esc(building.address || '')}</p>
            <p>${building.managerName ? `مدیر ساختمان: ${esc(building.managerName)}` : ''}${building.managerPhone ? ` — ${esc(building.managerPhone)}` : ''}</p>
          </div>
        </div>
        <div class="print-doc">
          <h2>رسید پرداخت</h2>
          <p>شماره رسید: <strong>${toFa(payment.receiptNo)}</strong></p>
          <p>تاریخ: <strong>${formatJalali(payment.date)}</strong></p>
        </div>
      </header>

      <div class="print-receipt-amount">
        <span>مبلغ دریافت‌شده</span>
        <strong>${faNum(payment.amount)}</strong><small>${esc(currency)}</small>
      </div>
      <div class="print-words">مبلغ به حروف: <strong>${numberToPersianWords(payment.amount)} ${esc(currency)}</strong></div>

      <div class="print-meta" style="margin-top:18px">
        <div class="print-meta-row"><span>دریافت از</span><strong>${esc(unit?.ownerName || '—')}</strong></div>
        <div class="print-meta-row"><span>واحد</span><strong>واحد ${esc(toFa(unit?.number || '—'))} — طبقه ${faNum(unit?.floor ?? 0)}</strong></div>
        <div class="print-meta-row"><span>ساکن</span><strong>${esc(unit?.tenantName || '—')}</strong></div>
        <div class="print-meta-row"><span>روش پرداخت</span><strong>${esc(methodLabel(payment.method))}</strong></div>
        <div class="print-meta-row"><span>حساب دریافت</span><strong>${esc(account?.name || '—')}</strong></div>
        <div class="print-meta-row"><span>بابت</span><strong>${invoice ? `شارژ ${formatPeriod(invoice.period)} — فاکتور ${toFa(invoice.number)}` : 'تخصیص خودکار به بدهی‌ها'}</strong></div>
      </div>

      ${payment.note ? `<p style="font-size:10px;color:#6b7c8c;margin-top:14px;line-height:1.9">توضیحات: ${esc(payment.note)}</p>` : ''}
      <p style="font-size:9.5px;color:#6b7c8c;margin-top:14px;line-height:1.9">این رسید تأیید می‌کند مبلغ فوق از واحد مذکور دریافت شده و در حساب انتخاب‌شده ثبت گردیده است.</p>

      <div class="print-signatures">
        <div class="print-signature">امضای مدیر ساختمان</div>
        <div class="print-signature">امضای دریافت‌کننده</div>
      </div>
      <footer class="print-footer">
        <span>${esc(building.name)} — ${esc(building.address || '')}</span>
        <span>صادرشده توسط پایام | مدیریت ساختمان</span>
      </footer>
    </article>
  `;

  document.title = `رسید ${toFa(payment.receiptNo)} | ${store.building.name}`;
  root.querySelector('[data-print]')?.addEventListener('click', () => window.print());
}
