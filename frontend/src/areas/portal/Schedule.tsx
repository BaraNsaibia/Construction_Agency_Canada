import type { Schemas } from '../../api/client.ts';
import { companyDay } from './formats.ts';
import { Status, TONE } from './kit.tsx';
import { usePortal } from './use-portal.ts';

type Task = Schemas['ClientTask'];
const day = (iso: string) => new Date(iso).getTime();

/** Milestones, then the work in three groups: under way, coming up, completed. All bars share one time line. */
export function Schedule({ project: { tasks, milestones } }: { project: Schemas['ClientProjectDetail'] }) {
  const { t, f } = usePortal(), p = t.project, today = companyDay(new Date());
  const dates = [...tasks.flatMap((x) => [x.start_date, x.deadline]), ...milestones.map((m) => m.due_on)].filter((d) => d !== null).map(day);
  const from = Math.min(...dates, day(today)), span = Math.max(...dates, day(today)) - from || 1, at = (iso: string) => ((day(iso) - from) / span) * 100;
  const groups: [string, Task[]][] = [
    [p.now, tasks.filter((x) => ['IN_PROGRESS', 'UNDER_REVIEW', 'BLOCKED'].includes(x.status))],
    [p.next, tasks.filter((x) => x.status === 'TODO')],
    [p.done, tasks.filter((x) => x.status === 'COMPLETED').sort((a, b) => (b.completed_on ?? '').localeCompare(a.completed_on ?? ''))],
  ];
  const line = <i className="today" style={{ left: `${at(today)}%` }} />;
  return (
    <>
      <p className="mb-7 max-w-[60ch]">{p.scheduleText}</p>
      {milestones.length > 0 && (
        <>
          <h3 className="mb-2">{p.milestones}</h3>
          <ul className="schedule">
            {milestones.map((m) => (
              <li key={m.title + m.due_on}>
                <div><p className="font-semibold">{m.title}</p><p className="text-base">{m.reached_on ? `${p.reached}: ${f.day(m.reached_on)}` : `${p.planned}: ${f.day(m.due_on)}`}{!m.reached_on && m.due_on < today && `. ${p.late}`}</p></div>
                <div className="track" aria-hidden="true">{line}<svg viewBox="0 0 14 14" className="mark" style={{ left: `${at(m.reached_on ?? m.due_on)}%` }} data-reached={!!m.reached_on || undefined}><path d="M1 2h12L7 13z" /></svg></div>
              </li>
            ))}
          </ul>
        </>
      )}
      {groups.map(([title, list]) => list.length > 0 && (
        <div key={title} className="mt-9">
          <h3 className="mb-2">{title}</h3>
          <ul className="schedule">
            {list.map((x) => {
              const late = x.status !== 'COMPLETED' && x.deadline && x.deadline < today;
              return (
                <li key={x.name + x.start_date}>
                  <div>
                    <p className="font-semibold">{x.name}</p>
                    <p className="text-base">{x.completed_on ? f.day(x.completed_on) : [x.start_date, x.deadline].filter((d) => d !== null).map(f.shortDay).join(' – ')}</p>
                    {title === p.now && <Status tone={late ? 'wait' : TONE.task[x.status]}>{p.task[x.status]}{late && `. ${p.late}`}</Status>}
                  </div>
                  <div className="track" aria-hidden="true">{line}{x.start_date && x.deadline && <b data-tone={late ? 'wait' : TONE.task[x.status]} style={{ left: `${at(x.start_date)}%`, width: `${Math.max(0.8, at(x.deadline) - at(x.start_date))}%` }} />}</div>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
      <p className="today-key" aria-hidden="true">{p.today}, {f.day(today)}</p>
    </>
  );
}
