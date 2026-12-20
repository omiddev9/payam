export const PAYMENT_METHODS = {
  cash: 'نقدی',
  card: 'کارت‌خوان',
  transfer: 'واریز بانکی',
  cheque: 'چک',
  other: 'سایر',
};

export const ACCOUNT_TYPES = {
  cash: 'صندوق نقدی',
  bank: 'حساب بانکی',
};

export const UNIT_STATUS = {
  active: 'فعال',
  inactive: 'غیرفعال',
};

export const INVOICE_STATUS = {
  paid: 'تسویه‌شده',
  partial: 'پرداخت جزئی',
  unpaid: 'پرداخت‌نشده',
};

export const PAYMENT_METHOD_OPTIONS = Object.entries(PAYMENT_METHODS);
export const ACCOUNT_TYPE_OPTIONS = Object.entries(ACCOUNT_TYPES);
