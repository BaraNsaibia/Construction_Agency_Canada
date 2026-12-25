import type { ReactNode } from 'react';
import { Link } from 'react-router';
import type { Schemas } from '../../api/client.ts';
import type { PageKey } from '../../i18n/paths.ts';
import { Loaded } from '../account/Loaded.tsx';
import { Elevation } from './Elevation.tsx';
import { Empty, Page, Part, Row, Status, TONE, useServiceName } from './kit.tsx';
import { NoticeList } from './Notices.tsx';
import { isLive, useMe, useNotices, usePortal, useProject, useProjects, useRequests, useReservations, useThreads } from './use-portal.ts';

export const THREAD_PAGE = { project: 'myProject', request: 'request', complaint: 'remark' } as const satisfies Record<string, PageKey>;

function Attention() {
  const { t, to } = usePortal(), requests = useRequests(), threads = useThreads();
  const asked = (requests.data ?? []).filter((r) => r.status === 'INFO_REQUESTED');
  const quoted = (requests.data ?? []).filter((r) => r.quotation_waiting);
  const unread = (threads.data ?? []).filter((x) => x.unread && !asked.some((r) => r.reference === x.reference));
  if (!requests.data || !threads.data) return null;
  if (!asked.length && !quoted.length && !unread.length) return <p className="mb-2 text-xl">{t.home.quiet}</p>;
  const line = (key: string, text: string, link: string, action: string) => <li key={key}><p>{text}</p><Link to={link} className="button">{action}</Link></li>;
  return (
    <section className="attention field" data-field="amber" aria-labelledby="attention">
      <h2 id="attention">{t.home.attention}</h2>
      <ul>
        {asked.map((r) => line(r.reference, t.home.question(r.location), `${to('request', r.reference)}#messages`, t.home.answer))}
        {quoted.map((r) => line(`${r.reference}-q`, t.home.quotation(r.location), `${to('request', r.reference)}#quotations`, t.home.quotationOpen))}
        {unread.map((x) => line(x.reference, t.home.unread(x.title), `${to(THREAD_PAGE[x.kind], x.reference)}#messages`, t.home.read))}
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

export function HomePage() {
  const { t, f, lang, to } = usePortal(), me = useMe(), projects = useProjects(), requests = useRequests(), reservations = useReservations(), threads = useThreads(), notices = useNotices(), service = useServiceName();
  const running = (projects.data ?? []).filter((p) => !['COMPLETED', 'CANCELLED'].includes(p.status)), finished = (projects.data ?? []).filter((p) => p.status === 'COMPLETED' && p.can_rate && !p.stars);
  return (
    <Page title={t.home.title(me.data?.full_name ?? '')}>
      <Attention />
      <Loaded query={projects}>{(all) => (all.length ? <>{running.slice(0, 2).map((p) => <ProjectAtAGlance key={p.reference} reference={p.reference} />)}{finished.slice(0, 2).map((p) => <Finished key={p.reference} project={p} />)}</> : <div className="portal-part"><Empty text={t.home.noProject} /></div>)}</Loaded>
      <div className="grid gap-x-14 xl:grid-cols-2">
        <Half title={t.home.appointments} page="appointments">
          <Loaded query={reservations}>{(all) => {
            const list = all.filter(isLive).reverse().slice(0, 3);
            return list.length ? <ul>{list.map((r) => <Row key={r.reference} to={to('appointments')} title={f.moment(r.start)} detail={r.type[`name_${lang}`]} status={<Status tone={TONE.reservation[r.status]}>{t.appointment.status[r.status]}</Status>} />)}</ul> : <Empty text={t.home.noAppointments} to={to('appointmentNew')} action={t.appointment.action} />;
          }}</Loaded>
        </Half>
        <Half title={t.home.requests} page="requests">
          <Loaded query={requests}>{(all) => {
            const list = all.filter((r) => ['NEW', 'UNDER_REVIEW', 'INFO_REQUESTED', 'APPROVED'].includes(r.status)).slice(0, 3);
            return list.length ? <ul>{list.map((r) => <Row key={r.reference} to={to('request', r.reference)} title={r.location} detail={service(r.service_code)} status={<Status tone={TONE.request[r.status]}>{t.request.status[r.status]}</Status>} />)}</ul> : <Empty text={t.home.noRequests} to={to('requestNew')} action={t.request.action} />;
          }}</Loaded>
        </Half>
        <Half title={t.home.messages} page="messages">
          <Loaded query={threads}>{(all) => (all.length ? <ul>{all.slice(0, 3).map((x) => <Row key={x.kind + x.reference} to={`${to(THREAD_PAGE[x.kind], x.reference)}#messages`} title={x.title} detail={<span className="line-clamp-2">{x.last_message}</span>} status={x.unread && <Status tone="wait">{t.messages.new}</Status>} />)}</ul> : <Empty text={t.home.noMessages} />)}</Loaded>
        </Half>
        <Part title={t.home.activity}>
          <Loaded query={notices}>{(page) => (page.items.length ? <NoticeList items={page.items.slice(0, 5)} /> : <Empty text={t.home.noActivity} />)}</Loaded>
        </Part>
      </div>
    </Page>
  );
}
