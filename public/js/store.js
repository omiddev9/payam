import { api } from './api.js';
import { buildLedgers, computeTotals } from '/shared/calc.js';

const listeners = new Set();

export const store = {
  data: null,
  meta: null,
  _totals: null,

  async load() {
    const result = await api.get('/api/bootstrap');
    this.meta = result.meta;
    delete result.meta;
    this.data = result;
    this._totals = null;
    return this.data;
  },

  get totals() {
    if (!this._totals) this._totals = computeTotals(this.data);
    return this._totals;
  },

  get ledgers() {
    return this.totals.ledgers;
  },

  get settings() {
    return this.data.settings;
  },

  get building() {
    return this.data.building;
  },

  get currency() {
    return this.data.settings?.currency || 'تومان';
  },

  unit(id) {
    return this.data.units.find((unit) => unit.id === id) || null;
  },

  invoice(id) {
    return this.data.invoices.find((invoice) => invoice.id === id) || null;
  },

  payment(id) {
    return this.data.payments.find((payment) => payment.id === id) || null;
  },

  expense(id) {
    return this.data.expenses.find((expense) => expense.id === id) || null;
  },

  account(id) {
    return this.data.accounts.find((account) => account.id === id) || null;
  },

  category(id) {
    return this.data.categories.find((category) => category.id === id) || null;
  },

  ledger(unitId) {
    return this.totals.ledgers.get(unitId) || null;
  },
};

export function subscribe(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function emit() {
  for (const listener of listeners) listener();
}

export async function refreshData() {
  await store.load();
  emit();
}

export function ledgerOf(unitId) {
  return store.totals.ledgers.get(unitId) || null;
}

export function allLedgers() {
  return buildLedgers(store.data);
}
