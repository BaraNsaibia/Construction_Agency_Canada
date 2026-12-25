import { useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import type { Schemas } from '../../api/client.ts';
import { Loaded } from '../account/Loaded.tsx';
import { addMonths, companyDay, monthDays } from '../portal/formats.ts';
import { Head, Meter, Panel, State, toneOf } from './kit.tsx';
import { Filters, List, toQuery, useFilters, type Column, type Filter } from './List.tsx';
import { NewTask, TASK_STATUSES, useMove, type Task, type TaskStatus } from './TaskPage.tsx';
import { Timeline } from './Timeline.tsx';
import { useGet, useOffice, type PageOf } from './use-office.ts';

const NAMES = ['q', 'project', 'assignee', 'mine', 'unassigned', 'status', 'priority', 'late', 'from', 'to'];
const VIEWS = ['board', 'table', 'calendar', 'timeline'] as const;

function Card({ task, onDrag }: { task: Task; onDrag: (task: Task | null) => void }) {
  const { t, f, to } = useOffice(), late = task.is_late;
  return (
    <li className="task-card" data-tone={toneOf(task)} draggable={task.can_report} onDragStart={(e) => { e.dataTransfer.setData('text/plain', String(task.id)); e.dataTransfer.effectAllowed = 'move'; onDrag(task); }} onDragEnd={() => onDrag(null)}>
      <Link to={to('officeTask', String(task.id))} draggable={false}>{task.name}</Link>
      <p className="quiet small">{task.project_title}</p>
      <p className="small flex flex-wrap justify-between gap-x-3"><span>{task.assignee_name ?? t.task.nobody}</span>{task.deadline && <span className={late ? 'font-bold' : 'quiet'}>{late ? `${t.common.late}, ${f.brief(task.deadline)}` : f.brief(task.deadline)}</span>}</p>
      {(task.completion_pct > 0 && task.status !== 'COMPLETED' || task.priority === 'HIGH' || task.priority === 'URGENT') && <p className="small mt-0.5 flex justify-between">{task.completion_pct > 0 && task.status !== 'COMPLETED' ? <Meter value={task.completion_pct} tone={toneOf(task)} /> : <span />}{(task.priority === 'HIGH' || task.priority === 'URGENT') && <b className="font-semibold">{t.priority[task.priority]}</b>}</p>}
    </li>
  );
}

function BoardColumn({ status, query, dragged, onDrag, onDrop }: { status: TaskStatus; query: string; dragged: Task | null; onDrag: (task: Task | null) => void; onDrop: () => void }) {
  const { t } = useOffice(), [over, setOver] = useState(false), can = dragged !== null && dragged.status !== status && (dragged.can_manage || status !== 'COMPLETED');
  const list = useGet<PageOf<Task>>(`/tasks?${query}${query && '&'}status=${status}&page_size=50&sort=${status === 'COMPLETED' ? '-deadline' : 'deadline'}`);
  return (
    <section data-over={(over && can) || undefined} data-can={can || undefined} onDragOver={(e) => { if (can) { e.preventDefault(); setOver(true); } }} onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver(false); }} onDrop={(e) => { e.preventDefault(); setOver(false); if (can) onDrop(); }}>
      <h2><span className="status" data-tone={toneOf({ status, is_late: false })}>{t.status.task[status]}</span><span className="quiet font-normal">{list.data?.total}</span></h2>
      <Loaded query={list}>{(page) => (page.items.length ? <><ul>{page.items.map((x) => <Card key={x.id} task={x} onDrag={onDrag} />)}</ul>{page.total > page.items.length && <p className="quiet small mt-2">{t.task.more(page.total - page.items.length)}</p>}</> : <p className="quiet small">{t.task.emptyColumn}</p>)}</Loaded>
    </section>
  );
}

function Board({ query }: { query: string }) {
  const { t } = useOffice(), [dragged, setDragged] = useState<Task | null>(null), { move, dialog } = useMove();
  return (
    <>
      <p className="quiet small mb-3 max-sm:hidden">{t.task.drag}</p>
      <div className="board" tabIndex={0} role="region" aria-label={t.task.views.board}>{TASK_STATUSES.map((s) => <BoardColumn key={s} status={s} query={query} dragged={dragged} onDrag={setDragged} onDrop={() => { const task = dragged!; setDragged(null); void move(task, s); }} />)}</div>
      {dialog}
    </>
  );
}

function Month({ query }: { query: string }) {
  const { t, f, to, lang } = useOffice(), { get, set } = useFilters(), today = companyDay(new Date()), month = /^\d{4}-\d{2}$/.test(get('month')) ? get('month') : today.slice(0, 7), days = monthDays(month), [day, setDay] = useState<string | null>(null);
  const list = useGet<PageOf<Task>>(`/tasks?${query}${query && '&'}from=${days[0]}&to=${days.at(-1)}&sort=deadline&page_size=100`);
  const due = (d: string) => (list.data?.items ?? []).filter((x) => x.deadline === d), names = new Intl.DateTimeFormat(`${lang}-CA`, { weekday: 'short', timeZone: 'UTC' });
  const Item = ({ x }: { x: Task }) => <li className="status" data-tone={toneOf(x)}><Link to={to('officeTask', String(x.id))} title={`${x.name}, ${x.project_title}, ${t.status.task[x.status]}`}>{x.name}</Link></li>;
  return (
    <>
      <div className="mb-3 flex flex-wrap items-center gap-4"><h2 className="first-letter:uppercase" aria-live="polite">{f.month(`${month}-01`)}</h2><div className="actions"><button type="button" className="button line" onClick={() => set({ month: addMonths(month, -1) })}>{t.common.previous}</button><button type="button" className="button line" onClick={() => set({ month: '' })}>{t.common.today}</button><button type="button" className="button line" onClick={() => set({ month: addMonths(month, 1) })}>{t.common.next}</button></div></div>
      <div className="table-scroll" tabIndex={0} role="region" aria-label={t.task.views.calendar}>
        <table className="month-table" aria-busy={list.isPending || undefined}>
          <thead><tr>{days.slice(0, 7).map((d) => <th key={d} scope="col">{names.format(new Date(d))}</th>)}</tr></thead>
          <tbody>{Array.from({ length: days.length / 7 }, (_, w) => (
            <tr key={w}>{days.slice(w * 7, w * 7 + 7).map((d) => { const tasks = due(d); return (
              <td key={d} data-off={!d.startsWith(month) || undefined} data-today={d === today || undefined}><time dateTime={d}>{Number(d.slice(8))}</time><ul>{tasks.slice(0, tasks.length > 4 ? 3 : 4).map((x) => <Item key={x.id} x={x} />)}</ul>{tasks.length > 4 && <button type="button" className="text-link small" onClick={() => setDay(d)}>{t.task.dayMore(tasks.length - 3)}</button>}</td>
            ); })}</tr>
          ))}</tbody>
        </table>
      </div>
      <Panel title={day ? f.fullDay(day) : ''} open={day !== null} onClose={() => setDay(null)}><ul className="grid gap-2">{day && due(day).map((x) => <Item key={x.id} x={x} />)}</ul></Panel>
    </>
  );
}

export function TasksPage() {
  const { t, f, to, manager } = useOffice(), x = t.task, [params] = useSearchParams(), { get, set } = useFilters();
  const view = VIEWS.find((v) => v === get('view')) ?? 'board', project = get('project');
  const projects = useGet<PageOf<Schemas['ProjectRow']>>('/projects?page_size=100&sort=title').data?.items ?? [], people = useGet<PageOf<Schemas['EmployeeRow']>>(manager ? '/employees?is_active=true&page_size=100&sort=name' : null).data?.items ?? [];
  const chosen = projects.find((p) => p.reference === project);
  const search: Filter = { kind: 'search', name: 'q', label: x.find }, ofProject: Filter = { kind: 'choice', name: 'project', label: x.project, options: projects.map((p) => [p.reference, p.title]) };
  const more: Filter[] = [
    ...(manager ? [{ kind: 'choice', name: 'assignee', label: x.assignee, options: people.map((p) => [String(p.id), p.name]) } as Filter] : []),
    { kind: 'choice', name: 'priority', label: x.priority, options: Object.entries(t.priority) }, { kind: 'flag', name: 'mine', label: x.mine }, { kind: 'flag', name: 'late', label: x.late },
    ...(manager ? [{ kind: 'flag', name: 'unassigned', label: x.unassigned } as Filter] : []),
  ];
  const status: Filter = { kind: 'choice', name: 'status', label: x.status, options: [['TODO,IN_PROGRESS,UNDER_REVIEW,BLOCKED', x.open], ...Object.entries(t.status.task) as [string, string][]] };
  // The calendar has its months. The board shows these two only while they hold something back, so nothing is hidden unsaid.
  const due: Filter[] = [{ kind: 'date', name: 'from', label: x.dueFrom }, { kind: 'date', name: 'to', label: x.dueUntil }];
  const columns: Column<Task>[] = [
    { name: 'name', label: x.name, sort: 'name', cell: (k) => <Link to={to('officeTask', String(k.id))}>{k.name}</Link> },
    { name: 'project', label: x.project, sort: 'project', hide: 'far', cell: (k) => k.project_title },
    { name: 'assignee', label: x.assignee, sort: 'assignee', hide: 'far', cell: (k) => k.assignee_name ?? <span className="quiet">{x.nobody}</span> },
    { name: 'priority', label: x.priority, sort: 'priority', hide: 'farther', cell: (k) => t.priority[k.priority] },
    { name: 'start', label: x.start, sort: 'start_date', nowrap: true, hide: 'farther', cell: (k) => (k.start_date ? f.brief(k.start_date) : '–') },
    { name: 'deadline', label: x.deadline, sort: 'deadline', nowrap: true, cell: (k) => (k.deadline ? f.brief(k.deadline) : '–') },
    { name: 'done', label: x.completion, sort: 'completion_pct', hide: 'farther', cell: (k) => <Meter value={k.completion_pct} tone={toneOf(k)} /> },
    { name: 'status', label: x.status, sort: 'status', cell: (k) => <State of="task" is={k.status} late={k.is_late} /> },
  ];
  // The board has a column for each status, so the filter for it belongs to the other views only.
  const query = toQuery(params, NAMES.filter((n) => (view !== 'board' || n !== 'status') && (view !== 'calendar' || (n !== 'from' && n !== 'to'))));
  return (
    <>
      <Head title={x.title}>{chosen?.membership === 'MANAGER' || (chosen && manager) ? <NewTask project={chosen.reference} /> : null}</Head>
      <div className="tabs" role="group" aria-label={x.view}>{VIEWS.map((v) => <button key={v} type="button" aria-pressed={view === v} onClick={() => set({ view: v === 'board' ? '' : v, status: '', month: '' })}>{x.views[v]}</button>)}</div>
      {view === 'table' ? <List path="/tasks" label={x.title} filters={[search, ofProject, status, ...more, ...due]} columns={columns} id={(k) => k.id} empty={x.empty} order="deadline" /> : (
        <>
          <Filters filters={view === 'timeline' ? [{ ...ofProject, all: x.chooseShort }] : view === 'calendar' ? [search, ofProject, status, ...more] : [search, ofProject, ...more, ...(get('from') || get('to') ? due : [])]} />
          {view === 'board' && <Board query={query} />}
          {view === 'calendar' && <Month query={query} />}
          {view === 'timeline' && (project ? <Timeline key={project} project={project} /> : <p>{x.chooseProject}</p>)}
        </>
      )}
    </>
  );
}
