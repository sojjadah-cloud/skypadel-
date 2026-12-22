import { useRef } from 'react';
import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import { useQuery } from '@tanstack/react-query';
import { DateTime } from 'luxon';
import { motion, useReducedMotion, useScroll, useTransform } from 'motion/react';
import { ArrowDown, ArrowUpRight, CalendarCheck2, Clock, Instagram, Phone } from 'lucide-react';
import { ButtonLink } from '@/components/ui/Button';
import { CourtArt, ImageFallback, Marquee } from '@/components/ui/Brand';
import { Aurora, Floodlights } from '@/components/art/Art';
import { ImageReveal, MaskedLines, Reveal, Stagger, StaggerItem } from '@/components/ui/Motion';
import { ProductCard, ProductCardSkeleton } from '@/features/store/ProductCard';
import { useSettings } from '@/hooks/data';
import { useDocumentMeta, useLang } from '@/hooks/ui';
import { api } from '@/services/api';
import { CLUB_TZ, cn, formatDate, formatTime, minuteLabel, telHref, tl, todayInClub } from '@/utils/format';
import type { CalendarDay, CourtAvailability, Product } from '@/types/api';

/** Earliest bookable hour in the next week, read live from the availability API. */
function useNextOpenSlot() {
  return useQuery({
    queryKey: ['next-open'],
    staleTime: 60_000,
    queryFn: async () => {
      const from = todayInClub();
      const to = DateTime.fromISO(from).plus({ days: 6 }).toISODate()!;
      const { days } = await api.get<{ days: CalendarDay[] }>('/api/bookings/calendar', { from, to });
      const day = days.find((d) => d.state === 'open');
      if (!day) return null;
      const { courts } = await api.get<{ courts: CourtAvailability[] }>('/api/bookings/availability', { date: day.date });
      const slot = courts.flatMap((c) => c.slots).filter((s) => s.status === 'available').sort((a, b) => a.startAt.localeCompare(b.startAt))[0];
      return slot ? { date: day.date, slot } : null;
    },
  });
}

/** Split a headline into two balanced lines for the masked reveal. */
function splitHeadline(text: string): string[] {
  const words = text.trim().split(/\s+/);
  if (words.length < 3) return [text];
  const mid = Math.ceil(words.length / 2);
  return [words.slice(0, mid).join(' '), words.slice(mid).join(' ')];
}

function Hero() {
  const { t } = useTranslation();
  const lang = useLang();
  const { data } = useSettings();
  const { data: next } = useNextOpenSlot();
  const ref = useRef<HTMLElement>(null);
  const reduce = useReducedMotion();
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start start', 'end start'] });
  const yArt = useTransform(scrollYProgress, [0, 1], ['0%', reduce ? '0%' : '18%']);
  const yImg = useTransform(scrollYProgress, [0, 1], ['0%', reduce ? '0%' : '12%']);
  const fade = useTransform(scrollYProgress, [0, 0.7], [1, reduce ? 1 : 0]);

  const site = data?.site;
  const heroImage = site?.heroImages[0];
  const title = site ? tl(site.heroTitle, lang) : '';
  const today = todayInClub();
  const nextLabel = next
    ? `${next.date === today ? t('home.today') : next.date === DateTime.fromISO(today).plus({ days: 1 }).toISODate() ? t('home.tomorrow') : formatDate(next.date, lang, { weekday: 'long' })} · ${formatTime(next.slot.startAt, lang)}`
    : null;

  return (
    <section ref={ref} className="grain relative isolate flex min-h-[100svh] flex-col overflow-hidden bg-ink text-white">
      {/* Atmosphere: drifting light, floodlight beams, and an interactive 3D court */}
      <Aurora />
      <Floodlights />
      <div aria-hidden className="absolute inset-x-0 bottom-0 -z-10 h-1/3 bg-gradient-to-t from-ink/90 to-transparent" />
      <motion.div style={{ y: yArt }} className="absolute -end-[22%] bottom-[-6%] -z-10 w-[130%] text-sky/80 sm:w-[100%] lg:-end-[4%] lg:bottom-[-4%] lg:w-[72%]">
        <CourtArt interactive className="w-full" />
      </motion.div>

      {heroImage && (
        <motion.div style={{ y: yImg }} className="absolute inset-y-0 end-0 -z-10 hidden w-[46%] lg:block">
          <motion.div
            initial={reduce ? false : { clipPath: 'inset(0 0 0 100%)' }}
            animate={{ clipPath: 'inset(0 0 0 0%)' }}
            transition={{ duration: 1.4, delay: 0.2, ease: [0.76, 0, 0.24, 1] }}
            className="size-full"
          >
            <img src={heroImage} alt="" className="size-full object-cover" fetchPriority="high" />
            <div className="absolute inset-0 bg-gradient-to-r from-ink via-ink/40 to-transparent rtl:bg-gradient-to-l" />
          </motion.div>
        </motion.div>
      )}

      <motion.div style={{ opacity: fade }} className="container-x relative flex flex-1 flex-col justify-end pb-14 pt-32 sm:pb-20">
        <motion.p initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.1, duration: 0.8 }} className="eyebrow mb-6 flex items-center gap-3 text-sky">
          <span className="h-px w-10 bg-sky" aria-hidden />
          {site ? tl(site.heroEyebrow, lang) : '\u00a0'}
        </motion.p>
        <h1 className="display-xl max-w-[14ch] text-[clamp(3.6rem,13vw,11.5rem)]">
          {site ? <MaskedLines lines={splitHeadline(title)} delay={0.15} lastLineClassName="text-shine" /> : <span className="block h-[1.7em]" />}
        </h1>
        <div className="mt-10 grid gap-10 lg:grid-cols-12 lg:items-end">
          <motion.p
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.6, duration: 0.9 }}
            className="max-w-md text-[17px] leading-relaxed text-white/75 lg:col-span-5"
          >
            {site ? tl(site.heroSubtitle, lang) : ''}
          </motion.p>
          <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.75, duration: 0.9 }} className="flex flex-col gap-5 lg:col-span-7 lg:items-end">
            <div className="flex flex-wrap gap-3">
              <ButtonLink to="/book" variant="accent" size="lg" arrow>
                {t('home.bookCta')}
              </ButtonLink>
              <ButtonLink to="/store" variant="outline" size="lg" className="text-white">
                {t('home.storeCta')}
              </ButtonLink>
            </div>
            <Link to="/book" className="group inline-flex items-center gap-3 text-sm text-white/70 hover:text-white">
              <span className="relative flex size-2.5">
                <span className="absolute inline-flex size-full animate-ping rounded-full bg-sky opacity-60 motion-reduce:animate-none" />
                <span className="relative inline-flex size-2.5 rounded-full bg-sky" />
              </span>
              <span className="eyebrow text-white/50">{t('home.nextOpen')}</span>
              <span className="font-semibold text-white">{nextLabel ?? t('home.nextOpenNone')}</span>
            </Link>
          </motion.div>
        </div>
      </motion.div>

      <div className="container-x relative flex items-center justify-between border-t border-white/10 py-5 text-[12px] text-white/50">
        <span className="inline-flex items-center gap-2">
          <ArrowDown className="size-3.5 animate-bounce motion-reduce:animate-none" aria-hidden />
          {t('home.scroll')}
        </span>
        <span>{data ? tl(data.contact.address, lang) : ''}</span>
      </div>
    </section>
  );
}

function Intro() {
  const { t } = useTranslation();
  const lang = useLang();
  const { data } = useSettings();
  if (!data) return null;
  const s = data.site;
  return (
    <section className="container-x grid gap-14 py-24 sm:py-32 lg:grid-cols-12">
      <Reveal className="lg:col-span-5">
        <p className="eyebrow mb-5 text-teal">01 — {t('home.introEyebrow')}</p>
        <h2 className="h-title text-navy">{tl(s.introTitle, lang)}</h2>
      </Reveal>
      <div className="flex flex-col gap-12 lg:col-span-6 lg:col-start-7 lg:pt-12">
        <Reveal delay={0.1}>
          <p className="text-xl leading-relaxed text-text/85 sm:text-2xl sm:leading-[1.55]">{tl(s.introBody, lang)}</p>
        </Reveal>
        <Reveal delay={0.2} className="border-t border-line pt-8">
          <p className="eyebrow mb-3 text-teal">{t('home.approachEyebrow')}</p>
          <h3 className="mb-3 text-xl font-bold">{tl(s.approachTitle, lang)}</h3>
          <p className="leading-relaxed text-muted">{tl(s.approachBody, lang)}</p>
        </Reveal>
      </div>
    </section>
  );
}

function Experience() {
  const { t } = useTranslation();
  const lang = useLang();
  const { data } = useSettings();
  const items = data?.site.experience ?? [];
  if (!items.length) return null;
  const links: Record<string, string> = { play: '/book', book: '/book', gear: '/store', merch: '/store/category/merchandise' };
  return (
    <section className="bg-surface py-24 sm:py-32">
      <div className="container-x">
        <Reveal className="mb-14 flex flex-wrap items-end justify-between gap-6">
          <div>
            <p className="eyebrow mb-5 text-teal">02 — {t('home.experienceEyebrow')}</p>
            <h2 className="h-title max-w-xl text-navy">{t('home.experienceTitle')}</h2>
          </div>
        </Reveal>
        <ul className="border-t border-line">
          {items.map((e, i) => (
            <Reveal as="li" key={e.key} delay={i * 0.05}>
              <Link to={links[e.key] ?? '/book'} className="group grid grid-cols-[auto_1fr_auto] items-center gap-5 border-b border-line py-7 sm:grid-cols-[80px_1.2fr_1fr_auto] sm:gap-8 sm:py-9">
                <span className="font-display text-lg font-bold italic text-teal tabular-nums">{String(i + 1).padStart(2, '0')}</span>
                <span className="font-display text-3xl font-bold italic uppercase leading-none text-navy transition-transform duration-500 ease-[var(--ease-out-expo)] group-hover:translate-x-3 rtl:group-hover:-translate-x-3 sm:text-5xl">
                  {tl(e.title, lang)}
                </span>
                <span className="col-span-3 col-start-2 text-muted sm:col-span-1 sm:col-start-auto">{tl(e.body, lang)}</span>
                <span className="row-start-1 col-start-3 grid size-11 place-items-center rounded-full border border-line text-navy transition-colors duration-300 group-hover:border-navy group-hover:bg-navy group-hover:text-white sm:col-start-auto sm:row-start-auto">
                  <ArrowUpRight className="flip-rtl size-5" aria-hidden />
                </span>
              </Link>
            </Reveal>
          ))}
        </ul>
        {items.some((e) => e.imageUrl) && (
          <div className="mt-16 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {items.map((e) =>
              e.imageUrl ? <ImageReveal key={e.key} src={e.imageUrl} alt={tl(e.title, lang)} className="aspect-[3/4] rounded-md" /> : <ImageFallback key={e.key} className="aspect-[3/4] rounded-md" />,
            )}
          </div>
        )}
      </div>
    </section>
  );
}

function Steps() {
  const { t } = useTranslation();
  const steps = t('home.steps', { returnObjects: true }) as { title: string; body: string }[];
  return (
    <section className="grain relative overflow-hidden bg-navy py-24 text-white sm:py-32">
      <CourtArt className="absolute -start-[30%] top-0 w-[90%] text-white/10 opacity-60" />
      <div className="container-x relative">
        <Reveal className="mb-16 flex flex-wrap items-end justify-between gap-8">
          <div>
            <p className="eyebrow mb-5 text-sky">03 — {t('home.stepsEyebrow')}</p>
            <h2 className="h-title max-w-2xl">{t('booking.subtitle')}</h2>
          </div>
          <ButtonLink to="/book" variant="accent" size="lg" arrow icon={<CalendarCheck2 className="size-5" />}>
            {t('home.bookCta')}
          </ButtonLink>
        </Reveal>
        <Stagger className="grid gap-px overflow-hidden rounded-lg bg-white/10 sm:grid-cols-3">
          {steps.map((s, i) => (
            <StaggerItem key={i} className="flex flex-col gap-4 bg-navy p-8 sm:p-10">
              <span className="font-display text-7xl font-extrabold italic leading-none text-sky/90">{i + 1}</span>
              <h3 className="text-xl font-bold">{s.title}</h3>
              <p className="text-white/65">{s.body}</p>
            </StaggerItem>
          ))}
        </Stagger>
      </div>
    </section>
  );
}

function Featured() {
  const { t } = useTranslation();
  const { data, isLoading } = useQuery({
    queryKey: ['products', 'featured'],
    queryFn: () => api.get<{ products: Product[] }>('/api/products', { featured: 'true', pageSize: 4 }),
  });
  if (!isLoading && !data?.products.length) return null;
  return (
    <section className="container-x py-24 sm:py-32">
      <Reveal className="mb-12 flex flex-wrap items-end justify-between gap-6">
        <div>
          <p className="eyebrow mb-5 text-teal">04 — {t('home.featuredEyebrow')}</p>
          <h2 className="h-title text-navy">{t('home.featuredTitle')}</h2>
        </div>
        <ButtonLink to="/store" variant="outline" arrow className="text-navy">
          {t('common.viewAll')}
        </ButtonLink>
      </Reveal>
      <div className="grid grid-cols-2 gap-x-4 gap-y-10 sm:gap-x-6 lg:grid-cols-4">
        {isLoading ? Array.from({ length: 4 }, (_, i) => <ProductCardSkeleton key={i} />) : data!.products.map((p, i) => <ProductCard key={p.id} product={p} index={i} />)}
      </div>
    </section>
  );
}

function Banners() {
  const lang = useLang();
  const { data } = useSettings();
  const banners = data?.site.banners ?? [];
  if (!banners.length) return null;
  return (
    <section className="container-x grid gap-5 pb-24 md:grid-cols-2">
      {banners.map((b) => (
        <Reveal key={b.id}>
          <Link to={b.href || '/store'} className="group relative block aspect-[16/10] overflow-hidden rounded-lg bg-ink text-white">
            {b.imageUrl ? (
              <img src={b.imageUrl} alt="" loading="lazy" className="absolute inset-0 size-full object-cover opacity-70 transition-transform duration-[1.4s] group-hover:scale-105" />
            ) : (
              <ImageFallback className="absolute inset-0" />
            )}
            <div className="absolute inset-0 bg-gradient-to-t from-ink via-ink/30 to-transparent" />
            <div className="absolute inset-x-6 bottom-6">
              <h3 className="display-lg text-4xl">{tl(b.title, lang)}</h3>
              <p className="mt-2 text-white/75">{tl(b.subtitle, lang)}</p>
            </div>
          </Link>
        </Reveal>
      ))}
    </section>
  );
}

function HoursAndVisit() {
  const { t } = useTranslation();
  const lang = useLang();
  const { data } = useSettings();
  if (!data) return null;
  const court = data.courts[0];
  const days = t('common.days', { returnObjects: true }) as string[];
  const todayDow = DateTime.now().setZone(CLUB_TZ).weekday;
  const c = data.contact;
  return (
    <section className="border-t border-line bg-surface">
      <div className="container-x grid gap-16 py-24 sm:py-28 lg:grid-cols-12">
        <Reveal className="lg:col-span-6">
          <p className="eyebrow mb-5 flex items-center gap-2 text-teal">
            <Clock className="size-3.5" aria-hidden /> {t('home.hoursEyebrow')}
          </p>
          <h2 className="h-title mb-10 text-navy">{t('common.hours')}</h2>
          {court && (
            <dl className="divide-y divide-line border-y border-line">
              {court.hours.map((h) => (
                <div key={h.dayOfWeek} className={cn('flex items-center justify-between py-3.5', h.dayOfWeek === todayDow && 'font-bold text-navy')}>
                  <dt className="flex items-center gap-3">
                    {h.dayOfWeek === todayDow && <span className="size-1.5 rounded-full bg-sky" aria-hidden />}
                    {days[h.dayOfWeek - 1]}
                  </dt>
                  <dd className="tabular-nums">
                    {h.isClosed ? (
                      t('common.closed')
                    ) : (
                      <span className="ltr-nums">
                        {minuteLabel(h.openMinute, lang)} – {minuteLabel(h.closeMinute, lang)}
                      </span>
                    )}
                  </dd>
                </div>
              ))}
            </dl>
          )}
        </Reveal>
        <Reveal delay={0.1} className="flex flex-col justify-between gap-10 lg:col-span-5 lg:col-start-8">
          <div>
            <p className="eyebrow mb-5 text-teal">{t('home.visitEyebrow')}</p>
            <p className="font-display text-4xl font-bold italic uppercase leading-none text-navy sm:text-5xl">{tl(c.address, lang)}</p>
          </div>
          <div className="flex flex-col gap-4">
            <a href={telHref(c.phone)} className="group flex items-center justify-between border-b border-line pb-4 text-lg font-semibold">
              <span className="inline-flex items-center gap-3">
                <Phone className="size-5 text-teal" aria-hidden />
                <span className="ltr-nums">{c.phone}</span>
              </span>
              <ArrowUpRight className="flip-rtl size-5 text-muted transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5" aria-hidden />
            </a>
            {c.instagram && (
              <a href={c.instagram} target="_blank" rel="noopener noreferrer" className="group flex items-center justify-between border-b border-line pb-4 text-lg font-semibold">
                <span className="inline-flex items-center gap-3">
                  <Instagram className="size-5 text-teal" aria-hidden />
                  <span className="ltr-nums">@sky.padel</span>
                </span>
                <ArrowUpRight className="flip-rtl size-5 text-muted transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5" aria-hidden />
              </a>
            )}
          </div>
        </Reveal>
      </div>
    </section>
  );
}

function FinalCta() {
  const { t } = useTranslation();
  const lang = useLang();
  const { data } = useSettings();
  return (
    <section className="grain relative overflow-hidden bg-ink py-28 text-white sm:py-40">
      <CourtArt className="absolute -end-[20%] -bottom-[20%] w-[100%] text-sky/25 lg:w-[70%]" />
      <div className="container-x relative">
        <Reveal>
          <h2 className="display-xl max-w-[12ch] text-[clamp(3rem,9vw,8rem)]">{data ? tl(data.site.ctaTitle, lang) : ''}</h2>
        </Reveal>
        <Reveal delay={0.15} className="mt-10 flex flex-wrap items-center gap-6">
          <ButtonLink to="/book" variant="accent" size="lg" arrow>
            {t('home.bookCta')}
          </ButtonLink>
          <p className="max-w-sm text-white/65">{data ? tl(data.site.ctaBody, lang) : ''}</p>
        </Reveal>
      </div>
    </section>
  );
}

export default function HomePage() {
  const { t } = useTranslation();
  const lang = useLang();
  const { data } = useSettings();
  useDocumentMeta({
    title: t('meta.homeTitle'),
    description: t('meta.homeDesc'),
    image: '/brand/logo.png',
    jsonLd: data
      ? {
          '@context': 'https://schema.org',
          '@type': 'SportsActivityLocation',
          name: 'SKY PADEL',
          sport: 'Padel',
          url: location.origin,
          telephone: data.contact.phone,
          image: `${location.origin}/brand/logo.png`,
          sameAs: [data.contact.instagram].filter(Boolean),
          address: { '@type': 'PostalAddress', addressLocality: 'Sohar', addressCountry: 'OM' },
          openingHoursSpecification: (data.courts[0]?.hours ?? [])
            .filter((h) => !h.isClosed)
            .map((h) => ({
              '@type': 'OpeningHoursSpecification',
              dayOfWeek: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'][h.dayOfWeek - 1],
              opens: minuteLabel(h.openMinute, 'en-GB'),
              closes: minuteLabel(h.closeMinute, 'en-GB'),
            })),
        }
      : null,
  });
  const words = t('home.marquee', { returnObjects: true }) as string[];
  return (
    <>
      <Hero />
      <div className="bg-sky py-5 font-display text-4xl font-extrabold italic uppercase text-ink sm:text-6xl" lang={lang}>
        <Marquee items={words} />
      </div>
      <Intro />
      <Experience />
      <Steps />
      <Featured />
      <Banners />
      <HoursAndVisit />
      <FinalCta />
    </>
  );
}
