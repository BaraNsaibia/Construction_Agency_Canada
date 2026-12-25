import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router';
import { api, type Schemas } from '../../api/client.ts';
import { useLive } from '../../api/live.ts';
import { forgetSignIn } from '../../api/signed-in.ts';
import { Logo } from '../../components/Logo.tsx';
import { NoEmail } from '../../components/NoEmail.tsx';
import { Sheet } from '../../components/Sheet.tsx';
import { translatePath, type PageKey } from '../../i18n/paths.ts';
import { Elsewhere, Session } from '../account/Session.tsx';
import { errorText, useAccountText } from '../account/text.ts';
import { AssistantColumn, AssistantTool, OfficeSurface, useAssistantColumn } from './AssistantColumn.tsx';
import { Head } from './kit.tsx';
import { Notices } from './Notices.tsx';
import { Person, Say, useOffice } from './use-office.ts';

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

/** Whether this address belongs to a page that the signed-in person may open. */
function useAllowed() {
  const { to, admin, manager } = useOffice(), { pathname } = useLocation();
  const page = NAV.flatMap(([, pages]) => pages).find(([key]) => key !== 'office' && (pathname === to(key) || pathname.startsWith(`${to(key)}/`)));
  return !page || page[1] === 'all' || (page[1] === 'managers' ? manager : admin);
}

function Nav({ onGo }: { onGo?: () => void }) {
  const { t, to, admin, manager } = useOffice();
  return (
    <nav aria-label={t.nav.label} className="office-nav">
      {NAV.map(([group, pages]) => {
        const mine = pages.filter(([, who]) => who === 'all' || (who === 'managers' ? manager : admin));
        return mine.length > 0 && <div key={group}><h2>{t.nav.groups[group]}</h2><ul>{mine.map(([page]) => <li key={page}><NavLink to={to(page)} end={page === 'office'} onClick={onGo}>{t.nav[page]}</NavLink></li>)}</ul></div>;
      })}
    </nav>
  );
}

function Frame() {
  const { t, lang, to, site, me, manager } = useOffice(), assistant = useAssistantColumn(), texts = useAccountText(), navigate = useNavigate(), { pathname } = useLocation(), queries = useQueryClient();
  const allowed = useAllowed(), [menu, setMenu] = useState(false), other = lang === 'en' ? 'fr' : 'en';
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
          {manager && <AssistantTool column={assistant} />}
          <Notices />
          <span className="contents max-lg:hidden">{tools}</span>
          <button type="button" className="button line lg:hidden" aria-haspopup="dialog" onClick={() => setMenu(true)}>{t.nav.menu}</button>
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
