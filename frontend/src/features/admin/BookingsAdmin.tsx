import { useState } from 'react';
import { useSearchParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Plus, Search } from 'lucide-react';
import { api } from '@/services/api';
import { useLang } from '@/hooks/ui';
import { useSettings } from '@/hooks/data';
import { Button } from '@/components/ui/Button';
import { Checkbox, Input, Select, Textarea } from '@/components/ui/Form';
import { Badge, EmptyState, ErrorState, Loader } from '@/components/ui/Feedback';
import { Drawer, Modal } from '@/components/ui/Overlay';
import { SlotGrid, nextSelection } from '@/features/booking/SlotGrid';
import { OmrInput, PageHeader, Pagination, Table, useAdminMutation } from './shared';
import { formatDate, formatDateTime, formatOMR, formatTime, todayInClub } from '@/utils/format';
import { normalisePhone } from '@/utils/validation';
import type { Booking, BookingStatus, CourtAvailability, PaymentStatus, Slot } from '@/types/api';

const STATUSES: BookingStatus[] = ['PENDING', 'CONFIRMED', 'COMPLETED', 'CANCELLED', 'NO_SHOW'];
const PAY: PaymentStatus[] = ['UNPAID', 'PENDING', 'PAID', 'FAILED', 'REFUND_DUE', 'REFUNDED'];
type Detail = Booking & { history: { id: string; fromStatus: string | null; toStatus: string; note: string | null; createdAt: string }[] };

/** Date + court slot picker shared by "new booking" and "reschedule". */
function SlotPicker({ date, setDate, selected, setSelected }: { date: string; setDate: (d: string) => void; selected: Slot[]; setSelected: (s: Slot[]) => void }) {
  const { t } = useTranslation();
  const lang = useLang();
  const avail = useQuery({
    queryKey: ['availability', date, 'admin'],
    queryFn: () => api.get<{ courts: CourtAvailability[] }>('/api/bookings/availability', { date }),
  });
  return (
    <div className="flex flex-col gap-4">
      <Input
        label={t('admin.table.date')}
        type="date"
        value={date}
        onChange={(e) => {
          setDate(e.target.value);
          setSelected([]);
        }}
      />
      {avail.isLoading ? (
        <Loader />
      ) : (
        avail.data?.courts.map((c) => (
          <div key={c.id}>
            <p className="mb-2 text-sm font-semibold">{lang === 'ar' ? c.nameAr : c.nameEn}</p>
            <SlotGrid
              court={c}
              selected={selected.filter((s) => s.courtId === c.id)}
              showPrice={false}
              onToggle={(s) => setSelected(nextSelection(selected[0]?.courtId === s.courtId ? selected : [], s, 12))}
            />
          </div>
        ))
      )}
      {selected.length > 0 && (
        <p className="text-sm text-muted">
          <span className="ltr-nums">{formatTime(selected[0].startAt, lang)} – {formatTime(selected[selected.length - 1].endAt, lang)}</span>
        </p>
      )}
    </div>
  );
}

function NewBooking({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useTranslation();
  const [date, setDate] = useState(todayInClub());
  const [selected, setSelected] = useState<Slot[]>([]);
  const [f, setF] = useState({ name: '', phone: '', email: '', players: 4, notes: '', status: 'CONFIRMED' as 'PENDING' | 'CONFIRMED', paid: false });
  const [price, setPrice] = useState<number | null>(null);
  const create = useAdminMutation(
    () =>
      api.post('/api/admin/bookings', {
        courtId: selected[0].courtId,
        date,
        startTimes: selected.map((s) => s.startAt),
        name: f.name,
        phone: normalisePhone(f.phone),
        email: f.email || null,
        players: f.players,
        notes: f.notes || null,
        status: f.status,
        paymentStatus: f.paid ? 'PAID' : 'UNPAID',
        priceOverrideBaisa: price,
      }),
    [['admin', 'bookings'], ['availability'], ['admin', 'dashboard']],
    () => {
      setSelected([]);
      setF({ ...f, name: '', phone: '', email: '', notes: '' });
      onClose();
    },
  );
  return (
    <Drawer padded open={open} onClose={onClose} title={t('admin.bookings.new')} className="sm:max-w-xl">
      <div className="flex flex-col gap-5">
        <SlotPicker date={date} setDate={setDate} selected={selected} setSelected={setSelected} />
        <div className="grid gap-4 sm:grid-cols-2">
          <Input label={t('booking.name')} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
          <Input label={t('booking.phone')} dir="ltr" type="tel" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} />
          <Input label={t('booking.email')} optional={t('common.optional')} dir="ltr" type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} />
          <Input label={t('booking.players')} type="number" min={1} max={8} value={f.players} onChange={(e) => setF({ ...f, players: Number(e.target.value) })} />
          <Select label={t('admin.table.status')} value={f.status} onChange={(e) => setF({ ...f, status: e.target.value as 'PENDING' })}>
            <option value="CONFIRMED">{t('booking.statuses.CONFIRMED')}</option>
            <option value="PENDING">{t('booking.statuses.PENDING')}</option>
          </Select>
          <OmrInput label={t('admin.bookings.priceOverride')} value={price} onChange={setPrice} allowEmpty />
        </div>
        <Checkbox label={t('admin.bookings.markPaid')} checked={f.paid} onChange={(e) => setF({ ...f, paid: e.target.checked })} />
        <Textarea label={t('booking.notes')} optional={t('common.optional')} value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} />
        <Button loading={create.isPending} disabled={!selected.length || f.name.trim().length < 2 || !f.phone} onClick={() => create.mutate(undefined)}>
          {t('admin.bookings.new')}
        </Button>
      </div>
    </Drawer>
  );
}

function BookingDetail({ id, onClose }: { id: string; onClose: () => void }) {
  const { t } = useTranslation();
  const lang = useLang();
  const q = useQuery({ queryKey: ['admin', 'booking', id], queryFn: () => api.get<{ booking: Detail }>(`/api/admin/bookings/${id}`) });
  const [note, setNote] = useState('');
  const [resched, setResched] = useState(false);
  const [date, setDate] = useState(todayInClub());
  const [selected, setSelected] = useState<Slot[]>([]);
  const keys = [['admin', 'bookings'], ['admin', 'booking', id], ['availability'], ['admin', 'dashboard']];
  const patch = useAdminMutation((body: object) => api.patch(`/api/admin/bookings/${id}`, body), keys, () => {
    setNote('');
    setResched(false);
  });
  const b = q.data?.booking;
  // Cancelling or marking a no-show frees the court and affects the customer: confirm first.
  const [confirming, setConfirming] = useState<BookingStatus | null>(null);
  const changeStatus = (s: BookingStatus) => (s === 'CANCELLED' || s === 'NO_SHOW' ? setConfirming(s) : patch.mutate({ status: s, statusNote: note || undefined }));
  return (
    <>
    <Modal open={!!confirming} onClose={() => setConfirming(null)} title={confirming ? t('admin.bookings.confirmTitle', { status: t(`booking.statuses.${confirming}`) }) : ''}>
      <div className="flex flex-col gap-4 text-sm">
        <p className="text-muted">{confirming === 'CANCELLED' ? t('admin.bookings.confirmCancelBody') : t('admin.bookings.confirmNoShowBody')}</p>
        <Input label={t('admin.courts.reason')} value={note} onChange={(e) => setNote(e.target.value)} autoFocus />
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={() => setConfirming(null)}>{t('common.cancel')}</Button>
          <Button
            variant="danger"
            loading={patch.isPending}
            onClick={() => {
              patch.mutate({ status: confirming, statusNote: note || undefined });
              setConfirming(null);
            }}
          >
            {t(`booking.statuses.${confirming ?? 'CANCELLED'}`)}
          </Button>
        </div>
      </div>
    </Modal>
    <Drawer padded open onClose={onClose} title={b ? <span className="ltr-nums">{b.reference}</span> : t('admin.bookings.detail')} className="sm:max-w-xl">
      {q.isLoading || !b ? (
        <Loader />
      ) : (
        <div className="flex flex-col gap-6 text-sm">
          <div className="flex flex-wrap gap-2">
            <Badge tone={b.status}>{t(`booking.statuses.${b.status}`)}</Badge>
            <Badge tone={b.paymentStatus}>{t(`booking.paymentStatuses.${b.paymentStatus}`)}</Badge>
            <Badge>{b.source}</Badge>
          </div>
          <dl className="grid grid-cols-2 gap-4">
            <div><dt className="text-muted">{t('admin.table.customer')}</dt><dd className="font-semibold">{b.customer?.name}</dd></div>
            <div><dt className="text-muted">{t('admin.table.phone')}</dt><dd className="ltr-nums font-semibold"><a href={`tel:${b.customer?.phone}`}>{b.customer?.phone}</a></dd></div>
            <div><dt className="text-muted">{t('admin.table.date')}</dt><dd className="font-semibold">{formatDate(b.date, lang)}</dd></div>
            <div><dt className="text-muted">{t('admin.table.time')}</dt><dd className="ltr-nums font-semibold">{formatTime(b.startAt, lang)} – {formatTime(b.endAt, lang)}</dd></div>
            <div><dt className="text-muted">{t('admin.table.court')}</dt><dd className="font-semibold">{lang === 'ar' ? b.court.nameAr : b.court.nameEn}</dd></div>
            <div><dt className="text-muted">{t('booking.players')}</dt><dd className="font-semibold">{b.players}</dd></div>
            <div><dt className="text-muted">{t('admin.table.total')}</dt><dd className="font-semibold">{formatOMR(b.totalBaisa, lang)}</dd></div>
            {b.customer?.email && <div><dt className="text-muted">{t('admin.table.email')}</dt><dd className="font-semibold">{b.customer.email}</dd></div>}
          </dl>
          {b.notes && <p className="rounded-md bg-paper p-3">{b.notes}</p>}

          <div className="flex flex-col gap-3 border-t border-line pt-5">
            <h3 className="font-bold">{t('admin.bookings.changeStatus')}</h3>
            <Input placeholder={t('admin.courts.reason')} aria-label={t('admin.courts.reason')} value={note} onChange={(e) => setNote(e.target.value)} />
            <div className="flex flex-wrap gap-2">
              {STATUSES.filter((s) => s !== b.status).map((s) => (
                <Button key={s} size="sm" variant={s === 'CANCELLED' ? 'danger' : 'outline'} disabled={patch.isPending} onClick={() => changeStatus(s)}>
                  {t(`booking.statuses.${s}`)}
                </Button>
              ))}
            </div>
            <Select label={t('admin.table.payment')} value={b.paymentStatus} onChange={(e) => patch.mutate({ paymentStatus: e.target.value })}>
              {PAY.map((p) => (
                <option key={p} value={p}>{t(`booking.paymentStatuses.${p}`)}</option>
              ))}
            </Select>
          </div>

          {!['CANCELLED', 'EXPIRED', 'COMPLETED'].includes(b.status) && (
            <div className="border-t border-line pt-5">
              {!resched ? (
                <Button variant="outline" size="sm" onClick={() => { setDate(b.date); setResched(true); }}>
                  {t('admin.bookings.reschedule')}
                </Button>
              ) : (
                <div className="flex flex-col gap-4">
                  <SlotPicker date={date} setDate={setDate} selected={selected} setSelected={setSelected} />
                  <div className="flex gap-2">
                    <Button size="sm" disabled={!selected.length} loading={patch.isPending} onClick={() => patch.mutate({ reschedule: { courtId: selected[0].courtId, date, startTimes: selected.map((s) => s.startAt) } })}>
                      {t('common.save')}
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => setResched(false)}>{t('common.cancel')}</Button>
                  </div>
                </div>
              )}
            </div>
          )}

          <div className="border-t border-line pt-5">
            <h3 className="mb-3 font-bold">{t('admin.bookings.history')}</h3>
            <ol className="flex flex-col gap-2">
              {b.history.map((h) => (
                <li key={h.id} className="flex justify-between gap-3 text-[13px]">
                  <span>
                    {h.fromStatus ? `${t(`booking.statuses.${h.fromStatus}`)} → ` : ''}
                    <b>{t(`booking.statuses.${h.toStatus}`)}</b>
                    {h.note && <span className="text-muted"> · {h.note}</span>}
                  </span>
                  <span className="shrink-0 text-muted">{formatDateTime(h.createdAt, lang)}</span>
                </li>
              ))}
            </ol>
          </div>
        </div>
      )}
    </Drawer>
    </>
  );
}

export default function BookingsAdmin() {
  const { t } = useTranslation();
  const lang = useLang();
  const { data: settings } = useSettings();
  const [params, setParams] = useSearchParams();
  const [q, setQ] = useState('');
  const [newOpen, setNewOpen] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const status = params.get('status') ?? '';
  const from = params.get('from') ?? '';
  const to = params.get('to') ?? '';
  const courtId = params.get('court') ?? '';
  const page = Number(params.get('page') ?? 1);
  const set = (k: string, v: string) => {
    const n = new URLSearchParams(params);
    if (v) n.set(k, v);
    else n.delete(k);
    if (k !== 'page') n.delete('page');
    setParams(n, { replace: true });
  };
  const list = useQuery({
    queryKey: ['admin', 'bookings', { status, from, to, courtId, page, q }],
    placeholderData: keepPreviousData,
    queryFn: () => api.get<{ bookings: Booking[]; total: number; page: number; pageSize: number }>('/api/admin/bookings', { status: status || undefined, from: from || undefined, to: to || undefined, courtId: courtId || undefined, q: q || undefined, page, pageSize: 25 }),
  });

  return (
    <div>
      <PageHeader title={t('admin.nav.bookings')} actions={<Button icon={<Plus className="size-4" />} onClick={() => setNewOpen(true)}>{t('admin.bookings.new')}</Button>} />
      <div className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <div className="relative lg:col-span-2">
          <Search className="pointer-events-none absolute start-3.5 top-1/2 size-4 -translate-y-1/2 text-muted" />
          <input className="input-base h-10 ps-10 text-sm" placeholder={t('admin.filters.searchBookings')} aria-label={t('admin.filters.searchBookings')} value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <select className="input-base h-10 text-sm" value={status} onChange={(e) => set('status', e.target.value)} aria-label={t('admin.table.status')}>
          <option value="">{t('admin.filters.anyStatus')}</option>
          {[...STATUSES, 'HELD', 'EXPIRED'].map((s) => <option key={s} value={s}>{t(`booking.statuses.${s}`)}</option>)}
        </select>
        <input type="date" className="input-base h-10 text-sm" value={from} onChange={(e) => set('from', e.target.value)} aria-label={t('admin.filters.from')} />
        <input type="date" className="input-base h-10 text-sm" value={to} onChange={(e) => set('to', e.target.value)} aria-label={t('admin.filters.to')} />
        {settings && settings.courts.length > 1 && (
          <select className="input-base h-10 text-sm" value={courtId} onChange={(e) => set('court', e.target.value)} aria-label={t('admin.table.court')}>
            <option value="">{t('admin.table.court')}</option>
            {settings.courts.map((c) => <option key={c.id} value={c.id}>{lang === 'ar' ? c.nameAr : c.nameEn}</option>)}
          </select>
        )}
      </div>
      {list.isError ? (
        <ErrorState error={list.error} onRetry={() => list.refetch()} />
      ) : (
        <>
          <Table
            head={[t('admin.table.reference'), t('admin.table.customer'), t('admin.table.date'), t('admin.table.time'), t('admin.table.court'), t('admin.table.status'), t('admin.table.payment'), t('admin.table.total')]}
            empty={list.data && !list.data.bookings.length ? <EmptyState title={t('admin.bookings.noResults')} /> : list.isLoading ? <Loader /> : null}
          >
            {list.data?.bookings.map((b) => (
              <tr key={b.id} className="cursor-pointer hover:bg-paper" onClick={() => setOpenId(b.id)}>
                <td className="ltr-nums px-4 py-3 font-semibold text-navy">
                  <button type="button" className="focus-ring" onClick={() => setOpenId(b.id)}>{b.reference}</button>
                </td>
                <td className="px-4 py-3">
                  <div>{b.customer?.name}</div>
                  <div className="ltr-nums text-[12px] text-muted">{b.customer?.phone}</div>
                </td>
                <td className="px-4 py-3">{formatDate(b.date, lang, { weekday: 'short', day: 'numeric', month: 'short' })}</td>
                <td className="ltr-nums px-4 py-3 tabular-nums">{formatTime(b.startAt, lang)} – {formatTime(b.endAt, lang)}</td>
                <td className="px-4 py-3">{lang === 'ar' ? b.court.nameAr : b.court.nameEn}</td>
                <td className="px-4 py-3"><Badge tone={b.status}>{t(`booking.statuses.${b.status}`)}</Badge></td>
                <td className="px-4 py-3"><Badge tone={b.paymentStatus}>{t(`booking.paymentStatuses.${b.paymentStatus}`)}</Badge></td>
                <td className="px-4 py-3 tabular-nums">{formatOMR(b.totalBaisa, lang)}</td>
              </tr>
            ))}
          </Table>
          {list.data && <Pagination page={page} pageSize={list.data.pageSize} total={list.data.total} onPage={(p) => set('page', String(p))} />}
        </>
      )}
      <NewBooking open={newOpen} onClose={() => setNewOpen(false)} />
      {openId && <BookingDetail id={openId} onClose={() => setOpenId(null)} />}
    </div>
  );
}
