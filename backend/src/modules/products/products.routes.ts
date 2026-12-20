import { Router } from 'express';
import { z } from 'zod';
import type { Prisma } from '@prisma/client';
import { prisma } from '../../common/prisma.js';
import { notFound } from '../../common/errors.js';
import { PaginationSchema, paginate } from '../../common/http.js';
import { bestSellerIds, productInclude, serializeProduct } from './products.service.js';

export const productsRouter = Router();
export const categoriesRouter = Router();

categoriesRouter.get('/', async (_req, res) => {
  const categories = await prisma.productCategory.findMany({
    where: { isActive: true },
    orderBy: { sortOrder: 'asc' },
    include: { _count: { select: { products: { where: { status: 'ACTIVE' } } } } },
  });
  res.setHeader('Cache-Control', 'public, max-age=60');
  res.json({
    categories: categories.map(({ _count, ...c }) => ({ ...c, productCount: _count.products })),
  });
});

const ListQuery = PaginationSchema.extend({
  category: z.string().max(80).optional(),
  q: z.string().trim().max(80).optional(),
  featured: z.enum(['true', 'false']).optional(),
  newArrival: z.enum(['true', 'false']).optional(),
  inStock: z.enum(['true', 'false']).optional(),
  size: z.string().max(20).optional(),
  sort: z.enum(['newest', 'price-asc', 'price-desc', 'best', 'name']).default('newest'),
});

productsRouter.get('/', async (req, res) => {
  const q = ListQuery.parse(req.query);
  const where: Prisma.ProductWhereInput = {
    status: 'ACTIVE',
    category: { isActive: true, ...(q.category ? { slug: q.category } : {}) },
    ...(q.featured === 'true' ? { isFeatured: true } : {}),
    ...(q.newArrival === 'true' ? { isNewArrival: true } : {}),
    ...(q.q
      ? {
          OR: [
            { nameEn: { contains: q.q, mode: 'insensitive' } },
            { nameAr: { contains: q.q, mode: 'insensitive' } },
            { descriptionEn: { contains: q.q, mode: 'insensitive' } },
          ],
        }
      : {}),
    ...(q.size ? { variants: { some: { size: q.size, isActive: true } } } : {}),
    ...(q.inStock === 'true' ? { variants: { some: { isActive: true, inventory: { quantity: { gt: 0 } } } } } : {}),
  };

  if (q.sort === 'best') {
    const best = await bestSellerIds(50);
    const ids = best.map((b) => b.productId);
    const rows = await prisma.product.findMany({ where: { ...where, id: { in: ids } }, include: productInclude });
    const ordered = ids.map((id) => rows.find((r) => r.id === id)).filter((r): r is NonNullable<typeof r> => !!r);
    const page = ordered.slice((q.page - 1) * q.pageSize, q.page * q.pageSize);
    res.json({ products: page.map(serializeProduct), total: ordered.length, page: q.page, pageSize: q.pageSize });
    return;
  }

  const orderBy: Prisma.ProductOrderByWithRelationInput =
    q.sort === 'price-asc'
      ? { basePriceBaisa: 'asc' }
      : q.sort === 'price-desc'
        ? { basePriceBaisa: 'desc' }
        : q.sort === 'name'
          ? { nameEn: 'asc' }
          : { createdAt: 'desc' };
  const [rows, total] = await Promise.all([
    prisma.product.findMany({ where, include: productInclude, orderBy, ...paginate(q) }),
    prisma.product.count({ where }),
  ]);
  res.json({ products: rows.map(serializeProduct), total, page: q.page, pageSize: q.pageSize });
});

productsRouter.get('/:slug', async (req, res) => {
  const p = await prisma.product.findFirst({
    where: { slug: String(req.params.slug), status: 'ACTIVE' },
    include: productInclude,
  });
  if (!p) throw notFound('Product');
  const related = await prisma.product.findMany({
    where: { status: 'ACTIVE', categoryId: p.categoryId, id: { not: p.id } },
    include: productInclude,
    take: 4,
    orderBy: { isFeatured: 'desc' },
  });
  res.json({ product: serializeProduct(p), related: related.map(serializeProduct) });
});
