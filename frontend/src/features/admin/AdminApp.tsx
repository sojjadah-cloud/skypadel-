import { lazy, Suspense, useEffect, useState } from 'react';
import { Navigate, NavLink, Route, Routes, useLocation } from 'react-router';
import { useTranslation } from 'react-i18next';
import { AnimatePresence, motion } from 'motion/react';
import {
  BarChart3,
  CalendarDays,
  ExternalLink,
  FileText,
  LayoutGrid,
  LogOut,
  Menu,
  Package,
  Percent,
  ScrollText,
  Settings,
  ShieldCheck,
  ShoppingCart,
  Users,
  X,
  type LucideIcon,
} from 'lucide-react';
import { useAuthActions, useMe } from '@/hooks/data';
import { useLang, useLockBody } from '@/hooks/ui';
import { useEscape, useFocusTrap } from '@/components/ui/Overlay';
import { Loader, EmptyState } from '@/components/ui/Feedback';
import { LanguageSwitcher } from '@/components/layout/LanguageSwitcher';
import { cn } from '@/utils/format';

const Dashboard = lazy(() => import('./DashboardPage'));
const Bookings = lazy(() => import('./BookingsAdmin'));
const Courts = lazy(() => import('./CourtsAdmin'));
const Products = lazy(() => import('./ProductsAdmin'));
const Orders = lazy(() => import('./OrdersAdmin'));
const Promotions = lazy(() => import('./PromotionsAdmin'));
const Content = lazy(() => import('./ContentAdmin'));
const SettingsPage = lazy(() => import('./SettingsAdmin'));
const People = lazy(() => import('./PeopleAdmin'));

type Item = { to: string; key: string; icon: LucideIcon; adminOnly?: boolean };
const NAV: Item[] = [
  { to: '/admin', key: 'dashboard', icon: BarChart3 },
  { to: '/admin/bookings', key: 'bookings', icon: CalendarDays },
  { to: '/admin/courts', key: 'courts', icon: LayoutGrid },
  { to: '/admin/orders', key: 'orders', icon: ShoppingCart },
  { to: '/admin/products', key: 'products', icon: Package },
  { to: '/admin/promotions', key: 'promotions', icon: Percent, adminOnly: true },
  { to: '/admin/customers', key: 'customers', icon: Users },
  { to: '/admin/content', key: 'content', icon: FileText, adminOnly: true },
  { to: '/admin/settings', key: 'settings', icon: Settings },
  { to: '/admin/users', key: 'users', icon: ShieldCheck, adminOnly: true },
  { to: '/admin/audit', key: 'audit', icon: ScrollText, adminOnly: true },
];

function Sidebar({ isAdmin, onNavigate }: { isAdmin: boolean; onNavigate?: () => void }) {
  const { t } = useTranslation();
  return (
    <nav className="flex flex-col gap-0.5 p-3" aria-label={t('a11y.adminNav')}>
      {NAV.filter((n) => isAdmin || !n.adminOnly).map((n) => (
        <NavLink
          key={n.to}
          to={n.to}
          end={n.to === '/admin'}
          onClick={onNavigate}
          className={({ isActive }) =>
            cn('focus-ring flex items-center gap-3 rounded-md px-3 py-2.5 text-[14px] font-medium transition-colors', isActive ? 'bg-white/10 text-white' : 'text-white/60 hover:bg-white/5 hover:text-white')
          }
        >
          <n.icon className="size-[18px]" aria-hidden />
          {t(`admin.nav.${n.key}`)}
        </NavLink>
      ))}
    </nav>
  );
}

export default function AdminApp() {
  const { t } = useTranslation();
  const { data: me, isLoading } = useMe();
  const { logout } = useAuthActions();
  const loc = useLocation();
  const [open, setOpen] = useState(false);
  const rtl = useLang() === 'ar';
  useEscape(open, () => setOpen(false));
  const drawerRef = useFocusTrap(open);
  useLockBody(open);
  useEffect(() => {
    document.title = `${t('admin.title')} — SKY PADEL`;
    let robots = document.head.querySelector<HTMLMetaElement>('meta[name="robots"]');
    if (!robots) {
      robots = document.createElement('meta');
      robots.name = 'robots';
      document.head.appendChild(robots);
    }
    robots.content = 'noindex,nofollow';
    return () => robots?.remove();
  }, [t]);

  if (isLoading) return <Loader className="min-h-screen" />;
  if (!me) return <Navigate to={`/login?next=${encodeURIComponent(loc.pathname)}`} replace />;
  if (me.role === 'CUSTOMER')
    return (
      <div className="grid min-h-screen place-items-center bg-paper">
        <EmptyState title="403" body={t('admin.denied')} action={<a href="/" className="font-semibold text-teal underline">{t('common.goHome')}</a>} />
      </div>
    );
  const isAdmin = me.role === 'ADMIN';

  return (
    <div className="min-h-screen bg-paper lg:grid lg:grid-cols-[248px_1fr]">
      <aside className="sticky top-0 hidden h-screen flex-col bg-ink lg:flex">
        <div className="flex items-center gap-3 border-b border-white/10 px-5 py-4">
          <img src="/brand/logo.png" alt="" className="size-9 rounded-full" />
          <div className="leading-tight">
            <div className="text-sm font-bold text-white">SKY PADEL</div>
            <div className="text-[11px] text-white/50">{t('admin.title')}</div>
          </div>
        </div>
        <div className="flex-1 overflow-y-auto">
          <Sidebar isAdmin={isAdmin} />
        </div>
        <div className="border-t border-white/10 p-3 text-[13px] text-white/60">
          <div className="px-3 pb-2">
            <div className="font-semibold text-white">{me.name}</div>
            <div className="text-[11px]">{t(`admin.users.roles.${me.role}`)}</div>
          </div>
          <button onClick={() => logout.mutate(undefined, { onSuccess: () => (window.location.href = '/') })} className="flex w-full items-center gap-3 rounded-md px-3 py-2 hover:bg-white/5 hover:text-white">
            <LogOut className="size-4" /> {t('nav.signOut')}
          </button>
        </div>
      </aside>

      <AnimatePresence>
        {open && (
          <motion.div className="fixed inset-0 z-50 lg:hidden" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
            <div className="absolute inset-0 bg-ink/60" onClick={() => setOpen(false)} />
            <motion.aside
              ref={drawerRef}
              role="dialog"
              aria-modal="true"
              aria-label={t('nav.menu')}
              // Slide in from the start edge: the left in English, the right in Arabic.
              initial={{ x: rtl ? '100%' : '-100%' }}
              animate={{ x: 0 }}
              exit={{ x: rtl ? '100%' : '-100%' }}
              transition={{ type: 'spring', damping: 30, stiffness: 300 }}
              className="absolute inset-y-0 start-0 w-72 overflow-y-auto bg-ink"
            >
              <div className="flex items-center justify-between px-5 py-4">
                <span className="font-bold text-white">SKY PADEL</span>
                <button onClick={() => setOpen(false)} className="focus-ring grid size-11 place-items-center rounded-md text-white/70 hover:bg-white/5 hover:text-white" aria-label={t('nav.close')}>
                  <X className="size-5" />
                </button>
              </div>
              <Sidebar isAdmin={isAdmin} onNavigate={() => setOpen(false)} />
            </motion.aside>
          </motion.div>
        )}
      </AnimatePresence>

      <div className="min-w-0">
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-3 border-b border-line bg-surface/95 px-4 backdrop-blur sm:px-6">
          <button className="focus-ring grid size-11 place-items-center rounded-md hover:bg-mist lg:hidden" onClick={() => setOpen(true)} aria-label={t('nav.menu')}>
            <Menu className="size-5" />
          </button>
          <div className="text-sm text-muted">{t('admin.title')}</div>
          <div className="flex items-center gap-2">
            <LanguageSwitcher />
            <a href="/" target="_blank" className="focus-ring inline-flex h-9 items-center gap-1.5 rounded-md border border-line px-3 text-[13px] font-semibold text-navy hover:bg-mist">
              <ExternalLink className="size-3.5" /> <span className="hidden sm:inline">{t('admin.viewSite')}</span>
            </a>
          </div>
        </header>
        <main className="mx-auto max-w-[1400px] p-4 sm:p-6 lg:p-8">
          <Suspense fallback={<Loader />}>
            <Routes>
              <Route index element={<Dashboard />} />
              <Route path="bookings" element={<Bookings />} />
              <Route path="courts" element={<Courts isAdmin={isAdmin} />} />
              <Route path="orders" element={<Orders />} />
              <Route path="products" element={<Products isAdmin={isAdmin} />} />
              <Route path="promotions" element={isAdmin ? <Promotions /> : <Navigate to="/admin" />} />
              <Route path="customers" element={<People view="customers" />} />
              <Route path="content" element={isAdmin ? <Content /> : <Navigate to="/admin" />} />
              <Route path="settings" element={<SettingsPage isAdmin={isAdmin} />} />
              <Route path="users" element={isAdmin ? <People view="users" /> : <Navigate to="/admin" />} />
              <Route path="audit" element={isAdmin ? <People view="audit" /> : <Navigate to="/admin" />} />
              <Route path="*" element={<Navigate to="/admin" />} />
            </Routes>
          </Suspense>
        </main>
      </div>
    </div>
  );
}
