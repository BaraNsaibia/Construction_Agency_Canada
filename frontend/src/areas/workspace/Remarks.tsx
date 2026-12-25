import { Link, useParams } from 'react-router';
import { api, type Schemas } from '../../api/client.ts';
import { FileList } from './Files.tsx';
import { FormButton, PEOPLE, ofEmployee } from './fields.tsx';
import { Do, Facts, Found, Head, Mark, Part, Sample, State, TitleBlock } from './kit.tsx';
import { List, type Column, type Filter } from './List.tsx';
import { Talk } from './Talk.tsx';
import { useGet, useOffice } from './use-office.ts';

type Row = Schemas['StaffComplaint'];
type Detail = Schemas['StaffComplaintDetail'];
export type { Detail as RemarkDetail };

export function RemarksPage() {
  const { t, f, to, manager } = useOffice(), r = t.remark;
  const filters: Filter[] = [
    { kind: 'search', name: 'q', label: r.find }, { kind: 'choice', name: 'status', label: r.status, options: [['NEW,UNDER_REVIEW,IN_PROGRESS', r.unresolved], ...Object.entries(t.status.complaint) as [string, string][]] },
    { kind: 'choice', name: 'category', label: r.category, options: Object.entries(t.complaintCategory) }, ...(manager ? [{ kind: 'flag', name: 'unassigned', label: r.unassigned } as const] : []),
  ];
  const columns: Column<Row>[] = [
    { name: 'subject', label: r.subject, sort: 'subject', cell: (x) => <><Link to={to('officeRemark', x.reference)}>{x.subject}</Link><Sample on={x.is_demonstration} /><span className="quiet small block">{x.reference}</span></> },
    { name: 'client', label: r.client, sort: 'client', hide: 'far', cell: (x) => x.client_name }, { name: 'category', label: r.category, sort: 'category', hide: 'farther', cell: (x) => t.complaintCategory[x.category] },
    { name: 'project', label: r.project, hide: 'farther', cell: (x) => x.project_title ?? <span className="quiet">{r.noProject}</span> }, { name: 'assignee', label: r.assignee, hide: 'far', cell: (x) => x.assignee_name ?? <span className="quiet">{t.common.nobody}</span> },
    { name: 'received', label: r.received, sort: 'created_at', nowrap: true, hide: 'far', cell: (x) => f.brief(x.created_at) }, { name: 'status', label: r.status, sort: 'status', cell: (x) => <State of="complaint" is={x.status} /> },
  ];
  return <><Head title={r.title} /><List path="/complaints" label={r.title} filters={filters} columns={columns} id={(x) => x.reference} empty={r.empty} order="-created_at" /></>;
}

/** The next steps of a remark, as the server lists them. */
export function RemarkSteps({ x, row }: { x: Detail; row?: boolean }) {
  const { t } = useOffice(), r = t.remark, path = `/complaints/${x.reference}`;
  if (!x.next.length && !x.can_sort) return null;
  return (
    <div className={row ? 'actions' : 'action-list'}>
      {x.next.map((s, i) => <Do key={s} className={i ? 'button line' : 'button'} step={() => api('POST', `${path}/status`, { status: s, version: x.version })}>{['RESOLVED', 'CLOSED'].includes(x.status) && s !== 'CLOSED' ? r.reopen : r.step[s]}</Do>)}
      {x.can_sort && <FormButton spec={() => ({ title: r.sortTitle, submit: t.common.save, fields: [{ kind: 'lookup', name: 'assignee_id', label: r.assignee, path: PEOPLE, map: ofEmployee, value: x.assignee_id ? String(x.assignee_id) : '', shown: x.assignee_name ?? undefined, optional: true }, { kind: 'choice', name: 'category', label: r.category, value: x.category, options: Object.entries(t.complaintCategory) }], send: (v) => api('PATCH', path, { ...v, assignee_id: v.assignee_id ? Number(v.assignee_id) : null, version: x.version }) })}>{r.sort}</FormButton>}
    </div>
  );
}

export function RemarkPage() {
  const { t, f, to, manager } = useOffice(), r = t.remark, { slug = '' } = useParams(), path = `/complaints/${slug}`;
  return (
    <Found query={useGet<Detail>(path)}>{(x) => (
      <>
        <TitleBlock title={x.subject} line={<>{x.reference}<Sample on={x.is_demonstration} /></>} back={{ to: to('officeRemarks'), label: r.title }} cells={[
          [r.status, <State of="complaint" is={x.status} />], [r.category, t.complaintCategory[x.category]], [r.assignee, x.assignee_name ?? t.common.nobody], [r.project, x.project_reference ? <Link className="text-link" to={to('officeProject', x.project_reference)}>{x.project_title}</Link> : r.noProject], [r.received, f.briefMoment(x.created_at)],
        ]} />
        <div className="record">
          <div>
            <Part title={r.what}><p className="max-w-[80ch] whitespace-pre-wrap">{x.description}</p></Part>
            {x.documents.length > 0 && <Part title={t.common.files}><FileList files={x.documents} /></Part>}
            <Talk kind="complaints" reference={x.reference} closed={x.status === 'CLOSED'} />
          </div>
          <aside>
            {(x.next.length > 0 || x.can_sort) && <Part title={r.next}><RemarkSteps x={x} /></Part>}
            <Part title={r.client}><Facts items={[[t.client.name, manager ? <Link className="text-link" to={to('officeClient', String(x.client_id))}>{x.client_name}</Link> : x.client_name], [t.request.email, <a className="text-link" href={`mailto:${x.client_email}`}>{x.client_email}</a>], [t.request.phone, x.client_phone]]} /></Part>
            <Part title={r.history}><ol className="lines">{x.history.map((h, i) => <li key={i}><div><State of="complaint" is={h.status} /><p className="quiet small">{f.briefMoment(h.created_at)}{h.changed_by && `, ${h.changed_by}`}</p></div></li>)}</ol></Part>
          </aside>
        </div>
      </>
    )}</Found>
  );
}

export function EnquiriesPage() {
  const { t, f } = useOffice(), e = t.enquiry;
  const columns: Column<Schemas['Enquiry']>[] = [
    { name: 'from', label: t.client.name, cell: (x) => <><b className="font-semibold">{x.name}</b><span className="quiet small block">{x.email}{x.phone && `, ${x.phone}`}</span></> },
    { name: 'message', label: t.common.note, cell: (x) => <p className="max-w-[70ch] py-1 whitespace-pre-wrap break-words">{x.message}</p> },
    { name: 'when', label: t.remark.received, nowrap: true, hide: 'far', cell: (x) => f.briefMoment(x.created_at) },
    { name: 'state', label: e.state, cell: (x) => (x.handled_at ? <span title={e.by(x.handled_by ?? '', f.briefMoment(x.handled_at))}><Mark tone="good">{e.handled}</Mark></span> : <Mark tone="wait">{e.open}</Mark>) },
    { name: 'do', label: t.common.actions, end: true, cell: (x) => <span className="actions justify-end !gap-x-4"><a className="text-link" href={`mailto:${x.email}`}>{e.answer}</a><Do className="text-link" step={() => api('POST', `/enquiries/${x.id}/handled`, { handled: !x.handled_at })}>{x.handled_at ? e.reopen : e.markHandled}</Do></span> },
  ];
  return <><Head title={e.title} /><List path="/enquiries" label={e.title} filters={[{ kind: 'search', name: 'q', label: e.find }, { kind: 'choice', name: 'handled', label: e.state, options: [['false', e.open], ['true', e.handled]] }]} columns={columns} id={(x) => x.id} empty={e.empty} order="" /></>;
}
