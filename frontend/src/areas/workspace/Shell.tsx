import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router';
import { api, type Schemas } from '../../api/client.ts';
import { useLive } from '../../api/live.ts';
import { forgetSignIn } from '../../api/signed-in.ts';
import { Logo } from '../../components/Logo.tsx';
import { NoEmail } from '../../components/NoEmail.tsx';
import { Sheet } from '../../components/Sheet.tsx';
import { TabBar, type Tab } from '../../components/TabBar.tsx';
import { translatePath, type PageKey } from '../../i18n/paths.ts';
import { Elsewhere, Session } from '../account/Session.tsx';
import { errorText, useAccountText } from '../account/text.ts';
import { AssistantColumn, AssistantTool, OfficeSurface, useAssistantColumn } from './AssistantColumn.tsx';
import { Finder } from './Finder.tsx';
import { Head } from './kit.tsx';
import { Notices } from './Notices.tsx';
import { Person, Say, useDesk, useOffice } from './use-office.ts';

type Groups = ReturnType<typeof useOffice>['t']['nav']['groups'];
type Named = Extract<keyof ReturnType<typeof useOffice>['t']['nav'], PageKey>;
/** Who sees which page. The server decides again on every request. */
const NAV: [keyof Groups, [Named, 'all' | 'managers' | 'admin'][]][] = [
  ['today', [['office', 'all']]],
  ['intake', [['officeRequests', 'managers'], ['officeQuotations', 'managers'], ['officeAppointments', 'all'], ['officeRemarks', 'all'], ['officeRatings', 'managers'], ['officeEnquiries', 'admin']]],
  ['delivery', [['officeProjects', 'all'], ['officeTasks', 'all'], ['officeModel', 'all'], ['officeDocuments', 'all']]],
  ['people', [['officeClients', 'managers'], ['officeEmployees', 'managers']]],
  ['business', [['officeAgents', 'managers'], ['officeRecords', 'admin'], ['officeActivity', 'admin']]],
  ['setup', [['officeServices', 'admin'], ['officeWebsite', 'admin'], ['officeHours', 'admin'], ['officePrices', 'admin'], ['officeUsers', 'admin']]],
];

/** Opened by hand, because they are needed about once a month. */
const FOLDED: (keyof Groups)[] = ['business', 'setup'];

/** How many matters wait on a page. */
function useWaiting(): Partial<Record<Named, number | null>> {
  const d = useDesk().data;
  return d ? { officeRequests: d.requests?.total, officeAppointments: d.reservations.total, officeRemarks: d.complaints.total, officeRatings: d.ratings?.total, officeEnquiries: d.enquiries?.total, officeTasks: d.reviews?.total, officeAgents: d.approvals } : {};
}

/** Whether this address belongs to a page that the signed-in person may open. */
function useAllowed() {
  const { to, admin, manager } = useOffice(), { pathname } = useLocation();
  const page = NAV.flatMap(([, pages]) => pages).find(([key]) => key !== 'office' && (pathname === to(key) || pathname.startsWith(`${to(key)}/`)));
  return !page || page[1] === 'all' || (page[1] === 'managers' ? manager : admin);
}

function usePages() {
  const { admin, manager } = useOffice();
  return NAV.map(([group, pages]) => [group, pages.filter(([, who]) => who === 'all' || (who === 'managers' ? manager : admin)).map(([page]) => page)] as const).filter(([, pages]) => pages.length);
}

function Group({ group, pages, onGo }: { group: keyof Groups; pages: Named[]; onGo?: () => void }) {
  const { t, to } = useOffice(), { pathname } = useLocation(), waiting = useWaiting(), id = useId();
  const [open, setOpen] = useState(false), here = pages.some((p) => p !== 'office' && (pathname === to(p) || pathname.startsWith(`${to(p)}/`))), folds = FOLDED.includes(group), shown = !folds || open || here;
  const sum = shown ? 0 : pages.reduce((n, p) => n + (waiting[p] ?? 0), 0);
  return (
    <div>
      <h2>{folds ? <button type="button" aria-expanded={shown} aria-controls={id} disabled={here} onClick={() => setOpen(!open)}>{t.nav.groups[group]}{sum > 0 && <span className="count">{sum}</span>}</button> : t.nav.groups[group]}</h2>
      <ul id={id} hidden={!shown}>{pages.map((page) => { const n = waiting[page]; return <li key={page}><NavLink to={to(page)} end={page === 'office'} onClick={onGo} aria-description={n ? t.nav.waiting(n) : undefined}>{t.nav[page]}{!!n && <span className="count" aria-hidden="true">{n > 99 ? '99+' : n}</span>}</NavLink></li>; })}</ul>
    </div>
  );
}
function Nav({ onGo }: { onGo?: () => void }) {
  const { t } = useOffice();
  return <nav aria-label={t.nav.label} className="office-nav">{usePages().map(([group, pages]) => <Group key={group} group={group} pages={pages} onGo={onGo} />)}</nav>;
}

/** What a phone keeps in reach of the thumb. */
function Tabs({ onMenu }: { onMenu: () => void }) {
  const { t, to, manager } = useOffice(), waiting = useWaiting(), tab = (page: Named, icon: Tab['icon'], label: string = t.nav[page]): Tab => ({ to: to(page), label, icon, end: page === 'office', count: waiting[page] ?? 0, about: t.nav.waiting(waiting[page] ?? 0) });
  return <TabBar label={t.nav.tabs} menu={t.nav.menu} onMenu={onMenu} tabs={[tab('office', 'home', t.nav.home), manager ? tab('officeRequests', 'request') : tab('officeTasks', 'task'), tab('officeAppointments', 'visit'), tab('officeProjects', 'project')]} />;
}

function Frame() {
  const { t, lang, to, site, me, manager } = useOffice(), assistant = useAssistantColumn(), texts = useAccountText(), navigate = useNavigate(), { pathname } = useLocation(), queries = useQueryClient();
  const pages = usePages().flatMap(([, list]) => list.map((page) => ({ name: t.nav[page], to: to(page) }))), allowed = useAllowed(), [menu, setMenu] = useState(false), other = lang === 'en' ? 'fr' : 'en';
  useLive(queries, true);
  // After following a link, reading starts at the new page and not at the link that is gone.
  const main = useRef<HTMLElement>(null), seen = useRef(pathname);
  useEffect(() => { if (seen.current !== pathname) { seen.current = pathname; main.current?.focus({ preventScroll: true }); } }, [pathname]);
  const signOut = useMutation({ mutationFn: () => api('POST', '/auth/logout'), onSuccess: () => { forgetSignIn(); navigate(to('login'), { replace: true }); } });
  const tools = (
    <>
      <Link to={translatePath(pathname, other)} className="tool" lang={other} hrefLang={other} title={site.nav.switchLabel}>{site.nav.switchTo}</Link>
      <Link to={to('officeAccount')} className="tool" onClick={() => setMenu(false)} title={t.nav.account}>{me.full_name}</Link>
      <button type="button" className="tool" disabled={signOut.isPending} onClick={() => signOut.mutate()}>{t.nav.signOut}</button>
    </>
  );
  return (
    <div className="office office-frame field" data-field="white">
      <header className="office-header">
        <a href="#content" className="button sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-1.5 focus:z-30">{t.nav.skip}</a>
        <Logo />
        <span className="quiet max-sm:hidden">{t.nav.label}</span>
        <div className="ml-auto flex items-center gap-x-5">
          <Finder pages={pages} />
          {manager && <AssistantTool column={assistant} />}
          <Notices />
          <span className="contents max-lg:hidden">{tools}</span>
        </div>
      </header>
      <Sheet title={t.nav.menu} hideTitle field="white" className="office" open={menu} onOpenChange={setMenu}>
        <div className="p-(--gutter)"><Nav onGo={() => setMenu(false)} /><div className="mt-6 flex flex-wrap gap-x-6">{tools}</div></div>
      </Sheet>
      <div className="office-body" data-beside={assistant.beside || undefined}>
        <div className="office-side max-lg:hidden"><Nav /></div>
        <main ref={main} id="content" tabIndex={-1} className="office-main">
          {signOut.isError && <p role="alert" className="form-message mb-4" data-bad>{errorText(texts, signOut.error)}</p>}
          {allowed ? <Outlet /> : <><Head title={t.common.forbiddenTitle} /><p>{t.common.forbidden}</p></>}
          {me.is_demonstration && <div className="quiet small mt-12"><p>{t.common.demonstration}</p><NoEmail /></div>}
        </main>
        {manager && <AssistantColumn column={assistant} />}
      </div>
      <Tabs onMenu={() => setMenu(true)} />
    </div>
  );
}

/** One line at the foot of the screen that says what the last action did. A refusal stays until it is closed. */
function Announcer({ children }: { children: ReactNode }) {
  const { t } = useOffice(), [line, setLine] = useState<{ text: string; bad: boolean } | null>(null), timer = useRef(0);
  const say = useCallback((text: string, bad = false) => {
    clearTimeout(timer.current);
    setLine({ text, bad });
    if (!bad) timer.current = window.setTimeout(() => setLine(null), 4000);
  }, []);
  useEffect(() => () => clearTimeout(timer.current), []);
  return (
    <Say value={say}>
      {children}
      <div aria-live="polite" aria-atomic="true">{line && <div className="say office" data-bad={line.bad || undefined}><span>{line.text}</span>{line.bad && <button type="button" className="underline" onClick={() => setLine(null)}>{t.common.close}</button>}</div>}</div>
    </Say>
  );
}

function Office({ me }: { me: Schemas['Me'] }) {
  const person = useMemo(() => me, [me]);
  return <Person value={person}><Announcer><OfficeSurface><Frame /></OfficeSurface></Announcer></Person>;
}
export const Shell = () => <Session>{(me) => (me.role === 'CLIENT' ? <Elsewhere page="portal" /> : <Office me={me} />)}</Session>;
