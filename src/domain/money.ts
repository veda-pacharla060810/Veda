import { prefs } from '../data/prefs';

/** Money is stored as integer minor units (cents, paise…) so totals never drift. */
export const CURRENCIES: { code: string; digits: number }[] = [
  'USD', 'EUR', 'GBP', 'INR', 'JPY', 'CNY', 'CAD', 'AUD', 'NZD', 'CHF', 'SEK', 'NOK', 'DKK', 'SGD', 'HKD', 'KRW', 'BRL', 'MXN',
  'ZAR', 'NGN', 'KES', 'AED', 'SAR', 'BSD', 'JMD', 'TTD', 'PHP', 'IDR', 'MYR', 'THB', 'VND', 'PKR', 'BDT', 'LKR', 'NPR', 'EGP', 'TRY', 'PLN', 'CZK', 'HUF', 'ILS',
].map((code) => ({ code, digits: ['JPY', 'KRW', 'VND', 'IDR', 'HUF'].includes(code) ? 0 : 2 }));

export const digitsFor = (code: string) => CURRENCIES.find((c) => c.code === code)?.digits ?? 2;

export function toMinor(amount: string | number, code = prefs.value.currency): number {
  const n = typeof amount === 'number' ? amount : parseFloat(String(amount).replace(/,/g, ''));
  if (isNaN(n)) return NaN;
  return Math.round(n * 10 ** digitsFor(code));
}

export function fromMinor(minor: number, code = prefs.value.currency): number {
  return minor / 10 ** digitsFor(code);
}

export function fmtMoney(minor: number, code = prefs.value.currency): string {
  const value = fromMinor(minor || 0, code);
  if (!code) return value.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  try {
    return new Intl.NumberFormat(undefined, { style: 'currency', currency: code }).format(value);
  } catch {
    return `${code} ${value.toFixed(digitsFor(code))}`;
  }
}
