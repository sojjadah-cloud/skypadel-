import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useQuery } from '@tanstack/react-query';
import { CheckCircle2, XCircle } from 'lucide-react';
import { api } from '@/services/api';
import { Button } from '@/components/ui/Button';
import { Input, Segmented } from '@/components/ui/Form';
import { Alert, ErrorState, Loader } from '@/components/ui/Feedback';
import { Card, L10nField, OmrInput, PageHeader, Toggle, useAdminMutation } from './shared';
import type { BookingSettingsPublic, PaymentMode, StoreSettings } from '@/types/api';

type BookingSettings = BookingSettingsPublic & { slotMinutes: 60 };
type Resp = { settings: { booking: BookingSettings; store: StoreSettings }; integrations: { onlinePayment: { provider: string; configured: boolean }; email: { configured: boolean } } };
const KEY = [['admin', 'settings'], ['settings']];

function Status({ ok, label }: { ok: boolean; label: string }) {
  const { t } = useTranslation();
  return (
    <div className="flex items-start justify-between gap-4 py-2 text-sm">
      <span className="font-semibold">{label}</span>
      <span className={`flex items-center gap-1.5 text-end ${ok ? 'text-success' : 'text-muted'}`}>
        {ok ? <CheckCircle2 className="size-4 shrink-0" /> : <XCircle className="size-4 shrink-0" />}
        {ok ? t('admin.settings.configured') : t('admin.settings.notConfigured')}
      </span>
    </div>
  );
}

export default function SettingsAdmin({ isAdmin }: { isAdmin: boolean }) {
  const { t } = useTranslation();
  const q = useQuery({ queryKey: ['admin', 'settings'], queryFn: () => api.get<Resp>('/api/admin/settings') });
  const [b, setB] = useState<BookingSettings | null>(null);
  const [s, setS] = useState<StoreSettings | null>(null);
  const [cities, setCities] = useState('');
  // Load the form once. Refetches after saving one card must not overwrite unsaved edits in another.
  useEffect(() => {
    if (!q.data) return;
    setB((cur) => cur ?? q.data.settings.booking);
    setS((cur) => {
      if (cur) return cur;
      setCities(q.data.settings.store.deliveryCities.join(', '));
      return q.data.settings.store;
    });
  }, [q.data]);
  const saveB = useAdminMutation(() => api.put('/api/admin/settings/booking', b), KEY);
  const saveS = useAdminMutation(() => api.put('/api/admin/settings/store', { ...s, deliveryCities: cities.split(',').map((c) => c.trim()).filter(Boolean) }), KEY);

  if (q.isLoading || (q.data && !b)) return <Loader />;
  if (q.isError || !b || !s || !q.data) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  const online = q.data.integrations.onlinePayment.configured;
  const dis = !isAdmin;
  const num = (v: string, min: number, max: number) => Math.min(max, Math.max(min, Number(v) || min));

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title={t('admin.nav.settings')} />
      {!isAdmin && <Alert>{t('admin.adminOnly')}</Alert>}
      <Card title={t('admin.settings.integrations')}>
        <Status ok={online} label={t('admin.settings.paymentProvider')} />
        <Status ok={q.data.integrations.email.configured} label={t('admin.settings.emailProvider')} />
      </Card>
      <div className="grid gap-6 xl:grid-cols-2">
        <Card title={t('admin.settings.booking')}>
          <fieldset disabled={dis} className="flex flex-col gap-4">
            <Toggle label={t('admin.settings.enabled')} checked={b.enabled} disabled={dis} onChange={(v) => setB({ ...b, enabled: v })} />
            <div>
              <p className="mb-2 text-[13px] font-semibold">{t('admin.settings.paymentMode')}</p>
              <Segmented<PaymentMode>
                name="paymentMode"
                value={b.paymentMode}
                onChange={(v) => setB({ ...b, paymentMode: v })}
                options={[
                  { value: 'PENDING_CONFIRMATION', label: t('booking.modes.PENDING_CONFIRMATION') },
                  { value: 'PAY_AT_VENUE', label: t('booking.modes.PAY_AT_VENUE') },
                  { value: 'ONLINE', label: t('booking.modes.ONLINE'), disabled: !online },
                ]}
              />
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <Input label={t('admin.settings.holdMinutes')} type="number" min={3} max={30} value={b.holdMinutes} onChange={(e) => setB({ ...b, holdMinutes: num(e.target.value, 3, 30) })} />
              <Input label={t('admin.settings.maxAdvance')} type="number" min={1} max={180} value={b.maxAdvanceDays} onChange={(e) => setB({ ...b, maxAdvanceDays: num(e.target.value, 1, 180) })} />
              <Input label={t('admin.settings.maxSlots')} type="number" min={1} max={6} value={b.maxSlotsPerBooking} onChange={(e) => setB({ ...b, maxSlotsPerBooking: num(e.target.value, 1, 6) })} />
              <Input label={t('admin.settings.cutoff')} type="number" min={0} max={168} value={b.cancellationCutoffHours} onChange={(e) => setB({ ...b, cancellationCutoffHours: num(e.target.value, 0, 168) })} />
              <Input label={t('admin.settings.minPlayers')} type="number" min={1} max={8} value={b.minPlayers} onChange={(e) => setB({ ...b, minPlayers: num(e.target.value, 1, 8) })} />
              <Input label={t('admin.settings.maxPlayers')} type="number" min={1} max={8} value={b.maxPlayers} onChange={(e) => setB({ ...b, maxPlayers: num(e.target.value, 1, 8) })} />
            </div>
            <Toggle label={t('admin.settings.requireEmail')} checked={b.requireEmail} disabled={dis} onChange={(v) => setB({ ...b, requireEmail: v })} />
            <L10nField label={t('admin.settings.policy')} value={b.policy} onChange={(v) => setB({ ...b, policy: v })} multiline rows={4} />
          </fieldset>
          {isAdmin && <Button className="mt-4" loading={saveB.isPending} disabled={b.minPlayers > b.maxPlayers} onClick={() => saveB.mutate(undefined)}>{t('common.save')}</Button>}
        </Card>
        <Card title={t('admin.settings.store')}>
          <fieldset disabled={dis} className="flex flex-col gap-1">
            <Toggle label={t('admin.settings.storeEnabled')} checked={s.enabled} disabled={dis} onChange={(v) => setS({ ...s, enabled: v })} />
            <Toggle label={t('admin.settings.pickup')} checked={s.pickupEnabled} disabled={dis} onChange={(v) => setS({ ...s, pickupEnabled: v })} />
            <Toggle label={t('admin.settings.payAtPickup')} checked={s.payAtPickup} disabled={dis} onChange={(v) => setS({ ...s, payAtPickup: v })} />
            <Toggle label={t('admin.settings.delivery')} checked={s.deliveryEnabled} disabled={dis} onChange={(v) => setS({ ...s, deliveryEnabled: v })} />
            <Toggle label={t('admin.settings.cod')} checked={s.cashOnDelivery} disabled={dis} onChange={(v) => setS({ ...s, cashOnDelivery: v })} />
            <Toggle label={`${t('admin.settings.onlinePayment')}${online ? '' : ' — ' + t('admin.settings.notConfigured')}`} checked={s.onlinePayment} disabled={dis || !online} onChange={(v) => setS({ ...s, onlinePayment: v })} />
            <div className="mt-3 grid gap-4 sm:grid-cols-2">
              <OmrInput label={t('admin.settings.deliveryFee')} value={s.deliveryFeeBaisa} onChange={(v) => setS({ ...s, deliveryFeeBaisa: v ?? 0 })} />
              <OmrInput label={t('admin.settings.freeOver')} value={s.freeDeliveryThresholdBaisa} allowEmpty onChange={(v) => setS({ ...s, freeDeliveryThresholdBaisa: v })} />
              <Input wrapClassName="sm:col-span-2" label={t('admin.settings.cities')} value={cities} onChange={(e) => setCities(e.target.value)} />
            </div>
            <div className="mt-3"><L10nField label={t('admin.settings.pickupNote')} value={s.pickupNote} onChange={(v) => setS({ ...s, pickupNote: v })} /></div>
          </fieldset>
          {isAdmin && <Button className="mt-4" loading={saveS.isPending} onClick={() => saveS.mutate(undefined)}>{t('common.save')}</Button>}
        </Card>
      </div>
    </div>
  );
}
