import { useQuery, useQueryClient, type UseQueryResult } from '@tanstack/react-query';
import { createContext, use, useMemo } from 'react';
import { api, type Schemas } from '../../api/client.ts';
import { en, type OfficeText } from '../../content/workspace/en.ts';
import { fr } from '../../content/workspace/fr.ts';
import { useLocale } from '../../i18n/index.tsx';
import { addErrors, errorText, useAccountText } from '../account/text.ts';
import { formats } from '../portal/formats.ts';

addErrors('en', en.errors, en.fields);
addErrors('fr', fr.errors, fr.fields);

export const Person = createContext<Schemas['Me'] | null>(null);
export const Say = createContext<(text: string, bad?: boolean) => void>(() => undefined);

export function useOffice() {
  const { lang, to, t: site } = useLocale(), f = useMemo(() => formats(lang), [lang]), me = use(Person)!;
  const t: OfficeText = lang === 'fr' ? fr : en;
  return {
    t, f, lang, to, site, me, admin: me.role === 'ADMIN', manager: me.role !== 'EMPLOYEE',
    /** A name that the database keeps in both languages. */
    own: (x: { name_en: string; name_fr: string }) => (lang === 'fr' ? x.name_fr : x.name_en),
  };
}

/** Reads one address of the API. Live updates refresh it. */
export function useGet<T>(path: string | null): UseQueryResult<T> {
  return useQuery({ queryKey: [path], queryFn: () => api<T>('GET', path!), enabled: path !== null });
}
export interface PageOf<T> { items: T[]; page: number; page_size: number; total: number }
export const useTotal = (path: string | null) => useGet<PageOf<unknown>>(path && `${path}${path.includes('?') ? '&' : '?'}page_size=1`).data?.total;

/** Runs one step on the server, refreshes the screen, and says what happened. Returns whether it worked. */
export function useAct() {
  const say = use(Say), queries = useQueryClient(), texts = useAccountText(), { t } = useOffice();
  return async (step: () => Promise<unknown>, done: string = t.common.saved) => {
    try { await step(); } catch (error) { say(errorText(texts, error), true); await queries.invalidateQueries(); return false; }
    say(done);
    await queries.invalidateQueries();
    return true;
  };
}
