import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import en from '@/locales/en';
import ar from '@/locales/ar';

export type Lang = 'en' | 'ar';
const STORAGE_KEY = 'sp_lang';

function initialLang(): Lang {
  const fromUrl = new URLSearchParams(window.location.search).get('lang');
  if (fromUrl === 'ar' || fromUrl === 'en') {
    localStorage.setItem(STORAGE_KEY, fromUrl); // arriving via a language link keeps that language while browsing
    return fromUrl;
  }
  const stored = localStorage.getItem(STORAGE_KEY);
  if (stored === 'ar' || stored === 'en') return stored;
  return 'en'; // site default; the admin-configured default is applied once settings load
}

export function applyDocumentLang(lang: Lang) {
  const html = document.documentElement;
  html.lang = lang;
  html.dir = lang === 'ar' ? 'rtl' : 'ltr';
}

export function setLanguage(lang: Lang) {
  localStorage.setItem(STORAGE_KEY, lang);
  applyDocumentLang(lang);
  void i18n.changeLanguage(lang);
}

/** Use the administrator's default language only if the visitor never chose one. */
export function applyDefaultLanguage(lang: Lang) {
  if (!localStorage.getItem(STORAGE_KEY) && !new URLSearchParams(window.location.search).get('lang') && i18n.language !== lang) {
    applyDocumentLang(lang);
    void i18n.changeLanguage(lang);
  }
}

const lang = initialLang();
applyDocumentLang(lang);

void i18n.use(initReactI18next).init({
  resources: { en: { translation: en }, ar: { translation: ar } },
  lng: lang,
  fallbackLng: 'en',
  interpolation: { escapeValue: false },
  returnObjects: true,
});

export default i18n;
