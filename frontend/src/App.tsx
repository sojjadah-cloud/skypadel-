import { lazy, Suspense, useEffect } from 'react';
import { Route, Routes, useLocation } from 'react-router';
import { SiteLayout } from '@/components/layout/SiteChrome';
import { Loader } from '@/components/ui/Feedback';
import { ErrorBoundary } from '@/components/ui/ErrorBoundary';
import { useSettings } from '@/hooks/data';
import { applyDefaultLanguage } from '@/services/i18n';
import HomePage from '@/pages/HomePage';

// Route-level code splitting: only the home page ships in the first bundle.
const BookPage = lazy(() => import('@/features/booking/BookPage'));
const BookingDetailPage = lazy(() => import('@/features/booking/BookingDetailPage'));
const StorePage = lazy(() => import('@/features/store/StorePage'));
const ProductPage = lazy(() => import('@/features/store/ProductPage'));
const CheckoutPage = lazy(() => import('@/features/cart/CheckoutPage'));
const OrderPage = lazy(() => import('@/features/cart/OrderPage'));
const AuthPages = lazy(() => import('@/features/auth/AuthPages'));
const AccountPage = lazy(() => import('@/features/auth/AccountPage'));
const InfoPages = lazy(() => import('@/pages/InfoPages'));
const NotFoundPage = lazy(() => import('@/pages/NotFoundPage'));
const AdminApp = lazy(() => import('@/features/admin/AdminApp'));

export function App() {
  const { data } = useSettings();
  const loc = useLocation();
  useEffect(() => {
    if (data) applyDefaultLanguage(data.general.defaultLanguage);
  }, [data]);

  if (loc.pathname.startsWith('/admin')) {
    return (
      <ErrorBoundary resetKey={loc.pathname} className="min-h-screen justify-center">
        <Suspense fallback={<Loader className="min-h-screen" />}>
          <Routes>
            <Route path="/admin/*" element={<AdminApp />} />
          </Routes>
        </Suspense>
      </ErrorBoundary>
    );
  }

  return (
    <SiteLayout>
      <ErrorBoundary resetKey={loc.pathname}>
      <Suspense fallback={<Loader className="min-h-[60vh]" />}>
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/book" element={<BookPage />} />
          <Route path="/booking/:reference" element={<BookingDetailPage />} />
          <Route path="/store" element={<StorePage />} />
          <Route path="/store/category/:category" element={<StorePage />} />
          <Route path="/store/product/:slug" element={<ProductPage />} />
          <Route path="/checkout" element={<CheckoutPage />} />
          <Route path="/orders/:orderNumber" element={<OrderPage />} />
          <Route path="/login" element={<AuthPages key="login" mode="login" />} />
          <Route path="/register" element={<AuthPages key="register" mode="register" />} />
          <Route path="/forgot-password" element={<AuthPages key="forgot" mode="forgot" />} />
          <Route path="/reset-password" element={<AuthPages key="reset" mode="reset" />} />
          <Route path="/account" element={<AccountPage />} />
          <Route path="/about" element={<InfoPages page="about" />} />
          <Route path="/contact" element={<InfoPages page="contact" />} />
          <Route path="/terms" element={<InfoPages page="terms" />} />
          <Route path="/privacy" element={<InfoPages page="privacy" />} />
          <Route path="*" element={<NotFoundPage />} />
        </Routes>
      </Suspense>
      </ErrorBoundary>
    </SiteLayout>
  );
}
