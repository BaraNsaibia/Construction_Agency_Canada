import { Link, useNavigate, useParams } from 'react-router';
import { api, type Schemas } from '../../api/client.ts';
import { FileList } from './Files.tsx';
import { FormButton, PEOPLE, ofEmployee, type FieldSpec } from './fields.tsx';
import { Do, Facts, Found, Head, Part, Sample, State, TitleBlock } from './kit.tsx';
import { List, type Column, type Filter } from './List.tsx';
import { Talk } from './Talk.tsx';
import { useGet, useOffice } from './use-office.ts';

type Row = Schemas['StaffRequest'];
type Detail = Schemas['StaffRequestDetail'];
export type { Detail as RequestDetail };
const pairs = <K extends string>(names: Record<K, string>) => Object.entries(names) as [string, string][];

export function RequestsPage() {
  const { t, f, to, own, admin } = useOffice(), r = t.request, services = useGet<Schemas['ServiceRow'][]>('/services').data ?? [];
  const filters: Filter[] = [
    { kind: 'search', name: 'q', label: r.find },
    { kind: 'choice', name: 'status', label: r.status, options: [['NEW,UNDER_REVIEW,INFO_REQUESTED', r.open], ...pairs(t.status.request)] },
    { kind: 'choice', name: 'service', label: r.service, options: services.map((s) => [s.code, own(s)]) },
    ...(admin ? [{ kind: 'flag', name: 'unassigned', label: r.unassigned } as const] : []),
  ];
  const columns: Column<Row>[] = [
    { name: 'reference', label: r.reference, nowrap: true, cell: (x) => <Link to={to('officeRequest', x.reference)}>{x.reference}</Link> },
    { name: 'contact', label: r.contact, sort: 'contact_name', cell: (x) => <>{x.contact_name}<Sample on={x.is_demonstration} />{x.company_name && <span className="quiet small block">{x.company_name}</span>}</> },
    { name: 'service', label: r.service, hide: 'far', cell: (x) => own(x.service) },
    { name: 'location', label: r.place, sort: 'location', hide: 'farther', cell: (x) => x.location },
    { name: 'budget', label: r.budget, sort: 'estimated_budget', end: true, hide: 'farther', nowrap: true, cell: (x) => (x.estimated_budget ? f.money(x.estimated_budget) : '–') },
    { name: 'manager', label: r.manager, hide: 'far', cell: (x) => x.manager_name ?? <span className="quiet">{t.common.nobody}</span> },
    { name: 'created', label: r.received, sort: 'created_at', nowrap: true, hide: 'far', cell: (x) => f.brief(x.created_at) },
    { name: 'status', label: r.status, sort: 'status', cell: (x) => <State of="request" is={x.status} /> },
  ];
  return <><Head title={r.title} /><List path="/requests" label={r.title} filters={filters} columns={columns} id={(x) => x.reference} empty={r.empty} order="-created_at" /></>;
}

/** The steps that this person may take now. The server lists them, so the page never offers one that would be refused. */
export function Steps({ r, row }: { r: Detail; row?: boolean }) {
  const { t, own, to } = useOffice(), x = t.request, navigate = useNavigate(), path = `/requests/${r.reference}`, version = r.version;
  const words = (name: string, label: string, optional = false): FieldSpec => ({ kind: 'area', name, label, hint: t.common.messageHint, optional, max: 2000 });
  const can = (step: Detail['actions'][number]) => r.actions.includes(step);
  const main = can('convert') ? 'convert' : can('approve') ? 'approve' : 'review', look = (step: string) => (step === main ? 'button' : 'button line');
  return (
    <div className={row ? 'actions' : 'action-list'}>
      {can('review') && <Do className={look('review')} step={() => api('POST', `${path}/status`, { status: 'UNDER_REVIEW' })}>{x.review}</Do>}
      {can('approve') && <FormButton className={look('approve')} spec={() => ({ title: x.approveTitle, intro: x.approveText, submit: x.approve, fields: [words('message', t.common.message, true)], send: (v) => api('POST', `${path}/approve`, { ...v, version }) })}>{x.approve}</FormButton>}
      {can('convert') && (
        <FormButton className={look('convert')} spec={() => ({
          title: x.convertTitle, intro: x.convertText, submit: x.convert, done: t.common.done,
          fields: [
            { kind: 'text', name: 'title', label: t.project.name, max: 160 },
            { kind: 'choice', name: 'category', label: t.project.category, options: pairs(t.category) },
            { kind: 'text', name: 'location', label: t.project.place, value: r.location, max: 200 },
            { kind: 'lookup', name: 'manager_id', label: t.project.manager, path: PEOPLE, map: ofEmployee, value: r.manager_id ? String(r.manager_id) : '', shown: r.manager_name ?? undefined },
            { kind: 'date', name: 'start_date', label: t.project.start, value: r.desired_start ?? '', optional: true },
            { kind: 'date', name: 'deadline', label: t.project.deadline, optional: true },
            { kind: 'money', name: 'budget', label: t.project.budget, value: r.estimated_budget ?? '', optional: true },
            { kind: 'area', name: 'description', label: t.project.description, value: r.description, optional: true, max: 4000 },
          ],
          send: async (v) => { const made = await api<Schemas['Receipt']>('POST', `${path}/convert`, { ...v, service: r.service.code, manager_id: v.manager_id ? Number(v.manager_id) : null, version }); navigate(to('officeProject', made.reference)); },
        })}>{x.convert}</FormButton>
      )}
      {can('quote') && <Do step={async () => { const made = await api<Schemas['Receipt']>('POST', `${path}/quotations`, {}); navigate(to('officeQuotation', made.reference)); }} done={t.status.quotation.DRAFT}>{x.quote}</Do>}
      {can('ask') && <FormButton spec={() => ({ title: x.askTitle, submit: x.ask, fields: [words('message', x.question)], send: (v) => api('POST', `${path}/status`, { ...v, status: 'INFO_REQUESTED' }) })}>{x.ask}</FormButton>}
      {can('assign') && <FormButton spec={() => ({ title: x.assignTitle, intro: x.assignHint, submit: t.common.save, fields: [{ kind: 'lookup', name: 'employee_id', label: x.manager, path: `${PEOPLE}&role=PROJECT_MANAGER&role=ADMIN`, map: ofEmployee, value: r.manager_id ? String(r.manager_id) : '', shown: r.manager_name ?? undefined, optional: true }], send: (v) => api('POST', `${path}/assign`, { employee_id: v.employee_id ? Number(v.employee_id) : null }) })}>{x.assign}</FormButton>}
      {can('reject') && <FormButton spec={() => ({ title: x.rejectTitle, intro: x.rejectText, submit: x.reject, fields: [words('message', x.reason)], send: (v) => api('POST', `${path}/reject`, { ...v, version }) })}>{x.reject}</FormButton>}
      {r.actions.length === 0 && r.project_reference && <Link className="button" to={to('officeProject', r.project_reference)}>{t.common.openIn(own({ name_en: 'the project', name_fr: 'le projet' }))}</Link>}
    </div>
  );
}

export function RequestPage() {
  const { t, f, to, own, manager } = useOffice(), x = t.request, { slug = '' } = useParams();
  return (
    <Found query={useGet<Detail>(`/requests/${slug}`)}>{(r) => (
      <>
        <TitleBlock title={own(r.service)} line={<>{r.location}<Sample on={r.is_demonstration} /></>} back={{ to: to('officeRequests'), label: x.title }} cells={[
          [x.reference, r.reference], [x.status, <State of="request" is={r.status} />], [x.budget, r.estimated_budget && f.money(r.estimated_budget)], [x.start, r.desired_start && f.brief(r.desired_start)], [x.manager, r.manager_name ?? t.common.nobody], [x.received, f.brief(r.created_at)],
        ]} />
        <div className="record">
          <div>
            <Part title={x.what}>
              <p className="max-w-[80ch] whitespace-pre-wrap">{r.description}</p>
              <div className="mt-4"><Facts items={[[x.type, r.construction_type], [x.more, r.additional_requirements], [x.appointment, r.preferred_appointment && f.moment(r.preferred_appointment)]]} /></div>
            </Part>
            <Part title={t.common.files}>{r.documents.length ? <FileList files={r.documents} /> : <p className="quiet">{x.noFiles}</p>}</Part>
            <Part title={x.quotations}>
              {r.quotations.length ? <ul className="lines">{r.quotations.map((q) => <li key={q.reference}><div><Link to={to('officeQuotation', q.reference)}>{q.reference}</Link><p className="quiet small">{q.is_preliminary ? t.quotation.preliminary : t.quotation.official}, {f.cents(q.total)}</p></div><State of="quotation" is={q.status} /></li>)}</ul> : <p className="quiet">{x.noQuotations}</p>}
            </Part>
            {r.has_account ? <Talk kind="requests" reference={r.reference} closed={['REJECTED', 'CANCELLED'].includes(r.status)} /> : <Part title={t.talk.messages}><p>{x.noAccount}</p><p className="mt-3"><a className="button line" href={`mailto:${r.contact_email}?subject=${encodeURIComponent(r.reference)}`}>{t.enquiry.answer}</a></p></Part>}
          </div>
          <aside>
            <Part title={t.common.actions}><Steps r={r} /></Part>
            <Part title={x.client}>
              <Facts items={[
                [t.client.name, r.client_id && manager ? <Link className="text-link" to={to('officeClient', String(r.client_id))}>{r.contact_name}</Link> : r.contact_name], [t.client.company, r.company_name],
                [x.email, <a className="text-link" href={`mailto:${r.contact_email}`}>{r.contact_email}</a>], [x.phone, r.contact_phone ? <a className="text-link" href={`tel:${r.contact_phone}`}>{r.contact_phone}</a> : x.noPhone],
                [x.project, r.project_reference && <Link className="text-link" to={to('officeProject', r.project_reference)}>{r.project_reference}</Link>],
              ]} />
            </Part>
            <Part title={t.common.history}>
              <ol className="lines">{r.history.map((h, i) => <li key={i}><div><State of="request" is={h.status} />{h.message && <p className="mt-1 whitespace-pre-wrap">{h.message}</p>}<p className="quiet small">{f.briefMoment(h.created_at)} {h.changed_by ? x.by(h.changed_by) : x.client_step}</p></div></li>)}</ol>
            </Part>
          </aside>
        </div>
      </>
    )}</Found>
  );
}
