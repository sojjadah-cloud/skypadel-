import { Link, useNavigate } from 'react-router';
import { useTranslation } from 'react-i18next';
import { AnimatePresence, motion } from 'motion/react';
import { ShoppingBag, Trash2 } from 'lucide-react';
import { Drawer } from '@/components/ui/Overlay';
import { Button } from '@/components/ui/Button';
import { EmptyState, ErrorState, Loader } from '@/components/ui/Feedback';
import { ImageFallback, QuantitySelector } from '@/components/ui/Brand';
import { useToast } from '@/components/ui/Toast';
import { useCart, useCartActions } from '@/hooks/data';
import { useLang } from '@/hooks/ui';
import { cn, formatOMR, pick } from '@/utils/format';
import { ApiError } from '@/services/api';
import type { CartItem } from '@/types/api';

export function CartLine({ item, compact }: { item: CartItem; compact?: boolean }) {
  const { t } = useTranslation();
  const lang = useLang();
  const toast = useToast();
  const { update, remove } = useCartActions();
  const onErr = (e: unknown) => toast(e instanceof ApiError ? e.message : t('common.errorBody'), 'error');
  const name = pick(item as unknown as Record<string, unknown>, 'name', lang);
  return (
    <div className={cn('flex gap-4 py-4', item.problem && 'rounded-md bg-danger/5 px-3')}>
      <Link to={`/store/product/${item.slug}`} className="block size-20 shrink-0 overflow-hidden rounded-md bg-mist">
        {item.image ? <img src={item.image} alt="" className="size-full object-cover" loading="lazy" /> : <ImageFallback className="size-full" />}
      </Link>
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <div className="flex items-start justify-between gap-3">
          <Link to={`/store/product/${item.slug}`} className="line-clamp-2 text-sm font-semibold hover:text-teal">
            {name}
          </Link>
          <span className="shrink-0 text-sm font-semibold tabular-nums">{formatOMR(item.lineTotalBaisa, lang)}</span>
        </div>
        <span className="text-[13px] text-muted">{[item.size, item.color].filter(Boolean).join(' · ') || formatOMR(item.unitPriceBaisa, lang)}</span>
        {item.problem && <span className="text-[13px] font-semibold text-danger">{t(`cart.problem.${item.problem}`, { count: item.stock })}</span>}
        <div className="mt-auto flex items-center justify-between pt-2">
          {!compact ? (
            <QuantitySelector
              size="sm"
              value={item.quantity}
              max={Math.max(1, Math.min(20, item.stock))}
              disabled={update.isPending || !item.available}
              onChange={(q) => update.mutate({ itemId: item.id, quantity: q }, { onError: onErr })}
            />
          ) : (
            <span className="text-[13px] text-muted">× {item.quantity}</span>
          )}
          {!compact && (
            <button
              type="button"
              onClick={() => remove.mutate(item.id, { onError: onErr })}
              className="focus-ring -mx-2 inline-flex min-h-11 items-center gap-1.5 rounded-sm px-2 text-[13px] text-muted hover:text-danger"
            >
              <Trash2 className="size-3.5" aria-hidden />
              {t('cart.remove')}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

export function CartDrawer({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useTranslation();
  const lang = useLang();
  const nav = useNavigate();
  const { data: cart, isLoading, isError, error, refetch } = useCart();
  const hasProblems = cart?.items.some((i) => i.problem);

  return (
    <Drawer
      open={open}
      onClose={onClose}
      title={t('cart.title')}
      footer={
        cart && cart.items.length > 0 ? (
          <div className="flex flex-col gap-4">
            <div className="flex items-baseline justify-between">
              <span className="text-sm text-muted">{t('cart.subtotal')}</span>
              <span className="text-xl font-bold tabular-nums">{formatOMR(cart.subtotalBaisa, lang)}</span>
            </div>
            {hasProblems && <p className="text-[13px] text-danger">{t('cart.fixProblems')}</p>}
            <Button
              size="lg"
              arrow
              disabled={hasProblems}
              onClick={() => {
                onClose();
                nav('/checkout');
              }}
            >
              {t('cart.checkout')}
            </Button>
          </div>
        ) : undefined
      }
    >
      {isLoading ? (
        <Loader />
      ) : isError ? (
        <ErrorState error={error} onRetry={() => refetch()} />
      ) : !cart || cart.items.length === 0 ? (
        <EmptyState
          icon={<ShoppingBag className="size-6" />}
          title={t('cart.empty')}
          body={t('cart.emptyBody')}
          action={
            <Button
              variant="outline"
              onClick={() => {
                onClose();
                nav('/store');
              }}
            >
              {t('cart.shop')}
            </Button>
          }
        />
      ) : (
        <div className="divide-y divide-line px-5">
          <AnimatePresence initial={false}>
            {cart.items.map((i) => (
              <motion.div key={i.id} layout exit={{ opacity: 0, height: 0 }} transition={{ duration: 0.3 }}>
                <CartLine item={i} />
              </motion.div>
            ))}
          </AnimatePresence>
        </div>
      )}
    </Drawer>
  );
}
