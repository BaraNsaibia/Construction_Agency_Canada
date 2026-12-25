import { useLayoutEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import type { Schemas } from '../../api/client.ts';
import { Loaded } from '../account/Loaded.tsx';
import { toneOf } from './kit.tsx';
import { useGet, useOffice } from './use-office.ts';

type Schedule = Schemas['Schedule'];
const DAY = 864e5, ROW = 34, HEAD = 44;
const time = (iso: string) => new Date(iso).getTime();

/** The schedule of one project: a bar for each task, arrows for what waits for what, and today. */
function Chart({ s }: { s: Schedule }) {
  const { t, f, to, lang } = useOffice(), x = t.task, [scale, setScale] = useState<'weeks' | 'months'>(() => (s.start_date && s.deadline && time(s.deadline) - time(s.start_date) > 300 * DAY ? 'months' : 'weeks')), scroller = useRef<HTMLDivElement>(null);
  const dated = s.tasks.filter((k) => k.start_date || k.deadline), rest = s.tasks.filter((k) => !k.start_date && !k.deadline);
  const days = [s.today, s.start_date, s.deadline, ...dated.flatMap((k) => [k.start_date, k.deadline, k.completed_on]), ...s.milestones.map((m) => m.due_on)].filter((d) => d !== null).map(time);
  const px = scale === 'weeks' ? 15 : 4.5;
  // Whole weeks, with some air at both ends.
  const monday = (n: number) => n - ((new Date(n).getUTCDay() + 6) % 7) * DAY, from = monday(Math.min(...days) - 7 * DAY), to_ = monday(Math.max(...days) + 21 * DAY), width = ((to_ - from) / DAY) * px;
  const at = (iso: string) => ((time(iso) - from) / DAY) * px;
  const months: { at: number; name: string }[] = [], ticks: { at: number; name: string }[] = [];
  const name = new Intl.DateTimeFormat(`${lang}-CA`, { month: 'short', year: 'numeric', timeZone: 'UTC' });
  for (let d = new Date(from); d.getTime() < to_; d = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1))) months.push({ at: ((d.getTime() - from) / DAY) * px, name: name.format(d) });
  if (scale === 'weeks') for (let n = from; n < to_; n += 7 * DAY) ticks.push({ at: ((n - from) / DAY) * px, name: String(new Date(n).getUTCDate()) });
  const span = (k: Schedule['tasks'][number]) => { const a = at(k.start_date ?? k.deadline!), b = at(k.completed_on && (!k.deadline || k.completed_on > k.deadline) ? k.completed_on : (k.deadline ?? k.start_date!)) + px; return [a, Math.max(6, b - a)] as const; };
  const rows = new Map(dated.map((k, i) => [k.id, i])), top = s.milestones.length ? 1 : 0, height = HEAD + (dated.length + top) * ROW;
  const middle = (i: number) => HEAD + (i + top) * ROW + ROW / 2, now = at(s.today);
  useLayoutEffect(() => { if (scroller.current) scroller.current.scrollLeft = Math.max(0, now - scroller.current.clientWidth * 0.35); }, [now]);
  return (
    <>
      <div className="mb-3 flex flex-wrap items-center gap-x-6 gap-y-2">
        <div className="choices" role="group" aria-label={x.zoom}>{(['weeks', 'months'] as const).map((k) => <button key={k} type="button" aria-pressed={scale === k} onClick={() => setScale(k)}>{x[k]}</button>)}</div>
        <ul className="legend">{(['TODO', 'IN_PROGRESS', 'COMPLETED', 'BLOCKED'] as const).map((k) => <li key={k} className="status" data-tone={toneOf({ status: k, is_late: false })}>{t.status.task[k]}</li>)}<li className="status" data-tone="late">{x.late}</li></ul>
      </div>
      <div className="timeline" ref={scroller} tabIndex={0} role="region" aria-label={x.views.timeline}>
        <div className="names" style={{ paddingTop: HEAD }}>
          {top > 0 && <p style={{ height: ROW }} className="font-semibold">{t.project.milestones}</p>}
          {dated.map((k) => <p key={k.id} style={{ height: ROW }}><Link to={to('officeTask', String(k.id))} title={k.name}>{k.name}</Link></p>)}
        </div>
        <div className="field-of-time" style={{ width, height }}>
          <svg width={width} height={height} aria-hidden="true">
            {ticks.map((k) => <g key={k.at}><line x1={k.at} x2={k.at} y1={24} y2={height} className="tick" /><text x={k.at + 4} y={38}>{k.name}</text></g>)}
            {months.map((k) => <g key={k.at}><line x1={k.at} x2={k.at} y1={0} y2={height} className="month" /><text x={k.at + 5} y={15} className="strong">{k.name}</text></g>)}
            {dated.map((k, i) => <line key={k.id} x1={0} x2={width} y1={HEAD + (i + top) * ROW} y2={HEAD + (i + top) * ROW} className="tick" />)}
            {dated.flatMap((k) => k.predecessors.map((id) => {
              const before = rows.get(id), i = rows.get(k.id)!;
              if (before === undefined) return null;
              const [a, w] = span(dated[before]), [b] = span(k), x1 = a + w, y1 = middle(before), y2 = middle(i), turn = b >= x1 + 14 ? x1 + 7 : x1 + 7;
              const path = b >= x1 + 14 ? `M${x1} ${y1}H${turn}V${y2}H${b - 1}` : `M${x1} ${y1}H${turn}V${y2 + (y2 > y1 ? -ROW / 2 : ROW / 2)}H${b - 9}V${y2}H${b - 1}`;
              return <path key={`${id}-${k.id}`} d={path} className="wait" markerEnd="url(#office-arrow)" />;
            }))}
            <defs><marker id="office-arrow" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto"><path d="M0 0.5 7.5 4 0 7.5z" /></marker></defs>
            <line x1={now} x2={now} y1={20} y2={height} className="now" />
          </svg>
          {s.milestones.map((m) => <span key={m.id} className="stone" data-reached={!!m.reached_on || undefined} style={{ left: at(m.due_on), top: HEAD + 9 }} title={`${m.title}, ${f.brief(m.due_on)}`}><span className="sr-only">{m.title}, {f.brief(m.due_on)}</span></span>)}
          {dated.map((k, i) => {
            const [a, w] = span(k);
            return (
              <Link key={k.id} to={to('officeTask', String(k.id))} className="bar" data-tone={toneOf(k)} data-todo={k.status === 'TODO' || undefined} style={{ left: a, width: w, top: middle(i) - 9 }}
                title={`${k.name}. ${[k.start_date, k.deadline].filter((d) => d !== null).map(f.brief).join(' – ')}. ${t.status.task[k.status]}, ${f.percent(k.completion_pct)}. ${k.assignee_name ?? x.nobody}`}>
                <i style={{ width: `${k.completion_pct}%` }} /><span className="sr-only">{k.name}</span>
              </Link>
            );
          })}
        </div>
      </div>
      <p className="now-key small">{t.common.today}, {f.brief(s.today)}</p>
      {rest.length > 0 && <div className="mt-5"><h3 className="mb-1">{x.noDates}</h3><ul className="lines">{rest.map((k) => <li key={k.id}><div><Link to={to('officeTask', String(k.id))}>{k.name}</Link></div></li>)}</ul></div>}
    </>
  );
}

export function Timeline({ project }: { project: string }) {
  const { t } = useOffice(), schedule = useGet<Schedule>(`/projects/${project}/schedule`);
  return <Loaded query={schedule}>{(s) => (s.tasks.length || s.milestones.length ? <Chart s={s} /> : <p className="quiet">{t.project.noTasks}</p>)}</Loaded>;
}
