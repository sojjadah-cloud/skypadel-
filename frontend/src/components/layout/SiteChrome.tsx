import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { Link, NavLink, useLocation } from 'react-router';
import { AnimatePresence, motion } from 'motion/react';
import { useTranslation } from 'react-i18next';
import { Instagram, Menu, Phone, ShoppingBag, User as UserIcon, X } from 'lucide-react';
import { Logo } from '@/components/ui/Brand';
import { ButtonLink } from '@/components/ui/Button';
import { RouteTransition, ScrollProgress } from '@/components/ui/Motion';
import { useEscape, useFocusTrap } from '@/components/ui/Overlay';
import { LanguageSwitcher } from './LanguageSwitcher';
import { CartDrawer } from '@/features/cart/CartDrawer';
import { useCart, useMe, useSettings } from '@/hooks/data';
import { useLang, useLockBody, useScrolled } from '@/hooks/ui';
import { cn, minuteLabel, telHref, tl } from '@/utils/format';

const UiCtx = createContext<{ openCart: () => void }>({ openCart: () => {} });
export const useSiteUi = () => useContext(UiCtx);

const NAV = [
  { to: '/book', key: 'nav.book' },
  { to: '/store', key: 'nav.store' },
  { to: '/about', key: 'nav.about' },
  { to: '/contact', key: 'nav.contact' },
] as const;

/** Header that sits transparent over dark heroes and turns solid on scroll. */
function Header({ onCart, overDark }: { onCart: () => void; overDark: boolean }) {
  const { t } = useTranslation();
  const scrolled = useScrolled();
  const { data: cart } = useCart();
  const { data: me } = useMe();
  const [open, setOpen] = useState(false);
  const loc = useLocation();
  useEffect(() => setOpen(false), [loc.pathname]);
  useLockBody(open);
  useEscape(open, () => setOpen(false));
  const menuRef = useFocusTrap(open);
  const light = overDark && !scrolled && !open;
  const count = cart?.count ?? 0;

  return (
    <header
      className={cn(
        'fixed inset-x-0 top-0 z-50 transition-[background-color,box-shadow,color] duration-500',
        light ? 'bg-transparent text-white' : 'bg-paper/92 text-ink shadow-[0_1px_0_var(--color-line)] backdrop-blur-md',
      )}
    >
      <div className="container-x flex h-[var(--header-h)] items-center justify-between gap-6">
        <Logo tone={light ? 'light' : 'dark'} />
        <nav aria-label={t('a11y.primaryNav')} className="hidden items-center gap-8 lg:flex">
          {NAV.map((n) => (
            <NavLink key={n.to} to={n.to} className={({ isActive }) => cn('link-underline focus-ring rounded-sm py-1 text-[15px] font-semibold', isActive && 'bg-[length:100%_1px]')}>
              {t(n.key)}
            </NavLink>
          ))}
        </nav>
        <div className="flex items-center gap-1.5 sm:gap-2">
          <LanguageSwitcher tone={light ? 'light' : 'dark'} className="max-sm:hidden" />
          <Link
            to={me ? (me.role === 'CUSTOMER' ? '/account' : '/admin') : '/login'}
            className={cn('focus-ring grid size-11 place-items-center rounded-md transition-colors max-sm:hidden', light ? 'hover:bg-white/10' : 'hover:bg-mist')}
            aria-label={me ? t('nav.account') : t('nav.signIn')}
          >
            <UserIcon className="size-5" />
          </Link>
          <button
            type="button"
            onClick={onCart}
            className={cn('focus-ring relative grid size-11 place-items-center rounded-md transition-colors', light ? 'hover:bg-white/10' : 'hover:bg-mist')}
            aria-label={`${t('nav.cart')} (${count})`}
          >
            <ShoppingBag className="size-5" />
            <AnimatePresence>
              {count > 0 && (
                <motion.span
                  key={count}
                  initial={{ scale: 0.4, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  className="absolute -end-0.5 -top-0.5 grid min-w-5 place-items-center rounded-full bg-sky px-1 text-[11px] font-bold text-ink"
                >
                  {count}
                </motion.span>
              )}
            </AnimatePresence>
          </button>
          <ButtonLink to="/book" size="sm" variant={light ? 'accent' : 'primary'} className="ms-1 max-sm:h-10 max-sm:px-3">
            {t('nav.book')}
          </ButtonLink>
          <button
            type="button"
            className={cn('focus-ring grid size-11 place-items-center rounded-md lg:hidden', light ? 'hover:bg-white/10' : 'hover:bg-mist')}
            onClick={() => setOpen((o) => !o)}
            aria-expanded={open}
            aria-controls="mobile-menu"
            aria-label={open ? t('nav.close') : t('nav.menu')}
          >
            {open ? <X className="size-5" /> : <Menu className="size-5" />}
          </button>
        </div>
      </div>

      <AnimatePresence>
        {open && (
          <motion.div
            id="mobile-menu"
            ref={menuRef}
            role="dialog"
            aria-modal="true"
            aria-label={t('nav.menu')}
            className="fixed inset-x-0 bottom-0 top-[var(--header-h)] z-40 flex flex-col bg-ink px-5 pb-8 pt-6 text-white lg:hidden"
            initial={{ clipPath: 'inset(0 0 100% 0)' }}
            animate={{ clipPath: 'inset(0 0 0% 0)' }}
            exit={{ clipPath: 'inset(0 0 100% 0)' }}
            transition={{ duration: 0.55, ease: [0.76, 0, 0.24, 1] }}
          >
            <nav aria-label={t('nav.menu')} className="flex flex-col">
              {[{ to: '/', key: 'nav.home' }, ...NAV].map((n, i) => (
                <motion.div key={n.to} initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.15 + i * 0.06 }}>
                  <NavLink to={n.to} end className={({ isActive }) => cn('block border-b border-white/10 py-4 font-display text-4xl font-bold italic uppercase', isActive ? 'text-sky' : 'text-white')}>
                    {t(n.key)}
                  </NavLink>
                </motion.div>
              ))}
            </nav>
            <Link to={me ? (me.role === 'CUSTOMER' ? '/account' : '/admin') : '/login'} className="mt-6 inline-flex min-h-11 items-center gap-2 text-white/80 hover:text-white">
              <UserIcon className="size-5" aria-hidden />
              {me ? t('nav.account') : t('nav.signIn')}
            </Link>
            <div className="mt-auto flex items-center justify-between gap-3">
              <LanguageSwitcher tone="light" />
              <ButtonLink to="/book" variant="accent" arrow>
                {t('nav.book')}
              </ButtonLink>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </header>
  );
}

function Footer() {
  const { t } = useTranslation();
  const lang = useLang();
  const { data } = useSettings();
  const c = data?.contact;
  const hours = data?.courts[0]?.hours.filter((h) => !h.isClosed) ?? [];
  const same = hours.length === 7 && hours.every((h) => h.openMinute === hours[0].openMinute && h.closeMinute === hours[0].closeMinute);
  const year = new Date().getFullYear();

  return (
    <footer className="relative overflow-hidden bg-ink text-white">
      <div className="container-x grid gap-12 pb-10 pt-20 md:grid-cols-12">
        <div className="md:col-span-5">
          <Logo tone="light" />
          <p className="mt-5 max-w-sm text-sm leading-relaxed text-white/60">{t('footer.tagline')}</p>
          {c && (
            <div className="mt-8 flex flex-col gap-3 text-sm">
              <a href={telHref(c.phone)} className="link-underline inline-flex w-fit items-center gap-2.5 text-white/90">
                <Phone className="size-4 text-sky" aria-hidden />
                <span className="ltr-nums">{c.phone}</span>
              </a>
              {c.instagram && (
                <a href={c.instagram} target="_blank" rel="noopener noreferrer" className="link-underline inline-flex w-fit items-center gap-2.5 text-white/90">
                  <Instagram className="size-4 text-sky" aria-hidden />
                  <span className="ltr-nums">@sky.padel</span>
                </a>
              )}
              <span className="text-white/60">{tl(c.address, lang)}</span>
            </div>
          )}
        </div>
        <div className="grid grid-cols-2 gap-10 sm:grid-cols-3 md:col-span-7">
          <div>
            <h3 className="eyebrow mb-5 text-sky">{t('footer.explore')}</h3>
            <ul className="flex flex-col gap-3 text-sm text-white/80">
              <li><Link className="link-underline" to="/book">{t('nav.book')}</Link></li>
              <li><Link className="link-underline" to="/store">{t('nav.store')}</Link></li>
              <li><Link className="link-underline" to="/account">{t('nav.account')}</Link></li>
            </ul>
          </div>
          <div>
            <h3 className="eyebrow mb-5 text-sky">{t('footer.club')}</h3>
            <ul className="flex flex-col gap-3 text-sm text-white/80">
              <li><Link className="link-underline" to="/about">{t('nav.about')}</Link></li>
              <li><Link className="link-underline" to="/contact">{t('nav.contact')}</Link></li>
              {hours.length > 0 && (
                <li className="text-white/60">
                  {t('common.hours')}:{' '}
                  {same ? (
                    <span>
                      {t('common.daily')} <span className="ltr-nums">{minuteLabel(hours[0].openMinute, lang)} – {minuteLabel(hours[0].closeMinute, lang)}</span>
                    </span>
                  ) : (
                    <Link to="/contact" className="link-underline">{t('common.learnMore')}</Link>
                  )}
                </li>
              )}
            </ul>
          </div>
          <div>
            <h3 className="eyebrow mb-5 text-sky">{t('footer.legal')}</h3>
            <ul className="flex flex-col gap-3 text-sm text-white/80">
              <li><Link className="link-underline" to="/terms">{t('footer.terms')}</Link></li>
              <li><Link className="link-underline" to="/privacy">{t('footer.privacy')}</Link></li>
            </ul>
          </div>
        </div>
      </div>
      <div className="container-x">
        <div aria-hidden className="select-none font-display text-[22vw] font-extrabold italic uppercase leading-[0.78] tracking-tight text-white/[0.04] md:text-[17vw]" style={{ fontFamily: "'Barlow Condensed', sans-serif" }}>
          Sky Padel
        </div>
        <div className="flex flex-col justify-between gap-3 border-t border-white/10 py-6 text-[12px] text-white/60 sm:flex-row">
          <span>© {year} SKY PADEL. {t('footer.rights')}</span>
          <span>{t('footer.tagline')}</span>
        </div>
      </div>
    </footer>
  );
}

/** Public site shell. Pages that open on a dark hero set `overDark` so the header starts transparent. */
export function SiteLayout({ children }: { children: ReactNode }) {
  const { t } = useTranslation();
  const [cartOpen, setCartOpen] = useState(false);
  const loc = useLocation();
  const overDark = loc.pathname === '/' || loc.pathname === '/about';
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  }, [loc.pathname]);

  return (
    <UiCtx.Provider value={{ openCart: () => setCartOpen(true) }}>
      <a href="#main" className="sr-only z-[100] rounded-md bg-sky px-4 py-2 font-semibold text-ink focus:not-sr-only focus:fixed focus:start-4 focus:top-4">
        {t('nav.skip')}
      </a>
      <ScrollProgress />
      <Header onCart={() => setCartOpen(true)} overDark={overDark} />
      <main id="main" className={cn('min-h-[70vh]', !overDark && 'pt-[var(--header-h)]')}>
        <RouteTransition routeKey={loc.pathname}>{children}</RouteTransition>
      </main>
      <Footer />
      <CartDrawer open={cartOpen} onClose={() => setCartOpen(false)} />
    </UiCtx.Provider>
  );
}
