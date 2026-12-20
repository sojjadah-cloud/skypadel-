import { Router } from 'express';
import { z } from 'zod';
import type { Prisma } from '@prisma/client';
import { prisma } from '../../common/prisma.js';
import { audit } from '../../common/audit.js';
import { badRequest, notFound } from '../../common/errors.js';
import { PaginationSchema, paginate } from '../../common/http.js';
import { requireAdmin } from '../auth/auth.middleware.js';
import { serializeProduct } from '../products/products.service.js';

export const productsAdmin = Router();

const adminInclude = {
  category: { select: { id: true, slug: true, nameEn: true, nameAr: true } },
  images: { orderBy: { sortOrder: 'asc' } },
  variants: { orderBy: { sortOrder: 'asc' }, include: { inventory: true } },
} satisfies Prisma.ProductInclude;

const Slug = z.string().trim().toLowerCase().regex(/^[a-z0-9-]{2,80}$/, 'Use lowercase letters, numbers and dashes');
const ImageUrl = z.string().trim().max(500).regex(/^(\/uploads\/|\/samples\/|https:\/\/)/, 'Upload an image or use an https:// URL');

const VariantSchema = z.object({
  id: z.string().optional(),
  sku: z.string().trim().min(1).max(60),
  size: z.string().trim().max(20).nullable().optional(),
  color: z.string().trim().max(30).nullable().optional(),
  colorHex: z.string().trim().regex(/^#[0-9a-fA-F]{6}$/).nullable().optional(),
  priceBaisa: z.number().int().min(0).max(10_000_000).nullable().optional(),
  isActive: z.boolean().default(true),
  quantity: z.number().int().min(0).max(100_000).default(0),
  lowStockThreshold: z.number().int().min(0).max(1000).default(3),
});

const ProductSchema = z.object({
  slug: Slug,
  nameEn: z.string().trim().min(1).max(120),
  nameAr: z.string().trim().min(1).max(120),
  descriptionEn: z.string().trim().max(4000).default(''),
  descriptionAr: z.string().trim().max(4000).default(''),
  categoryId: z.string().min(1),
  basePriceBaisa: z.number().int().min(0).max(10_000_000),
  compareAtPriceBaisa: z.number().int().min(0).max(10_000_000).nullable().optional(),
  status: z.enum(['DRAFT', 'ACTIVE', 'ARCHIVED']).default('DRAFT'),
  isFeatured: z.boolean().default(false),
  isNewArrival: z.boolean().default(false),
  isSample: z.boolean().default(false),
  images: z.array(z.object({ url: ImageUrl, altEn: z.string().max(200).default(''), altAr: z.string().max(200).default('') })).max(10).default([]),
  variants: z.array(VariantSchema).min(1, 'Add at least one variant').max(60),
});

productsAdmin.get('/', async (req, res) => {
  const q = PaginationSchema.extend({
    q: z.string().trim().max(80).optional(),
    status: z.enum(['DRAFT', 'ACTIVE', 'ARCHIVED']).optional(),
    categoryId: z.string().optional(),
  }).parse(req.query);
  const where: Prisma.ProductWhereInput = {
    ...(q.status ? { status: q.status } : {}),
    ...(q.categoryId ? { categoryId: q.categoryId } : {}),
    ...(q.q ? { OR: [{ nameEn: { contains: q.q, mode: 'insensitive' } }, { nameAr: { contains: q.q } }, { variants: { some: { sku: { contains: q.q, mode: 'insensitive' } } } }] } : {}),
  };
  const [rows, total] = await Promise.all([
    prisma.product.findMany({ where, include: adminInclude, orderBy: { updatedAt: 'desc' }, ...paginate(q) }),
    prisma.product.count({ where }),
  ]);
  res.json({ products: rows.map((p) => ({ ...serializeProduct(p), allVariants: p.variants.map(adminVariant) })), total, page: q.page, pageSize: q.pageSize });
});

const adminVariant = (v: Prisma.ProductVariantGetPayload<{ include: { inventory: true } }>) => ({
  id: v.id,
  sku: v.sku,
  size: v.size,
  color: v.color,
  colorHex: v.colorHex,
  priceBaisa: v.priceBaisa,
  isActive: v.isActive,
  quantity: v.inventory?.quantity ?? 0,
  lowStockThreshold: v.inventory?.lowStockThreshold ?? 3,
});

productsAdmin.get('/:id', async (req, res) => {
  const p = await prisma.product.findUnique({ where: { id: String(req.params.id) }, include: adminInclude });
  if (!p) throw notFound('Product');
  res.json({ product: { ...serializeProduct(p), allVariants: p.variants.map(adminVariant) } });
});

productsAdmin.post('/', requireAdmin, async (req, res) => {
  const body = ProductSchema.parse(req.body);
  const p = await prisma.product.create({
    data: {
      ...productFields(body),
      images: { create: body.images.map((img, i) => ({ ...img, sortOrder: i })) },
      variants: {
        create: body.variants.map((v, i) => ({
          ...variantFields(v),
          sortOrder: i,
          inventory: { create: { quantity: v.quantity, lowStockThreshold: v.lowStockThreshold } },
        })),
      },
    },
    include: adminInclude,
  });
  await audit(req, 'product.create', 'Product', p.id, { slug: p.slug });
  res.status(201).json({ product: serializeProduct(p) });
});

const productFields = (b: z.infer<typeof ProductSchema> | Partial<z.infer<typeof ProductSchema>>) => {
  const { images: _i, variants: _v, ...rest } = b;
  return rest as Omit<z.infer<typeof ProductSchema>, 'images' | 'variants'>;
};
const variantFields = (v: z.infer<typeof VariantSchema>) => ({
  sku: v.sku,
  size: v.size || null,
  color: v.color || null,
  colorHex: v.colorHex || null,
  priceBaisa: v.priceBaisa ?? null,
  isActive: v.isActive,
});

productsAdmin.patch('/:id', requireAdmin, async (req, res) => {
  const body = ProductSchema.partial().parse(req.body);
  const id = String(req.params.id);
  const existing = await prisma.product.findUnique({ where: { id }, include: { variants: { include: { orderItems: { take: 1 } } } } });
  if (!existing) throw notFound('Product');

  await prisma.$transaction(async (tx) => {
    await tx.product.update({ where: { id }, data: productFields(body) });
    if (body.images) {
      await tx.productImage.deleteMany({ where: { productId: id } });
      await tx.productImage.createMany({ data: body.images.map((img, i) => ({ ...img, productId: id, sortOrder: i })) });
    }
    if (body.variants) {
      const keep = new Set(body.variants.map((v) => v.id).filter(Boolean));
      for (const old of existing.variants) {
        if (keep.has(old.id)) continue;
        // Variants that were ever ordered are deactivated rather than deleted, preserving order history.
        if (old.orderItems.length) await tx.productVariant.update({ where: { id: old.id }, data: { isActive: false } });
        else await tx.productVariant.delete({ where: { id: old.id } });
      }
      for (const [i, v] of body.variants.entries()) {
        if (v.id && existing.variants.some((x) => x.id === v.id)) {
          await tx.productVariant.update({ where: { id: v.id }, data: { ...variantFields(v), sortOrder: i } });
          await tx.inventory.upsert({
            where: { variantId: v.id },
            create: { variantId: v.id, quantity: v.quantity, lowStockThreshold: v.lowStockThreshold },
            update: { quantity: v.quantity, lowStockThreshold: v.lowStockThreshold },
          });
        } else {
          await tx.productVariant.create({
            data: { ...variantFields(v), productId: id, sortOrder: i, inventory: { create: { quantity: v.quantity, lowStockThreshold: v.lowStockThreshold } } },
          });
        }
      }
    }
  });
  await audit(req, 'product.update', 'Product', id, { fields: Object.keys(body) });
  const p = await prisma.product.findUniqueOrThrow({ where: { id }, include: adminInclude });
  res.json({ product: { ...serializeProduct(p), allVariants: p.variants.map(adminVariant) } });
});

/** Products with order history are archived; never-ordered products are deleted. */
productsAdmin.delete('/:id', requireAdmin, async (req, res) => {
  const id = String(req.params.id);
  const ordered = await prisma.orderItem.count({ where: { productId: id } });
  if (ordered > 0) {
    await prisma.product.update({ where: { id }, data: { status: 'ARCHIVED', isFeatured: false } });
    await audit(req, 'product.archive', 'Product', id);
    res.json({ archived: true });
    return;
  }
  await prisma.product.delete({ where: { id } });
  await audit(req, 'product.delete', 'Product', id);
  res.json({ deleted: true });
});

/** Stock adjustments are open to staff (counting stock is a day-to-day job). */
productsAdmin.patch('/inventory/:variantId', async (req, res) => {
  const body = z.object({ quantity: z.number().int().min(0).max(100_000).optional(), delta: z.number().int().min(-100_000).max(100_000).optional() }).parse(req.body);
  if (body.quantity === undefined && body.delta === undefined) throw badRequest('NOTHING_TO_UPDATE', 'Provide quantity or delta');
  const inv = await prisma.$transaction(async (tx) => {
    const current = await tx.inventory.upsert({ where: { variantId: String(req.params.variantId) }, create: { variantId: String(req.params.variantId), quantity: 0 }, update: {} });
    const next = body.quantity ?? Math.max(0, current.quantity + (body.delta ?? 0));
    return tx.inventory.update({ where: { id: current.id }, data: { quantity: next } });
  });
  await audit(req, 'inventory.update', 'Inventory', inv.variantId, body);
  res.json({ inventory: inv });
});

// ── Categories ──
const CategorySchema = z.object({
  slug: Slug,
  nameEn: z.string().trim().min(1).max(80),
  nameAr: z.string().trim().min(1).max(80),
  descriptionEn: z.string().trim().max(500).nullable().optional(),
  descriptionAr: z.string().trim().max(500).nullable().optional(),
  imageUrl: ImageUrl.nullable().optional().or(z.literal('')),
  sortOrder: z.number().int().default(0),
  isActive: z.boolean().default(true),
});

export const categoriesAdmin = Router();

categoriesAdmin.get('/', async (_req, res) => {
  const categories = await prisma.productCategory.findMany({ orderBy: { sortOrder: 'asc' }, include: { _count: { select: { products: true } } } });
  res.json({ categories });
});

categoriesAdmin.post('/', requireAdmin, async (req, res) => {
  const body = CategorySchema.parse(req.body);
  const c = await prisma.productCategory.create({ data: { ...body, imageUrl: body.imageUrl || null } });
  await audit(req, 'category.create', 'ProductCategory', c.id, body);
  res.status(201).json({ category: c });
});

categoriesAdmin.patch('/:id', requireAdmin, async (req, res) => {
  const body = CategorySchema.partial().parse(req.body);
  const c = await prisma.productCategory.update({ where: { id: String(req.params.id) }, data: { ...body, ...(body.imageUrl !== undefined ? { imageUrl: body.imageUrl || null } : {}) } });
  await audit(req, 'category.update', 'ProductCategory', c.id, body);
  res.json({ category: c });
});

categoriesAdmin.delete('/:id', requireAdmin, async (req, res) => {
  const count = await prisma.product.count({ where: { categoryId: String(req.params.id) } });
  if (count > 0) throw badRequest('CATEGORY_IN_USE', 'Move or delete the products in this category first, or deactivate it instead');
  await prisma.productCategory.delete({ where: { id: String(req.params.id) } });
  await audit(req, 'category.delete', 'ProductCategory', String(req.params.id));
  res.status(204).end();
});
