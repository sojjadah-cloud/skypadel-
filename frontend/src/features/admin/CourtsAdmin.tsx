import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useQuery } from '@tanstack/react-query';
import { Plus, Trash2 } from 'lucide-react';
import { api } from '@/services/api';
import { useLang } from '@/hooks/ui';
import { Button } from '@/components/ui/Button';
import { Checkbox, Input, Select } from '@/components/ui/Form';
import { Alert, ErrorState, Loader } from '@/components/ui/Feedback';
import { Card, MinuteSelect, OmrInput, PageHeader, Toggle, useAdminMutation } from './shared';
import { formatDateTime, formatOMR, minuteLabel } from '@/utils/format';
import type { CourtHours } from '@/types/api';

interface Rule { id: string; courtId: string | null; label: string; daysOfWeek: number[]; startMinute: number; endMinute: number; rateBaisa: number; isActive: boolean }
interface Closure { id: string; courtId: string | null; startsAt: string; endsAt: string; reason: string | null }
interface Court { id: string; slug: string; nameEn: string; nameAr: string; hourlyRateBaisa: number; isActive: boolean; availability: CourtHours[]; priceRules: Rule[]; closures: Closure[] }
type Data = { courts: Court[]; globalRules: Rule[]; globalClosures: Closure[] };
const KEY = [['admin', 'courts'], ['settings'], ['availability'], ['calendar']];

function Hours({ court, isAdmin, multi }: { court: Court; isAdmin: boolean; multi: boolean }) {
  const { t } = useTranslation();
  const days = t('common.days', { returnObjects: true }) as string[];
  const init = () =>
    Array.from({ length: 7 }, (_, i) => court.availability.find((a) => a.dayOfWeek === i + 1) ?? { dayOfWeek: i + 1, openMinute: 960, closeMinute: 1560, isClosed: true });
  const [rows, setRows] = useState<CourtHours[]>(init);
  const [all, setAll] = useState(false);
  useEffect(() => setRows(init()), [court]); // eslint-disable-line react-hooks/exhaustive-deps
  const save = useAdminMutation(() => api.put(`/api/admin/courts/${court.id}/hours`, { days: rows, applyToAll: all }), KEY);
  const upd = (i: number, p: Partial<CourtHours>) => setRows(rows.map((r, n) => (n === i ? { ...r, ...p } : r)));
  return (
    <Card title={t('admin.courts.hours')}>
      <div className="flex flex-col divide-y divide-line">
        {rows.map((r, i) => (
          <div key={r.dayOfWeek} className="grid grid-cols-[110px_1fr] items-end gap-3 py-3 sm:grid-cols-[130px_1fr_1fr_auto]">
            <span className="pb-2.5 text-sm font-semibold">{days[r.dayOfWeek - 1]}</span>
            {r.isClosed ? (
              <span className="pb-2.5 text-sm text-muted sm:col-span-2">{t('admin.courts.closedDay')}</span>
            ) : (
              <>
                <MinuteSelect label={t('admin.courts.open')} value={r.openMinute} to={1440} onChange={(m) => upd(i, { openMinute: m })} />
                <MinuteSelect label={t('admin.courts.closeAt')} value={r.closeMinute} from={r.openMinute + 60} to={2880} onChange={(m) => upd(i, { closeMinute: m })} />
              </>
            )}
            <div className="col-span-2 sm:col-span-1">
              <Checkbox label={t('admin.courts.closedDay')} checked={r.isClosed} disabled={!isAdmin} onChange={(e) => upd(i, { isClosed: e.target.checked })} />
            </div>
          </div>
        ))}
      </div>
      {isAdmin ? (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
          {multi ? <Checkbox label={t('admin.courts.applyAll')} checked={all} onChange={(e) => setAll(e.target.checked)} /> : <span />}
          <Button loading={save.isPending} onClick={() => save.mutate(undefined)}>{t('common.save')}</Button>
        </div>
      ) : (
        <p className="mt-3 text-[13px] text-muted">{t('admin.adminOnly')}</p>
      )}
    </Card>
  );
}

function CourtBasics({ court, isAdmin }: { court: Court; isAdmin: boolean }) {
  const { t } = useTranslation();
  const [f, setF] = useState(court);
  useEffect(() => setF(court), [court]);
  const save = useAdminMutation(() => api.patch(`/api/admin/courts/${court.id}`, { nameEn: f.nameEn, nameAr: f.nameAr, slug: f.slug, hourlyRateBaisa: f.hourlyRateBaisa, isActive: f.isActive }), KEY);
  return (
    <Card title={court.nameEn}>
      {court.hourlyRateBaisa === 0 && <Alert tone="warning" className="mb-4">{t('admin.dash.setupPrice')}</Alert>}
      <div className="grid gap-4 sm:grid-cols-2">
        <Input label={t('admin.courts.nameEn')} value={f.nameEn} disabled={!isAdmin} onChange={(e) => setF({ ...f, nameEn: e.target.value })} />
        <Input label={t('admin.courts.nameAr')} dir="rtl" value={f.nameAr} disabled={!isAdmin} onChange={(e) => setF({ ...f, nameAr: e.target.value })} />
        <Input label={t('admin.courts.slug')} dir="ltr" value={f.slug} disabled={!isAdmin} onChange={(e) => setF({ ...f, slug: e.target.value })} />
        {isAdmin ? (
          <OmrInput key={court.hourlyRateBaisa} label={t('admin.courts.rate')} value={f.hourlyRateBaisa} onChange={(b) => setF({ ...f, hourlyRateBaisa: b ?? 0 })} />
        ) : (
          <Input label={t('admin.courts.rate')} value={(court.hourlyRateBaisa / 1000).toFixed(3)} disabled />
        )}
      </div>
      <Toggle label={t('admin.courts.active')} checked={f.isActive} disabled={!isAdmin} onChange={(v) => setF({ ...f, isActive: v })} />
      {isAdmin && <Button className="mt-2" loading={save.isPending} onClick={() => save.mutate(undefined)}>{t('common.save')}</Button>}
    </Card>
  );
}

function PriceRules({ rules, courts, isAdmin }: { rules: Rule[]; courts: Court[]; isAdmin: boolean }) {
  const { t } = useTranslation();
  const lang = useLang();
  const days = t('common.days', { returnObjects: true }) as string[];
  const blank = { courtId: null as string | null, label: '', daysOfWeek: [] as number[], startMinute: 1080, endMinute: 1320, rateBaisa: 0 };
  const [f, setF] = useState(blank);
  const add = useAdminMutation(() => api.post('/api/admin/courts/price-rules', f), KEY, () => setF(blank));
  const del = useAdminMutation((id: string) => api.del(`/api/admin/courts/price-rules/${id}`), KEY);
  return (
    <Card title={t('admin.courts.priceRules')}>
      <p className="mb-4 text-[13px] text-muted">{t('admin.courts.priceRulesHint')}</p>
      <ul className="mb-4 divide-y divide-line text-sm">
        {rules.map((r) => (
          <li key={r.id} className="flex items-center justify-between gap-3 py-2.5">
            <span>
              <b>{r.label}</b> · <span className="ltr-nums">{minuteLabel(r.startMinute, lang)}–{minuteLabel(r.endMinute, lang)}</span> ·{' '}
              {r.daysOfWeek.length ? r.daysOfWeek.map((d) => days[d - 1].slice(0, 3)).join(', ') : t('admin.courts.daysAll')} · {formatOMR(r.rateBaisa, lang)}
              {r.courtId && <span className="text-muted"> · {courts.find((c) => c.id === r.courtId)?.nameEn}</span>}
            </span>
            {isAdmin && (
              <button className="text-danger" onClick={() => del.mutate(r.id)} aria-label={t('common.delete')}>
                <Trash2 className="size-4" />
              </button>
            )}
          </li>
        ))}
      </ul>
      {isAdmin && (
        <div className="flex flex-col gap-3 rounded-md bg-paper p-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <Input label={t('admin.courts.label')} value={f.label} onChange={(e) => setF({ ...f, label: e.target.value })} />
            <OmrInput key={String(add.isSuccess)} label={t('admin.courts.rate')} value={f.rateBaisa || null} onChange={(b) => setF({ ...f, rateBaisa: b ?? 0 })} />
            <MinuteSelect label={t('admin.courts.open')} value={f.startMinute} onChange={(m) => setF({ ...f, startMinute: m })} />
            <MinuteSelect label={t('admin.courts.closeAt')} value={f.endMinute} onChange={(m) => setF({ ...f, endMinute: m })} />
          </div>
          <div className="flex flex-wrap gap-1.5">
            {days.map((d, i) => {
              const on = f.daysOfWeek.includes(i + 1);
              return (
                <button key={d} type="button" aria-pressed={on} onClick={() => setF({ ...f, daysOfWeek: on ? f.daysOfWeek.filter((x) => x !== i + 1) : [...f.daysOfWeek, i + 1] })} className={`h-8 rounded-full border px-3 text-[12px] ${on ? 'border-navy bg-navy text-white' : 'border-line bg-surface'}`}>
                  {d.slice(0, 3)}
                </button>
              );
            })}
          </div>
          <Button size="sm" icon={<Plus className="size-4" />} className="w-fit" disabled={!f.label || f.endMinute <= f.startMinute} loading={add.isPending} onClick={() => add.mutate(undefined)}>
            {t('common.add')}
          </Button>
        </div>
      )}
    </Card>
  );
}

function Closures({ closures, courts, isAdmin }: { closures: Closure[]; courts: Court[]; isAdmin: boolean }) {
  const { t } = useTranslation();
  const lang = useLang();
  const blank = { courtId: '', startsAt: '', endsAt: '', reason: '' };
  const [f, setF] = useState(blank);
  const add = useAdminMutation(
    () => api.post('/api/admin/courts/closures', { courtId: f.courtId || null, startsAt: new Date(f.startsAt).toISOString(), endsAt: new Date(f.endsAt).toISOString(), reason: f.reason || null }),
    KEY,
    () => setF(blank),
  );
  const del = useAdminMutation((id: string) => api.del(`/api/admin/courts/closures/${id}`), KEY);
  return (
    <Card title={t('admin.courts.closures')}>
      <p className="mb-4 text-[13px] text-muted">{t('admin.courts.closuresHint')}</p>
      <ul className="mb-4 divide-y divide-line text-sm">
        {closures.map((c) => (
          <li key={c.id} className="flex items-center justify-between gap-3 py-2.5">
            <span>
              <span className="ltr-nums">{formatDateTime(c.startsAt, lang)} → {formatDateTime(c.endsAt, lang)}</span>
              <span className="text-muted"> · {c.courtId ? courts.find((x) => x.id === c.courtId)?.nameEn : t('admin.courts.wholeClub')}</span>
              {c.reason && <span> · {c.reason}</span>}
            </span>
            {isAdmin && (
              <button className="text-danger" onClick={() => del.mutate(c.id)} aria-label={t('common.delete')}>
                <Trash2 className="size-4" />
              </button>
            )}
          </li>
        ))}
      </ul>
      {isAdmin && (
        <div className="grid gap-3 rounded-md bg-paper p-4 sm:grid-cols-2">
          <Input label={t('admin.filters.from')} type="datetime-local" value={f.startsAt} onChange={(e) => setF({ ...f, startsAt: e.target.value })} />
          <Input label={t('admin.filters.to')} type="datetime-local" value={f.endsAt} onChange={(e) => setF({ ...f, endsAt: e.target.value })} />
          <Select label={t('admin.table.court')} value={f.courtId} onChange={(e) => setF({ ...f, courtId: e.target.value })}>
            <option value="">{t('admin.courts.wholeClub')}</option>
            {courts.map((c) => <option key={c.id} value={c.id}>{c.nameEn}</option>)}
          </Select>
          <Input label={t('admin.courts.reason')} value={f.reason} onChange={(e) => setF({ ...f, reason: e.target.value })} />
          <Button size="sm" icon={<Plus className="size-4" />} className="w-fit" disabled={!f.startsAt || !f.endsAt || f.endsAt <= f.startsAt} loading={add.isPending} onClick={() => add.mutate(undefined)}>
            {t('common.add')}
          </Button>
        </div>
      )}
    </Card>
  );
}

export default function CourtsAdmin({ isAdmin }: { isAdmin: boolean }) {
  const { t } = useTranslation();
  const q = useQuery({ queryKey: ['admin', 'courts'], queryFn: () => api.get<Data>('/api/admin/courts') });
  const add = useAdminMutation(
    () => {
      const n = (q.data?.courts.length ?? 0) + 1;
      return api.post('/api/admin/courts', { slug: `court-${n}-${Date.now().toString(36).slice(-3)}`, nameEn: `Court ${n}`, nameAr: `الملعب ${n}`, hourlyRateBaisa: q.data?.courts[0]?.hourlyRateBaisa ?? 0 });
    },
    KEY,
  );
  if (q.isLoading) return <Loader />;
  if (q.isError || !q.data) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  const { courts } = q.data;
  return (
    <div className="flex flex-col gap-6">
      <PageHeader title={t('admin.nav.courts')} actions={isAdmin && <Button variant="outline" icon={<Plus className="size-4" />} loading={add.isPending} onClick={() => add.mutate(undefined)}>{t('admin.courts.add')}</Button>} />
      {courts.map((c) => (
        <div key={c.id} className="grid gap-6 xl:grid-cols-2">
          <CourtBasics court={c} isAdmin={isAdmin} />
          <Hours court={c} isAdmin={isAdmin} multi={courts.length > 1} />
        </div>
      ))}
      <div className="grid gap-6 xl:grid-cols-2">
        <PriceRules rules={[...q.data.globalRules, ...courts.flatMap((c) => c.priceRules)]} courts={courts} isAdmin={isAdmin} />
        <Closures closures={[...q.data.globalClosures, ...courts.flatMap((c) => c.closures)]} courts={courts} isAdmin={isAdmin} />
      </div>
    </div>
  );
}
