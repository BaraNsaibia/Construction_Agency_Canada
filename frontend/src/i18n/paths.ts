export type Lang = 'en' | 'fr';
export type PageKey = 'home' | 'project' | 'explore' | 'privacy' | 'legal' | 'login' | 'register' | 'verify' | 'forgot' | 'reset' | 'account'
  | 'portal' | 'projects' | 'myProject' | 'requests' | 'requestNew' | 'request' | 'appointments' | 'appointmentNew' | 'appointmentMove' | 'remarks' | 'remarkNew' | 'remark' | 'documents' | 'messages' | 'assistant'
  | OfficePage;

/** The workspace of the staff. The email texts of the API use the same addresses. */
const OFFICE = {
  office: ['', ''],
  officeRequests: ['/requests', '/demandes'],
  officeRequest: ['/requests/:slug', '/demandes/:slug'],
  officeQuotations: ['/quotations', '/soumissions'],
  officeQuotation: ['/quotations/:slug', '/soumissions/:slug'],
  officeAppointments: ['/appointments', '/rendez-vous'],
  officeRemarks: ['/remarks', '/remarques'],
  officeRemark: ['/remarks/:slug', '/remarques/:slug'],
  officeRatings: ['/ratings', '/evaluations'],
  officeEnquiries: ['/enquiries', '/messages-du-site'],
  officeProjects: ['/projects', '/projets'],
  officeProject: ['/projects/:slug', '/projets/:slug'],
  officeTasks: ['/tasks', '/taches'],
  officeTask: ['/tasks/:slug', '/taches/:slug'],
  officeModel: ['/command-centre', '/centre-de-commande'],
  officeModelOf: ['/command-centre/:slug', '/centre-de-commande/:slug'],
  officeDocuments: ['/documents', '/documents'],
  officeClients: ['/clients', '/clients'],
  officeClient: ['/clients/:slug', '/clients/:slug'],
  officeEmployees: ['/employees', '/equipe'],
  officeEmployee: ['/employees/:slug', '/equipe/:slug'],
  officeRecords: ['/records', '/registres'],
  officeTable: ['/records/:slug', '/registres/:slug'],
  officeAgents: ['/ai-actions', '/actions-ia'],
  officeReport: ['/ai-actions/reports/:slug', '/actions-ia/rapports/:slug'],
  officeActivity: ['/activity', '/journal'],
  officeServices: ['/services', '/services'],
  officeWebsite: ['/website', '/site-web'],
  officeHours: ['/availability', '/disponibilites'],
  officePrices: ['/prices', '/prix'],
  officeUsers: ['/users', '/utilisateurs'],
  officeAccount: ['/account', '/compte'],
} as const;
type OfficePage = keyof typeof OFFICE;
const office = (base: string, at: 0 | 1) => Object.fromEntries(Object.entries(OFFICE).map(([page, ends]) => [page, base + ends[at]])) as Record<OfficePage, string>;

const PATHS: Record<Lang, Record<PageKey, string>> = {
  en: { home: '/', project: '/projects/:slug', explore: '/explore/:slug', privacy: '/privacy', legal: '/legal', login: '/login', register: '/register', verify: '/confirm-email', forgot: '/forgot-password', reset: '/reset-password', account: '/account',
    portal: '/portal', projects: '/portal/projects', myProject: '/portal/projects/:slug', requests: '/portal/requests', requestNew: '/portal/requests/new', request: '/portal/requests/:slug',
    appointments: '/portal/appointments', appointmentNew: '/portal/appointments/new', appointmentMove: '/portal/appointments/:slug/move', remarks: '/portal/remarks', remarkNew: '/portal/remarks/new', remark: '/portal/remarks/:slug',
    documents: '/portal/documents', messages: '/portal/messages', assistant: '/portal/assistant', ...office('/workspace', 0) },
  fr: { home: '/fr', project: '/fr/projets/:slug', explore: '/fr/explorer/:slug', privacy: '/fr/confidentialite', legal: '/fr/mentions-legales', login: '/fr/connexion', register: '/fr/inscription', verify: '/fr/confirmer-courriel', forgot: '/fr/mot-de-passe-oublie', reset: '/fr/nouveau-mot-de-passe', account: '/fr/compte',
    portal: '/fr/portail', projects: '/fr/portail/projets', myProject: '/fr/portail/projets/:slug', requests: '/fr/portail/demandes', requestNew: '/fr/portail/demandes/nouvelle', request: '/fr/portail/demandes/:slug',
    appointments: '/fr/portail/rendez-vous', appointmentNew: '/fr/portail/rendez-vous/nouveau', appointmentMove: '/fr/portail/rendez-vous/:slug/deplacer', remarks: '/fr/portail/remarques', remarkNew: '/fr/portail/remarques/nouvelle', remark: '/fr/portail/remarques/:slug',
    documents: '/fr/portail/documents', messages: '/fr/portail/messages', assistant: '/fr/portail/assistant', ...office('/fr/bureau', 1) },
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
