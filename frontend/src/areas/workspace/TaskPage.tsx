import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { api, type Schemas } from '../../api/client.ts';
import { FileList } from './Files.tsx';
import { FormButton, FormPanel, Lookup, ofTask, type FieldSpec, type FormSpec, type Sent } from './fields.tsx';
import { Ask, Do, Facts, Found, Meter, Part, State, TitleBlock, toneOf } from './kit.tsx';
import { useAct, useGet, useOffice } from './use-office.ts';

export type Task = Schemas['TaskRow'];
type Detail = Schemas['TaskDetail'];
export type TaskStatus = Task['status'];
export const TASK_STATUSES: TaskStatus[] = ['TODO', 'IN_PROGRESS', 'UNDER_REVIEW', 'BLOCKED', 'COMPLETED'];

const numbers = (v: Sent) => ({ ...v, milestone_id: v.milestone_id ? Number(v.milestone_id) : null, assignee_id: v.assignee_id ? Number(v.assignee_id) : null });

/** The fields of a task. Its people and milestones are those of its project. */
export function useTaskFields(project: string | null) {
  const { t, f } = useOffice(), x = t.task, detail = useGet<Schemas['ProjectDetail']>(project && `/projects/${project}`).data;
  return (task?: Detail): FieldSpec[] => [
    { kind: 'text', name: 'name', label: x.name, value: task?.name, max: 160 },
    { kind: 'area', name: 'description', label: x.description, value: task?.description, optional: true, max: 4000 },
    { kind: 'choice', name: 'assignee_id', label: x.assignee, value: String(task?.assignee_id ?? ''), optional: true, empty: x.nobody, options: (detail?.members ?? []).filter((m) => m.is_active || m.employee_id === task?.assignee_id).map((m) => [String(m.employee_id), `${m.name}, ${m.job_title}`]) },
    { kind: 'choice', name: 'priority', label: x.priority, value: task?.priority ?? 'NORMAL', options: Object.entries(t.priority) },
    { kind: 'date', name: 'start_date', label: x.start, value: task?.start_date ?? '', optional: true },
    { kind: 'date', name: 'deadline', label: x.deadline, value: task?.deadline ?? '', optional: true },
    { kind: 'number', name: 'estimated_hours', label: x.hours, value: task?.estimated_hours ? f.number(task.estimated_hours) : '', optional: true },
    { kind: 'choice', name: 'milestone_id', label: x.milestone, value: String(task?.milestone_id ?? ''), optional: true, empty: t.common.none, options: (detail?.milestones ?? []).map((m) => [String(m.id), m.title]) },
    { kind: 'number', name: 'weight', label: x.weight, hint: x.weightHint, value: task?.weight ? f.number(task.weight) : '', optional: true },
    { kind: 'check', name: 'client_visible', label: x.visible, value: String(task?.client_visible ?? false) },
  ];
}

export function useNewTask(project: string): () => FormSpec {
  const { t, to } = useOffice(), navigate = useNavigate(), fields = useTaskFields(project);
  return () => ({ title: t.task.new, submit: t.common.add, fields: fields(), send: async (v) => { const made = await api<Schemas['Created']>('POST', '/tasks', { ...numbers(v), project }); navigate(to('officeTask', String(made.id))); } });
}
export const NewTask = ({ project, className = 'button' }: { project: string; className?: string }) => <FormButton className={className} spec={useNewTask(project)}>{useOffice().t.task.new}</FormButton>;

/** Changes the status of a task. Two changes need a word first: why it is blocked, and how much of completed work has to be done again. */
export function useMove() {
  const { t } = useOffice(), x = t.task, act = useAct(), [ask, setAsk] = useState<{ task: Task; status: TaskStatus } | null>(null);
  const send = (task: Task, body: Partial<Schemas['TaskMove']>) => api('POST', `/tasks/${task.id}/status`, { status: task.status, version: task.version, ...body });
  const move = async (task: Task, status: TaskStatus) => {
    if (status === task.status) return true;
    if (status === 'BLOCKED' || (task.status === 'COMPLETED' && status === 'IN_PROGRESS')) { setAsk({ task, status }); return false; }
    return act(() => send(task, { status }));
  };
  const spec = (): FormSpec => (ask!.status === 'BLOCKED'
    ? { title: x.blockTitle, submit: x.moveTo(t.status.task.BLOCKED), fields: [{ kind: 'area', name: 'blocked_reason', label: x.reason, max: 1000 }], send: (v) => send(ask!.task, { status: 'BLOCKED', blocked_reason: String(v.blocked_reason) }) }
    : { title: x.reopenTitle, intro: x.reopenText, submit: x.moveTo(t.status.task.IN_PROGRESS), fields: [{ kind: 'number', name: 'completion_pct', label: x.reopenDone }], send: (v) => send(ask!.task, { status: 'IN_PROGRESS', completion_pct: Math.round(Number(v.completion_pct)) }) });
  return { move, send, dialog: <FormPanel open={ask !== null} spec={spec} onClose={() => setAsk(null)} /> };
}

function Progress({ task }: { task: Detail }) {
  const { t, f } = useOffice(), x = t.task, { move, send, dialog } = useMove(), act = useAct(), [value, setValue] = useState(String(task.completion_pct));
  const open = task.status !== 'COMPLETED' && task.status !== 'TODO';
  return (
    <div className="grid gap-4">
      <div className="choices" role="group" aria-label={x.move}>
        {TASK_STATUSES.map((s) => <button key={s} type="button" aria-pressed={task.status === s} disabled={!task.can_manage && (s === 'COMPLETED' || task.status === 'COMPLETED')} onClick={() => void move(task, s)}>{t.status.task[s]}</button>)}
      </div>
      {open && (
        <form className="flex flex-wrap items-end gap-3" onSubmit={(e) => { e.preventDefault(); void act(() => send(task, { completion_pct: Number(value), blocked_reason: task.blocked_reason })); }}>
          <label className="grid gap-1 font-semibold">{x.report}<span className="flex items-center gap-3"><input type="range" min={0} max={100} step={5} value={value} onChange={(e) => setValue(e.target.value)} className="w-48" /><output className="w-12 text-right">{f.percent(value)}</output></span></label>
          {Number(value) !== task.completion_pct && <button type="submit" className="button">{t.common.save}</button>}
        </form>
      )}
      {dialog}
    </div>
  );
}

function Dependencies({ task }: { task: Detail }) {
  const { t, to } = useOffice(), x = t.task, act = useAct(), ids = task.predecessors.map((p) => p.id);
  const put = (predecessors: number[]) => act(() => api('PATCH', `/tasks/${task.id}`, { predecessors, version: task.version }));
  return (
    <div className="grid gap-4">
      {task.predecessors.length > 0 ? <ul className="lines">{task.predecessors.map((p) => <li key={p.id}><div><Link to={to('officeTask', String(p.id))}>{p.name}</Link></div><State of="task" is={p.status} />{task.can_manage && <Do className="text-link" label={x.noDependency(p.name)} step={() => api('PATCH', `/tasks/${task.id}`, { predecessors: ids.filter((i) => i !== p.id), version: task.version })}>{t.common.remove}</Do>}</li>)}</ul> : <p className="quiet">{x.noDependencies}</p>}
      {task.can_manage && <div className="max-w-md"><Lookup label={x.addPredecessor} path={`/tasks?project=${task.project_reference}`} map={ofTask} chosen={null} onChoose={(found) => { if (found && !ids.includes(Number(found.value))) void put([...ids, Number(found.value)]); }} /></div>}
      {task.successors.length > 0 && <div><h3 className="mb-1">{x.successors}</h3><ul className="lines">{task.successors.map((s) => <li key={s.id}><div><Link to={to('officeTask', String(s.id))}>{s.name}</Link></div><State of="task" is={s.status} /></li>)}</ul></div>}
    </div>
  );
}

export function TaskPage() {
  const { t, f, to } = useOffice(), x = t.task, { slug = '' } = useParams(), query = useGet<Detail>(/^\d+$/.test(slug) ? `/tasks/${slug}` : '/tasks/0'), navigate = useNavigate(), fields = useTaskFields(query.data?.can_manage ? query.data.project_reference : null);
  return (
    <Found query={query}>{(task) => (
      <>
        <TitleBlock title={task.name} line={<Link className="text-link" to={to('officeProject', task.project_reference)}>{task.project_title}</Link>} back={{ to: to('officeTasks'), label: x.title }} cells={[
          [x.status, <State of="task" is={task.status} late={task.is_late} />], [x.completion, <Meter value={task.completion_pct} tone={toneOf(task)} />], [x.assignee, task.assignee_name ?? x.nobody], [x.priority, t.priority[task.priority]], [x.start, task.start_date && f.brief(task.start_date)], [x.deadline, task.deadline && f.brief(task.deadline)],
        ]} />
        <div className="record">
          <div>
            {task.status === 'BLOCKED' && task.blocked_reason && <p className="form-message mb-4" data-bad>{task.blocked_reason}</p>}
            {task.can_report && <Part title={x.move}><Progress key={task.version} task={task} /></Part>}
            <Part title={x.description}><p className={`max-w-[80ch] whitespace-pre-wrap ${task.description ? '' : 'quiet'}`}>{task.description || '–'}</p></Part>
            <Part title={x.predecessors}><Dependencies task={task} /></Part>
            <Part title={x.filesTitle}><FileList files={task.documents} upload={task.can_report ? `/tasks/${task.id}/files` : undefined} /></Part>
          </div>
          <aside>
            {task.can_manage && (
              <Part title={t.common.actions}>
                <div className="action-list">
                  <FormButton spec={() => ({ title: t.common.edit, submit: t.common.save, fields: fields(task), send: (v) => api('PATCH', `/tasks/${task.id}`, { ...numbers(v), version: task.version }) })}>{t.common.edit}</FormButton>
                  <Ask title={x.deleteTitle} text={x.deleteText} confirm={t.common.delete} bad step={async () => { await api('DELETE', `/tasks/${task.id}?version=${task.version}`); navigate(`${to('officeProject', task.project_reference)}?tab=schedule`, { replace: true }); }}>{t.common.delete}</Ask>
                </div>
              </Part>
            )}
            <Part title={t.common.details}><Facts items={[[x.milestone, task.milestone_title], [x.hours, task.estimated_hours && f.number(task.estimated_hours)], [x.weight, task.weight && f.number(task.weight)], [t.project.completed, task.completed_on && f.brief(task.completed_on)], [t.document.sharing, task.client_visible ? x.visible : t.document.notShared], [t.nav.officeModel, task.building_parts > 0 && <Link className="text-link" to={`${to('officeModelOf', task.project_reference)}?task=${task.id}`}>{x.parts(task.building_parts)}</Link>]]} /></Part>
            <Part title={t.common.history}>
              <ol className="lines">{task.history.length === 0 && <li className="quiet">{t.client.nothing}</li>}{task.history.map((h, i) => <li key={i}><div>{h.after ? <State of="task" is={h.after} /> : <b className="font-semibold">{x.log[h.action.split('.')[1]] ?? h.action}</b>}<p className="quiet small">{f.briefMoment(h.created_at)}{h.by && `, ${h.by}`}</p></div></li>)}</ol>
            </Part>
          </aside>
        </div>
      </>
    )}</Found>
  );
}
