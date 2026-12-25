import type { ReactNode } from 'react';
import { Link } from 'react-router';
import type { Schemas } from '../../api/client.ts';
import type { PageKey } from '../../i18n/paths.ts';
import { Loaded } from '../account/Loaded.tsx';
import { Elevation } from './Elevation.tsx';
import { Empty, Page, Part, Row, Status, TONE, useServiceName } from './kit.tsx';
import { isLive, useMe, usePortal, useProject, useProjects, useRequests, useReservations, useThreads } from './use-portal.ts';
import { Quick, useWrite, type Subject } from './Write.tsx';

function Attention({ onWrite }: { onWrite: (subject: Subject) => void }) {
  const { t, to } = usePortal(), requests = useRequests(), threads = useThreads();
  const asked = (requests.data ?? []).filter((r) => r.status === 'INFO_REQUESTED');
  const quoted = (requests.data ?? []).filter((r) => r.quotation_waiting);
  const unread = (threads.data ?? []).filter((x) => x.unread && !asked.some((r) => r.reference === x.reference));
  if (!requests.data || !threads.data) return null;
  if (!asked.length && !quoted.length && !unread.length) return <p className="mb-2 text-xl">{t.home.quiet}</p>;
  const line = (key: string, text: string, action: ReactNode) => <li key={key}><p>{text}</p>{action}</li>;
  const answer = (subject: Subject, name: string, about: string) => <button type="button" className="button" aria-haspopup="dialog" aria-label={`${name}: ${about}`} onClick={() => onWrite(subject)}>{name}</button>;
  return (
    <section className="attention field" data-field="amber" aria-labelledby="attention">
      <h2 id="attention">{t.home.attention}</h2>
      <ul>
        {asked.map((r) => line(r.reference, t.home.question(r.location), answer({ kind: 'request', reference: r.reference }, t.home.answer, r.location)))}
        {quoted.map((r) => line(`${r.reference}-q`, t.home.quotation(r.location), <Link to={`${to('request', r.reference)}#quotations`} className="button">{t.home.quotationOpen}</Link>))}
        {unread.map((x) => line(x.reference, t.home.unread(x.title), answer(x, t.home.read, x.title)))}
      </ul>
    </section>
  );
}

function ProjectAtAGlance({ reference }: { reference: string }) {
  const { t, f, to } = usePortal(), project = useProject(reference);
  return (
    <Loaded query={project}>{(p) => {
      const next = p.milestones.find((m) => !m.reached_on), news = p.updates[0];
      return (
        <section className="portal-part">
          <h2 className="!text-[1.75rem]">{t.home.built(p.title, f.percent(p.progress_pct))}</h2>
          <div className={`mt-7 grid gap-x-14 gap-y-8 ${p.levels.length ? 'xl:grid-cols-[1.5fr_1fr]' : ''}`}>
            {p.levels.length > 0 && <Elevation levels={p.levels} small />}
            <div className="grid content-start gap-7">
              {next && <div><h3>{t.home.milestone}</h3><p>{next.title}, {f.day(next.due_on)}</p></div>}
              {news && <div><h3>{t.home.latest}</h3><p className="mt-1 font-semibold">{news.title}</p><p>{news.body}</p><p className="mt-1 text-base">{f.day(news.released_at)}</p></div>}
              <Link to={to('myProject', p.reference)} className="button justify-self-start">{t.home.open}</Link>
            </div>
          </div>
        </section>
      );
    }}</Loaded>
  );
}

/** A finished house is the moment to hear what its owner thinks. Gone once they have said it. */
const Finished = ({ project: p }: { project: Schemas['ClientProjectRow'] }) => {
  const { t, to } = usePortal();
  return (
    <section className="portal-part">
      <h2 className="!text-[1.75rem]">{t.home.finished(p.title)}</h2>
      <p className="mt-2">{t.rating.finished}</p>
      <div className="mt-6 flex flex-wrap gap-3"><Link to={`${to('myProject', p.reference)}#rating`} className="button">{t.rating.action}</Link><Link to={to('myProject', p.reference)} className="button line">{t.home.open}</Link></div>
    </section>
  );
};

const Half = ({ title, page, children }: { title: string; page: PageKey; children: ReactNode }) => {
  const { t, to } = usePortal();
  return <Part title={title} action={<Link to={to(page)} className="text-link text-base" aria-label={`${t.common.all}: ${title}`}>{t.common.all}</Link>}>{children}</Part>;
};

/** Short on purpose: what waits, the four usual steps, the house, and what comes next. The rest has a page of its own. */
export function HomePage() {
  const { t, f, lang, to } = usePortal(), me = useMe(), projects = useProjects(), requests = useRequests(), reservations = useReservations(), service = useServiceName(), { write, panel } = useWrite();
  const running = (projects.data ?? []).filter((p) => !['COMPLETED', 'CANCELLED'].includes(p.status)), finished = (projects.data ?? []).filter((p) => p.status === 'COMPLETED' && p.can_rate && !p.stars);
  const visits = (reservations.data ?? []).filter(isLive).reverse().slice(0, 3), open = (requests.data ?? []).filter((r) => ['NEW', 'UNDER_REVIEW', 'INFO_REQUESTED', 'APPROVED'].includes(r.status)).slice(0, 3);
  return (
    <Page title={t.home.title(me.data?.full_name ?? '')}>
      <Attention onWrite={write} />
      <Quick onWrite={write} />
      <Loaded query={projects}>{(all) => (all.length ? <>{running.slice(0, 2).map((p) => <ProjectAtAGlance key={p.reference} reference={p.reference} />)}{finished.slice(0, 2).map((p) => <Finished key={p.reference} project={p} />)}</> : <div className="portal-part"><Empty text={t.home.noProject} /></div>)}</Loaded>
      <div className="grid gap-x-14 xl:grid-cols-2 xl:empty:hidden">
        {visits.length > 0 && <Half title={t.home.appointments} page="appointments"><ul>{visits.map((r) => <Row key={r.reference} to={to('appointments')} title={f.moment(r.start)} detail={r.type[`name_${lang}`]} status={<Status tone={TONE.reservation[r.status]}>{t.appointment.status[r.status]}</Status>} />)}</ul></Half>}
        {open.length > 0 && <Half title={t.home.requests} page="requests"><ul>{open.map((r) => <Row key={r.reference} to={to('request', r.reference)} title={r.location} detail={service(r.service_code)} status={<Status tone={TONE.request[r.status]}>{t.request.status[r.status]}</Status>} />)}</ul></Half>}
      </div>
      {panel}
    </Page>
  );
}
