import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useQuery } from '@tanstack/react-query';
import { Plus, Trash2 } from 'lucide-react';
import { api } from '@/services/api';
import { Button } from '@/components/ui/Button';
import { Input, Select } from '@/components/ui/Form';
import { ErrorState, Loader } from '@/components/ui/Feedback';
import { Card, ImageUploader, L10nField, PageHeader, Toggle, useAdminMutation } from './shared';
import type { ContactSettings, GeneralSettings, SiteContent } from '@/types/api';

type All = { settings: { site: SiteContent; contact: ContactSettings; general: GeneralSettings } };
const KEY = [['admin', 'settings'], ['settings']];
const empty = { en: '', ar: '' };

function SaveBar({ onSave, pending }: { onSave: () => void; pending: boolean }) {
  const { t } = useTranslation();
  return (
    <div className="sticky bottom-4 z-10 mt-2 flex justify-end">
      <Button loading={pending} onClick={onSave} className="shadow-lg">{t('common.save')}</Button>
    </div>
  );
}

export default function ContentAdmin() {
  const { t } = useTranslation();
  const q = useQuery({ queryKey: ['admin', 'settings'], queryFn: () => api.get<All>('/api/admin/settings') });
  const [site, setSite] = useState<SiteContent | null>(null);
  const [contact, setContact] = useState<ContactSettings | null>(null);
  const [general, setGeneral] = useState<GeneralSettings | null>(null);
  useEffect(() => {
    if (!q.data) return;
    // Load once: saving one section refetches settings, which must not discard edits elsewhere.
    setSite((cur) => cur ?? q.data.settings.site);
    setContact((cur) => cur ?? q.data.settings.contact);
    setGeneral((cur) => cur ?? q.data.settings.general);
  }, [q.data]);
  const saveSite = useAdminMutation(() => api.put('/api/admin/settings/site', site), KEY);
  const saveContact = useAdminMutation(() => api.put('/api/admin/settings/contact', contact), KEY);
  const saveGeneral = useAdminMutation(() => api.put('/api/admin/settings/general', general), KEY);

  if (q.isLoading || (q.data && !site)) return <Loader />;
  if (q.isError || !site || !contact || !general) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  const S = (p: Partial<SiteContent>) => setSite({ ...site, ...p });

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title={t('admin.nav.content')} />
      <Card title={t('admin.content.hero')}>
        <div className="flex flex-col gap-5">
          <L10nField label={t('admin.content.eyebrow')} value={site.heroEyebrow} onChange={(v) => S({ heroEyebrow: v })} />
          <L10nField label={t('admin.content.headline')} value={site.heroTitle} onChange={(v) => S({ heroTitle: v })} multiline rows={2} />
          <L10nField label={t('admin.content.subtitle')} value={site.heroSubtitle} onChange={(v) => S({ heroSubtitle: v })} multiline />
          <div>
            <p className="mb-2 text-[13px] font-semibold">{t('admin.content.images')}</p>
            <ImageUploader images={site.heroImages} max={6} onChange={(heroImages) => S({ heroImages })} />
          </div>
        </div>
      </Card>
      <Card title={t('admin.content.intro')}>
        <div className="flex flex-col gap-5">
          <L10nField label={t('admin.content.headline')} value={site.introTitle} onChange={(v) => S({ introTitle: v })} />
          <L10nField label={t('admin.content.body')} value={site.introBody} onChange={(v) => S({ introBody: v })} multiline rows={4} />
          <L10nField label={t('admin.content.headline')} value={site.approachTitle} onChange={(v) => S({ approachTitle: v })} />
          <L10nField label={t('admin.content.body')} value={site.approachBody} onChange={(v) => S({ approachBody: v })} multiline rows={4} />
        </div>
      </Card>
      <Card title={t('admin.content.experience')}>
        <div className="flex flex-col divide-y divide-line">
          {site.experience.map((x, i) => {
            const set = (p: Partial<typeof x>) => S({ experience: site.experience.map((e, n) => (n === i ? { ...e, ...p } : e)) });
            return (
              <div key={x.key} className="flex flex-col gap-4 py-5 first:pt-0">
                <Toggle label={<b>{x.title.en || x.key}</b>} checked={x.enabled} onChange={(v) => set({ enabled: v })} />
                <L10nField label={t('admin.content.headline')} value={x.title} onChange={(v) => set({ title: v })} />
                <L10nField label={t('admin.content.body')} value={x.body} onChange={(v) => set({ body: v })} multiline />
                <ImageUploader images={x.imageUrl ? [x.imageUrl] : []} max={1} onChange={(u) => set({ imageUrl: u[0] ?? '' })} />
              </div>
            );
          })}
        </div>
      </Card>
      <Card title={t('admin.content.cta')}>
        <div className="flex flex-col gap-5">
          <L10nField label={t('admin.content.headline')} value={site.ctaTitle} onChange={(v) => S({ ctaTitle: v })} />
          <L10nField label={t('admin.content.body')} value={site.ctaBody} onChange={(v) => S({ ctaBody: v })} multiline />
        </div>
      </Card>
      <Card
        title={t('admin.content.banners')}
        actions={
          site.banners.length < 6 && (
            <Button size="sm" variant="outline" icon={<Plus className="size-4" />} onClick={() => S({ banners: [...site.banners, { id: Date.now().toString(36), title: { ...empty }, subtitle: { ...empty }, imageUrl: '', href: '/store', active: false }] })}>
              {t('admin.content.addBanner')}
            </Button>
          )
        }
      >
        <div className="flex flex-col divide-y divide-line">
          {site.banners.map((b, i) => {
            const set = (p: Partial<typeof b>) => S({ banners: site.banners.map((e, n) => (n === i ? { ...e, ...p } : e)) });
            return (
              <div key={b.id} className="flex flex-col gap-4 py-5 first:pt-0">
                <div className="flex items-center justify-between">
                  <Toggle label={t('admin.table.active')} checked={b.active} onChange={(v) => set({ active: v })} />
                  <button className="text-danger" onClick={() => S({ banners: site.banners.filter((_, n) => n !== i) })} aria-label={t('common.delete')}><Trash2 className="size-4" /></button>
                </div>
                <L10nField label={t('admin.content.headline')} value={b.title} onChange={(v) => set({ title: v })} />
                <L10nField label={t('admin.content.subtitle')} value={b.subtitle} onChange={(v) => set({ subtitle: v })} />
                <Input label={t('admin.content.link')} dir="ltr" value={b.href} onChange={(e) => set({ href: e.target.value })} />
                <ImageUploader images={b.imageUrl ? [b.imageUrl] : []} max={1} onChange={(u) => set({ imageUrl: u[0] ?? '' })} />
              </div>
            );
          })}
          {!site.banners.length && <p className="text-sm text-muted">{t('admin.dash.none')}</p>}
        </div>
      </Card>
      <SaveBar onSave={() => saveSite.mutate(undefined)} pending={saveSite.isPending} />

      <Card title={t('admin.content.contact')}>
        <div className="grid gap-4 sm:grid-cols-2">
          <Input label={t('booking.phone')} dir="ltr" value={contact.phone} onChange={(e) => setContact({ ...contact, phone: e.target.value })} />
          <Input label={t('common.whatsapp')} dir="ltr" value={contact.whatsapp} onChange={(e) => setContact({ ...contact, whatsapp: e.target.value })} />
          <Input label={t('booking.email')} dir="ltr" value={contact.email} onChange={(e) => setContact({ ...contact, email: e.target.value })} />
          <Input label={t('admin.content.instagram')} dir="ltr" value={contact.instagram} onChange={(e) => setContact({ ...contact, instagram: e.target.value })} />
          <Input label={t('admin.content.mapUrl')} dir="ltr" value={contact.mapUrl} onChange={(e) => setContact({ ...contact, mapUrl: e.target.value })} />
          <Input label={t('admin.content.sccoraUrl')} dir="ltr" value={contact.sccoraUrl} onChange={(e) => setContact({ ...contact, sccoraUrl: e.target.value })} />
          <div className="sm:col-span-2"><L10nField label={t('admin.content.address')} value={contact.address} onChange={(v) => setContact({ ...contact, address: v })} /></div>
        </div>
        <div className="mt-4 flex justify-end"><Button loading={saveContact.isPending} onClick={() => saveContact.mutate(undefined)}>{t('common.save')}</Button></div>
      </Card>

      <Card title={t('admin.content.legal')}>
        <div className="flex flex-col gap-5">
          <Select label={t('admin.content.defaultLanguage')} value={general.defaultLanguage} onChange={(e) => setGeneral({ ...general, defaultLanguage: e.target.value as 'en' | 'ar' })} wrapClassName="max-w-xs">
            <option value="en">English</option>
            <option value="ar">العربية</option>
          </Select>
          <L10nField label={t('admin.content.terms')} value={general.legalTerms} onChange={(v) => setGeneral({ ...general, legalTerms: v })} multiline rows={8} />
          <L10nField label={t('admin.content.privacy')} value={general.legalPrivacy} onChange={(v) => setGeneral({ ...general, legalPrivacy: v })} multiline rows={8} />
        </div>
        <div className="mt-4 flex justify-end"><Button loading={saveGeneral.isPending} onClick={() => saveGeneral.mutate(undefined)}>{t('common.save')}</Button></div>
      </Card>
    </div>
  );
}
