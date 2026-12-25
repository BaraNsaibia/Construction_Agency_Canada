import { Link, useParams } from 'react-router';
import { api, type Schemas } from '../../api/client.ts';
import { FormButton } from './fields.tsx';
import { Ask, Do, Facts, Found, Head, Mark, Part, Sample, State, TitleBlock } from './kit.tsx';
import { List, type Column, type Filter } from './List.tsx';
import { useGet, useOffice } from './use-office.ts';

type Row = Schemas['ClientRow'];
type Detail = Schemas['ClientDetail'];

export function AccountState({ of }: { of: { is_active: boolean; is_open: boolean } }) {
  const c = useOffice().t.client;
  return !of.is_active ? <Mark tone="bad">{c.inactive}</Mark> : of.is_open ? <Mark tone="good">{c.active}</Mark> : <Mark tone="wait">{c.notOpen}</Mark>;
}

/** Opens or closes an account. Closing signs the person out everywhere. */
export function AccountSwitch({ id, active, className = 'button line' }: { id: number; active: boolean; className?: string }) {
  const { t } = useOffice(), c = t.client;
  return active ? <Ask className={className} title={c.closeTitle} text={c.closeText} confirm={c.close} bad step={() => api('POST', `/users/${id}/deactivate`)}>{c.close}</Ask> : <Do className={className} step={() => api('POST', `/users/${id}/activate`)}>{c.reopen}</Do>;
}

export function ClientsPage() {
  const { t, f, to } = useOffice(), c = t.client;
  const filters: Filter[] = [
    { kind: 'search', name: 'q', label: c.find },
    { kind: 'choice', name: 'work', label: c.work, options: [['projects', c.withProject], ['requests', c.withRequest]] },
    { kind: 'choice', name: 'is_active', label: c.state, options: [['true', c.active], ['false', c.inactive]] },
  ];
  const columns: Column<Row>[] = [
    { name: 'name', label: c.name, sort: 'name', cell: (x) => <><Link to={to('officeClient', String(x.id))}>{x.name}</Link><Sample on={x.is_demonstration} /></> },
    { name: 'company', label: c.company, sort: 'company_name', hide: 'far', cell: (x) => x.company_name ?? '–' },
    { name: 'contact', label: c.contact, hide: 'farther', cell: (x) => <>{x.email}{x.phone && <span className="quiet small block">{x.phone}</span>}</> },
    { name: 'projects', label: c.projects, sort: 'active_projects', end: true, hide: 'far', cell: (x) => x.active_projects },
    { name: 'requests', label: c.requests, sort: 'open_requests', end: true, hide: 'far', cell: (x) => x.open_requests },
    { name: 'created', label: c.since, sort: 'created_at', nowrap: true, hide: 'farther', cell: (x) => f.brief(x.created_at) },
    { name: 'state', label: c.state, cell: (x) => <AccountState of={x} /> },
  ];
  return <><Head title={c.title} /><List path="/clients" label={c.title} filters={filters} columns={columns} id={(x) => x.id} empty={c.empty} order="name" /></>;
}

export function ClientPage() {
  const { t, f, to, own, admin } = useOffice(), c = t.client, { slug = '' } = useParams();
  return (
    <Found query={useGet<Detail>(`/clients/${slug}`)}>{(x) => {
      const link = { project: 'officeProject', request: 'officeRequest', complaint: 'officeRemark' } as const;
      return (
        <>
          <TitleBlock title={x.name} line={<>{x.company_name}<Sample on={x.is_demonstration} /></>} back={{ to: to('officeClients'), label: c.title }} cells={[[c.state, <AccountState of={x} />], [c.projects, x.active_projects], [c.requests, x.open_requests], [c.since, f.brief(x.created_at)]]} />
          <div className="record">
            <div>
              <Part title={t.project.title}>{x.projects.length ? <ul className="lines">{x.projects.map((p) => <li key={p.reference}><div><Link to={to('officeProject', p.reference)}>{p.title}</Link><p className="quiet small">{p.reference}, {f.percent(p.progress_pct)}</p></div><State of="project" is={p.status} /></li>)}</ul> : <p className="quiet">{c.nothing}</p>}</Part>
              <Part title={t.request.title}>{x.requests.length ? <ul className="lines">{x.requests.map((r) => <li key={r.reference}><div><Link to={to('officeRequest', r.reference)}>{r.reference}</Link><p className="quiet small">{r.location}, {f.brief(r.created_at)}</p></div><State of="request" is={r.status} /></li>)}</ul> : <p className="quiet">{c.nothing}</p>}</Part>
              <Part title={c.appointments}>{x.reservations.length ? <ul className="lines">{x.reservations.map((r) => <li key={r.reference}><div><Link to={`${to('officeAppointments')}?view=list&open=${r.reference}`}>{own({ name_en: r.type_en, name_fr: r.type_fr })}</Link><p className="quiet small">{f.briefMoment(r.start)}</p></div><State of="reservation" is={r.status} /></li>)}</ul> : <p className="quiet">{c.nothing}</p>}</Part>
              <Part title={c.remarks}>{x.complaints.length ? <ul className="lines">{x.complaints.map((r) => <li key={r.reference}><div><Link to={to('officeRemark', r.reference)}>{r.subject}</Link><p className="quiet small">{r.reference}, {f.brief(r.created_at)}</p></div><State of="complaint" is={r.status} /></li>)}</ul> : <p className="quiet">{c.nothing}</p>}</Part>
              <Part title={c.conversation}>{x.messages.length ? <ul className="lines">{x.messages.map((m, i) => <li key={i}><div><p className="small quiet"><b className="text-(--ink)">{m.author}</b>, {f.briefMoment(m.created_at)}, <Link className="text-link" to={to(link[m.kind], m.reference)}>{m.reference}</Link></p><p className="break-words whitespace-pre-wrap">{m.body}</p></div></li>)}</ul> : <p className="quiet">{c.nothing}</p>}</Part>
            </div>
            <aside>
              <Part title={c.contact}><Facts items={[[t.request.email, <a className="text-link" href={`mailto:${x.email}`}>{x.email}</a>], [t.request.phone, x.phone && <a className="text-link" href={`tel:${x.phone}`}>{x.phone}</a>], [c.address, x.address], [c.language, c.languages[x.language]]]} /></Part>
              {x.can_edit && admin && (
                <Part title={t.common.actions}>
                  <div className="action-list">
                    <FormButton spec={() => ({
                      title: c.edit, submit: t.common.save, send: (v) => api('PATCH', `/clients/${x.id}`, v),
                      fields: [
                        { kind: 'text', name: 'name', label: c.name, value: x.name, max: 120 }, { kind: 'text', name: 'company_name', label: c.company, value: x.company_name ?? '', optional: true, max: 160 },
                        { kind: 'tel', name: 'phone', label: t.request.phone, value: x.phone ?? '', optional: true, max: 30 }, { kind: 'text', name: 'address', label: c.address, value: x.address ?? '', optional: true, max: 200 },
                        { kind: 'choice', name: 'language', label: c.language, value: x.language, options: Object.entries(c.languages) },
                      ],
                    })}>{c.edit}</FormButton>
                    <AccountSwitch id={x.user_id} active={x.is_active} />
                  </div>
                </Part>
              )}
            </aside>
          </div>
        </>
      );
    }}</Found>
  );
}
