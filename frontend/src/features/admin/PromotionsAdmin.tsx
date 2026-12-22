import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useQuery } from '@tanstack/react-query';
import { Plus, Trash2 } from 'lucide-react';
import { api } from '@/services/api';
import { useLang } from '@/hooks/ui';
import { Button } from '@/components/ui/Button';
import { Input, Select } from '@/components/ui/Form';
import { Badge, EmptyState, ErrorState, Loader } from '@/components/ui/Feedback';
import { Drawer } from '@/components/ui/Overlay';
import { OmrInput, PageHeader, Table, Toggle, useAdminMutation } from './shared';
import { formatDate, formatOMR } from '@/utils/format';

interface Promo {
  id: string;
  code: string | null;
  nameEn: string;
  nameAr: string;
  type: 'PERCENT' | 'FIXED';
  value: number;
  scope: 'BOOKING' | 'ORDER' | 'ALL';
  minAmountBaisa: number;
  startsAt: string | null;
  endsAt: string | null;
  maxUses: number | null;
  usedCount: number;
  isActive: boolean;
}
const KEY = [['admin', 'promotions']];
const toLocal = (iso: string | null) => (iso ? iso.slice(0, 16) : '');

function Editor({ promo, onClose }: { promo: Promo | null; onClose: () => void }) {
  const { t } = useTranslation();
  const [f, setF] = useState({
    code: promo?.code ?? '',
    nameEn: promo?.nameEn ?? '',
    nameAr: promo?.nameAr ?? '',
    type: promo?.type ?? ('PERCENT' as Promo['type']),
    value: promo?.value ?? 10,
    scope: promo?.scope ?? ('ALL' as Promo['scope']),
    minAmountBaisa: promo?.minAmountBaisa ?? 0,
    startsAt: toLocal(promo?.startsAt ?? null),
    endsAt: toLocal(promo?.endsAt ?? null),
    maxUses: promo?.maxUses ?? null,
    isActive: promo?.isActive ?? true,
  });
  const save = useAdminMutation(
    () => {
      const body = { ...f, code: f.code.trim() || null, startsAt: f.startsAt ? new Date(f.startsAt).toISOString() : null, endsAt: f.endsAt ? new Date(f.endsAt).toISOString() : null };
      return promo ? api.patch(`/api/admin/promotions/${promo.id}`, body) : api.post('/api/admin/promotions', body);
    },
    KEY,
    onClose,
  );
  return (
    <Drawer padded open onClose={onClose} title={promo ? promo.nameEn : t('admin.promotions.add')}>
      <div className="flex flex-col gap-4">
        <Input label={t('admin.table.code')} dir="ltr" className="uppercase" hint={t('admin.promotions.codeHint')} value={f.code} onChange={(e) => setF({ ...f, code: e.target.value.toUpperCase() })} />
        <div className="grid gap-4 sm:grid-cols-2">
          <Input label={t('admin.courts.nameEn')} value={f.nameEn} onChange={(e) => setF({ ...f, nameEn: e.target.value })} />
          <Input label={t('admin.courts.nameAr')} dir="rtl" value={f.nameAr} onChange={(e) => setF({ ...f, nameAr: e.target.value })} />
          <Select label={t('admin.table.value')} value={f.type} onChange={(e) => setF({ ...f, type: e.target.value as Promo['type'], value: e.target.value === 'PERCENT' ? 10 : 1000 })}>
            <option value="PERCENT">{t('admin.promotions.percent')}</option>
            <option value="FIXED">{t('admin.promotions.fixed')}</option>
          </Select>
          {f.type === 'PERCENT' ? (
            <Input label="%" type="number" min={1} max={100} value={f.value} onChange={(e) => setF({ ...f, value: Math.min(100, Math.max(1, Number(e.target.value))) })} />
          ) : (
            <OmrInput key="fixed" label={t('admin.promotions.fixed')} value={f.value} onChange={(b) => setF({ ...f, value: b ?? 0 })} />
          )}
          <Select label={t('admin.table.scope')} value={f.scope} onChange={(e) => setF({ ...f, scope: e.target.value as Promo['scope'] })}>
            <option value="ALL">{t('admin.promotions.scopeAll')}</option>
            <option value="BOOKING">{t('admin.promotions.scopeBooking')}</option>
            <option value="ORDER">{t('admin.promotions.scopeOrder')}</option>
          </Select>
          <OmrInput label={t('admin.promotions.minAmount')} value={f.minAmountBaisa} onChange={(b) => setF({ ...f, minAmountBaisa: b ?? 0 })} />
          <Input label={t('admin.promotions.starts')} type="datetime-local" value={f.startsAt} onChange={(e) => setF({ ...f, startsAt: e.target.value })} />
          <Input label={t('admin.promotions.ends')} type="datetime-local" value={f.endsAt} onChange={(e) => setF({ ...f, endsAt: e.target.value })} />
          <Input label={t('admin.promotions.maxUses')} optional={t('common.optional')} type="number" min={1} value={f.maxUses ?? ''} onChange={(e) => setF({ ...f, maxUses: e.target.value ? Number(e.target.value) : null })} />
        </div>
        <Toggle label={t('admin.table.active')} checked={f.isActive} onChange={(v) => setF({ ...f, isActive: v })} />
        <Button loading={save.isPending} disabled={!f.nameEn || !f.nameAr || f.value < 1} onClick={() => save.mutate(undefined)}>{t('common.save')}</Button>
      </div>
    </Drawer>
  );
}

export default function PromotionsAdmin() {
  const { t } = useTranslation();
  const lang = useLang();
  const [editing, setEditing] = useState<Promo | null | 'new'>(null);
  const q = useQuery({ queryKey: KEY[0], queryFn: () => api.get<{ promotions: Promo[] }>('/api/admin/promotions') });
  const del = useAdminMutation((id: string) => api.del(`/api/admin/promotions/${id}`), KEY);
  const scopeLabel = { ALL: t('admin.promotions.scopeAll'), BOOKING: t('admin.promotions.scopeBooking'), ORDER: t('admin.promotions.scopeOrder') };
  return (
    <div>
      <PageHeader title={t('admin.nav.promotions')} actions={<Button icon={<Plus className="size-4" />} onClick={() => setEditing('new')}>{t('admin.promotions.add')}</Button>} />
      {q.isError ? (
        <ErrorState error={q.error} onRetry={() => q.refetch()} />
      ) : (
        <Table
          head={[t('admin.table.name'), t('admin.table.code'), t('admin.table.value'), t('admin.table.scope'), t('admin.table.uses'), t('admin.table.status'), '']}
          empty={q.isLoading ? <Loader /> : !q.data?.promotions.length ? <EmptyState title={t('admin.dash.none')} /> : null}
        >
          {q.data?.promotions.map((p) => (
            <tr key={p.id} className="cursor-pointer hover:bg-paper" onClick={() => setEditing(p)}>
              <td className="px-4 py-3 font-semibold">{lang === 'ar' ? p.nameAr : p.nameEn}</td>
              <td className="ltr-nums px-4 py-3">{p.code ?? <span className="text-muted">{t('admin.promotions.auto')}</span>}</td>
              <td className="px-4 py-3">{p.type === 'PERCENT' ? `${p.value}%` : formatOMR(p.value, lang)}</td>
              <td className="px-4 py-3">{scopeLabel[p.scope]}</td>
              <td className="px-4 py-3 tabular-nums">{p.usedCount}{p.maxUses ? ` / ${p.maxUses}` : ''}</td>
              <td className="px-4 py-3">
                <Badge tone={p.isActive ? 'CONFIRMED' : 'CANCELLED'}>{p.isActive ? t('admin.table.active') : '—'}</Badge>
                {p.endsAt && <div className="mt-1 text-[11px] text-muted">→ {formatDate(p.endsAt, lang, { day: 'numeric', month: 'short' })}</div>}
              </td>
              <td className="px-4 py-3 text-end">
                <button className="text-danger" onClick={(e) => { e.stopPropagation(); if (confirm(t('common.delete') + '?')) del.mutate(p.id); }} aria-label={t('common.delete')}>
                  <Trash2 className="size-4" />
                </button>
              </td>
            </tr>
          ))}
        </Table>
      )}
      {editing && <Editor promo={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />}
    </div>
  );
}
