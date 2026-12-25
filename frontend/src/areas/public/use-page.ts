import { useEffect } from 'react';
import { useSite } from '../../content/live-site.ts';
import { useLocale } from '../../i18n/index.tsx';

/** Page title, language and description. */
export function usePage(title?: string, description?: string) {
  const { lang, t } = useLocale(), { name, named } = useSite();
  useEffect(() => {
    document.documentElement.lang = `${lang}-CA`;
    document.title = title ? `${title} | ${name}` : named(t.meta.title);
    document.querySelector('meta[name=description]')?.setAttribute('content', description ?? named(t.meta.description));
  }, [lang, t, title, description, name, named]);
}
