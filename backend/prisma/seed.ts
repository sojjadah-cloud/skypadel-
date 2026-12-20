/**
 * Seed: first admin account, one court with the published 16:00–02:00 hours, the store
 * categories, and a small SAMPLE catalogue (isSample = true, labelled on the storefront).
 *
 * Deliberately NOT seeded: the court's hourly price (left at 0 = "not set" until the admin
 * enters the real rate), real products, stock levels or business statistics.
 * Safe to run repeatedly.
 */
import { PrismaClient } from '@prisma/client';
import { hash } from '@node-rs/argon2';

const prisma = new PrismaClient();

const CATEGORIES = [
  { slug: 'rackets', nameEn: 'Padel Rackets', nameAr: 'مضارب البادل', sortOrder: 1 },
  { slug: 'balls', nameEn: 'Padel Balls', nameAr: 'كرات البادل', sortOrder: 2 },
  { slug: 'sportswear', nameEn: 'Sportswear', nameAr: 'ملابس رياضية', sortOrder: 3 },
  { slug: 'accessories', nameEn: 'Accessories', nameAr: 'إكسسوارات', sortOrder: 4 },
  { slug: 'merchandise', nameEn: 'SKY PADEL Merchandise', nameAr: 'منتجات سكاي بادل', sortOrder: 5 },
];

type SampleVariant = { sku: string; size?: string; color?: string; colorHex?: string; qty: number };
type Sample = {
  slug: string;
  category: string;
  nameEn: string;
  nameAr: string;
  descriptionEn: string;
  descriptionAr: string;
  priceBaisa: number;
  image: string;
  featured?: boolean;
  newArrival?: boolean;
  variants: SampleVariant[];
};

// SAMPLE catalogue: placeholder names, prices and stock for demonstrating the store.
const SAMPLES: Sample[] = [
  {
    slug: 'sample-carbon-control-racket',
    category: 'rackets',
    nameEn: 'Carbon Control Racket',
    nameAr: 'مضرب كاربون للتحكم',
    descriptionEn: 'Sample product. A round-head racket profile aimed at control and touch. Replace with real catalogue details in Admin → Products.',
    descriptionAr: 'منتج تجريبي. مضرب برأس دائري يركّز على التحكم واللمسة. استبدل التفاصيل بالمنتجات الحقيقية من لوحة الإدارة.',
    priceBaisa: 45_000,
    image: '/samples/racket-control.svg',
    featured: true,
    variants: [{ sku: 'SMP-RKT-CTRL', qty: 6 }],
  },
  {
    slug: 'sample-power-diamond-racket',
    category: 'rackets',
    nameEn: 'Power Diamond Racket',
    nameAr: 'مضرب الماسي للقوة',
    descriptionEn: 'Sample product. A diamond-head profile for players who attack from the net.',
    descriptionAr: 'منتج تجريبي. مضرب بشكل ماسي للاعبين الهجوميين عند الشبكة.',
    priceBaisa: 62_000,
    image: '/samples/racket-power.svg',
    featured: true,
    newArrival: true,
    variants: [{ sku: 'SMP-RKT-PWR', qty: 3 }],
  },
  {
    slug: 'sample-padel-balls-tube',
    category: 'balls',
    nameEn: 'Padel Balls — Tube of 3',
    nameAr: 'كرات بادل — علبة 3 كرات',
    descriptionEn: 'Sample product. Pressurised balls in a resealable tube.',
    descriptionAr: 'منتج تجريبي. كرات مضغوطة في علبة قابلة لإعادة الإغلاق.',
    priceBaisa: 3_500,
    image: '/samples/balls.svg',
    featured: true,
    variants: [{ sku: 'SMP-BALL-3', qty: 40 }],
  },
  {
    slug: 'sample-performance-tee',
    category: 'sportswear',
    nameEn: 'Performance Tee',
    nameAr: 'تيشيرت أداء رياضي',
    descriptionEn: 'Sample product. Lightweight, quick-dry training tee.',
    descriptionAr: 'منتج تجريبي. تيشيرت تدريب خفيف وسريع الجفاف.',
    priceBaisa: 9_000,
    image: '/samples/tee.svg',
    newArrival: true,
    variants: ['S', 'M', 'L', 'XL'].flatMap((size) => [
      { sku: `SMP-TEE-NVY-${size}`, size, color: 'Navy', colorHex: '#00345A', qty: size === 'XL' ? 0 : 5 },
      { sku: `SMP-TEE-WHT-${size}`, size, color: 'White', colorHex: '#F4F7FA', qty: 4 },
    ]),
  },
  {
    slug: 'sample-sky-padel-club-cap',
    category: 'merchandise',
    nameEn: 'SKY PADEL Club Cap',
    nameAr: 'قبعة نادي سكاي بادل',
    descriptionEn: 'Sample product. Club cap carrying the SKY PADEL mark.',
    descriptionAr: 'منتج تجريبي. قبعة النادي بشعار سكاي بادل.',
    priceBaisa: 6_000,
    image: '/samples/cap.svg',
    featured: true,
    variants: [
      { sku: 'SMP-CAP-NVY', color: 'Navy', colorHex: '#00345A', qty: 10 },
      { sku: 'SMP-CAP-TEAL', color: 'Teal', colorHex: '#14707F', qty: 8 },
    ],
  },
  {
    slug: 'sample-overgrip-pack',
    category: 'accessories',
    nameEn: 'Overgrip Pack of 3',
    nameAr: 'لفافات قبضة — 3 قطع',
    descriptionEn: 'Sample product. Tacky overgrips for a secure hold.',
    descriptionAr: 'منتج تجريبي. لفافات قبضة لثبات أفضل في اليد.',
    priceBaisa: 2_500,
    image: '/samples/grip.svg',
    variants: [{ sku: 'SMP-GRIP-3', qty: 25 }],
  },
  {
    slug: 'sample-racket-bag',
    category: 'accessories',
    nameEn: 'Racket Bag',
    nameAr: 'حقيبة مضارب',
    descriptionEn: 'Sample product. Holds two rackets, balls and a change of clothes.',
    descriptionAr: 'منتج تجريبي. تتسع لمضربين والكرات وملابس إضافية.',
    priceBaisa: 18_000,
    image: '/samples/bag.svg',
    newArrival: true,
    variants: [{ sku: 'SMP-BAG', qty: 2 }],
  },
  {
    slug: 'sample-club-hoodie',
    category: 'merchandise',
    nameEn: 'SKY PADEL Hoodie',
    nameAr: 'هودي سكاي بادل',
    descriptionEn: 'Sample product. Club hoodie for cooler evenings.',
    descriptionAr: 'منتج تجريبي. هودي النادي للأمسيات الباردة.',
    priceBaisa: 15_000,
    image: '/samples/hoodie.svg',
    variants: ['S', 'M', 'L'].map((size) => ({ sku: `SMP-HOOD-${size}`, size, color: 'Navy', colorHex: '#00345A', qty: 3 })),
  },
];

async function main() {
  const email = (process.env.SEED_ADMIN_EMAIL ?? 'admin@skypadel.local').toLowerCase();
  const password = process.env.SEED_ADMIN_PASSWORD ?? 'change-me-now-please';
  await prisma.user.upsert({
    where: { email },
    create: { email, name: 'Club Administrator', role: 'ADMIN', passwordHash: await hash(password, { memoryCost: 19456, timeCost: 2, parallelism: 1 }) },
    update: {},
  });

  const court = await prisma.court.upsert({
    where: { slug: 'court-1' },
    create: { slug: 'court-1', nameEn: 'Court 1', nameAr: 'الملعب 1', hourlyRateBaisa: 0, sortOrder: 1 },
    update: {},
  });
  // Published hours: approximately 16:00 → 02:00 every day (editable in Admin → Courts).
  for (let d = 1; d <= 7; d++) {
    await prisma.courtAvailability.upsert({
      where: { courtId_dayOfWeek: { courtId: court.id, dayOfWeek: d } },
      create: { courtId: court.id, dayOfWeek: d, openMinute: 16 * 60, closeMinute: 26 * 60, isClosed: false },
      update: {},
    });
  }

  const cats = new Map<string, string>();
  for (const c of CATEGORIES) {
    const row = await prisma.productCategory.upsert({ where: { slug: c.slug }, create: c, update: {} });
    cats.set(c.slug, row.id);
  }

  if (process.env.SEED_SAMPLES !== 'false') {
    for (const s of SAMPLES) {
      const exists = await prisma.product.findUnique({ where: { slug: s.slug } });
      if (exists) continue;
      await prisma.product.create({
        data: {
          slug: s.slug,
          nameEn: s.nameEn,
          nameAr: s.nameAr,
          descriptionEn: s.descriptionEn,
          descriptionAr: s.descriptionAr,
          categoryId: cats.get(s.category)!,
          basePriceBaisa: s.priceBaisa,
          status: 'ACTIVE',
          isFeatured: !!s.featured,
          isNewArrival: !!s.newArrival,
          isSample: true,
          images: { create: [{ url: s.image, altEn: `${s.nameEn} (sample illustration)`, altAr: `${s.nameAr} (رسم توضيحي)` }] },
          variants: {
            create: s.variants.map((v, i) => ({
              sku: v.sku,
              size: v.size,
              color: v.color,
              colorHex: v.colorHex,
              sortOrder: i,
              inventory: { create: { quantity: v.qty } },
            })),
          },
        },
      });
    }
  }
  console.info(`Seed complete. Admin: ${email}${process.env.SEED_ADMIN_PASSWORD ? '' : ' / change-me-now-please'} — change this password after first login.`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
