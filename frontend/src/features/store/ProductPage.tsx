import { useState } from 'react';
import { Link, useParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import { useQuery } from '@tanstack/react-query';
import { AnimatePresence, motion } from 'motion/react';
import { ChevronRight, Share2 } from 'lucide-react';
import { api } from '@/services/api';
import { useDocumentMeta, useLang } from '@/hooks/ui';
import { Badge, ErrorState, Loader } from '@/components/ui/Feedback';
import { ImageFallback, Price } from '@/components/ui/Brand';
import { Reveal } from '@/components/ui/Motion';
import { useToast } from '@/components/ui/Toast';
import { AddToCart, ProductCard, VariantPicker, useVariantSelection } from './ProductCard';
import { cn, pick } from '@/utils/format';
import type { Product } from '@/types/api';

function Gallery({ product }: { product: Product }) {
  const lang = useLang();
  const [i, setI] = useState(0);
  const imgs = product.images;
  if (!imgs.length) return <ImageFallback seed={product.slug} className="aspect-[4/5] rounded-lg" />;
  const img = imgs[i];
  return (
    <div className="flex flex-col gap-3 lg:flex-row-reverse">
      <div className="relative aspect-[4/5] flex-1 overflow-hidden rounded-lg bg-mist">
        <AnimatePresence mode="wait">
          <motion.img
            key={img.id}
            src={img.url}
            alt={lang === 'ar' ? img.altAr : img.altEn}
            initial={{ opacity: 0, scale: 1.04 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.5 }}
            className="size-full object-cover"
          />
        </AnimatePresence>
      </div>
      {imgs.length > 1 && (
        <div className="flex gap-2 lg:flex-col">
          {imgs.map((im, n) => (
            <button key={im.id} type="button" onClick={() => setI(n)} aria-label={`Image ${n + 1}`} aria-pressed={n === i} className={cn('focus-ring size-16 overflow-hidden rounded-md border-2 lg:size-20', n === i ? 'border-navy' : 'border-transparent opacity-70 hover:opacity-100')}>
              <img src={im.url} alt="" className="size-full object-cover" loading="lazy" />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function Detail({ product }: { product: Product }) {
  const { t } = useTranslation();
  const lang = useLang();
  const toast = useToast();
  const sel = useVariantSelection(product);
  const name = pick(product as unknown as Record<string, unknown>, 'name', lang);
  const price = sel.variant?.priceBaisa ?? product.minPriceBaisa;

  return (
    <div className="flex flex-col gap-7 lg:sticky lg:top-28">
      <div>
        <div className="mb-4 flex flex-wrap gap-2">
          {product.isSample && <Badge>{t('common.sample')}</Badge>}
          {product.isNewArrival && <Badge className="bg-sky text-ink">{t('store.newArrivals')}</Badge>}
        </div>
        <Link to={`/store/category/${product.category.slug}`} className="eyebrow text-teal hover:underline">
          {pick(product.category as unknown as Record<string, unknown>, 'name', lang)}
        </Link>
        <h1 className="mt-3 font-display text-5xl font-bold italic uppercase leading-[0.95] text-navy sm:text-6xl">{name}</h1>
        <Price baisa={price} compareAt={product.compareAtPriceBaisa} from={!sel.variant && product.minPriceBaisa !== product.maxPriceBaisa} className="mt-5 text-2xl" />
      </div>
      <VariantPicker product={product} sel={sel} />
      <AddToCart product={product} sel={sel} />
      <div className="border-t border-line pt-6">
        <p className="whitespace-pre-line leading-relaxed text-text/80">{pick(product as unknown as Record<string, unknown>, 'description', lang)}</p>
      </div>
      <button
        type="button"
        className="inline-flex w-fit items-center gap-2 text-sm font-semibold text-muted hover:text-navy"
        onClick={async () => {
          const url = location.href;
          if (navigator.share) await navigator.share({ title: name, url }).catch(() => undefined);
          else await navigator.clipboard?.writeText(url).then(() => toast(t('common.copied')));
        }}
      >
        <Share2 className="size-4" /> {t('common.share')}
      </button>
    </div>
  );
}

export default function ProductPage() {
  const { slug = '' } = useParams();
  const { t } = useTranslation();
  const lang = useLang();
  const q = useQuery({ queryKey: ['product', slug], queryFn: () => api.get<{ product: Product; related: Product[] }>(`/api/products/${slug}`) });
  const p = q.data?.product;
  const name = p ? pick(p as unknown as Record<string, unknown>, 'name', lang) : 'SKY PADEL';
  useDocumentMeta({
    title: `${name} | SKY PADEL`,
    description: p ? pick(p as unknown as Record<string, unknown>, 'description', lang).slice(0, 155) : undefined,
    image: p?.images[0]?.url,
    jsonLd: p
      ? {
          '@context': 'https://schema.org',
          '@type': 'Product',
          name: p.nameEn,
          description: p.descriptionEn,
          sku: p.variants[0]?.sku,
          image: p.images.map((i) => new URL(i.url, location.origin).href),
          brand: { '@type': 'Brand', name: 'SKY PADEL' },
          offers: {
            '@type': 'AggregateOffer',
            priceCurrency: 'OMR',
            lowPrice: (p.minPriceBaisa / 1000).toFixed(3),
            highPrice: (p.maxPriceBaisa / 1000).toFixed(3),
            availability: p.inStock ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock',
            url: location.href,
          },
        }
      : null,
  });

  if (q.isLoading) return <Loader className="min-h-[70vh]" />;
  if (q.isError || !p) return <ErrorState error={q.error} onRetry={() => q.refetch()} homeLink className="min-h-[60vh]" />;

  return (
    <div className="pb-24">
      <nav aria-label={t('a11y.breadcrumb')} className="container-x flex items-center gap-1.5 py-5 text-[13px] text-muted">
        <Link to="/store" className="hover:text-navy">{t('nav.store')}</Link>
        <ChevronRight className="flip-rtl size-3.5" />
        <Link to={`/store/category/${p.category.slug}`} className="hover:text-navy">{pick(p.category as unknown as Record<string, unknown>, 'name', lang)}</Link>
        <ChevronRight className="flip-rtl size-3.5" />
        <span className="truncate text-text">{name}</span>
      </nav>
      <div className="container-x grid gap-10 lg:grid-cols-12 lg:gap-16">
        <div className="lg:col-span-7">
          <Gallery key={p.id} product={p} />
        </div>
        <div className="lg:col-span-5">
          <Detail key={p.id} product={p} />
        </div>
      </div>
      {q.data!.related.length > 0 && (
        <section className="container-x mt-28">
          <Reveal>
            <h2 className="h-title mb-10 text-navy">{t('store.related')}</h2>
          </Reveal>
          <div className="grid grid-cols-2 gap-x-4 gap-y-10 sm:gap-x-6 lg:grid-cols-4">
            {q.data!.related.map((r, i) => (
              <ProductCard key={r.id} product={r} index={i} />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
