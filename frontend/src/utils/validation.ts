import { z } from 'zod';
import type { TFunction } from 'i18next';

/** Normalise Omani mobile numbers: 8 local digits become +968XXXXXXXX. */
export function normalisePhone(raw: string) {
  const digits = raw.replace(/[\s-]/g, '').replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)));
  if (/^\d{8}$/.test(digits)) return `+968${digits}`;
  if (/^00\d+$/.test(digits)) return `+${digits.slice(2)}`;
  return digits;
}

export const phoneSchema = (t: TFunction) =>
  z
    .string()
    .trim()
    .min(1, t('validation.required'))
    .transform(normalisePhone)
    .refine((v) => /^\+?\d{7,15}$/.test(v), t('validation.phone'));

export const optionalEmail = (t: TFunction) => z.string().trim().email(t('validation.email')).or(z.literal('')).optional();

/** Remember guest access tokens so customers can reopen their booking/order links. */
export function rememberToken(kind: 'booking' | 'order', ref: string, token: string | null | undefined) {
  if (!token) return;
  const key = `sp_${kind}_tokens`;
  const map = JSON.parse(localStorage.getItem(key) ?? '{}') as Record<string, string>;
  map[ref] = token;
  localStorage.setItem(key, JSON.stringify(map));
}
export function recallToken(kind: 'booking' | 'order', ref: string) {
  const map = JSON.parse(localStorage.getItem(`sp_${kind}_tokens`) ?? '{}') as Record<string, string>;
  return map[ref];
}
