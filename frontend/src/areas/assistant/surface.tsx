import { createContext, use, useMemo } from 'react';
import { ApiError, type Schemas } from '../../api/client.ts';
import { en } from '../../content/assistant/en.ts';
import { fr } from '../../content/assistant/fr.ts';
import { useLocale } from '../../i18n/index.tsx';
import { pattern, type PageKey } from '../../i18n/paths.ts';
import { errorText, useAccountText } from '../account/text.ts';
import { formats } from '../portal/formats.ts';

export type Action = Schemas['Action'];
export type Agent = Action['agent'];

/** What differs between the workspace and the client portal: the words for a status, who may decide, and where a record lives. */
export interface Surface { side: 'office' | 'portal'; admin: boolean; codes: Record<string, Record<string, string>> }
export const SurfaceContext = createContext<Surface>({ side: 'office', admin: false, codes: {} });

const PAGES: Record<Surface['side'], Record<string, [PageKey, string?]>> = {
  office: { PRJ: ['officeProject'], REQ: ['officeRequest'], QUO: ['officeQuotation'], REM: ['officeRemark'], RES: ['officeAppointments', '?view=list&q='] },
  portal: { PRJ: ['myProject'], REQ: ['request'], REM: ['remark'], RES: ['appointments', ''] },
};

export function useAssistant() {
  const { lang, to } = useLocale(), f = useMemo(() => formats(lang), [lang]), surface = use(SurfaceContext), texts = useAccountText(), t = lang === 'fr' ? fr : en;
  return {
    t, f, lang, to, ...surface,
    /** Headings: one for each question, and one below it for its parts. In the workspace they stand under the column's own title. */
    Question: surface.side === 'portal' ? 'h2' as const : 'h3' as const, Part: surface.side === 'portal' ? 'h3' as const : 'h4' as const,
    /** The page of a reference such as PRJ-2026-0001, if this person has one for it. */
    pageOf: (reference: string) => {
      const [page, query] = PAGES[surface.side][reference.slice(0, 3)] ?? [];
      return page && (query === undefined ? to(page, reference) : to(page) + (query && query + reference));
    },
    /** The server names a page as key, record and filters: officeTasks?late=true. */
    pageFor: (link: string | null | undefined) => {
      const [, page, slug = '', query = ''] = link?.match(/^(\w+)(?:\/([\w-]+))?(\?.*)?$/) ?? [];
      return page && pattern(lang, page as PageKey) !== undefined ? to(page as PageKey, slug) + query : undefined;
    },
    problem: (code: string) => t.problems[code] ?? t.refusals[code] ?? errorText(texts, new ApiError(0, code)),
    explain: (error: unknown) => (error instanceof ApiError && (t.problems[error.code] ?? t.refusals[error.code])) || errorText(texts, error),
  };
}
