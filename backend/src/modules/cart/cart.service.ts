import type { Request, Response } from 'express';
import type { Prisma } from '@prisma/client';
import { prisma, type Tx } from '../../common/prisma.js';
import { randomToken, sha256 } from '../../common/crypto.js';
import { CART_COOKIE, cookieBase } from '../../common/http.js';
import { getSetting } from '../settings/settings.service.js';

export const cartInclude = {
  items: {
    orderBy: { createdAt: 'asc' },
    include: {
      variant: {
        include: {
          inventory: true,
          product: { include: { images: { orderBy: { sortOrder: 'asc' }, take: 1 }, category: { select: { slug: true } } } },
        },
      },
    },
  },
} satisfies Prisma.CartInclude;

export type CartFull = Prisma.CartGetPayload<{ include: typeof cartInclude }>;

/**
 * Resolve the caller's cart. Signed-in users own one cart; guests are identified by an
 * HTTP-only cookie. When a guest signs in, their guest cart is merged into the account cart.
 */
export async function resolveCart(req: Request, res: Response, create: boolean): Promise<CartFull | null> {
  const guestToken: string | undefined = req.cookies?.[CART_COOKIE];
  const guestCart = guestToken ? await prisma.cart.findUnique({ where: { tokenHash: sha256(guestToken) }, include: cartInclude }) : null;

  if (req.user) {
    let cart = await prisma.cart.findUnique({ where: { userId: req.user.id }, include: cartInclude });
    if (!cart && (create || guestCart)) cart = await prisma.cart.create({ data: { userId: req.user.id }, include: cartInclude });
    if (cart && guestCart && guestCart.id !== cart.id) {
      await prisma.$transaction(async (tx) => {
        for (const item of guestCart.items) {
          await tx.cartItem.upsert({
            where: { cartId_variantId: { cartId: cart!.id, variantId: item.variantId } },
            create: { cartId: cart!.id, variantId: item.variantId, quantity: item.quantity },
            update: { quantity: { increment: item.quantity } },
          });
        }
        await tx.cart.delete({ where: { id: guestCart.id } });
      });
      res.clearCookie(CART_COOKIE, cookieBase());
      cart = await prisma.cart.findUnique({ where: { id: cart.id }, include: cartInclude });
    }
    return cart;
  }

  if (guestCart) return guestCart;
  if (!create) return null;
  const token = randomToken();
  const cart = await prisma.cart.create({ data: { tokenHash: sha256(token) }, include: cartInclude });
  res.cookie(CART_COOKIE, token, { ...cookieBase(), maxAge: 30 * 86_400_000 });
  return cart;
}

export async function serializeCart(cart: CartFull | null, tx: Tx = prisma) {
  const store = await getSetting('store', tx);
  const items = (cart?.items ?? []).map((i) => {
    const v = i.variant;
    const unit = v.priceBaisa ?? v.product.basePriceBaisa;
    const stock = v.inventory?.quantity ?? 0;
    const available = v.isActive && v.product.status === 'ACTIVE';
    return {
      id: i.id,
      variantId: v.id,
      productId: v.product.id,
      slug: v.product.slug,
      nameEn: v.product.nameEn,
      nameAr: v.product.nameAr,
      image: v.product.images[0]?.url ?? null,
      size: v.size,
      color: v.color,
      sku: v.sku,
      unitPriceBaisa: unit,
      quantity: i.quantity,
      lineTotalBaisa: unit * i.quantity,
      stock,
      available,
      problem: !available ? 'UNAVAILABLE' : stock < i.quantity ? (stock === 0 ? 'OUT_OF_STOCK' : 'INSUFFICIENT_STOCK') : null,
    };
  });
  const subtotal = items.reduce((a, i) => a + i.lineTotalBaisa, 0);
  return {
    items,
    count: items.reduce((a, i) => a + i.quantity, 0),
    subtotalBaisa: subtotal,
    fulfillment: {
      pickup: store.pickupEnabled,
      delivery: store.deliveryEnabled,
      deliveryFeeBaisa: deliveryFee(store, subtotal),
      deliveryCities: store.deliveryCities,
    },
  };
}

export function deliveryFee(store: { deliveryFeeBaisa: number; freeDeliveryThresholdBaisa: number | null }, subtotal: number) {
  if (store.freeDeliveryThresholdBaisa != null && subtotal >= store.freeDeliveryThresholdBaisa) return 0;
  return store.deliveryFeeBaisa;
}
