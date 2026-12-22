export type L10n = { en: string; ar: string };
export type Role = 'ADMIN' | 'STAFF' | 'CUSTOMER';
export type BookingStatus = 'HELD' | 'PENDING' | 'CONFIRMED' | 'COMPLETED' | 'CANCELLED' | 'NO_SHOW' | 'EXPIRED';
export type PaymentStatus = 'UNPAID' | 'PENDING' | 'PAID' | 'FAILED' | 'REFUNDED' | 'REFUND_DUE';
export type FulfillmentStatus = 'PENDING' | 'CONFIRMED' | 'PROCESSING' | 'READY_FOR_PICKUP' | 'OUT_FOR_DELIVERY' | 'COMPLETED' | 'CANCELLED';
export type PaymentMode = 'PAY_AT_VENUE' | 'PENDING_CONFIRMATION' | 'ONLINE';

export interface User {
  id: string;
  email: string;
  name: string;
  phone: string | null;
  role: Role;
  locale: string;
}

export interface CourtHours {
  dayOfWeek: number;
  openMinute: number;
  closeMinute: number;
  isClosed: boolean;
}

export interface Banner {
  id: string;
  title: L10n;
  subtitle: L10n;
  imageUrl: string;
  href: string;
  active: boolean;
}

export interface SiteContent {
  heroEyebrow: L10n;
  heroTitle: L10n;
  heroSubtitle: L10n;
  heroImages: string[];
  introTitle: L10n;
  introBody: L10n;
  approachTitle: L10n;
  approachBody: L10n;
  experience: { key: string; title: L10n; body: L10n; imageUrl: string; enabled: boolean }[];
  ctaTitle: L10n;
  ctaBody: L10n;
  banners: Banner[];
}

export interface ContactSettings {
  phone: string;
  whatsapp: string;
  email: string;
  instagram: string;
  address: L10n;
  mapUrl: string;
  sccoraUrl: string;
}

export interface BookingSettingsPublic {
  enabled: boolean;
  holdMinutes: number;
  maxAdvanceDays: number;
  maxSlotsPerBooking: number;
  minPlayers: number;
  maxPlayers: number;
  cancellationCutoffHours: number;
  paymentMode: PaymentMode;
  requireEmail: boolean;
  policy: L10n;
}

export interface StoreSettings {
  enabled: boolean;
  pickupEnabled: boolean;
  deliveryEnabled: boolean;
  deliveryFeeBaisa: number;
  freeDeliveryThresholdBaisa: number | null;
  deliveryCities: string[];
  cashOnDelivery: boolean;
  payAtPickup: boolean;
  onlinePayment: boolean;
  pickupNote: L10n;
}

export interface GeneralSettings {
  defaultLanguage: 'en' | 'ar';
  enabledLanguages: ('en' | 'ar')[];
  legalTerms: L10n;
  legalPrivacy: L10n;
}

export interface PublicSettings {
  site: SiteContent;
  contact: ContactSettings;
  booking: BookingSettingsPublic;
  store: StoreSettings;
  general: GeneralSettings;
  courts: { id: string; slug: string; nameEn: string; nameAr: string; descriptionEn: string | null; descriptionAr: string | null; hourlyRateBaisa: number; hours: CourtHours[] }[];
  payments: { onlineConfigured: boolean };
}

export type SlotStatus = 'available' | 'reserved' | 'held' | 'unavailable' | 'past';
export interface Slot {
  courtId: string;
  startAt: string;
  endAt: string;
  startLocal: string;
  endLocal: string;
  minuteOfDay: number;
  priceBaisa: number;
  status: SlotStatus;
}
export interface CourtAvailability {
  id: string;
  slug: string;
  nameEn: string;
  nameAr: string;
  slots: Slot[];
}
export type DayState = 'open' | 'full' | 'closed' | 'past' | 'beyond';
export interface CalendarDay {
  date: string;
  state: DayState;
  available: number;
}

export interface Booking {
  id: string;
  reference: string;
  status: BookingStatus;
  source: 'WEB' | 'ADMIN';
  court: { id: string; nameEn: string; nameAr: string; slug: string };
  customer: { id: string; name: string; phone: string; email: string | null } | null;
  date: string;
  startAt: string;
  endAt: string;
  startLocal: string;
  endLocal: string;
  durationMinutes: number;
  players: number;
  notes: string | null;
  subtotalBaisa: number;
  discountBaisa: number;
  totalBaisa: number;
  promotion: { id: string; nameEn: string; nameAr: string; code: string | null } | null;
  paymentMethod: 'PAY_AT_VENUE' | 'ONLINE';
  paymentStatus: PaymentStatus;
  holdExpiresAt: string | null;
  cancelledAt: string | null;
  cancelReason: string | null;
  createdAt: string;
  cancellable: boolean;
}

export interface ProductVariant {
  id: string;
  sku: string;
  size: string | null;
  color: string | null;
  colorHex: string | null;
  priceBaisa: number;
  stock: number;
  inStock: boolean;
  lowStock: boolean;
}

export interface Product {
  id: string;
  slug: string;
  nameEn: string;
  nameAr: string;
  descriptionEn: string;
  descriptionAr: string;
  category: { id: string; slug: string; nameEn: string; nameAr: string };
  basePriceBaisa: number;
  compareAtPriceBaisa: number | null;
  minPriceBaisa: number;
  maxPriceBaisa: number;
  status: 'DRAFT' | 'ACTIVE' | 'ARCHIVED';
  isFeatured: boolean;
  isNewArrival: boolean;
  isSample: boolean;
  images: { id: string; url: string; altEn: string; altAr: string }[];
  variants: ProductVariant[];
  sizes: string[];
  colors: { name: string; hex: string | null }[];
  inStock: boolean;
  createdAt: string;
}

export interface Category {
  id: string;
  slug: string;
  nameEn: string;
  nameAr: string;
  descriptionEn: string | null;
  descriptionAr: string | null;
  imageUrl: string | null;
  sortOrder: number;
  isActive: boolean;
  productCount?: number;
}

export interface CartItem {
  id: string;
  variantId: string;
  productId: string;
  slug: string;
  nameEn: string;
  nameAr: string;
  image: string | null;
  size: string | null;
  color: string | null;
  sku: string;
  unitPriceBaisa: number;
  quantity: number;
  lineTotalBaisa: number;
  stock: number;
  available: boolean;
  problem: 'UNAVAILABLE' | 'OUT_OF_STOCK' | 'INSUFFICIENT_STOCK' | null;
}

export interface Cart {
  items: CartItem[];
  count: number;
  subtotalBaisa: number;
  fulfillment: { pickup: boolean; delivery: boolean; deliveryFeeBaisa: number; deliveryCities: string[] };
}

export interface OrderItem {
  id: string;
  nameEn: string;
  nameAr: string;
  variantLabel: string | null;
  sku: string;
  unitPriceBaisa: number;
  quantity: number;
  lineTotalBaisa: number;
  productId: string | null;
}

export interface Order {
  id: string;
  orderNumber: string;
  status: FulfillmentStatus;
  paymentStatus: PaymentStatus;
  paymentMethod: 'CASH_ON_DELIVERY' | 'PAY_AT_PICKUP' | 'ONLINE';
  fulfillmentMethod: 'DELIVERY' | 'PICKUP';
  contactName: string;
  contactPhone: string;
  contactEmail: string | null;
  addressLine: string | null;
  city: string | null;
  notes: string | null;
  subtotalBaisa: number;
  deliveryFeeBaisa: number;
  discountBaisa: number;
  totalBaisa: number;
  items: OrderItem[];
  customer: { id: string; name: string; phone: string; email: string | null };
  promotion: { code: string | null; nameEn: string; nameAr: string } | null;
  createdAt: string;
}

export interface Paged<T> {
  total: number;
  page: number;
  pageSize: number;
  items?: T[];
}
