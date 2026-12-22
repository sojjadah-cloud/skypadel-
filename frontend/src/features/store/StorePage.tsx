import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { motion } from 'motion/react';
import { Search, SlidersHorizontal, X } from 'lucide-react';
import { api } from '@/services/api';
import { useDocumentMeta, useLang } from '@/hooks/ui';
import { Alert, EmptyState, ErrorState } from '@/components/ui/Feedback';
import { Select } from '@/components/ui/Form';
import { Button } from '@/components/ui/Button';
import { MaskedLines } from '@/components/ui/Motion';
import { ProductCard, ProductCardSkeleton } from './ProductCard';
import { cn, pick } from '@/utils/format';
import type { Category, Product } from '@/types/api';

const PAGE_SIZE = 12;

export default function StorePage() {
  const { t } = useTranslation();
  const lang = useLang();
  const nav = useNavigate();
  const { category } = useParams();
  const [params, setParams] = useSearchParams();
  const sort = params.get('sort') ?? 'newest';
  const view = params.get('view'); // featured | new
  const inStock = params.get('inStock') === 'true';
  const page = Number(params.get('page') ?? 1);
  const [q, setQ] = useState(params.get('q') ?? '');

  const cats = useQuery({ queryKey: ['categories'], queryFn: () => api.get<{ categories: Category[] }>('/api/categories'), staleTime: 60_000 });
  const current = cats.data?.categories.find((c) => c.slug === category);
  useDocumentMeta({
    title: current ? `${pick(current as unknown as Record<string, unknown>, 'name', lang)} | SKY PADEL` : t('meta.storeTitle'),
    description: t('meta.storeDesc'),
  });

  const products = useQuery({
    queryKey: ['products', { category, sort, view, inStock, page, q: params.get('q') }],
    placeholderData: keepPreviousData,
    queryFn: () =>
      api.get<{ products: Product[]; total: number }>('/api/products', {
        category,
        sort,
        featured: view === 'featured' ? 'true' : undefined,
        newArrival: view === 'new' ? 'true' : undefined,
        inStock: inStock ? 'true' : undefined,
        q: params.get('q') || undefined,
        page,
        pageSize: PAGE_SIZE,
      }),
  });

  useEffect(() => {
    const id = setTimeout(() => {
      const next = new URLSearchParams(params);
      if (q) next.set('q', q);
      else next.delete('q');
      next.delete('page');
      if (next.toString() !== params.toString()) setParams(next, { replace: true });
    }, 350);
    return () => clearTimeout(id);
  }, [q]); // eslint-disable-line react-hooks/exhaustive-deps

  const set = (k: string, v: string | null) => {
    const next = new URLSearchParams(params);
    if (v) next.set(k, v);
    else next.delete(k);
    if (k !== 'page') next.delete('page');
    setParams(next);
  };

  const list = products.data?.products ?? [];
  const total = products.data?.total ?? 0;
  const pages = Math.ceil(total / PAGE_SIZE);
  const hasSample = list.some((p) => p.isSample);
  const title = current ? pick(current as unknown as Record<string, unknown>, 'name', lang) : t('store.title');

  return (
    <div className="pb-24">
      <section className="border-b border-line bg-surface">
        <div className="container-x py-14 sm:py-20">
          <p className="eyebrow mb-4 text-teal">SKY PADEL · {t('nav.store')}</p>
          <h1 className="display-xl text-[clamp(3.2rem,10vw,8rem)] text-navy">
            <MaskedLines key={title} lines={[title]} />
          </h1>
          <p className="mt-5 max-w-lg text-muted">{current ? pick(current as unknown as Record<string, unknown>, 'description', lang) || t('store.subtitle') : t('store.subtitle')}</p>
        </div>
        {/* Category rail */}
        <div className="container-x">
          <nav aria-label={t('store.categories')} className="-mb-px flex gap-6 overflow-x-auto [scrollbar-width:none]">
            {[{ slug: undefined, label: t('store.allProducts') }, ...(cats.data?.categories ?? []).map((c) => ({ slug: c.slug, label: pick(c as unknown as Record<string, unknown>, 'name', lang) }))].map((c) => {
              const active = c.slug === category;
              return (
                <Link
                  key={c.slug ?? 'all'}
                  to={c.slug ? `/store/category/${c.slug}` : '/store'}
                  className={cn('relative shrink-0 whitespace-nowrap py-4 text-sm font-semibold transition-colors', active ? 'text-navy' : 'text-muted hover:text-navy')}
                >
                  {c.label}
                  {active && <motion.span layoutId="cat-underline" className="absolute inset-x-0 bottom-0 h-0.5 bg-navy" />}
                </Link>
              );
            })}
          </nav>
        </div>
      </section>

      <div className="container-x pt-8">
        <div className="mb-8 flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap items-center gap-2">
            {[
              [null, t('store.allProducts')],
              ['featured', t('store.featured')],
              ['new', t('store.newArrivals')],
            ].map(([v, label]) => (
              <button
                key={label}
                type="button"
                onClick={() => set('view', v)}
                aria-pressed={view === v}
                className={cn('focus-ring h-11 rounded-full border px-4 sm:h-9 text-[13px] font-semibold transition-colors', view === v ? 'border-navy bg-navy text-white' : 'border-line bg-surface hover:border-navy')}
              >
                {label}
              </button>
            ))}
            <button
              type="button"
              onClick={() => set('inStock', inStock ? null : 'true')}
              aria-pressed={inStock}
              className={cn('focus-ring inline-flex h-11 items-center gap-1.5 rounded-full sm:h-9 border px-4 text-[13px] font-semibold transition-colors', inStock ? 'border-teal bg-teal text-white' : 'border-line bg-surface hover:border-teal')}
            >
              <SlidersHorizontal className="size-3.5" /> {t('store.inStockOnly')}
            </button>
          </div>
          <div className="flex gap-3">
            <div className="relative flex-1 lg:w-64">
              <Search className="pointer-events-none absolute start-3.5 top-1/2 size-4 -translate-y-1/2 text-muted" aria-hidden />
              <input
                type="search"
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder={t('store.searchPlaceholder')}
                aria-label={t('store.searchPlaceholder')}
                className="input-base ps-10"
              />
            </div>
            <Select aria-label={t('store.sort')} value={sort} onChange={(e) => set('sort', e.target.value)} className="w-auto min-w-44">
              <option value="newest">{t('store.sortNewest')}</option>
              <option value="best">{t('store.sortBest')}</option>
              <option value="price-asc">{t('store.sortPriceAsc')}</option>
              <option value="price-desc">{t('store.sortPriceDesc')}</option>
              <option value="name">{t('store.sortName')}</option>
            </Select>
          </div>
        </div>

        {hasSample && <Alert className="mb-8">{t('store.sampleNotice')}</Alert>}

        <p className="mb-6 text-[13px] text-muted" aria-live="polite">
          {products.data ? t('store.results', { count: total }) : '\u00a0'}
        </p>

        {products.isLoading ? (
          <div className="grid grid-cols-2 gap-x-4 gap-y-10 sm:gap-x-6 md:grid-cols-3 lg:grid-cols-4">
            {Array.from({ length: 8 }, (_, i) => (
              <ProductCardSkeleton key={i} />
            ))}
          </div>
        ) : products.isError ? (
          <ErrorState error={products.error} onRetry={() => products.refetch()} />
        ) : list.length === 0 ? (
          <EmptyState
            title={t('store.noProducts')}
            body={t('store.noProductsBody')}
            action={
              <Button variant="outline" icon={<X className="size-4" />} onClick={() => { setQ(''); nav('/store'); }}>
                {t('store.clearFilters')}
              </Button>
            }
          />
        ) : (
          <div className={cn('grid grid-cols-2 gap-x-4 gap-y-12 transition-opacity sm:gap-x-6 md:grid-cols-3 lg:grid-cols-4', products.isFetching && 'opacity-60')}>
            {list.map((p, i) => (
              <ProductCard key={p.id} product={p} index={i} />
            ))}
          </div>
        )}

        {pages > 1 && (
          <nav className="mt-16 flex justify-center gap-2" aria-label={t('a11y.pagination')}>
            {Array.from({ length: pages }, (_, i) => i + 1).map((n) => (
              <button
                key={n}
                type="button"
                onClick={() => {
                  set('page', String(n));
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                aria-current={n === page ? 'page' : undefined}
                className={cn('focus-ring size-10 rounded-md border text-sm font-semibold', n === page ? 'border-navy bg-navy text-white' : 'border-line hover:border-navy')}
              >
                {n}
              </button>
            ))}
          </nav>
        )}
      </div>
    </div>
  );
}
