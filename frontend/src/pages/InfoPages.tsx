import { useTranslation } from 'react-i18next';
import { ArrowUpRight, Instagram, MapPin, MessageCircle, Phone } from 'lucide-react';
import { useSettings } from '@/hooks/data';
import { useDocumentMeta, useLang } from '@/hooks/ui';
import { ErrorState, Loader } from '@/components/ui/Feedback';
import { ButtonLink } from '@/components/ui/Button';
import { CourtArt, ImageFallback } from '@/components/ui/Brand';
import { ImageReveal, MaskedLines, Reveal } from '@/components/ui/Motion';
import { minuteLabel, telHref, tl, waHref } from '@/utils/format';

type Page = 'about' | 'contact' | 'terms' | 'privacy';

function About() {
  const { t } = useTranslation();
  const lang = useLang();
  const { data } = useSettings();
  useDocumentMeta({ title: t('meta.aboutTitle'), description: data ? tl(data.site.introBody, lang).slice(0, 155) : undefined });
  if (!data) return null;
  const s = data.site;
  const image = s.heroImages[1] ?? s.heroImages[0];
  return (
    <>
      <section className="grain relative overflow-hidden bg-ink pb-20 pt-40 text-white sm:pb-28 sm:pt-48">
        <CourtArt className="absolute -end-[20%] top-10 w-[90%] text-teal/50 lg:w-[60%]" />
        <div className="container-x relative">
          <p className="eyebrow mb-6 text-sky">{t('about.eyebrow')}</p>
          <h1 className="display-xl text-[clamp(3.4rem,11vw,9rem)]">
            <MaskedLines lines={[t('about.title')]} />
          </h1>
        </div>
      </section>
      <section className="container-x grid gap-14 py-24 lg:grid-cols-12">
        <Reveal className="lg:col-span-6">
          <h2 className="h-title mb-8 text-navy">{tl(s.introTitle, lang)}</h2>
          <p className="text-xl leading-relaxed text-text/85">{tl(s.introBody, lang)}</p>
          <div className="mt-12 border-t border-line pt-8">
            <h3 className="mb-3 text-xl font-bold">{tl(s.approachTitle, lang)}</h3>
            <p className="leading-relaxed text-muted">{tl(s.approachBody, lang)}</p>
          </div>
          <ButtonLink to="/book" arrow size="lg" className="mt-12">
            {t('nav.book')}
          </ButtonLink>
        </Reveal>
        <div className="lg:col-span-5 lg:col-start-8">
          {image ? <ImageReveal src={image} alt="SKY PADEL" className="aspect-[4/5] rounded-lg" /> : <ImageFallback className="aspect-[4/5] rounded-lg" />}
        </div>
      </section>
    </>
  );
}

function Contact() {
  const { t } = useTranslation();
  const lang = useLang();
  const { data } = useSettings();
  useDocumentMeta({ title: t('meta.contactTitle'), description: t('contact.body') });
  if (!data) return null;
  const c = data.contact;
  const days = t('common.days', { returnObjects: true }) as string[];
  const rows = [
    { icon: Phone, label: t('common.callUs'), value: c.phone, href: telHref(c.phone), ltr: true },
    c.whatsapp && { icon: MessageCircle, label: t('common.whatsapp'), value: c.whatsapp, href: waHref(c.whatsapp), ltr: true, ext: true },
    c.instagram && { icon: Instagram, label: t('common.instagram'), value: '@sky.padel', href: c.instagram, ltr: true, ext: true },
    { icon: MapPin, label: t('contact.location'), value: tl(c.address, lang), href: c.mapUrl || undefined, ext: true },
  ].filter(Boolean) as { icon: typeof Phone; label: string; value: string; href?: string; ltr?: boolean; ext?: boolean }[];

  return (
    <div className="container-x pb-24 pt-14">
      <p className="eyebrow mb-5 text-teal">{t('contact.eyebrow')}</p>
      <h1 className="display-xl mb-6 text-[clamp(3.4rem,10vw,8rem)] text-navy">
        <MaskedLines lines={[t('contact.title')]} />
      </h1>
      <p className="mb-16 max-w-lg text-lg text-muted">{t('contact.body')}</p>
      <div className="grid gap-16 lg:grid-cols-12">
        <ul className="border-t border-line lg:col-span-7">
          {rows.map((r, i) => {
            const Inner = (
              <>
                <span className="flex items-center gap-4">
                  <r.icon className="size-5 text-teal" aria-hidden />
                  <span className="text-sm text-muted">{r.label}</span>
                </span>
                <span className="flex items-center gap-3 text-lg font-semibold sm:text-2xl">
                  <span className={r.ltr ? 'ltr-nums' : ''}>{r.value}</span>
                  {r.href && <ArrowUpRight className="flip-rtl size-5 text-muted transition-transform group-hover:-translate-y-0.5" aria-hidden />}
                </span>
              </>
            );
            return (
              <Reveal as="li" key={i} delay={i * 0.06}>
                {r.href ? (
                  <a href={r.href} {...(r.ext ? { target: '_blank', rel: 'noopener noreferrer' } : {})} className="group flex flex-col justify-between gap-2 border-b border-line py-6 sm:flex-row sm:items-center">
                    {Inner}
                  </a>
                ) : (
                  <div className="flex flex-col justify-between gap-2 border-b border-line py-6 sm:flex-row sm:items-center">{Inner}</div>
                )}
              </Reveal>
            );
          })}
          {c.sccoraUrl && (
            <li className="pt-6 text-sm text-muted">
              {t('contact.alsoOn')}{' '}
              <a href={c.sccoraUrl} target="_blank" rel="noopener noreferrer" className="font-semibold text-teal underline">
                SCCORA
              </a>
            </li>
          )}
        </ul>
        <aside className="lg:col-span-4 lg:col-start-9">
          <h2 className="eyebrow mb-5 text-teal">{t('common.hours')}</h2>
          <dl className="divide-y divide-line border-y border-line text-sm">
            {(data.courts[0]?.hours ?? []).map((h) => (
              <div key={h.dayOfWeek} className="flex justify-between py-3">
                <dt>{days[h.dayOfWeek - 1]}</dt>
                <dd className="ltr-nums tabular-nums">{h.isClosed ? t('common.closed') : `${minuteLabel(h.openMinute, lang)} – ${minuteLabel(h.closeMinute, lang)}`}</dd>
              </div>
            ))}
          </dl>
        </aside>
      </div>
    </div>
  );
}

function Legal({ kind }: { kind: 'terms' | 'privacy' }) {
  const { t } = useTranslation();
  const lang = useLang();
  const { data } = useSettings();
  const title = kind === 'terms' ? t('footer.terms') : t('footer.privacy');
  useDocumentMeta({ title: `${title} | SKY PADEL` });
  if (!data) return null;
  const body = tl(kind === 'terms' ? data.general.legalTerms : data.general.legalPrivacy, lang);
  return (
    <article className="container-x max-w-3xl pb-24 pt-14">
      <h1 className="display-lg mb-10 text-5xl text-navy">{title}</h1>
      <div className="whitespace-pre-line text-[17px] leading-relaxed text-text/85">{body}</div>
      {kind === 'terms' && (
        <section className="mt-12 border-t border-line pt-8">
          <h2 className="mb-3 text-xl font-bold">{t('booking.policy')}</h2>
          <p className="whitespace-pre-line leading-relaxed text-text/85">{tl(data.booking.policy, lang)}</p>
        </section>
      )}
    </article>
  );
}

export default function InfoPages({ page }: { page: Page }) {
  const { isLoading, isError, error, refetch } = useSettings();
  if (isLoading) return <Loader className="min-h-[70vh]" />;
  if (isError) return <ErrorState error={error} onRetry={() => refetch()} className="min-h-[60vh]" />;
  if (page === 'about') return <About />;
  if (page === 'contact') return <Contact />;
  return <Legal kind={page} />;
}
