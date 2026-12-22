import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import { motion } from 'motion/react';
import { Eye, Plus } from 'lucide-react';
import { Modal } from '@/components/ui/Overlay';
import { Badge } from '@/components/ui/Feedback';
import { Button } from '@/components/ui/Button';
import { ImageFallback, Price, QuantitySelector } from '@/components/ui/Brand';
import { useToast } from '@/components/ui/Toast';
import { useCartActions } from '@/hooks/data';
import { useLang } from '@/hooks/ui';
import { useSiteUi } from '@/components/layout/SiteChrome';
import { ApiError } from '@/services/api';
import { cn, pick } from '@/utils/format';
import type { Product, ProductVariant } from '@/types/api';

/** Variant picker shared by quick view and the product page. */
export function useVariantSelection(product: Product) {
  const [size, setSize] = useState<string | null>(product.sizes.length === 1 ? product.sizes[0] : null);
  const [color, setColor] = useState<string | null>(product.colors.length === 1 ? product.colors[0].name : null);
  const needsSize = product.sizes.length > 0;
  const needsColor = product.colors.length > 0;
  const variant: ProductVariant | undefined = useMemo(() => {
    if (product.variants.length === 1) return product.variants[0];
    return product.variants.find((v) => (!needsSize || v.size === size) && (!needsColor || v.color === color));
  }, [product, size, color, needsSize, needsColor]);
  const sizeAvailable = (s: string) => product.variants.some((v) => v.size === s && (!color || v.color === color) && v.inStock);
  const colorAvailable = (c: string) => product.variants.some((v) => v.color === c && (!size || v.size === size) && v.inStock);
  return { size, setSize, color, setColor, variant, sizeAvailable, colorAvailable };
}

export function VariantPicker({ product, sel }: { product: Product; sel: ReturnType<typeof useVariantSelection> }) {
  const { t } = useTranslation();
  return (
    <div className="flex flex-col gap-5">
      {product.colors.length > 0 && (
        <fieldset>
          <legend className="mb-2.5 text-[13px] font-semibold">
            {t('store.color')}: <span className="font-normal text-muted">{sel.color ?? '—'}</span>
          </legend>
          <div className="flex flex-wrap gap-2.5">
            {product.colors.map((c) => (
              <button
                key={c.name}
                type="button"
                onClick={() => sel.setColor(c.name)}
                aria-pressed={sel.color === c.name}
                aria-label={c.name}
                title={c.name}
                className={cn(
                  'focus-ring relative size-9 rounded-full border border-line transition-transform hover:scale-110',
                  sel.color === c.name && 'ring-2 ring-navy ring-offset-2',
                  !sel.colorAvailable(c.name) && 'opacity-40',
                )}
                style={{ background: c.hex ?? '#ccc' }}
              />
            ))}
          </div>
        </fieldset>
      )}
      {product.sizes.length > 0 && (
        <fieldset>
          <legend className="mb-2.5 text-[13px] font-semibold">{t('store.size')}</legend>
          <div className="flex flex-wrap gap-2">
            {product.sizes.map((s) => {
              const ok = sel.sizeAvailable(s);
              return (
                <button
                  key={s}
                  type="button"
                  onClick={() => sel.setSize(s)}
                  aria-pressed={sel.size === s}
                  className={cn(
                    'focus-ring h-11 min-w-12 rounded-md border px-3 text-sm font-semibold transition-colors',
                    sel.size === s ? 'border-navy bg-navy text-white' : 'border-line bg-surface hover:border-navy',
                    !ok && 'text-muted line-through decoration-1',
                  )}
                >
                  {s}
                </button>
              );
            })}
          </div>
        </fieldset>
      )}
    </div>
  );
}

export function StockLine({ variant }: { variant?: ProductVariant }) {
  const { t } = useTranslation();
  if (!variant) return null;
  if (!variant.inStock) return <span className="text-sm font-semibold text-danger-ink">{t('store.outOfStock')}</span>;
  if (variant.lowStock) return <span className="text-sm font-semibold text-warning-ink">{t('store.lowStock', { count: variant.stock })}</span>;
  return (
    <span className="inline-flex items-center gap-2 text-sm font-semibold text-success-ink">
      <span className="size-2 rounded-full bg-success" />
      {t('store.inStock')}
    </span>
  );
}

export function AddToCart({ product, sel, onAdded, size = 'lg' }: { product: Product; sel: ReturnType<typeof useVariantSelection>; onAdded?: () => void; size?: 'md' | 'lg' }) {
  const { t } = useTranslation();
  const toast = useToast();
  const { openCart } = useSiteUi();
  const { add } = useCartActions();
  const [qty, setQty] = useState(1);
  const v = sel.variant;
  const max = v ? Math.max(1, Math.min(20, v.stock)) : 1;
  return (
    <div className="flex flex-col gap-3">
      <div className="flex gap-3">
        <QuantitySelector value={qty} onChange={setQty} max={max} disabled={!v?.inStock} />
        <Button
          size={size}
          className="flex-1"
          disabled={!v || !v.inStock}
          loading={add.isPending}
          icon={<Plus className="size-5 sm:size-4" />}
          onClick={() =>
            v &&
            add.mutate(
              { variantId: v.id, quantity: qty },
              {
                onSuccess: () => {
                  toast(t('store.added'));
                  onAdded?.();
                  openCart();
                },
                onError: (e) => toast(e instanceof ApiError ? e.message : t('common.errorBody'), 'error'),
              },
            )
          }
        >
          {!v ? t('store.chooseOptions') : !v.inStock ? t('store.outOfStock') : t('store.addToCart')}
        </Button>
      </div>
      <StockLine variant={v} />
      {product.isSample && <p className="text-[12px] text-muted">{t('store.sampleNotice')}</p>}
    </div>
  );
}

function QuickView({ product, open, onClose }: { product: Product; open: boolean; onClose: () => void }) {
  const lang = useLang();
  const { t } = useTranslation();
  const sel = useVariantSelection(product);
  const img = product.images[0];
  return (
    <Modal open={open} onClose={onClose} title={pick(product as unknown as Record<string, unknown>, 'name', lang)} wide>
      <div className="grid gap-6 sm:grid-cols-2">
        <div className="aspect-square overflow-hidden rounded-md bg-mist">
          {img ? <img src={img.url} alt={lang === 'ar' ? img.altAr : img.altEn} className="size-full object-cover" /> : <ImageFallback seed={product.slug} className="size-full" />}
        </div>
        <div className="flex flex-col gap-5">
          <Price baisa={sel.variant?.priceBaisa ?? product.minPriceBaisa} compareAt={product.compareAtPriceBaisa} className="text-xl" />
          <p className="line-clamp-4 text-sm leading-relaxed text-muted">{pick(product as unknown as Record<string, unknown>, 'description', lang)}</p>
          <VariantPicker product={product} sel={sel} />
          <AddToCart product={product} sel={sel} onAdded={onClose} size="md" />
          <Link to={`/store/product/${product.slug}`} onClick={onClose} className="link-underline w-fit text-sm font-semibold text-teal">
            {t('store.viewDetails')}
          </Link>
        </div>
      </div>
    </Modal>
  );
}

export function ProductCard({ product, index = 0, tone = 'light' }: { product: Product; index?: number; tone?: 'light' | 'dark' }) {
  const { t } = useTranslation();
  const lang = useLang();
  const [quick, setQuick] = useState(false);
  const toast = useToast();
  const { openCart } = useSiteUi();
  const { add } = useCartActions();
  const img = product.images[0];
  const name = pick(product as unknown as Record<string, unknown>, 'name', lang);
  const single = product.variants.length === 1 ? product.variants[0] : null;
  const href = `/store/product/${product.slug}`;

  return (
    <motion.article
      initial={{ opacity: 0, y: 28 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: '-5% 0px' }}
      transition={{ duration: 0.8, delay: (index % 4) * 0.08, ease: [0.16, 1, 0.3, 1] }}
      className="group relative flex flex-col"
    >
      <div className="relative aspect-[4/5] overflow-hidden rounded-md bg-mist">
        <Link to={href} className="absolute inset-0 focus-ring" aria-label={name}>
          {img ? (
            <img src={img.url} alt={lang === 'ar' ? img.altAr : img.altEn} loading="lazy" decoding="async" className="size-full object-cover transition-transform duration-[1.2s] ease-[var(--ease-out-expo)] group-hover:scale-[1.06]" />
          ) : (
            <ImageFallback seed={product.slug} className="size-full" />
          )}
        </Link>
        <div className="pointer-events-none absolute start-3 top-3 flex flex-wrap gap-1.5">
          {product.isSample && <Badge className="bg-white/90 text-muted">{t('common.sample')}</Badge>}
          {product.isNewArrival && <Badge className="bg-sky text-ink">{t('store.newArrivals')}</Badge>}
          {!product.inStock && <Badge className="bg-ink text-white">{t('store.outOfStock')}</Badge>}
        </div>
        {/* Hover actions (always visible on touch screens) */}
        {/* Phones: one round 44px add button (tap the card for details). Larger screens: both actions. */}
        <div className="absolute bottom-3 end-3 flex gap-2 transition-all sm:inset-x-3 duration-500 ease-[var(--ease-out-expo)] [@media(hover:hover)]:translate-y-3 [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover:translate-y-0 [@media(hover:hover)]:group-hover:opacity-100 [@media(hover:hover)]:group-focus-within:translate-y-0 [@media(hover:hover)]:group-focus-within:opacity-100">
          <Button size="sm" variant="light" className="flex-1 max-sm:hidden" icon={<Eye className="size-4" />} onClick={() => setQuick(true)}>
            {t('store.quickView')}
          </Button>
          <Button
            size="sm"
            className="flex-1 max-sm:size-11 max-sm:flex-none max-sm:rounded-full max-sm:px-0 max-sm:shadow-lg max-sm:[&>span]:sr-only"
            disabled={!product.inStock}
            loading={add.isPending}
            icon={<Plus className="size-5 sm:size-4" />}
            onClick={() => {
              if (!single) return setQuick(true);
              add.mutate(
                { variantId: single.id, quantity: 1 },
                {
                  onSuccess: () => {
                    toast(t('store.added'));
                    openCart();
                  },
                  onError: (e) => toast(e instanceof ApiError ? e.message : t('common.errorBody'), 'error'),
                },
              );
            }}
          >
            {single ? t('store.addToCart') : t('store.chooseOptions')}
          </Button>
        </div>
      </div>
      <div className={cn('mt-4 flex flex-col gap-1', tone === 'dark' && 'text-white')}>
        <span className={cn('eyebrow', tone === 'dark' ? 'text-sky' : 'text-teal')}>{pick(product.category as unknown as Record<string, unknown>, 'name', lang)}</span>
        <Link to={href} className="font-semibold leading-snug hover:underline">
          {name}
        </Link>
        <Price baisa={product.minPriceBaisa} compareAt={product.compareAtPriceBaisa} from={product.minPriceBaisa !== product.maxPriceBaisa} className="text-[15px]" />
        {(product.sizes.length > 0 || product.colors.length > 1) && (
          <span className={cn('text-[12px]', tone === 'dark' ? 'text-white/50' : 'text-muted')}>
            {[product.sizes.join(' · '), product.colors.length > 1 ? t('store.colorsCount', { count: product.colors.length }) : ''].filter(Boolean).join('  /  ')}
          </span>
        )}
      </div>
      {quick && <QuickView product={product} open={quick} onClose={() => setQuick(false)} />}
    </motion.article>
  );
}

export function ProductCardSkeleton() {
  return (
    <div className="flex flex-col gap-3">
      <div className="skeleton aspect-[4/5]" />
      <div className="skeleton h-3 w-16" />
      <div className="skeleton h-4 w-40" />
      <div className="skeleton h-4 w-20" />
    </div>
  );
}
