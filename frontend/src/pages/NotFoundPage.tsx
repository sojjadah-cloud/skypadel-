import { useTranslation } from 'react-i18next';
import { ButtonLink } from '@/components/ui/Button';
import { useDocumentMeta } from '@/hooks/ui';

export default function NotFoundPage() {
  const { t } = useTranslation();
  useDocumentMeta({ title: `404 — ${t('common.notFoundTitle')}` });
  return (
    <div className="container-x flex min-h-[70vh] flex-col items-start justify-center gap-6 py-24">
      <span className="font-display text-[clamp(6rem,24vw,16rem)] font-extrabold italic leading-none text-mist">404</span>
      <h1 className="display-lg text-5xl text-navy">{t('common.notFoundTitle')}</h1>
      <p className="max-w-md text-muted">{t('common.notFoundBody')}</p>
      <div className="flex gap-3">
        <ButtonLink to="/" arrow>{t('common.goHome')}</ButtonLink>
        <ButtonLink to="/book" variant="outline" className="text-navy">{t('nav.book')}</ButtonLink>
      </div>
    </div>
  );
}
