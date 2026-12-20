import type { Prisma } from '@prisma/client';
import { prisma } from '../../common/prisma.js';

export const productInclude = {
  category: { select: { id: true, slug: true, nameEn: true, nameAr: true } },
  images: { orderBy: { sortOrder: 'asc' } },
  variants: { where: { isActive: true }, orderBy: { sortOrder: 'asc' }, include: { inventory: true } },
} satisfies Prisma.ProductInclude;

type ProductFull = Prisma.ProductGetPayload<{ include: typeof productInclude }>;

export function serializeProduct(p: ProductFull) {
  const variants = p.variants.map((v) => {
    const stock = v.inventory?.quantity ?? 0;
    return {
      id: v.id,
      sku: v.sku,
      size: v.size,
      color: v.color,
      colorHex: v.colorHex,
      priceBaisa: v.priceBaisa ?? p.basePriceBaisa,
      stock,
      inStock: stock > 0,
      lowStock: stock > 0 && stock <= (v.inventory?.lowStockThreshold ?? 3),
    };
  });
  const prices = variants.map((v) => v.priceBaisa);
  return {
    id: p.id,
    slug: p.slug,
    nameEn: p.nameEn,
    nameAr: p.nameAr,
    descriptionEn: p.descriptionEn,
    descriptionAr: p.descriptionAr,
    category: p.category,
    basePriceBaisa: p.basePriceBaisa,
    compareAtPriceBaisa: p.compareAtPriceBaisa,
    minPriceBaisa: prices.length ? Math.min(...prices) : p.basePriceBaisa,
    maxPriceBaisa: prices.length ? Math.max(...prices) : p.basePriceBaisa,
    status: p.status,
    isFeatured: p.isFeatured,
    isNewArrival: p.isNewArrival,
    isSample: p.isSample,
    images: p.images.map((i) => ({ id: i.id, url: i.url, altEn: i.altEn, altAr: i.altAr })),
    variants,
    sizes: [...new Set(variants.map((v) => v.size).filter(Boolean))] as string[],
    colors: [...new Map(variants.filter((v) => v.color).map((v) => [v.color, { name: v.color!, hex: v.colorHex }])).values()],
    inStock: variants.some((v) => v.inStock),
    createdAt: p.createdAt.toISOString(),
  };
}

/** Units sold per product, counting only orders that were not cancelled. */
export async function bestSellerIds(limit = 8) {
  const rows = await prisma.orderItem.groupBy({
    by: ['productId'],
    where: { productId: { not: null }, order: { status: { not: 'CANCELLED' } } },
    _sum: { quantity: true },
    orderBy: { _sum: { quantity: 'desc' } },
    take: limit,
  });
  return rows.map((r) => ({ productId: r.productId!, units: r._sum.quantity ?? 0 }));
}
