import { type ReactNode, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import type { Schemas } from '../../api/client.ts';
import type { Tone } from './kit.tsx';
import { useOffice } from './use-office.ts';

export const TASK_TONES = { TODO: 'var(--s-idle)', IN_PROGRESS: 'var(--s-active)', UNDER_REVIEW: '#1f4f7d', COMPLETED: 'var(--s-good)', BLOCKED: 'var(--s-bad)' } as const;

/** One bar cut into its parts. The words below name every part, so colour is never the only key. */
export function Split({ parts, label }: { parts: { key: string; name: string; value: number; color: string; to?: string }[]; label: string }) {
  const { t, f } = useOffice(), total = parts.reduce((n, p) => n + p.value, 0);
  if (!total) return <p className="quiet">{t.overview.none}</p>;
  return (
    <div>
      <div className="split" aria-hidden="true">{parts.map((p) => p.value > 0 && <i key={p.key} style={{ flexGrow: p.value, background: p.color }} title={`${p.name}: ${p.value} (${f.percent((p.value / total) * 100)})`} />)}</div>
      <ul className="split-key" aria-label={label}>{parts.map((p) => <li key={p.key}><i style={{ background: p.color }} aria-hidden="true" /><b>{p.value}</b> {p.to ? <Link to={p.to}>{p.name}</Link> : p.name}</li>)}</ul>
    </div>
  );
}

/** Counts side by side. One colour: the names say what each bar is. */
export function Bars({ rows, label }: { rows: { key: string; name: ReactNode; value: number; to?: string }[]; label: string }) {
  const top = Math.max(1, ...rows.map((r) => r.value));
  return <ul className="bars" aria-label={label}>{rows.map((r) => <li key={r.key}>{r.to ? <Link to={r.to}>{r.name}</Link> : <span>{r.name}</span>}<i aria-hidden="true">{r.value > 0 && <b style={{ width: `${(r.value / top) * 100}%` }} />}</i><span className="end">{r.value}</span></li>)}</ul>;
}

const H = 190, LEFT = 28, FOOT = 24;
/** Requests by month: what came in beside what was approved. */
export function Months({ months }: { months: Schemas['Month'][] }) {
  const { t, lang } = useOffice(), o = t.overview, [table, setTable] = useState(false), [at, setAt] = useState<number | null>(null), [W, setW] = useState(640), box = useRef<HTMLDivElement>(null);
  // The drawing takes the real width of its place, so its words keep their size on every screen.
  useEffect(() => { const el = box.current; if (!el) return; const watch = new ResizeObserver(() => { if (el.clientWidth) setW(el.clientWidth); }); watch.observe(el); return () => watch.disconnect(); }, [table]);
  const short = new Intl.DateTimeFormat(`${lang}-CA`, { month: 'short', timeZone: 'UTC' }), long = new Intl.DateTimeFormat(`${lang}-CA`, { month: 'long', year: 'numeric', timeZone: 'UTC' });
  const most = Math.max(...months.map((m) => Math.max(m.received, m.approved)), 1), step = most <= 4 ? 1 : Math.ceil(most / 4), top = Math.max(step * Math.ceil(most / step), 2), y = (n: number) => 8 + (H - 8) * (1 - n / top), slot = (W - LEFT) / months.length, bar = Math.min(16, slot * 0.3);
  const shown = at === null ? null : months[at];
  return (
    <div>
      <div className="mb-2 flex flex-wrap items-center justify-between gap-x-5 gap-y-1">
        <ul className="legend"><li className="key" style={{ ['--k' as string]: '#2a6a9c' }}>{o.received}</li><li className="key" style={{ ['--k' as string]: '#c07a12' }}>{o.approved}</li></ul>
        <button type="button" className="text-link small" onClick={() => setTable(!table)}>{table ? o.chart : o.table}</button>
      </div>
      {table ? (
        <table className="grid-table"><thead><tr><th scope="col">{o.month}</th><th scope="col" className="end">{o.received}</th><th scope="col" className="end">{o.approved}</th><th scope="col" className="end">{o.rejected}</th></tr></thead><tbody>{months.map((m) => <tr key={m.month}><td className="first-letter:uppercase">{long.format(new Date(m.month))}</td><td className="end">{m.received}</td><td className="end">{m.approved}</td><td className="end">{m.rejected}</td></tr>)}</tbody></table>
      ) : (
        <div ref={box} className="months" onPointerLeave={() => setAt(null)}>
          <svg viewBox={`0 0 ${W} ${H + FOOT}`} role="img" aria-label={months.map((m) => `${long.format(new Date(m.month))}: ${m.received} ${o.received.toLowerCase()}, ${m.approved} ${o.approved.toLowerCase()}`).join('. ')}>
            {Array.from({ length: Math.floor(top / step) + 1 }, (_, i) => i * step).map((n) => <g key={n}><line x1={LEFT} x2={W} y1={y(n)} y2={y(n)} className={n ? 'line' : 'base'} /><text x={LEFT - 8} y={y(n) + 4} textAnchor="end">{n}</text></g>)}
            {months.map((m, i) => {
              const mid = LEFT + slot * (i + 0.5);
              return (
                <g key={m.month} onPointerEnter={() => setAt(i)} opacity={at === null || at === i ? 1 : 0.55}>
                  <rect x={mid - slot / 2} y={0} width={slot} height={H} fill="transparent" />
                  {m.received > 0 && <rect x={mid - bar - 1} y={y(m.received)} width={bar} height={H - y(m.received)} fill="#2a6a9c" />}
                  {m.approved > 0 && <rect x={mid + 1} y={y(m.approved)} width={bar} height={H - y(m.approved)} fill="#c07a12" />}
                  {(slot > 34 || (months.length - 1 - i) % 2 === 0) && <text x={mid} y={H + 17} textAnchor="middle">{short.format(new Date(m.month))}</text>}
                </g>
              );
            })}
          </svg>
          {shown && <p className="tip" style={{ left: `${((LEFT + slot * (at! + 0.5)) / W) * 100}%` }}><b>{long.format(new Date(shown.month))}</b><br />{shown.received} {o.received.toLowerCase()}<br />{shown.approved} {o.approved.toLowerCase()}<br />{shown.rejected} {o.rejected.toLowerCase()}</p>}
        </div>
      )}
    </div>
  );
}

export const paceTone = (p: { progress_pct: string; time_pct: string | null }): Tone | undefined => (p.time_pct !== null && Number(p.time_pct) - Number(p.progress_pct) > 10 ? 'late' : undefined);
