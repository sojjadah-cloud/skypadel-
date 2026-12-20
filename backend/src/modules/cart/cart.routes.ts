import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../../common/prisma.js';
import { badRequest, notFound } from '../../common/errors.js';
import { noStore } from '../../common/http.js';
import { cartInclude, resolveCart, serializeCart } from './cart.service.js';

export const cartRouter = Router();
cartRouter.use(noStore);

const MAX_QTY = 20;

cartRouter.get('/', async (req, res) => {
  const cart = await resolveCart(req, res, false);
  res.json({ cart: await serializeCart(cart) });
});

cartRouter.post('/items', async (req, res) => {
  const body = z.object({ variantId: z.string().min(1), quantity: z.number().int().min(1).max(MAX_QTY) }).parse(req.body);
  const variant = await prisma.productVariant.findUnique({ where: { id: body.variantId }, include: { inventory: true, product: true } });
  if (!variant || !variant.isActive || variant.product.status !== 'ACTIVE') throw notFound('Product');
  const cart = (await resolveCart(req, res, true))!;
  const existing = cart.items.find((i) => i.variantId === body.variantId);
  const nextQty = Math.min(MAX_QTY, (existing?.quantity ?? 0) + body.quantity);
  const stock = variant.inventory?.quantity ?? 0;
  if (nextQty > stock) throw badRequest('INSUFFICIENT_STOCK', stock > 0 ? `Only ${stock} left in stock` : 'This item is out of stock', { stock });
  await prisma.cartItem.upsert({
    where: { cartId_variantId: { cartId: cart.id, variantId: body.variantId } },
    create: { cartId: cart.id, variantId: body.variantId, quantity: nextQty },
    update: { quantity: nextQty },
  });
  const fresh = await prisma.cart.findUnique({ where: { id: cart.id }, include: cartInclude });
  res.status(201).json({ cart: await serializeCart(fresh) });
});

cartRouter.patch('/items/:itemId', async (req, res) => {
  const { quantity } = z.object({ quantity: z.number().int().min(1).max(MAX_QTY) }).parse(req.body);
  const cart = await resolveCart(req, res, false);
  const item = cart?.items.find((i) => i.id === String(req.params.itemId));
  if (!item) throw notFound('Cart item');
  const stock = item.variant.inventory?.quantity ?? 0;
  if (quantity > stock) throw badRequest('INSUFFICIENT_STOCK', `Only ${stock} left in stock`, { stock });
  await prisma.cartItem.update({ where: { id: item.id }, data: { quantity } });
  res.json({ cart: await serializeCart(await resolveCart(req, res, false)) });
});

cartRouter.delete('/items/:itemId', async (req, res) => {
  const cart = await resolveCart(req, res, false);
  const item = cart?.items.find((i) => i.id === String(req.params.itemId));
  if (!item) throw notFound('Cart item');
  await prisma.cartItem.delete({ where: { id: item.id } });
  res.json({ cart: await serializeCart(await resolveCart(req, res, false)) });
});

cartRouter.delete('/', async (req, res) => {
  const cart = await resolveCart(req, res, false);
  if (cart) await prisma.cartItem.deleteMany({ where: { cartId: cart.id } });
  res.json({ cart: await serializeCart(await resolveCart(req, res, false)) });
});
