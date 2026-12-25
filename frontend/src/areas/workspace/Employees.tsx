import { Link, useParams } from 'react-router';
import { api, type Schemas } from '../../api/client.ts';
import { AccountState, AccountSwitch } from './Clients.tsx';
import { FormButton, type FormSpec } from './fields.tsx';
import { Facts, Found, Head, Meter, Part, Sample, State, TitleBlock } from './kit.tsx';
import { List, type Column, type Filter } from './List.tsx';
import { useGet, useOffice } from './use-office.ts';

type Row = Schemas['EmployeeRow'];
type Detail = Schemas['EmployeeDetail'];
const STAFF = ['EMPLOYEE', 'PROJECT_MANAGER', 'ADMIN'] as const;

/** Opens an account for a colleague. They choose their own password through the link in the email. */
export function useInvite(): () => FormSpec {
  const { t, lang } = useOffice(), e = t.employee;
  return () => ({
    title: e.invite, intro: e.inviteText, submit: e.invite, done: t.common.done, send: (v) => api('POST', '/users', v),
    fields: [
      { kind: 'text', name: 'full_name', label: e.name, max: 120 }, { kind: 'email', name: 'email', label: t.user.email, max: 254 }, { kind: 'text', name: 'job_title', label: e.job, max: 120 },
      { kind: 'choice', name: 'role', label: e.role, hint: e.roleText, value: 'EMPLOYEE', options: STAFF.map((r) => [r, t.role[r]]) }, { kind: 'tel', name: 'phone', label: t.request.phone, optional: true, max: 30 },
      { kind: 'choice', name: 'language', label: t.client.language, value: lang, options: Object.entries(t.client.languages) },
    ],
  });
}
export const Invite = () => <FormButton className="button" spec={useInvite()}>{useOffice().t.employee.invite}</FormButton>;
export function ChangeRole({ user, name, role, className = 'button line' }: { user: number; name: string; role: Schemas['Me']['role']; className?: string }) {
  const { t } = useOffice(), e = t.employee;
  return <FormButton className={className} label={`${e.changeRole}: ${name}`} spec={() => ({ title: e.changeRole, intro: e.roleText, submit: t.common.save, fields: [{ kind: 'choice', name: 'role', label: name, value: role, options: STAFF.map((r) => [r, t.role[r]]) }], send: (v) => api('POST', `/users/${user}/role`, v) })}>{e.changeRole}</FormButton>;
}

function Load({ hours, capacity }: { hours: string; capacity: string }) {
  const { t, f } = useOffice(), share = Number(capacity) ? (Number(hours) / Number(capacity)) * 100 : 0;
  return <Meter value={share} tone={share > 100 ? 'late' : undefined} label={t.employee.loadOf(f.number(hours), f.number(capacity))} />;
}

export function EmployeesPage() {
  const { t, to, admin } = useOffice(), e = t.employee;
  const filters: Filter[] = [{ kind: 'search', name: 'q', label: e.find }, { kind: 'choice', name: 'role', label: e.role, options: STAFF.map((r) => [r, t.role[r]]) }, { kind: 'choice', name: 'is_active', label: t.client.state, options: [['true', t.client.active], ['false', t.client.inactive]] }];
  const columns: Column<Row>[] = [
    { name: 'name', label: e.name, sort: 'name', cell: (x) => <><Link to={to('officeEmployee', String(x.id))}>{x.name}</Link><Sample on={x.is_demonstration} /><span className="quiet small block">{x.job_title}</span></> },
    { name: 'role', label: e.role, hide: 'farther', cell: (x) => t.role[x.role] }, { name: 'skills', label: e.skills, hide: 'farther', cell: (x) => <span className="block max-w-[28ch]">{x.skills.join(', ') || '–'}</span> },
    { name: 'projects', label: e.projects, sort: 'projects', end: true, hide: 'far', cell: (x) => x.projects }, { name: 'open', label: e.open, sort: 'open_tasks', end: true, hide: 'far', cell: (x) => x.open_tasks }, { name: 'late', label: e.late, end: true, hide: 'far', cell: (x) => x.late_tasks || '–' },
    { name: 'load', label: e.load, cell: (x) => <Load hours={x.this_week} capacity={x.weekly_capacity_hours} /> }, { name: 'state', label: t.client.state, hide: 'farther', cell: (x) => <AccountState of={x} /> },
  ];
  return <><Head title={e.title}>{admin && <Invite />}</Head><List path="/employees" label={e.title} filters={filters} columns={columns} id={(x) => x.id} empty={e.empty} order="name" /></>;
}

/** Planned hours of each week against the hours this person works. */
function Weeks({ x }: { x: Detail }) {
  const { t, f } = useOffice(), e = t.employee, capacity = Number(x.weekly_capacity_hours), top = Math.max(capacity * 1.25, ...x.weeks.map((w) => Number(w.hours)), 1);
  return (
    <div className="weeks">
      <div className="limit" style={{ bottom: `calc(1.6rem + (100% - 3.1rem) * ${capacity / top})` }}><span>{f.number(capacity)} h</span></div>
      {x.weeks.map((w) => { const h = Number(w.hours), over = h > capacity; return (
        <div key={w.monday} title={`${e.week} ${f.brief(w.monday)}: ${f.number(h)} h`}><span className="small">{f.number(h)}{over && ` (+${f.number(h - capacity)})`}</span><i style={{ height: `calc((100% - 3.1rem) * ${h / top})`, background: over ? 'var(--s-late)' : '#2a6a9c' }} /><time className="quiet small" dateTime={w.monday}>{f.brief(w.monday)}</time></div>
      ); })}
    </div>
  );
}

export function EmployeePage() {
  const { t, f, to, own, admin } = useOffice(), e = t.employee, { slug = '' } = useParams();
  return (
    <Found query={useGet<Detail>(`/employees/${slug}`)}>{(x) => (
      <>
        <TitleBlock title={x.name} line={<>{x.job_title}<Sample on={x.is_demonstration} /></>} back={{ to: to('officeEmployees'), label: e.title }} cells={[[e.role, t.role[x.role]], [t.client.state, <AccountState of={x} />], [e.open, x.open_tasks], [e.late, x.late_tasks], [e.load, <Load hours={x.this_week} capacity={x.weekly_capacity_hours} />]]} />
        <div className="record">
          <div>
            <Part title={e.weeks}><Weeks x={x} />{x.unplanned_tasks > 0 && <p className="quiet small mt-3">{e.unplanned(x.unplanned_tasks)}</p>}</Part>
            <Part title={e.tasks} action={<Link className="text-link" to={`${to('officeTasks')}?view=table&assignee=${x.id}`}>{t.common.all}</Link>}>{x.tasks.length ? <ul className="lines">{x.tasks.map((k) => <li key={k.id}><div><Link to={to('officeTask', String(k.id))}>{k.name}</Link><p className="quiet small">{k.project_title}{k.deadline && `, ${f.brief(k.deadline)}`}</p></div><State of="task" is={k.status} late={k.is_late} /></li>)}</ul> : <p className="quiet">{e.noTasks}</p>}</Part>
            <Part title={e.onProjects}>{x.on_projects.length ? <ul className="lines">{x.on_projects.map((p) => <li key={p.reference}><div><Link to={to('officeProject', p.reference)}>{p.title}</Link><p className="quiet small">{t.memberRole[p.role]}</p></div><State of="project" is={p.status} /></li>)}</ul> : <p className="quiet">{e.noProjects}</p>}</Part>
          </div>
          <aside>
            {admin && x.can_edit && (
              <Part title={t.common.actions}>
                <div className="action-list">
                  <FormButton spec={() => ({
                    title: e.edit, submit: t.common.save, send: (v) => api('PATCH', `/employees/${x.id}`, { ...v, skills: String(v.skills ?? '').split(',').map((s) => s.trim()).filter(Boolean) }),
                    fields: [
                      { kind: 'text', name: 'name', label: e.name, value: x.name, max: 120 }, { kind: 'text', name: 'job_title', label: e.job, value: x.job_title, max: 120 }, { kind: 'tel', name: 'phone', label: t.request.phone, value: x.phone ?? '', optional: true, max: 30 },
                      { kind: 'text', name: 'skills', label: e.skills, hint: e.skillsHint, value: x.skills.join(', '), optional: true, max: 600 }, { kind: 'number', name: 'weekly_capacity_hours', label: e.capacity, value: f.number(x.weekly_capacity_hours) }, { kind: 'check', name: 'takes_appointments', label: e.takes, value: String(x.takes_appointments) },
                    ],
                  })}>{e.edit}</FormButton>
                  <ChangeRole user={x.user_id} name={x.name} role={x.role} />
                  <AccountSwitch id={x.user_id} active={x.is_active} />
                </div>
              </Part>
            )}
            <Part title={t.common.details}><Facts items={[[t.request.email, <a className="text-link" href={`mailto:${x.email}`}>{x.email}</a>], [t.request.phone, x.phone && <a className="text-link" href={`tel:${x.phone}`}>{x.phone}</a>], [e.skills, x.skills.join(', ')], [e.capacity, f.number(x.weekly_capacity_hours)], [t.setup.clientsBook, x.takes_appointments ? t.common.yes : t.common.no]]} /></Part>
            <Part title={e.appointments}>{x.appointments.length ? <ul className="lines">{x.appointments.map((r) => <li key={r.reference}><div><Link to={`${to('officeAppointments')}?open=${r.reference}`} className="first-letter:uppercase">{f.briefMoment(r.start)}</Link><p className="quiet small">{own({ name_en: r.type_en, name_fr: r.type_fr })}</p></div></li>)}</ul> : <p className="quiet">{e.noAppointments}</p>}</Part>
          </aside>
        </div>
      </>
    )}</Found>
  );
}
