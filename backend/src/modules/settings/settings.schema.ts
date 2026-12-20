import { z } from 'zod';

const L = z.object({ en: z.string().max(2000), ar: z.string().max(2000) });
const url = z.string().trim().max(500).refine((v) => v === '' || /^(https?:\/\/|\/)/.test(v), 'Must be a URL or a site path');

export const SiteSchema = z.object({
  heroEyebrow: L,
  heroTitle: L,
  heroSubtitle: L,
  heroImages: z.array(url).max(6),
  introTitle: L,
  introBody: L,
  approachTitle: L,
  approachBody: L,
  experience: z
    .array(z.object({ key: z.string().max(40), title: L, body: L, imageUrl: url, enabled: z.boolean() }))
    .max(8),
  ctaTitle: L,
  ctaBody: L,
  banners: z
    .array(
      z.object({
        id: z.string().max(40),
        title: L,
        subtitle: L,
        imageUrl: url,
        href: url,
        active: z.boolean(),
      }),
    )
    .max(6),
});

export const ContactSchema = z.object({
  phone: z.string().trim().max(30),
  whatsapp: z.string().trim().max(30),
  email: z.string().trim().max(160),
  instagram: url,
  address: L,
  mapUrl: url,
  sccoraUrl: url,
});

export const BookingSettingsSchema = z.object({
  enabled: z.boolean(),
  slotMinutes: z.literal(60),
  holdMinutes: z.number().int().min(3).max(30),
  maxAdvanceDays: z.number().int().min(1).max(180),
  maxSlotsPerBooking: z.number().int().min(1).max(6),
  minPlayers: z.number().int().min(1).max(8),
  maxPlayers: z.number().int().min(1).max(8),
  /** Hours before start after which a customer can no longer cancel online. */
  cancellationCutoffHours: z.number().int().min(0).max(168),
  /**
   * PAY_AT_VENUE: booking is confirmed immediately, paid at the club.
   * PENDING_CONFIRMATION: booking waits for staff to confirm.
   * ONLINE: customer pays through the configured provider; confirmed by the provider webhook.
   */
  paymentMode: z.enum(['PAY_AT_VENUE', 'PENDING_CONFIRMATION', 'ONLINE']),
  requireEmail: z.boolean(),
  policy: L,
});

export const StoreSettingsSchema = z.object({
  enabled: z.boolean(),
  pickupEnabled: z.boolean(),
  deliveryEnabled: z.boolean(),
  deliveryFeeBaisa: z.number().int().min(0).max(100_000),
  freeDeliveryThresholdBaisa: z.number().int().min(0).nullable(),
  deliveryCities: z.array(z.string().trim().min(1).max(60)).max(30),
  cashOnDelivery: z.boolean(),
  payAtPickup: z.boolean(),
  onlinePayment: z.boolean(),
  pickupNote: L,
});

export const GeneralSchema = z.object({
  defaultLanguage: z.enum(['en', 'ar']),
  enabledLanguages: z.array(z.enum(['en', 'ar'])).min(1),
  legalTerms: L,
  legalPrivacy: L,
});

export const SETTINGS = {
  site: SiteSchema,
  contact: ContactSchema,
  booking: BookingSettingsSchema,
  store: StoreSettingsSchema,
  general: GeneralSchema,
} as const;

export type SettingKey = keyof typeof SETTINGS;
export type SettingValue<K extends SettingKey> = z.infer<(typeof SETTINGS)[K]>;
