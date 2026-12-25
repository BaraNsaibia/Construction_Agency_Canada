import { COMPANY } from '../../content/site.ts';
import type { Lang } from '../../i18n/paths.ts';

/** Keeps a time on one line: 16 h 50, 4:50 p.m. */
const together = (text: string) => text.replace(/ (?=h |[ap]\.m\.)|(?<= h) (?=\d)/g, '\u00a0');

export function formats(lang: Lang) {
  const locale = `${lang}-CA`, zone = { timeZone: COMPANY.timeZone } as const;
  /** 2026-01-31 is that day everywhere. A moment, such as 2026-01-31T02:00:00Z, falls on a day in company time: here still the 30th. */
  const days = (options: Intl.DateTimeFormatOptions) => {
    const calendar = new Intl.DateTimeFormat(locale, { ...options, timeZone: 'UTC' }), moments = new Intl.DateTimeFormat(locale, { ...options, ...zone });
    return (iso: string) => (iso.length === 10 ? calendar : moments).format(new Date(iso));
  };
  const month = new Intl.DateTimeFormat(locale, { month: 'long', year: 'numeric', timeZone: 'UTC' });
  const moment = new Intl.DateTimeFormat(locale, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', hour: 'numeric', minute: '2-digit', ...zone });
  const time = new Intl.DateTimeFormat(locale, { hour: 'numeric', minute: '2-digit', ...zone });
  // The workspace is dense: short dates, and the year only where it is not this one.
  const compact = (extra: Intl.DateTimeFormatOptions) => {
    const options: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short', ...extra }, thisYear = days(options), another = days({ ...options, year: 'numeric' });
    return (iso: string) => ((iso.length === 10 ? iso : companyDay(iso)).slice(0, 4) === companyDay(new Date()).slice(0, 4) ? thisYear : another)(iso);
  };
  const briefMoment = compact({ hour: 'numeric', minute: '2-digit' });
  const cents = new Intl.NumberFormat(locale, { style: 'currency', currency: COMPANY.currency }), number = new Intl.NumberFormat(locale, { maximumFractionDigits: 3 });
  const money = new Intl.NumberFormat(locale, { style: 'currency', currency: COMPANY.currency, maximumFractionDigits: 0 });
  const percent = new Intl.NumberFormat(locale, { style: 'percent', maximumFractionDigits: 0 });
  const size = new Intl.NumberFormat(locale, { maximumFractionDigits: 1 });
  return {
    day: days({ dateStyle: 'long' }),
    shortDay: days({ day: 'numeric', month: 'short', year: 'numeric' }),
    fullDay: days({ dateStyle: 'full' }),
    month: (iso: string) => month.format(new Date(iso)),
    moment: (iso: string) => together(moment.format(new Date(iso))),
    time: (iso: string) => together(time.format(new Date(iso))),
    brief: compact({}),
    briefMoment: (iso: string) => together(briefMoment(iso)),
    cents: (value: string | number) => cents.format(Number(value)),
    number: (value: string | number) => number.format(Number(value)),
    money: (value: string) => money.format(Number(value)),
    percent: (value: string | number) => percent.format(Number(value) / 100),
    size: (bytes: number) => (bytes < 1e6 ? `${Math.max(1, Math.round(bytes / 1024))} ${lang === 'fr' ? 'Ko' : 'KB'}` : `${size.format(bytes / 1024 / 1024)} ${lang === 'fr' ? 'Mo' : 'MB'}`),
  };
}

const inCompany = new Intl.DateTimeFormat('en-CA', { timeZone: COMPANY.timeZone, year: 'numeric', month: '2-digit', day: '2-digit' });
/** The company's calendar day of a moment, as 2026-01-31. */
export const companyDay = (moment: Date | string) => inCompany.format(new Date(moment));

/** An amount as people type it in either language: 85 000,50 $ or $85,000.50. Undefined when it is not an amount. */
export function parseMoney(text: string): string | undefined {
  let digits = text.replace(/[\s$\u00a0\u202f]/g, '');
  if (/,\d{1,2}$/.test(digits)) digits = digits.replace(/\./g, '').replace(',', '.');
  digits = digits.replace(/,/g, '');
  return /^\d{1,10}(\.\d{1,2})?$/.test(digits) ? digits : undefined;
}

/** The days shown for one month: whole weeks from Monday. */
export function monthDays(month: string): string[] {
  const first = new Date(`${month}-01T00:00:00Z`), last = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0));
  const start = first.getTime() - ((first.getUTCDay() + 6) % 7) * 864e5, end = last.getTime() + ((7 - last.getUTCDay()) % 7) * 864e5;
  return Array.from({ length: Math.round((end - start) / 864e5) + 1 }, (_, i) => new Date(start + i * 864e5).toISOString().slice(0, 10));
}

export function addMonths(month: string, n: number) {
  const [y, m] = month.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 7);
}

const clock = new Intl.DateTimeFormat('sv-SE', { timeZone: COMPANY.timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' });
const wall = (at: number) => Date.parse(`${clock.format(new Date(at)).replace(' ', 'T')}Z`);
/** The moment at which a calendar day begins for the company, summer time included. */
export function companyMidnight(day: string) {
  const utc = Date.parse(`${day}T00:00:00Z`), near = utc - (wall(utc) - utc);
  return new Date(utc - (wall(near) - near)).toISOString();
}
/** Minutes since midnight on the company's clock. */
export const companyMinutes = (iso: string) => { const at = new Date(wall(Date.parse(iso))); return at.getUTCHours() * 60 + at.getUTCMinutes(); };
export const addDays = (day: string, n: number) => new Date(Date.parse(day) + n * 864e5).toISOString().slice(0, 10);
export const mondayOf = (day: string) => addDays(day, -((new Date(day).getUTCDay() + 6) % 7));
