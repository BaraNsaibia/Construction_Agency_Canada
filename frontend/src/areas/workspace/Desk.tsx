import { useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { api, type Schemas } from '../../api/client.ts';
import { Stars } from '../../components/Stars.tsx';
import type { PageKey } from '../../i18n/paths.ts';
import { Loaded } from '../account/Loaded.tsx';
import { Appointment } from './Appointments.tsx';
import { FileList } from './Files.tsx';
import { Do, Facts, Found, Mark, Panel, Part, Sample, State } from './kit.tsx';
import { Decide, Words } from './Ratings.tsx';
import { RemarkSteps, type RemarkDetail } from './Remarks.tsx';
import { Steps, type RequestDetail } from './Requests.tsx';
import { Talk } from './Talk.tsx';
import { useDesk, useGet, useOffice } from './use-office.ts';

type Case = { kind: 'request' | 'reservation' | 'complaint'; key: string; name: string };
const PAGE = { request: 'officeRequest', complaint: 'officeRemark' } as const satisfies Record<string, PageKey>;

/** A request with everything that decides it, and the steps that may be taken now. */
function RequestCase({ reference }: { reference: string }) {
  const { t, f, own } = useOffice(), x = t.request;
  return (
    <Found query={useGet<RequestDetail>(`/requests/${reference}`)}>{(r) => (
      <>
        <div><p className="text-lg font-semibold">{own(r.service)}, {r.location}</p><p className="mt-1"><State of="request" is={r.status} /><Sample on={r.is_demonstration} /></p></div>
        <p className="max-w-[80ch] break-words whitespace-pre-wrap">{r.description}</p>
        <Steps r={r} row />
        <Facts items={[[x.type, r.construction_type], [x.budget, r.estimated_budget && f.money(r.estimated_budget)], [x.start, r.desired_start && f.brief(r.desired_start)], [x.appointment, r.preferred_appointment && f.moment(r.preferred_appointment)], [x.manager, r.manager_name ?? t.common.nobody], [x.received, f.brief(r.created_at)],
          [x.phone, r.contact_phone && <a className="text-link" href={`tel:${r.contact_phone}`}>{r.contact_phone}</a>], [x.email, <a className="text-link" href={`mailto:${r.contact_email}`}>{r.contact_email}</a>], [x.more, r.additional_requirements]]} />
        {r.documents.length > 0 && <Part title={t.common.files}><FileList files={r.documents} /></Part>}
        {r.has_account && <Talk kind="requests" reference={r.reference} closed={['REJECTED', 'CANCELLED'].includes(r.status)} />}
      </>
    )}</Found>
  );
}

function RemarkCase({ reference }: { reference: string }) {
  const { t, f } = useOffice(), r = t.remark;
  return (
    <Found query={useGet<RemarkDetail>(`/complaints/${reference}`)}>{(x) => (
      <>
        <p><State of="complaint" is={x.status} /><Sample on={x.is_demonstration} /></p>
        <p className="max-w-[80ch] break-words whitespace-pre-wrap">{x.description}</p>
        <RemarkSteps x={x} row />
        <Facts items={[[r.client, x.client_name], [r.category, t.complaintCategory[x.category]], [r.project, x.project_title], [r.assignee, x.assignee_name ?? t.common.nobody], [r.received, f.briefMoment(x.created_at)], [t.request.phone, x.client_phone && <a className="text-link" href={`tel:${x.client_phone}`}>{x.client_phone}</a>]]} />
        {x.documents.length > 0 && <Part title={t.common.files}><FileList files={x.documents} /></Part>}
        <Talk kind="complaints" reference={x.reference} closed={x.status === 'CLOSED'} />
      </>
    )}</Found>
  );
}

/** One matter after the other, without going back to a list. The row of matters stays as it was when it was opened, so the next one never slips under a second click. */
function Cases({ queue, at, onAt, onClose }: { queue: Case[]; at: number; onAt: (at: number, key?: string) => void; onClose: () => void }) {
  const { t, to } = useOffice(), d = t.desk, now = queue[at];
  return (
    <Panel broad title={now?.name ?? ''} open={!!now} onClose={onClose}>
      {now && (
        <>
          <div className="grid gap-[1.1rem]" key={now.kind + now.key}>
            {now.kind === 'reservation' ? <Appointment reference={now.key} onOpen={(key) => onAt(at, key)} /> : now.kind === 'request' ? <RequestCase reference={now.key} /> : <RemarkCase reference={now.key} />}
          </div>
          <div className="case-foot">
            <Link className="text-link" to={now.kind === 'reservation' ? `${to('officeAppointments')}?open=${now.key}` : to(PAGE[now.kind], now.key)}>{d.whole}</Link>
            {queue.length > 1 && <div className="actions"><span className="quiet" role="status">{d.position(at + 1, queue.length)}</span><button type="button" className="button line" disabled={at === 0} onClick={() => onAt(at - 1)}>{t.common.previous}</button><button type="button" className="button line" disabled={at === queue.length - 1} onClick={() => onAt(at + 1)}>{t.common.next}</button></div>}
          </div>
        </>
      )}
    </Panel>
  );
}

function Group({ title, total, page, children }: { title: string; total: number; page: string; children: ReactNode }) {
  const { t } = useOffice();
  return <section><header><h3>{title} <span className="count">{total}</span></h3><Link className="text-link" to={page} aria-label={`${t.common.all}: ${title}`}>{t.common.all}</Link></header><ul className="lines">{children}</ul></section>;
}

/** What waits for a decision or an answer, and the way to give it right here. */
function Waiting({ d }: { d: Schemas['Desk'] }) {
  const { t, f, to, own } = useOffice(), o = t.overview, [open, setOpen] = useState<{ queue: Case[]; at: number } | null>(null);
  const requests = d.requests?.items ?? [], visits = d.reservations.items, remarks = d.complaints.items, tasks = d.reviews?.items ?? [], ratings = d.ratings?.items ?? [], letters = d.enquiries?.items ?? [];
  const queue: Case[] = [
    ...requests.map((r) => ({ kind: 'request' as const, key: r.reference, name: r.contact_name })), ...visits.map((r) => ({ kind: 'reservation' as const, key: r.reference, name: r.client_name })), ...remarks.map((r) => ({ kind: 'complaint' as const, key: r.reference, name: r.subject })),
  ];
  const line = (kind: Case['kind'], key: string, name: string, detail: ReactNode, action?: ReactNode) => (
    <li key={key}><div><button type="button" className="link" aria-haspopup="dialog" onClick={() => setOpen({ queue, at: queue.findIndex((c) => c.kind === kind && c.key === key) })}>{name}</button><p className="quiet small">{detail}</p></div>{action}</li>
  );
  const others = ([[o.unassigned, `${to('officeRequests')}?unassigned=true&status=NEW,UNDER_REVIEW,INFO_REQUESTED`, d.unassigned], [o.approvals, to('officeAgents'), d.approvals], [o.late, `${to('officeTasks')}?view=table&late=true`, d.late_tasks]] as const).filter(([, , n]) => n);
  const empty = !queue.length && !tasks.length && !ratings.length && !letters.length;
  return (
    <>
      {empty && !others.length ? <p>{o.quiet}</p> : (
        <div className="desk">
          {requests.length > 0 && <Group title={o.newRequests} total={d.requests!.total} page={`${to('officeRequests')}?status=NEW`}>{requests.map((r) => line('request', r.reference, r.contact_name, <>{own(r.service)}, {r.location}{r.estimated_budget && `, ${f.money(r.estimated_budget)}`}<Sample on={r.is_demonstration} /></>, <time className="quiet small" dateTime={r.created_at}>{f.brief(r.created_at)}</time>))}</Group>}
          {visits.length > 0 && <Group title={o.waiting} total={d.reservations.total} page={`${to('officeAppointments')}?view=list&waiting=true`}>{visits.map((r) => line('reservation', r.reference, r.client_name, <><span className="inline-block first-letter:uppercase">{f.briefMoment(r.start)}</span>, {own(r.type)}<Sample on={r.is_demonstration} /></>, r.cancellation_requested ? <Mark tone="wait">{t.appointment.cancelAsked}</Mark> : <Do label={`${t.appointment.confirm}: ${r.client_name}`} step={() => api('POST', `/reservations/${r.reference}/confirm`, { message: null })} done={t.desk.confirmed}>{t.appointment.confirm}</Do>))}</Group>}
          {remarks.length > 0 && <Group title={o.remarks} total={d.complaints.total} page={`${to('officeRemarks')}?status=NEW`}>{remarks.map((r) => line('complaint', r.reference, r.subject, <>{r.client_name}{r.project_title && `, ${r.project_title}`}<Sample on={r.is_demonstration} /></>, <time className="quiet small" dateTime={r.created_at}>{f.brief(r.created_at)}</time>))}</Group>}
          {tasks.length > 0 && <Group title={o.review} total={d.reviews!.total} page={`${to('officeTasks')}?view=table&status=UNDER_REVIEW`}>{tasks.map((x) => <li key={x.id}><div><Link to={to('officeTask', String(x.id))}>{x.name}</Link><p className="quiet small">{x.project_title}{x.assignee_name && `, ${x.assignee_name}`}</p></div>{x.can_manage && <Do label={`${t.desk.finish}: ${x.name}`} step={() => api('POST', `/tasks/${x.id}/status`, { status: 'COMPLETED', version: x.version })}>{t.desk.finish}</Do>}</li>)}</Group>}
          {ratings.length > 0 && <Group title={o.ratings} total={d.ratings!.total} page={`${to('officeRatings')}?state=waiting`}>{ratings.map((x) => <li key={x.id}><div><Link to={to('officeProject', x.project_reference)}>{x.project_title}</Link><Sample on={x.is_demonstration} /><Stars value={x.stars} label={t.rating.outOf(x.stars)} /><Words x={x} /></div><Decide x={x} ready={x.project_is_public} /></li>)}</Group>}
          {letters.length > 0 && <Group title={o.enquiries} total={d.enquiries!.total} page={`${to('officeEnquiries')}?handled=false`}>{letters.map((x) => <li key={x.id}><div><b className="font-semibold">{x.name}</b><p className="max-w-[70ch] break-words whitespace-pre-wrap">{x.message}</p><p className="quiet small">{f.briefMoment(x.created_at)}</p></div><span className="actions"><a className="text-link" href={`mailto:${x.email}`}>{t.enquiry.answer}</a><Do label={`${t.enquiry.markHandled}: ${x.name}`} step={() => api('POST', `/enquiries/${x.id}/handled`, { handled: true })}>{t.enquiry.markHandled}</Do></span></li>)}</Group>}
          {others.length > 0 && <ul className="needs">{others.map(([name, link, n]) => <li key={name}><Link to={link}><b>{n}</b><span>{name}</span></Link></li>)}</ul>}
        </div>
      )}
      <Cases queue={open?.queue ?? []} at={open?.at ?? 0} onClose={() => setOpen(null)} onAt={(at, key) => setOpen((x) => x && { at, queue: key ? x.queue.map((c, i) => (i === at ? { ...c, key } : c)) : x.queue })} />
    </>
  );
}

export function Desk() {
  const { t } = useOffice(), desk = useDesk();
  return <Part title={t.overview.needs}><Loaded query={desk}>{(d) => <Waiting d={d} />}</Loaded></Part>;
}
