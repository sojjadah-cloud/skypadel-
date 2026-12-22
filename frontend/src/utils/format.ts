import { DateTime } from 'luxon';
import type { L10n } from '@/types/api';

export const CLUB_TZ = 'Asia/Muscat';

// Latin digits in Arabic too: unambiguous for prices (12.500) and times, and common in Oman.
const locale = (lang: string) => (lang === 'ar' ? 'ar-OM-u-nu-latn' : 'en-GB');

/** Format integer baisa as OMR with three decimals, e.g. "12.500 OMR" / "12.500 ر.ع.". */
export function formatOMR(baisa: number, lang: string) {
  const n = new Intl.NumberFormat(locale(lang), { minimumFractionDigits: 3, maximumFractionDigits: 3 }).format(baisa / 1000);
  return lang === 'ar' ? `${n} ر.ع.` : `${n} OMR`;
}

export const omrInput = (baisa: number | null | undefined) => (baisa == null ? '' : (baisa / 1000).toFixed(3));

/** Parse an OMR string typed by an admin into integer baisa (no floating point). */
export function parseOMR(value: string): number | null {
  const s = value.trim().replace(',', '.');
  if (!s) return null;
  if (!/^\d+(\.\d{0,3})?$/.test(s)) return NaN;
  const [w, f = ''] = s.split('.');
  return Number(w) * 1000 + Number(f.padEnd(3, '0'));
}

export const formatNumber = (n: number, lang: string, opts?: Intl.NumberFormatOptions) => new Intl.NumberFormat(locale(lang), opts).format(n);

export function formatDate(iso: string, lang: string, fmt: Intl.DateTimeFormatOptions = { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) {
  return DateTime.fromISO(iso, { zone: CLUB_TZ }).setLocale(locale(lang)).toLocaleString(fmt);
}

/** Format an instant as clock time in the club's timezone. */
export function formatTime(iso: string, lang: string) {
  return DateTime.fromISO(iso).setZone(CLUB_TZ).setLocale(locale(lang)).toLocaleString({ hour: 'numeric', minute: '2-digit' });
}

export function formatDateTime(iso: string, lang: string) {
  return DateTime.fromISO(iso).setZone(CLUB_TZ).setLocale(locale(lang)).toLocaleString({ day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
}

/** Minutes since the start of the business day → localized clock time ("4:00 PM", "2:00 AM"). */
export function minuteLabel(minute: number, lang: string) {
  return DateTime.fromObject({ hour: Math.floor((minute % 1440) / 60), minute: minute % 60 }, { zone: CLUB_TZ })
    .setLocale(locale(lang))
    .toLocaleString({ hour: 'numeric', minute: '2-digit' });
}

export const todayInClub = () => DateTime.now().setZone(CLUB_TZ).toISODate()!;

/** Pick the right language from a bilingual value. */
export const tl = (v: L10n | undefined, lang: string) => (v ? (lang === 'ar' ? v.ar || v.en : v.en || v.ar) : '');
export const pick = <T extends Record<string, unknown>>(o: T, base: string, lang: string) =>
  String((lang === 'ar' ? o[`${base}Ar`] || o[`${base}En`] : o[`${base}En`] || o[`${base}Ar`]) ?? '');

export const telHref = (phone: string) => `tel:${phone.replace(/[^\d+]/g, '')}`;
export const waHref = (phone: string) => `https://wa.me/${phone.replace(/\D/g, '')}`;

export function cn(...parts: (string | false | null | undefined)[]) {
  return parts.filter(Boolean).join(' ');
}
