import { useMemo } from 'react';
import { Link } from 'react-router';
import { api, type Schemas } from '../../api/client.ts';
import { useModelText, type Names } from '../model/Panels.tsx';
import { FormButton, Lookup, ofTask, type FieldSpec } from './fields.tsx';
import { Do, Facts, Meter, State, toneOf } from './kit.tsx';
import { TASK_STATUSES, useMove, type Task, type TaskStatus } from './TaskPage.tsx';
import { useAct, useGet, useOffice } from './use-office.ts';

type Part = Schemas['ComponentRow'];

/** Without a selection: the late and blocked tasks that have parts in this model. */
export function Attention({ parts, tasks, onShow }: { parts: Part[]; tasks: Task[]; onShow: (task: number) => void }) {
  const { t, f, to } = useOffice(), x = t.model, m = useModelText();
  const counts = useMemo(() => { const n = new Map<number, number>(); for (const p of parts) for (const id of p.task_ids) n.set(id, (n.get(id) ?? 0) + 1); return n; }, [parts]);
  const urgent = tasks.filter((k) => counts.has(k.id) && (k.is_late || k.status === 'BLOCKED'));
  return (
    <>
      <h2>{x.attention}</h2>
      {urgent.length === 0 ? <p className="quiet">{x.calm}</p> : (
        <ul className="lines">
          {urgent.map((k) => (
            <li key={k.id}><div><Link to={to('officeTask', String(k.id))}>{k.name}</Link><p className="quiet small">{k.status === 'BLOCKED' ? k.blocked_reason : k.deadline && `${t.task.deadline}: ${f.brief(k.deadline)}`}</p></div>
              <State of="task" is={k.status} late={k.is_late} /><button type="button" className="text-link small" aria-label={`${x.inModel}: ${k.name}`} onClick={() => onShow(k.id)}>{x.inModel} ({counts.get(k.id)})</button></li>
          ))}
        </ul>
      )}
      <p className="quiet small mt-3">{m.nothing}</p>
    </>
  );
}

function TaskLine({ task, on, all, unlink }: { task: Task; on: number; all: number; unlink?: () => Promise<unknown> }) {
  const { t, f, to } = useOffice(), x = t.model, { move, dialog } = useMove();
  const allowed = (s: TaskStatus) => task.can_manage || (s !== 'COMPLETED' && task.status !== 'COMPLETED');
  return (
    <li className="task-line">
      <div><Link to={to('officeTask', String(task.id))}>{task.name}</Link>{all > 1 && <span className="quiet small"> {x.onParts(on, all)}</span>}</div>
      <p className="quiet small">{task.assignee_name ?? t.task.nobody}{task.deadline && `, ${f.brief(task.deadline)}`}</p>
      {task.status === 'BLOCKED' && <p className="small">{task.blocked_reason}</p>}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        {task.can_report
          ? <select className="input" aria-label={`${x.status}: ${task.name}`} value={task.status} onChange={(e) => void move(task, e.target.value as TaskStatus)}>{TASK_STATUSES.map((s) => <option key={s} value={s} disabled={!allowed(s)}>{t.status.task[s]}</option>)}</select>
          : <State of="task" is={task.status} late={task.is_late} />}
        <Meter value={task.completion_pct} tone={toneOf(task)} />
        {unlink && <Do className="text-link small" label={x.unlinkOf(task.name)} step={unlink}>{x.unlink}</Do>}
      </div>
      {dialog}
    </li>
  );
}

export function Selection({ parts, names, tasks, base, manage, onClear }: { parts: Part[]; names: Names; tasks: Task[]; base: string; manage: boolean; onClear: () => void }) {
  const { t, f } = useOffice(), x = t.model, m = useModelText(), act = useAct(), one = parts.length === 1 ? parts[0] : null, ids = parts.map((p) => p.id);
  const detail = useGet<Schemas['ComponentDetail']>(one && `${base}/components/${one.id}`).data;
  const linked = useMemo(() => { const n = new Map<number, number>(); for (const p of parts) for (const id of p.task_ids) n.set(id, (n.get(id) ?? 0) + 1); return n; }, [parts]);
  const known = new Map([...tasks, ...(detail?.tasks ?? [])].map((k) => [k.id, k])), shown = [...linked].flatMap(([id, n]) => { const task = known.get(id); return task ? [{ task, n }] : []; });
  const link = (task_id: number, on: boolean) => api('POST', `${base}/links`, { components: ids, task_id, linked: on });
  const fields = (): FieldSpec[] => [
    ...(one ? [{ kind: 'text', name: 'name', label: x.name, value: one.name, max: 160 } satisfies FieldSpec] : []),
    { kind: 'choice', name: 'category', label: x.kind, value: one?.category ?? '', optional: !one, empty: one ? undefined : x.keep, options: [...names.kinds].sort(([, a], [, b]) => a.localeCompare(b)) },
    { kind: 'number', name: 'level', label: x.level, hint: x.levelHint, value: one ? String(one.level) : '', optional: !one },
  ];
  return (
    <>
      <header><h2>{one ? (one.name === one.key ? `${names.kind(one.category)} ${one.key}` : one.name) : x.selected(parts.length)}</h2><button type="button" className="text-link small" onClick={onClear}>{m.clear}</button></header>
      {one ? (
        <Facts items={[
          [m.status, <span className="state" data-state={one.status}><i data-state={one.status} aria-hidden="true" />{m.state[one.status]}</span>], [m.done, one.completion_pct !== null && <Meter value={one.completion_pct} />], [m.category, names.kind(one.category)], [m.at, names.level(one.level)],
          [x.plannedEnd, detail?.planned_end && f.brief(detail.planned_end)], [x.actualEnd, detail && detail.tasks.length > 0 && (detail.completed_on ? f.brief(detail.completed_on) : <span className="font-normal">{x.notDone}</span>)], ...(one.name !== one.key ? [[m.key, <span className="small break-all">{one.key}</span>] as [string, React.ReactNode]] : []),
        ]} />
      ) : <p>{[...Map.groupBy(parts, (p) => p.category)].map(([kind, list]) => `${names.kind(kind)}: ${list.length}`).join(', ')}</p>}
      <h3 className="mt-4 mb-1">{one ? x.tasks : x.tasksOf}</h3>
      {shown.length ? <ul className="lines">{shown.map(({ task, n }) => <TaskLine key={task.id} task={task} on={n} all={parts.length} unlink={manage ? () => link(task.id, false) : undefined} />)}</ul> : <p className="quiet">{m.noTask}</p>}
      {manage && (
        <div className="mt-3 grid gap-3">
          <Lookup label={x.link} path={`/tasks?project=${base.split('/')[2]}`} map={ofTask} chosen={null} onChoose={(found) => { if (found) void act(() => link(Number(found.value), true)); }} />
          <div><FormButton className="text-link small" spec={() => ({ title: one ? x.edit : x.editMany, submit: t.common.save, fields: fields(), send: (v) => api('PATCH', `${base}/components`, { components: ids, ...Object.fromEntries(Object.entries(v).filter(([, value]) => value !== null).map(([key, value]) => [key, key === 'level' ? Math.round(Number(value)) : value])) }) })}>{one ? x.edit : x.editMany}</FormButton></div>
        </div>
      )}
    </>
  );
}
