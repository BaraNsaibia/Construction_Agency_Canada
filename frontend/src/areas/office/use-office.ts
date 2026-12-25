import { en } from '../../content/office/en.ts';
import { fr } from '../../content/office/fr.ts';
import type { OfficeText } from '../../content/office/types.ts';
import { COMPANY } from '../../content/site.ts';
import { useLocale } from '../../i18n/index.tsx';
import type { Lang } from '../../i18n/paths.ts';

const TEXTS: Record<Lang, OfficeText> = { en, fr };

/** Texts of the inbox, and its times, which are those of the office wherever it is read. */
export function useOffice() {
  const { lang, to, t: site } = useLocale();
  const say = (options: Intl.DateTimeFormatOptions, at: Date) => new Intl.DateTimeFormat(`${lang}-CA`, { timeZone: COMPANY.timeZone, ...options }).format(at);
  return {
    t: TEXTS[lang], site, lang, to,
    full: (iso: string) => say({ dateStyle: 'long', timeStyle: 'short' }, new Date(iso)),
    /** The time for today, the day for this year. */
    short: (iso: string) => {
      const at = new Date(iso), today = new Date(), day = { dateStyle: 'short' } as const;
      if (say(day, at) === say(day, today)) return say({ timeStyle: 'short' }, at);
      return say({ day: 'numeric', month: 'short', ...(say({ year: 'numeric' }, at) === say({ year: 'numeric' }, today) ? {} : { year: 'numeric' }) }, at);
    },
  };
}
