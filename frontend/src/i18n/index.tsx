import { createContext, use, type ReactNode } from 'react';
import { en } from '../content/en.ts';
import { fr } from '../content/fr.ts';
import type { Dictionary } from '../content/types.ts';
import { href, type Lang, type PageKey } from './paths.ts';

interface Locale {
  lang: Lang;
  t: Dictionary;
  to: (page: PageKey, slug?: string) => string;
  month: (iso: string) => string;
}

function locale(lang: Lang): Locale {
  const month = new Intl.DateTimeFormat(`${lang}-CA`, { month: 'long', year: 'numeric', timeZone: 'UTC' });
  return { lang, t: lang === 'fr' ? fr : en, to: (page, slug) => href(lang, page, slug), month: (iso) => month.format(new Date(`${iso.slice(0, 7)}-01T00:00:00Z`)) };
}
const LOCALES: Record<Lang, Locale> = { en: locale('en'), fr: locale('fr') };
const Context = createContext(LOCALES.en);

export const LocaleProvider = ({ lang, children }: { lang: Lang; children: ReactNode }) => <Context value={LOCALES[lang]}>{children}</Context>;
export const useLocale = () => use(Context);
