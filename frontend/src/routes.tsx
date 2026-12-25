import { Outlet, ScrollRestoration, createBrowserRouter, type RouteObject } from 'react-router';
import { HomePage } from './areas/public/HomePage.tsx';
import { LegalPage } from './areas/public/LegalPage.tsx';
import { MessagePage } from './areas/public/MessagePage.tsx';
import { ProblemPage } from './areas/public/ProblemPage.tsx';
import { ProjectPage } from './areas/public/ProjectPage.tsx';
import { LocaleProvider } from './i18n/index.tsx';
import { pattern, type Lang, type PageKey } from './i18n/paths.ts';

type AccountPageName = Exclude<keyof typeof import('./areas/account/pages.tsx'), 'default'>;
const accountPage = (lang: Lang, page: PageKey, name: AccountPageName): RouteObject => ({
  path: pattern(lang, page), lazy: async () => ({ Component: (await import('./areas/account/pages.tsx'))[name] }), HydrateFallback: () => null,
});

type PortalPageName = keyof typeof import('./areas/portal/pages.tsx');
const portalPage = (name: PortalPageName) => ({ lazy: async () => ({ Component: (await import('./areas/portal/pages.tsx'))[name] }), HydrateFallback: () => null });
const PORTAL: [PageKey, PortalPageName][] = [
  ['account', 'ClientAccount'], ['portal', 'HomePage'], ['projects', 'ProjectsPage'], ['myProject', 'ProjectPage'], ['requests', 'RequestsPage'], ['requestNew', 'RequestNewPage'], ['request', 'RequestPage'],
  ['appointments', 'AppointmentsPage'], ['appointmentNew', 'AppointmentNewPage'], ['appointmentMove', 'AppointmentMovePage'], ['remarks', 'RemarksPage'], ['remarkNew', 'RemarkNewPage'], ['remark', 'RemarkPage'],
  ['documents', 'DocumentsPage'], ['messages', 'MessagesPage'], ['assistant', 'AssistantPage'],
];

type OfficePageName = keyof typeof import('./areas/workspace/pages.tsx');
const officePage = (name: OfficePageName) => ({ lazy: async () => ({ Component: (await import('./areas/workspace/pages.tsx'))[name] }), HydrateFallback: () => null });
const OFFICE: [PageKey, OfficePageName][] = [
  ['office', 'OverviewPage'], ['officeRequests', 'RequestsPage'], ['officeRequest', 'RequestPage'], ['officeQuotations', 'QuotationsPage'], ['officeQuotation', 'QuotationPage'], ['officeAppointments', 'AppointmentsPage'], ['officeRemarks', 'RemarksPage'], ['officeRemark', 'RemarkPage'], ['officeRatings', 'RatingsPage'], ['officeEnquiries', 'EnquiriesPage'],
  ['officeProjects', 'ProjectsPage'], ['officeProject', 'ProjectPage'], ['officeTasks', 'TasksPage'], ['officeModel', 'ModelsPage'], ['officeModelOf', 'ModelPage'], ['officeTask', 'TaskPage'], ['officeDocuments', 'DocumentsPage'], ['officeClients', 'ClientsPage'], ['officeClient', 'ClientPage'], ['officeEmployees', 'EmployeesPage'], ['officeEmployee', 'EmployeePage'],
  ['officeRecords', 'RecordsPage'], ['officeTable', 'RecordsPage'], ['officeActivity', 'ActivityPage'], ['officeAgents', 'AgentActionsPage'], ['officeReport', 'ReportPage'], ['officeServices', 'ServicesPage'], ['officeWebsite', 'WebsitePage'], ['officeHours', 'HoursPage'], ['officePrices', 'PricesPage'], ['officeUsers', 'UsersPage'], ['officeAccount', 'AccountPage'],
];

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
    accountPage(lang, 'register', 'RegisterPage'),
    accountPage(lang, 'verify', 'VerifyPage'),
    accountPage(lang, 'forgot', 'ForgotPage'),
    accountPage(lang, 'reset', 'ResetPage'),
    { ...portalPage('Shell'), children: PORTAL.map(([page, name]) => ({ path: pattern(lang, page), ...portalPage(name) })) },
    { ...officePage('Shell'), children: [...OFFICE.map(([page, name]) => ({ path: pattern(lang, page), ...officePage(name) })), { path: `${pattern(lang, 'office')}/*`, ...officePage('Nowhere') }] },
    { path: lang === 'fr' ? '/fr/*' : '*', element: <MessagePage /> },
  ],
});

export const router = createBrowserRouter([area('fr'), area('en')]);
