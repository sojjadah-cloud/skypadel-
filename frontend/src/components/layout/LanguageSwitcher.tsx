import { useTranslation } from 'react-i18next';
import { setLanguage } from '@/services/i18n';
import { useLang } from '@/hooks/ui';
import { useSettings } from '@/hooks/data';
import { cn } from '@/utils/format';

/** Two-state switch; shows the *other* language in its own script so it is always readable. */
export function LanguageSwitcher({ tone = 'dark', className }: { tone?: 'dark' | 'light'; className?: string }) {
  const lang = useLang();
  const { t } = useTranslation();
  const { data } = useSettings();
  const enabled = data?.general.enabledLanguages ?? ['en', 'ar'];
  if (enabled.length < 2) return null;
  const next = lang === 'ar' ? 'en' : 'ar';
  return (
    <button
      type="button"
      onClick={() => setLanguage(next)}
      lang={next}
      aria-label={`${t('nav.language')}: ${next === 'ar' ? 'العربية' : 'English'}`}
      className={cn(
        'focus-ring inline-flex h-11 items-center rounded-md border px-3.5 text-[13px] font-bold transition-colors',
        tone === 'light' ? 'border-white/25 text-white hover:bg-white/10' : 'border-line text-navy hover:bg-mist',
        className,
      )}
    >
      {next === 'ar' ? 'العربية' : 'English'}
    </button>
  );
}
