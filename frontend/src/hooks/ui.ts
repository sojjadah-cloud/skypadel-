import { useEffect, useState, useSyncExternalStore } from 'react';
import { useTranslation } from 'react-i18next';
import type { Lang } from '@/services/i18n';

export function useLang(): Lang {
  const { i18n } = useTranslation();
  return (i18n.language === 'ar' ? 'ar' : 'en') as Lang;
}

/** Set <title>, meta description, canonical, hreflang and optional JSON-LD for the current page. */
export function useDocumentMeta(opts: { title: string; description?: string; jsonLd?: object | null; image?: string }) {
  const lang = useLang();
  const json = opts.jsonLd ? JSON.stringify(opts.jsonLd) : '';
  useEffect(() => {
    document.title = opts.title;
    const setMeta = (sel: string, attr: string, key: string, value?: string) => {
      if (!value) return;
      let el = document.head.querySelector<HTMLMetaElement>(sel);
      if (!el) {
        el = document.createElement('meta');
        el.setAttribute(attr, key);
        document.head.appendChild(el);
      }
      el.content = value;
    };
    setMeta('meta[name="description"]', 'name', 'description', opts.description);
    setMeta('meta[property="og:title"]', 'property', 'og:title', opts.title);
    setMeta('meta[property="og:description"]', 'property', 'og:description', opts.description);
    setMeta('meta[property="og:locale"]', 'property', 'og:locale', lang === 'ar' ? 'ar_OM' : 'en_GB');
    if (opts.image) setMeta('meta[property="og:image"]', 'property', 'og:image', new URL(opts.image, location.origin).href);

    const url = new URL(location.href);
    url.searchParams.delete('t');
    url.searchParams.delete('lang');
    const link = (rel: string, hreflang: string | null, href: string) => {
      const sel = hreflang ? `link[rel="${rel}"][hreflang="${hreflang}"]` : `link[rel="${rel}"]:not([hreflang])`;
      let el = document.head.querySelector<HTMLLinkElement>(sel);
      if (!el) {
        el = document.createElement('link');
        el.rel = rel;
        if (hreflang) el.hreflang = hreflang;
        document.head.appendChild(el);
      }
      el.href = href;
    };
    link('canonical', null, url.href);
    for (const l of ['en', 'ar']) {
      const u = new URL(url);
      u.searchParams.set('lang', l);
      link('alternate', l, u.href);
    }

    let script = document.getElementById('page-jsonld') as HTMLScriptElement | null;
    if (json) {
      if (!script) {
        script = document.createElement('script');
        script.type = 'application/ld+json';
        script.id = 'page-jsonld';
        document.head.appendChild(script);
      }
      script.textContent = json;
    } else script?.remove();
  }, [opts.title, opts.description, opts.image, json, lang]);
}

const mq = typeof window !== 'undefined' ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
export function useReducedMotionPref() {
  return useSyncExternalStore(
    (cb) => {
      mq?.addEventListener('change', cb);
      return () => mq?.removeEventListener('change', cb);
    },
    () => !!mq?.matches,
  );
}

export function useCountdown(targetIso: string | null) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!targetIso) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [targetIso]);
  if (!targetIso) return null;
  const ms = Math.max(0, new Date(targetIso).getTime() - now);
  return { ms, label: `${Math.floor(ms / 60000)}:${String(Math.floor((ms % 60000) / 1000)).padStart(2, '0')}` };
}

export function useScrolled(threshold = 24) {
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const on = () => setScrolled(window.scrollY > threshold);
    on();
    window.addEventListener('scroll', on, { passive: true });
    return () => window.removeEventListener('scroll', on);
  }, [threshold]);
  return scrolled;
}

/** Lock body scroll while a drawer or modal is open. */
export function useLockBody(locked: boolean) {
  useEffect(() => {
    if (!locked) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, [locked]);
}
