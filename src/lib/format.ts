import type { Lang } from '@/i18n/dict';

const locale = (lang: Lang) => (lang === 'uk' ? 'uk-UA' : 'en-GB');
export const fmtNum = (n: number, lang: Lang) => new Intl.NumberFormat(locale(lang)).format(n);
export const fmtDate = (d: Date | string | null | undefined, lang: Lang, opts: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) =>
  d ? new Intl.DateTimeFormat(locale(lang), { timeZone: 'Europe/Kyiv', ...opts }).format(new Date(d)) : '—';
export const fmtDay = (d: Date | string | null | undefined, lang: Lang) => fmtDate(d, lang, { day: 'numeric', month: 'long' });
export const fmtRel = (d: Date | string, lang: Lang) => {
  const diff = (new Date(d).getTime() - Date.now()) / 1000;
  const rtf = new Intl.RelativeTimeFormat(locale(lang), { numeric: 'auto' });
  const abs = Math.abs(diff);
  if (abs < 60) return rtf.format(Math.round(diff), 'second');
  if (abs < 3600) return rtf.format(Math.round(diff / 60), 'minute');
  if (abs < 86400) return rtf.format(Math.round(diff / 3600), 'hour');
  return rtf.format(Math.round(diff / 86400), 'day');
};
export const pct = (x: number) => `${Math.round(x * 100)}%`;
export const dash = (v: number | null | undefined, f: (n: number) => string = String) => (v == null ? '—' : f(v));
