import { useEffect, type ReactNode } from 'react';
import { Link } from 'react-router';
import type { Schemas } from '../../api/client.ts';
import { loadSite, useSite } from '../../content/live-site.ts';
import type { PageKey } from '../../i18n/paths.ts';
import { Loaded } from '../account/Loaded.tsx';
import { Bars, Months, Split, TASK_TONES, paceTone } from './charts.tsx';
import { Head, Meter, Part, State } from './kit.tsx';
import { TASK_STATUSES, type Task } from './TaskPage.tsx';
import { useGet, useOffice, useTotal, type PageOf } from './use-office.ts';

type Data = Schemas['Overview'];
type Count = keyof Schemas['Counts'];
const ENTITY: Record<string, PageKey> = { project: 'officeProject', request: 'officeRequest', complaint: 'officeRemark', quotation: 'officeQuotation', task: 'officeTask' };

/** What a new installation still lacks before clients can use it. Gone once all three are there. */
function FirstSteps() {
  const { t, to } = useOffice(), site = useSite(), o = t.overview;
  // Somebody may have just added what was missing.
  useEffect(loadSite, []);
  const open = ([[o.firstCompany, to('officeWebsite'), site.company], [o.firstServices, to('officeServices'), site.services.length], [o.firstHours, to('officeHours'), site.hours.length]] as const).filter(([, , there]) => !there);
  if (!site.loaded || !open.length) return null;
  return <Part title={o.first}><p className="quiet mb-3">{o.firstText}</p><ul className="lines">{open.map(([name, link]) => <li key={link}><Link to={link}>{name}</Link></li>)}</ul></Part>;
}

/** What waits for a decision or an answer. Lines without a number are left out. */
function Needs({ late }: { late: number }) {
  const { t, to, admin, manager } = useOffice(), o = t.overview;
  const lines: [string, string, number | undefined][] = [
    [o.newRequests, `${to('officeRequests')}?status=NEW`, useTotal(manager ? '/requests?status=NEW' : null)],
    [o.unassigned, `${to('officeRequests')}?unassigned=true&status=NEW,UNDER_REVIEW,INFO_REQUESTED`, useTotal(admin ? '/requests?unassigned=true&status=NEW&status=UNDER_REVIEW&status=INFO_REQUESTED' : null)],
    [o.waiting, `${to('officeAppointments')}?view=list&waiting=true`, useTotal('/reservations?waiting=true')],
    [o.remarks, `${to('officeRemarks')}?status=NEW`, useTotal('/complaints?status=NEW')],
    [o.ratings, `${to('officeRatings')}?state=waiting`, useTotal(admin ? '/ratings?state=waiting' : null)],
    [o.enquiries, `${to('officeEnquiries')}?handled=false`, useTotal(admin ? '/enquiries?handled=false' : null)],
    [o.approvals, to('officeAgents'), useTotal(admin ? '/assistant/actions?waiting=true' : null)],
    [o.review, `${to('officeTasks')}?view=table&status=UNDER_REVIEW`, useTotal(manager ? '/tasks?status=UNDER_REVIEW' : null)],
    [o.late, `${to('officeTasks')}?view=table&late=true`, late],
  ];
  const open = lines.filter(([, , n]) => n);
  return <Part title={o.needs}>{open.length ? <ul className="needs">{open.map(([name, link, n]) => <li key={name}><Link to={link}><b>{n}</b><span>{name}</span></Link></li>)}</ul> : <p>{o.quiet}</p>}</Part>;
}

function Mine() {
  const { t, f, to } = useOffice(), tasks = useGet<PageOf<Task>>('/tasks?mine=true&status=TODO&status=IN_PROGRESS&status=BLOCKED&status=UNDER_REVIEW&sort=deadline&page_size=8');
  return (
    <Part title={t.overview.mine} action={!!tasks.data?.total && <Link className="text-link" to={`${to('officeTasks')}?mine=true`}>{t.common.all}</Link>}>
      <Loaded query={tasks}>{(page) => (page.items.length ? <ul className="lines">{page.items.map((x) => <li key={x.id}><div><Link to={to('officeTask', String(x.id))}>{x.name}</Link><p className="quiet small">{x.project_title}{x.deadline && `, ${f.brief(x.deadline)}`}</p></div><State of="task" is={x.status} late={x.is_late} /></li>)}</ul> : <p className="quiet">{t.overview.noneMine}</p>)}</Loaded>
    </Part>
  );
}

/** The numbers of the company, set like a bill of quantities. Each one opens the records it counts. */
function Ledger({ counts }: { counts: Data['counts'] }) {
  const { t, f, to, manager } = useOffice(), o = t.overview;
  const link: Record<Count, string | null> = {
    pending_requests: manager ? `${to('officeRequests')}?status=NEW,UNDER_REVIEW,INFO_REQUESTED` : null, approved_requests: manager ? `${to('officeRequests')}?status=APPROVED` : null, upcoming_reservations: to('officeAppointments'), unresolved_complaints: `${to('officeRemarks')}?status=NEW,UNDER_REVIEW,IN_PROGRESS`,
    projects: to('officeProjects'), active_projects: `${to('officeProjects')}?status=IN_PROGRESS`, completed_projects: `${to('officeProjects')}?status=COMPLETED`, clients: manager ? to('officeClients') : null,
    tasks: `${to('officeTasks')}?view=table`, completed_tasks: `${to('officeTasks')}?view=table&status=COMPLETED`, overdue_tasks: `${to('officeTasks')}?view=table&late=true`, employees: manager ? to('officeEmployees') : null,
  };
  // Site employees do not see requests, so a count of zero would mislead them.
  const rows = (Object.keys(link) as Count[]).filter((k) => counts[k] !== null && (manager || !k.endsWith('_requests')));
  return <Part title={o.numbers}><ul className="ledger">{rows.map((k) => { const inside = <><span>{o.count[k]}</span><b>{f.number(counts[k]!)}</b></>; return <li key={k}>{link[k] ? <Link to={link[k]}>{inside}</Link> : <p>{inside}</p>}</li>; })}</ul></Part>;
}

const Question = ({ title, children }: { title: string; children: ReactNode }) => <Part title={title}>{children}</Part>;

function Content({ d }: { d: Data }) {
  const { t, f, to, admin, manager } = useOffice(), o = t.overview;
  return (
    <>
      <div className="overview">
        <div>
          {admin && <FirstSteps />}
          <Needs late={d.counts.overdue_tasks} />
          <Mine />
          <Part title={o.deadlines}>
            {d.deadlines.length ? <ul className="lines">{d.deadlines.map((x, i) => <li key={i}><div><Link to={x.task_id ? to('officeTask', String(x.task_id)) : `${to('officeProject', x.project_reference)}?tab=schedule`}>{x.title}</Link><p className="quiet small">{o.kind[x.kind]}{x.kind !== 'project' && `, ${x.project_title}`}</p></div><span className={x.due_on < d.today ? 'font-bold' : ''}>{f.brief(x.due_on)}</span></li>)}</ul> : <p className="quiet">{o.noDeadlines}</p>}
          </Part>
        </div>
        <Ledger counts={d.counts} />
      </div>
      <div className="questions">
        {manager && <Question title={o.months}><Months months={d.requests_by_month} /></Question>}
        <Question title={o.pace}>
          {d.pace.length ? (
            <>
              <p className="quiet small mb-2">{o.paceText}</p>
              <ul className="lines">{d.pace.map((p) => {
                const gap = p.time_pct === null ? null : Number(p.time_pct) - Number(p.progress_pct);
                return <li key={p.reference}><div><Link to={to('officeProject', p.reference)}>{p.title}</Link></div><span className="pace"><Meter value={Number(p.progress_pct)} mark={p.time_pct === null ? null : Number(p.time_pct)} tone={paceTone(p)} /><span className="quiet small">{gap === null ? o.noDates : Math.round(gap) > 0 ? o.behind(f.percent(gap)) : o.ahead}</span></span></li>;
              })}</ul>
            </>
          ) : <p className="quiet">{o.noPace}</p>}
        </Question>
        <Question title={o.tasks}><Split label={o.tasks} parts={TASK_STATUSES.map((s) => ({ key: s, name: t.status.task[s], value: d.tasks_by_status.find((x) => x.status === s)?.count ?? 0, color: TASK_TONES[s], to: `${to('officeTasks')}?view=table&status=${s}` }))} /></Question>
        <Question title={o.projects}>{d.projects_by_status.length ? <Bars label={o.projects} rows={d.projects_by_status.map((x) => ({ key: x.status, name: t.status.project[x.status], value: x.count, to: `${to('officeProjects')}?status=${x.status}` }))} /> : <p className="quiet">{o.none}</p>}</Question>
        <Question title={o.kinds}>{d.projects_by_category.length ? <Bars label={o.kinds} rows={d.projects_by_category.map((x) => ({ key: x.category, name: t.category[x.category], value: x.count, to: `${to('officeProjects')}?category=${x.category}` }))} /> : <p className="quiet">{o.none}</p>}</Question>
        {admin && d.activity && (
          <Part title={o.activity} action={<Link className="text-link" to={to('officeActivity')}>{t.nav.officeActivity}</Link>}>
            {d.activity.length ? <ul className="lines">{d.activity.map((x, i) => {
              const page = ENTITY[x.entity_type ?? ''], key = x.entity_type === 'task' ? x.entity_id && String(x.entity_id) : x.reference, text = t.activity.action[x.action] ?? x.action;
              return <li key={i}><div>{page && key ? <Link to={to(page, key)}>{text}</Link> : <span className="font-semibold">{text}</span>}<p className="quiet small">{x.by ?? o.system}{x.reference && `, ${x.reference}`}</p></div><time className="quiet small" dateTime={x.created_at}>{f.briefMoment(x.created_at)}</time></li>;
            })}</ul> : <p className="quiet">{o.noActivity}</p>}
          </Part>
        )}
      </div>
    </>
  );
}

export function OverviewPage() {
  const { t, f } = useOffice(), data = useGet<Data>('/analytics/overview');
  return <><Head title={t.overview.title} intro={data.data && <span className="block first-letter:uppercase">{f.fullDay(data.data.today)}</span>} /><Loaded query={data}>{(d) => <Content d={d} />}</Loaded></>;
}
