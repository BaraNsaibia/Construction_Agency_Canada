import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router';
import { api } from '../../api/client.ts';
import { useLive } from '../../api/live.ts';
import { forgetSignIn } from '../../api/signed-in.ts';
import { Logo } from '../../components/Logo.tsx';
import { NoEmail } from '../../components/NoEmail.tsx';
import { Sheet } from '../../components/Sheet.tsx';
import { TabBar } from '../../components/TabBar.tsx';
import { translatePath, type PageKey } from '../../i18n/paths.ts';
import { Elsewhere, Session } from '../account/Session.tsx';
import { errorText, useAccountText } from '../account/text.ts';
import { useOverview } from '../assistant/Talk.tsx';
import { forgetDraft } from './draft.ts';
import { Notices } from './Notices.tsx';
import { usePortal, useProjects, useThreads } from './use-portal.ts';

const PAGES: [Exclude<keyof ReturnType<typeof usePortal>['t']['nav'], 'unread'>, PageKey][] = [
  ['home', 'portal'], ['projects', 'projects'], ['requests', 'requests'], ['appointments', 'appointments'], ['remarks', 'remarks'], ['documents', 'documents'], ['messages', 'messages'], ['assistant', 'assistant'], ['account', 'account'],
];

const useUnreadThreads = () => (useThreads().data ?? []).filter((x) => x.unread).length;

/** With one house, its tab opens that house and not a list of one. */
function Tabs({ onMenu }: { onMenu: () => void }) {
  const { t, to } = usePortal(), projects = useProjects().data ?? [], unread = useUnreadThreads();
  return <TabBar label={t.nav.tabs} menu={t.nav.menu} onMenu={onMenu} tabs={[
    { to: to('portal'), label: t.nav.home, icon: 'home', end: true },
    projects.length === 1 ? { to: to('myProject', projects[0].reference), label: t.nav.project, icon: 'project' } : { to: to('projects'), label: t.nav.projects, icon: 'project' },
    { to: to('messages'), label: t.nav.messages, icon: 'message', count: unread, about: t.nav.unread(unread) },
    { to: to('appointments'), label: t.nav.appointments, icon: 'visit' },
  ]} />;
}

function Nav({ onGo }: { onGo?: () => void }) {
  const { t, to } = usePortal(), ready = useOverview().data?.configured, unread = useUnreadThreads();
  return (
    <nav aria-label={t.nav.label} className="portal-nav">
      <ul>{PAGES.filter(([name]) => name !== 'assistant' || ready).map(([name, page]) => <li key={page}><NavLink to={to(page)} end={page === 'portal'} onClick={onGo} aria-description={page === 'messages' && unread ? t.nav.unread(unread) : undefined}>{t.nav[name]}{page === 'messages' && unread > 0 && <span className="count" aria-hidden="true">{unread}</span>}</NavLink></li>)}</ul>
    </nav>
  );
}

function ClientFrame({ name, demonstration }: { name: string; demonstration: boolean }) {
  const { t, lang, to, site } = usePortal(), texts = useAccountText(), navigate = useNavigate(), { pathname } = useLocation(), queries = useQueryClient();
  const [menu, setMenu] = useState(false), other = lang === 'en' ? 'fr' : 'en';
  useLive(queries, true);
  // After following a link, reading starts at the new page and not at the link that is gone.
  const main = useRef<HTMLElement>(null), seen = useRef(pathname);
  useEffect(() => { if (seen.current !== pathname) { seen.current = pathname; main.current?.focus({ preventScroll: true }); } }, [pathname]);
  const signOut = useMutation({
    mutationFn: () => api('POST', '/auth/logout'),
    onSuccess: () => { forgetSignIn(); forgetDraft(); navigate(to('login'), { replace: true }); },
  });
  const tools = <Link to={translatePath(pathname, other)} className="tool" lang={other} hrefLang={other} title={site.nav.switchLabel}>{site.nav.switchTo}</Link>;
  const leave = <button type="button" className="tool" disabled={signOut.isPending} onClick={() => signOut.mutate()}>{t.nav.signOut}</button>;
  return (
    <div className="portal field" data-field="white">
      <header className="portal-header">
        <a href="#content" className="button sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-2 focus:z-30">{site.skip}</a>
        <Logo />
        <div className="ml-auto flex items-center gap-x-6">
          <Notices />
          <span className="contents max-lg:hidden">{tools}{leave}</span>
        </div>
      </header>
      <Sheet title={t.nav.menu} hideTitle field="white" open={menu} onOpenChange={setMenu}>
        <div className="p-(--gutter)"><p className="mb-4 font-semibold">{name}</p><Nav onGo={() => setMenu(false)} /><div className="mt-8 flex flex-wrap gap-6">{tools}{leave}</div></div>
      </Sheet>
      <div className="portal-body">
        <aside className="max-lg:hidden"><p className="mb-5 font-semibold">{name}</p><Nav /></aside>
        <main ref={main} id="content" tabIndex={-1} className="min-w-0 outline-none">
          {signOut.isError && <p role="alert" className="form-message mb-6" data-bad>{errorText(texts, signOut.error)}</p>}
          {demonstration && <div className="mb-6 text-base"><p>{t.common.demonstration}</p><NoEmail /></div>}
          <Outlet />
        </main>
      </div>
      <Tabs onMenu={() => setMenu(true)} />
    </div>
  );
}

export function Shell() {
  const { to } = usePortal(), { pathname } = useLocation();
  return <Session>{(me) => (me.role === 'CLIENT' ? <ClientFrame name={me.full_name} demonstration={me.is_demonstration} /> : <Elsewhere page={pathname.replace(/\/$/, '') === to('account') ? 'officeAccount' : 'office'} />)}</Session>;
}
