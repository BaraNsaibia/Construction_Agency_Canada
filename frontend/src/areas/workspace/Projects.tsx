import { Link, useNavigate } from 'react-router';
import { api, type Schemas } from '../../api/client.ts';
import { FormButton, PEOPLE, ofClient, ofEmployee, type FieldSpec, type FormSpec } from './fields.tsx';
import { Head, Meter, Sample, State } from './kit.tsx';
import { List, type Column, type Filter } from './List.tsx';
import { useGet, useOffice } from './use-office.ts';

type Row = Schemas['ProjectRow'];
type Detail = Schemas['ProjectDetail'];

/** The fields that a new and an existing project share. The budget and the client are the administrator's to decide. */
export function useProjectFields() {
  const { t, own, admin } = useOffice(), p = t.project, services = useGet<Schemas['ServiceRow'][]>('/services').data ?? [];
  return (x?: Detail): FieldSpec[] => [
    { kind: 'text', name: 'title', label: p.name, value: x?.title, max: 160 },
    { kind: 'choice', name: 'category', label: p.category, value: x?.category, options: Object.entries(t.category) },
    { kind: 'choice', name: 'service', label: p.service, value: x?.service ?? '', optional: true, empty: t.common.none, options: services.filter((s) => s.is_active || s.code === x?.service).map((s) => [s.code, own(s)]) },
    { kind: 'text', name: 'location', label: p.place, value: x?.location, max: 200 },
    ...(admin ? [{ kind: 'lookup', name: 'client_id', label: p.client, path: '/clients', map: ofClient, optional: true, value: x?.client ? String(x.client.id) : '', shown: x?.client?.name } as FieldSpec] : []),
    { kind: 'date', name: 'start_date', label: p.start, value: x?.start_date ?? '', optional: true },
    { kind: 'date', name: 'deadline', label: p.deadline, value: x?.deadline ?? '', optional: true },
    ...(admin ? [{ kind: 'money', name: 'budget', label: p.budget, value: x?.budget ?? '', optional: true } as FieldSpec] : []),
    { kind: 'area', name: 'description', label: p.description, value: x?.description, optional: true, max: 4000 },
  ];
}

export function useNewProject(): () => FormSpec {
  const { t, to } = useOffice(), p = t.project, navigate = useNavigate(), fields = useProjectFields();
  return () => ({
    title: p.new, submit: t.common.add,
    fields: [...fields().slice(0, 5), { kind: 'lookup', name: 'manager_id', label: p.manager, path: `${PEOPLE}&role=PROJECT_MANAGER&role=ADMIN`, map: ofEmployee, optional: true }, ...fields().slice(5)],
    send: async (v) => { const made = await api<Schemas['Receipt']>('POST', '/projects', { ...v, client_id: v.client_id ? Number(v.client_id) : null, manager_id: v.manager_id ? Number(v.manager_id) : null }); navigate(to('officeProject', made.reference)); },
  });
}

export function ProjectsPage() {
  const { t, f, to, admin, manager } = useOffice(), p = t.project, spec = useNewProject();
  const filters: Filter[] = [
    { kind: 'search', name: 'q', label: p.find }, { kind: 'choice', name: 'status', label: p.status, options: Object.entries(t.status.project) }, { kind: 'choice', name: 'category', label: p.category, options: Object.entries(t.category) },
    { kind: 'flag', name: 'late', label: p.withLate }, ...(admin ? [{ kind: 'flag', name: 'archived', label: p.archived } as const] : []),
  ];
  const columns: Column<Row>[] = [
    { name: 'title', label: p.name, sort: 'title', cell: (x) => <><Link to={to('officeProject', x.reference)}>{x.title}</Link><Sample on={x.is_demonstration} /><span className="quiet small block">{x.reference}, {x.location}</span></> },
    { name: 'client', label: p.client, sort: 'client', hide: 'far', cell: (x) => x.client_name ?? <span className="quiet">{p.noClient}</span> },
    { name: 'manager', label: p.manager, hide: 'farther', cell: (x) => x.manager_name ?? <span className="quiet">{t.common.nobody}</span> },
    { name: 'progress', label: p.progress, sort: 'progress', cell: (x) => <Meter value={Number(x.progress_pct)} /> },
    { name: 'late', label: p.late, end: true, hide: 'farther', cell: (x) => (x.overdue_tasks ? <Link to={`${to('officeTasks')}?view=table&project=${x.reference}&late=true`}>{x.overdue_tasks}</Link> : '–') },
    ...(manager ? [{ name: 'budget', label: p.budget, end: true, nowrap: true, hide: 'farther', cell: (x) => (x.budget ? f.money(x.budget) : '–') } as Column<Row>] : []),
    { name: 'deadline', label: p.deadline, sort: 'deadline', nowrap: true, hide: 'far', cell: (x) => (x.deadline ? f.brief(x.deadline) : '–') },
    { name: 'status', label: p.status, sort: 'status', cell: (x) => <State of="project" is={x.status} /> },
  ];
  return (
    <>
      <Head title={p.title}>
        {admin && <FormButton className="button" spec={spec}>{p.new}</FormButton>}
      </Head>
      <List path="/projects" label={p.title} filters={filters} columns={columns} id={(x) => x.reference} empty={p.empty} order="-created_at" />
    </>
  );
}
