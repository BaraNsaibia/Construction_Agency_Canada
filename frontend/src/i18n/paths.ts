export type Lang = 'en' | 'fr';
export type PageKey = 'home' | 'project' | 'explore' | 'privacy' | 'legal' | 'login' | 'forgot' | 'reset' | 'office' | 'message' | 'password';

/** The emails of the API lead to the same addresses. */
const PATHS: Record<Lang, Record<PageKey, string>> = {
  en: { home: '/', project: '/projects/:slug', explore: '/explore/:slug', privacy: '/privacy', legal: '/legal', login: '/login', forgot: '/forgot-password', reset: '/reset-password',
    office: '/workspace', message: '/workspace/messages/:slug', password: '/workspace/account' },
  fr: { home: '/fr', project: '/fr/projets/:slug', explore: '/fr/explorer/:slug', privacy: '/fr/confidentialite', legal: '/fr/mentions-legales', login: '/fr/connexion', forgot: '/fr/mot-de-passe-oublie', reset: '/fr/nouveau-mot-de-passe',
    office: '/fr/bureau', message: '/fr/bureau/messages/:slug', password: '/fr/bureau/compte' },
};

export const pattern = (lang: Lang, page: PageKey) => PATHS[lang][page];
export const href = (lang: Lang, page: PageKey, slug = '') => PATHS[lang][page].replace(':slug', slug);

/** The same page in the other language. */
export function translatePath(pathname: string, to: Lang) {
  const clean = pathname.replace(/\/+$/, '') || '/';
  for (const from of ['en', 'fr'] as const) {
    for (const page of Object.keys(PATHS[from]) as PageKey[]) {
      const match = clean.match(new RegExp(`^${PATHS[from][page].replace(':slug', '([^/]+)')}$`));
      if (match) return href(to, page, match[1]);
    }
  }
  return href(to, 'home');
}
