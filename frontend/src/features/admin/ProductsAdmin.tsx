import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Minus, Pencil, Plus, Search, Trash2 } from 'lucide-react';
import { api } from '@/services/api';
import { useLang } from '@/hooks/ui';
import { Button } from '@/components/ui/Button';
import { Input, Select, Textarea } from '@/components/ui/Form';
import { Alert, Badge, EmptyState, ErrorState, Loader } from '@/components/ui/Feedback';
import { Drawer } from '@/components/ui/Overlay';
import { Card, ImageUploader, OmrInput, PageHeader, Pagination, Table, Toggle, useAdminMutation } from './shared';
import { formatOMR } from '@/utils/format';
import type { Category, Product } from '@/types/api';

interface AdminVariant { id?: string; sku: string; size: string | null; color: string | null; colorHex: string | null; priceBaisa: number | null; isActive: boolean; quantity: number; lowStockThreshold: number }
type AdminProduct = Product & { allVariants: AdminVariant[] };
const KEY = [['admin', 'products'], ['products'], ['admin', 'dashboard']];

const slugify = (s: string) => s.toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 80);

function Editor({ product, categories, onClose }: { product: AdminProduct | null; categories: Category[]; onClose: () => void }) {
  const { t } = useTranslation();
  const [f, setF] = useState(() => ({
    slug: product?.slug ?? '',
    nameEn: product?.nameEn ?? '',
    nameAr: product?.nameAr ?? '',
    descriptionEn: product?.descriptionEn ?? '',
    descriptionAr: product?.descriptionAr ?? '',
    categoryId: product?.category.id ?? categories[0]?.id ?? '',
    basePriceBaisa: product?.basePriceBaisa ?? 0,
    compareAtPriceBaisa: product?.compareAtPriceBaisa ?? null,
    status: product?.status ?? ('DRAFT' as Product['status']),
    isFeatured: product?.isFeatured ?? false,
    isNewArrival: product?.isNewArrival ?? false,
    isSample: product?.isSample ?? false,
    images: product?.images.map((i) => i.url) ?? [],
    variants: product?.allVariants ?? [{ sku: '', size: null, color: null, colorHex: null, priceBaisa: null, isActive: true, quantity: 0, lowStockThreshold: 3 }],
  }));
  const save = useAdminMutation(
    () => {
      const body = { ...f, images: f.images.map((url) => ({ url, altEn: f.nameEn, altAr: f.nameAr })) };
      return product ? api.patch(`/api/admin/products/${product.id}`, body) : api.post('/api/admin/products', body);
    },
    KEY,
    onClose,
  );
  const remove = useAdminMutation(() => api.del(`/api/admin/products/${product!.id}`), KEY, onClose);
  const setV = (i: number, p: Partial<AdminVariant>) => setF({ ...f, variants: f.variants.map((v, n) => (n === i ? { ...v, ...p } : v)) });

  return (
    <Drawer padded open onClose={onClose} title={product ? t('admin.products.editTitle') : t('admin.products.newTitle')} className="sm:max-w-2xl">
      <div className="flex flex-col gap-6">
        {f.isSample && <Alert tone="warning">{t('store.sampleNotice')}</Alert>}
        <section className="grid gap-4 sm:grid-cols-2">
          <Input label={t('admin.courts.nameEn')} value={f.nameEn} onChange={(e) => setF({ ...f, nameEn: e.target.value, slug: product ? f.slug : slugify(e.target.value) })} />
          <Input label={t('admin.courts.nameAr')} dir="rtl" value={f.nameAr} onChange={(e) => setF({ ...f, nameAr: e.target.value })} />
          <Input label={t('admin.courts.slug')} dir="ltr" value={f.slug} onChange={(e) => setF({ ...f, slug: e.target.value })} />
          <Select label={t('admin.table.category')} value={f.categoryId} onChange={(e) => setF({ ...f, categoryId: e.target.value })}>
            {categories.map((c) => <option key={c.id} value={c.id}>{c.nameEn} / {c.nameAr}</option>)}
          </Select>
          <OmrInput label={t('admin.products.basePrice')} value={f.basePriceBaisa} onChange={(b) => setF({ ...f, basePriceBaisa: b ?? 0 })} />
          <OmrInput label={t('admin.products.compareAt')} value={f.compareAtPriceBaisa} allowEmpty onChange={(b) => setF({ ...f, compareAtPriceBaisa: b })} />
          <Textarea wrapClassName="sm:col-span-2" label={t('admin.products.descEn')} dir="ltr" rows={4} value={f.descriptionEn} onChange={(e) => setF({ ...f, descriptionEn: e.target.value })} />
          <Textarea wrapClassName="sm:col-span-2" label={t('admin.products.descAr')} dir="rtl" rows={4} value={f.descriptionAr} onChange={(e) => setF({ ...f, descriptionAr: e.target.value })} />
        </section>
        <section className="grid gap-2 sm:grid-cols-2">
          <Select label={t('admin.products.status')} value={f.status} onChange={(e) => setF({ ...f, status: e.target.value as Product['status'] })}>
            {(['DRAFT', 'ACTIVE', 'ARCHIVED'] as const).map((s) => <option key={s} value={s}>{t(`admin.products.statuses.${s}`)}</option>)}
          </Select>
          <div>
            <Toggle label={t('admin.products.featured')} checked={f.isFeatured} onChange={(v) => setF({ ...f, isFeatured: v })} />
            <Toggle label={t('admin.products.newArrival')} checked={f.isNewArrival} onChange={(v) => setF({ ...f, isNewArrival: v })} />
            <Toggle label={t('admin.products.sample')} checked={f.isSample} onChange={(v) => setF({ ...f, isSample: v })} />
          </div>
        </section>
        <section>
          <h3 className="mb-3 text-sm font-bold">{t('admin.products.images')}</h3>
          <ImageUploader images={f.images} onChange={(images) => setF({ ...f, images })} />
        </section>
        <section>
          <h3 className="mb-3 text-sm font-bold">{t('admin.products.variants')}</h3>
          <div className="flex flex-col gap-3">
            {f.variants.map((v, i) => (
              <div key={v.id ?? i} className="grid grid-cols-2 gap-2 rounded-md border border-line p-3 sm:grid-cols-6">
                <Input wrapClassName="sm:col-span-2" label={t('admin.products.sku')} dir="ltr" value={v.sku} onChange={(e) => setV(i, { sku: e.target.value })} />
                <Input label={t('store.size')} value={v.size ?? ''} onChange={(e) => setV(i, { size: e.target.value || null })} />
                <Input label={t('store.color')} value={v.color ?? ''} onChange={(e) => setV(i, { color: e.target.value || null })} />
                <Input label={t('admin.table.stock')} type="number" min={0} value={v.quantity} onChange={(e) => setV(i, { quantity: Math.max(0, Number(e.target.value)) })} />
                <Input label={t('admin.products.lowStockAt')} type="number" min={0} value={v.lowStockThreshold} onChange={(e) => setV(i, { lowStockThreshold: Math.max(0, Number(e.target.value)) })} />
                <div className="col-span-2 sm:col-span-3">
                  <OmrInput label={t('admin.products.variantPrice')} value={v.priceBaisa} allowEmpty onChange={(b) => setV(i, { priceBaisa: b })} />
                </div>
                <div className="col-span-2 flex items-end justify-between gap-2 sm:col-span-3">
                  <Toggle label={t('admin.table.active')} checked={v.isActive} onChange={(x) => setV(i, { isActive: x })} />
                  {f.variants.length > 1 && (
                    <button type="button" className="mb-2 text-danger" onClick={() => setF({ ...f, variants: f.variants.filter((_, n) => n !== i) })} aria-label={t('common.remove')}>
                      <Trash2 className="size-4" />
                    </button>
                  )}
                </div>
              </div>
            ))}
            <Button
              size="sm"
              variant="outline"
              className="w-fit"
              icon={<Plus className="size-4" />}
              onClick={() => setF({ ...f, variants: [...f.variants, { sku: `${f.slug.toUpperCase().slice(0, 20)}-${f.variants.length + 1}`, size: null, color: null, colorHex: null, priceBaisa: null, isActive: true, quantity: 0, lowStockThreshold: 3 }] })}
            >
              {t('admin.products.addVariant')}
            </Button>
          </div>
        </section>
        <div className="sticky -bottom-6 -mx-6 -mb-6 flex justify-between gap-3 border-t border-line bg-surface px-6 py-4">
          {product ? (
            <Button variant="danger" size="sm" loading={remove.isPending} onClick={() => confirm(t('admin.products.deleteConfirm')) && remove.mutate(undefined)}>
              {t('common.delete')}
            </Button>
          ) : (
            <span />
          )}
          <Button loading={save.isPending} disabled={!f.nameEn || !f.nameAr || !f.slug || !f.categoryId || f.variants.some((v) => !v.sku)} onClick={() => save.mutate(undefined)}>
            {t('common.save')}
          </Button>
        </div>
      </div>
    </Drawer>
  );
}

function Categories({ categories }: { categories: (Category & { _count?: { products: number } })[] }) {
  const { t } = useTranslation();
  const [f, setF] = useState({ nameEn: '', nameAr: '', slug: '' });
  const add = useAdminMutation(() => api.post('/api/admin/categories', { ...f, sortOrder: categories.length + 1 }), [['admin', 'categories'], ['categories']], () => setF({ nameEn: '', nameAr: '', slug: '' }));
  const del = useAdminMutation((id: string) => api.del(`/api/admin/categories/${id}`), [['admin', 'categories'], ['categories']]);
  return (
    <Card title={t('admin.nav.categories')}>
      <ul className="mb-4 divide-y divide-line text-sm">
        {categories.map((c) => (
          <li key={c.id} className="flex items-center justify-between py-2">
            <span>{c.nameEn} · <span dir="rtl">{c.nameAr}</span> <span className="text-muted">({c._count?.products ?? 0})</span></span>
            {!c._count?.products && (
              <button className="text-danger" onClick={() => confirm(t('admin.categories.deleteConfirm')) && del.mutate(c.id)} aria-label={t('common.delete')}>
                <Trash2 className="size-4" />
              </button>
            )}
          </li>
        ))}
      </ul>
      <div className="grid gap-2 sm:grid-cols-[1fr_1fr_auto]">
        <Input placeholder={t('admin.courts.nameEn')} aria-label={t('admin.courts.nameEn')} value={f.nameEn} onChange={(e) => setF({ ...f, nameEn: e.target.value, slug: slugify(e.target.value) })} />
        <Input placeholder={t('admin.courts.nameAr')} aria-label={t('admin.courts.nameAr')} dir="rtl" value={f.nameAr} onChange={(e) => setF({ ...f, nameAr: e.target.value })} />
        <Button className="h-12" icon={<Plus className="size-4" />} disabled={!f.nameEn || !f.nameAr || f.slug.length < 2} loading={add.isPending} onClick={() => add.mutate(undefined)}>
          {t('common.add')}
        </Button>
      </div>
    </Card>
  );
}

function StockCell({ v }: { v: AdminVariant }) {
  const adj = useAdminMutation((delta: number) => api.patch(`/api/admin/products/inventory/${v.id}`, { delta }), KEY);
  return (
    <div className="flex items-center gap-1.5">
      <button className="grid size-6 place-items-center rounded border border-line disabled:opacity-30" disabled={v.quantity <= 0 || adj.isPending} onClick={() => adj.mutate(-1)} aria-label="−1">
        <Minus className="size-3" />
      </button>
      <span className={`w-8 text-center tabular-nums ${v.quantity <= v.lowStockThreshold ? 'font-bold text-danger' : ''}`}>{v.quantity}</span>
      <button className="grid size-6 place-items-center rounded border border-line" disabled={adj.isPending} onClick={() => adj.mutate(1)} aria-label="+1">
        <Plus className="size-3" />
      </button>
      {v.size && <span className="text-[11px] text-muted">{v.size}</span>}
    </div>
  );
}

export default function ProductsAdmin({ isAdmin }: { isAdmin: boolean }) {
  const { t } = useTranslation();
  const lang = useLang();
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const [editing, setEditing] = useState<AdminProduct | null | 'new'>(null);
  const cats = useQuery({ queryKey: ['admin', 'categories'], queryFn: () => api.get<{ categories: Category[] }>('/api/admin/categories') });
  const list = useQuery({
    queryKey: ['admin', 'products', { q, status, page }],
    placeholderData: keepPreviousData,
    queryFn: () => api.get<{ products: AdminProduct[]; total: number; pageSize: number }>('/api/admin/products', { q: q || undefined, status: status || undefined, page, pageSize: 25 }),
  });
  return (
    <div className="flex flex-col gap-6">
      <PageHeader title={t('admin.nav.products')} actions={isAdmin && <Button icon={<Plus className="size-4" />} onClick={() => setEditing('new')}>{t('admin.products.add')}</Button>} />
      <div className="flex flex-wrap gap-3">
        <div className="relative min-w-60 flex-1">
          <Search className="pointer-events-none absolute start-3.5 top-1/2 size-4 -translate-y-1/2 text-muted" />
          <input className="input-base h-10 ps-10 text-sm" placeholder={t('store.searchPlaceholder')} aria-label={t('store.searchPlaceholder')} value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} />
        </div>
        <select className="input-base h-10 w-auto text-sm" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }} aria-label={t('admin.products.status')}>
          <option value="">{t('admin.filters.anyStatus')}</option>
          {(['DRAFT', 'ACTIVE', 'ARCHIVED'] as const).map((s) => <option key={s} value={s}>{t(`admin.products.statuses.${s}`)}</option>)}
        </select>
      </div>
      {list.isError ? (
        <ErrorState error={list.error} onRetry={() => list.refetch()} />
      ) : (
        <div>
          <Table
            head={[t('admin.table.product'), t('admin.table.category'), t('admin.table.price'), t('admin.table.stock'), t('admin.table.status'), '']}
            empty={list.isLoading ? <Loader /> : list.data && !list.data.products.length ? <EmptyState title={t('store.noProducts')} /> : null}
          >
            {list.data?.products.map((p) => (
              <tr key={p.id} className="align-top">
                <td className="px-4 py-3">
                  <div className="flex items-center gap-3">
                    <div className="size-11 shrink-0 overflow-hidden rounded bg-mist">{p.images[0] && <img src={p.images[0].url} alt="" className="size-full object-cover" />}</div>
                    <div>
                      <div className="font-semibold">{lang === 'ar' ? p.nameAr : p.nameEn}</div>
                      <div className="flex gap-1.5 pt-0.5">
                        {p.isSample && <Badge tone="PENDING">{t('common.sample')}</Badge>}
                        {p.isFeatured && <Badge>{t('admin.products.featured')}</Badge>}
                      </div>
                    </div>
                  </div>
                </td>
                <td className="px-4 py-3">{lang === 'ar' ? p.category.nameAr : p.category.nameEn}</td>
                <td className="px-4 py-3 tabular-nums">{formatOMR(p.basePriceBaisa, lang)}</td>
                <td className="px-4 py-3">
                  <div className="flex flex-col gap-1.5">{p.allVariants.map((v) => <StockCell key={v.id} v={v} />)}</div>
                </td>
                <td className="px-4 py-3"><Badge tone={p.status === 'ACTIVE' ? 'CONFIRMED' : p.status === 'DRAFT' ? 'PENDING' : 'CANCELLED'}>{t(`admin.products.statuses.${p.status}`)}</Badge></td>
                <td className="px-4 py-3 text-end">
                  {isAdmin && (
                    <button className="focus-ring rounded p-1.5 text-navy hover:bg-mist" onClick={() => setEditing(p)} aria-label={t('admin.products.editTitle')}>
                      <Pencil className="size-4" />
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </Table>
          {list.data && <Pagination page={page} pageSize={list.data.pageSize} total={list.data.total} onPage={setPage} />}
        </div>
      )}
      {isAdmin && cats.data && <Categories categories={cats.data.categories} />}
      {editing && cats.data && <Editor product={editing === 'new' ? null : editing} categories={cats.data.categories} onClose={() => setEditing(null)} />}
    </div>
  );
}
