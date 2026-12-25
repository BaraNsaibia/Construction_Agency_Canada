import { Outlet, ScrollRestoration, createBrowserRouter, type RouteObject } from 'react-router';
import { HomePage } from './areas/public/HomePage.tsx';
import { LegalPage } from './areas/public/LegalPage.tsx';
import { MessagePage } from './areas/public/MessagePage.tsx';
import { ProblemPage } from './areas/public/ProblemPage.tsx';
import { ProjectPage } from './areas/public/ProjectPage.tsx';
import { LocaleProvider } from './i18n/index.tsx';
import { pattern, type Lang, type PageKey } from './i18n/paths.ts';

type AccountPageName = keyof typeof import('./areas/account/pages.tsx');
const accountPage = (lang: Lang, page: PageKey, name: AccountPageName): RouteObject => ({
  path: pattern(lang, page), lazy: async () => ({ Component: (await import('./areas/account/pages.tsx'))[name] }), HydrateFallback: () => null,
});
type OfficePageName = keyof typeof import('./areas/office/pages.tsx');
const officePage = (name: OfficePageName) => ({ lazy: async () => ({ Component: (await import('./areas/office/pages.tsx'))[name] }), HydrateFallback: () => null });

// Every page that the browser itself loads has the same key, so one would open at the scroll position of another.
const place = ({ key, pathname, hash }: { key: string; pathname: string; hash: string }) => (key === 'default' ? pathname + hash : key);

const area = (lang: Lang): RouteObject => ({
  element: <LocaleProvider lang={lang}><Outlet /><ScrollRestoration getKey={place} /></LocaleProvider>,
  errorElement: <LocaleProvider lang={lang}><ProblemPage /></LocaleProvider>,
  children: [
    { path: pattern(lang, 'home'), element: <HomePage /> },
    { path: pattern(lang, 'project'), element: <ProjectPage /> },
    { path: pattern(lang, 'explore'), lazy: async () => ({ Component: (await import('./areas/public/explorer/ExplorerPage.tsx')).ExplorerPage }), HydrateFallback: () => null },
    { path: pattern(lang, 'privacy'), element: <LegalPage page="privacy" /> },
    { path: pattern(lang, 'legal'), element: <LegalPage page="legal" /> },
    accountPage(lang, 'login', 'LoginPage'),
    accountPage(lang, 'forgot', 'ForgotPage'),
    accountPage(lang, 'reset', 'ResetPage'),
    { ...officePage('Office'), children: [
      { path: pattern(lang, 'office'), ...officePage('InboxPage') },
      { path: pattern(lang, 'message'), ...officePage('InboxPage') },
      { path: pattern(lang, 'password'), ...officePage('PasswordPage') },
    ] },
    { path: lang === 'fr' ? '/fr/*' : '*', element: <MessagePage /> },
  ],
});

export const router = createBrowserRouter([area('fr'), area('en')]);
