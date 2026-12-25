import type { UseQueryResult } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { ApiError, type Schemas } from '../../api/client.ts';
import { Sheet } from '../../components/Sheet.tsx';
import { Loaded } from '../account/Loaded.tsx';
import { usePage } from '../public/use-page.ts';
import { useAct, useOffice } from './use-office.ts';

export function Head({ title, intro, children }: { title: string; intro?: ReactNode; children?: ReactNode }) {
  usePage(title);
  return <div className="office-head"><div><h1>{title}</h1>{intro && <p className="quiet mt-1 max-w-[78ch]">{intro}</p>}</div>{children && <div className="actions">{children}</div>}</div>;
}

/** The head of one record: its name, then the facts that decide what to do with it. */
export function TitleBlock({ title, line, back, cells }: { title: string; line?: ReactNode; back: { to: string; label: string }; cells: [string, ReactNode][] }) {
  const { t } = useOffice();
  usePage(title);
  return (
    <>
      <Link to={back.to} className="tool small">{t.common.back(back.label)}</Link>
      <dl className="title-block">
        <div><dt className="sr-only">{t.common.details}</dt><dd><h1>{title}</h1>{line && <p className="quiet mt-0.5 font-normal">{line}</p>}</dd></div>
        {cells.map(([name, value]) => <div key={name}><dt>{name}</dt><dd>{value ?? '–'}</dd></div>)}
      </dl>
    </>
  );
}

export const Part = ({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) => (
  <section className="part"><header><h2>{title}</h2>{action && <div className="actions">{action}</div>}</header>{children}</section>
);

/** One record, or the sentence for a record that is not there or not ours to see. */
export function Found<T>({ query, children }: { query: UseQueryResult<T>; children: (data: T) => ReactNode }) {
  const { t } = useOffice();
  if (query.error instanceof ApiError && [404, 422].includes(query.error.status)) return <><Head title={t.common.notFoundTitle} /><p>{t.common.notFound}</p></>;
  return <Loaded query={query}>{children}</Loaded>;
}

/** For an address of the workspace that does not exist. */
export function Nowhere() {
  const { t } = useOffice();
  return <><Head title={t.common.nowhere} /><p>{t.common.nowhereText}</p></>;
}

export type Tone = 'idle' | 'active' | 'wait' | 'late' | 'good' | 'bad';
export const Mark = ({ tone, children }: { tone: Tone; children: ReactNode }) => <span className="status" data-tone={tone}>{children}</span>;
const TONES = {
  request: { NEW: 'idle', UNDER_REVIEW: 'active', INFO_REQUESTED: 'wait', APPROVED: 'good', REJECTED: 'bad', CONVERTED: 'good', CANCELLED: 'idle' },
  quotation: { DRAFT: 'idle', ISSUED: 'active', ACCEPTED: 'good', DECLINED: 'bad', EXPIRED: 'idle' },
  reservation: { PENDING: 'wait', CONFIRMED: 'good', REJECTED: 'bad', CANCELLED: 'idle', COMPLETED: 'idle' },
  complaint: { NEW: 'idle', UNDER_REVIEW: 'active', IN_PROGRESS: 'active', RESOLVED: 'good', CLOSED: 'idle' },
  project: { PLANNING: 'idle', APPROVED: 'idle', IN_PROGRESS: 'active', ON_HOLD: 'wait', COMPLETED: 'good', CANCELLED: 'bad' },
  task: { TODO: 'idle', IN_PROGRESS: 'active', UNDER_REVIEW: 'active', COMPLETED: 'good', BLOCKED: 'bad' },
} satisfies Record<string, Record<string, Tone>>;
export function State<K extends keyof typeof TONES>({ of, is, late }: { of: K; is: keyof (typeof TONES)[K] & string; late?: boolean }) {
  const { t } = useOffice(), text = (t.status[of] as Record<string, string>)[is];
  return <Mark tone={late ? 'late' : (TONES[of] as Record<string, Tone>)[is]}>{text}{late && `, ${t.common.late.toLowerCase()}`}</Mark>;
}
export const toneOf = (task: { status: Schemas['TaskRow']['status']; is_late: boolean }): Tone => (task.is_late && task.status !== 'BLOCKED' ? 'late' : TONES.task[task.status]);

export const Facts = ({ items }: { items: [string, ReactNode][] }) => (
  <dl className="facts">{items.filter(([, v]) => v !== null && v !== undefined && v !== '').map(([name, value]) => <div key={name}><dt>{name}</dt><dd>{value}</dd></div>)}</dl>
);

/** How far something is, with an optional mark for how far it should be. */
export function Meter({ value, mark, label, tone }: { value: number; mark?: number | null; label?: ReactNode; tone?: Tone }) {
  const { f } = useOffice(), color = tone === 'late' ? 'var(--s-late)' : tone === 'good' ? 'var(--s-good)' : undefined;
  return <span className="meter"><i aria-hidden="true" style={color ? { ['--fill' as string]: color } : undefined}><b style={{ width: `${Math.min(100, Math.max(0, value))}%` }} />{mark != null && <u style={{ left: `calc(${mark}% - 1px)` }} />}</i>{label ?? f.percent(value)}</span>;
}

/** On a narrow screen a row of tabs goes on sideways. This brings the open one into sight, without moving the page. */
export function showTab(row: HTMLElement | null) {
  const tab = row?.querySelector('[aria-current=page], [aria-pressed=true]');
  if (!row || !tab) return;
  const all = row.getBoundingClientRect(), one = tab.getBoundingClientRect();
  row.scrollLeft += one.left - all.left - (all.width - one.width) / 2;
}

/** A panel at the side, for reading or for a form. */
export const Panel = ({ title, open, onClose, broad, children }: { title: string; open: boolean; onClose: () => void; broad?: boolean; children: ReactNode }) => (
  <Sheet title={title} field="white" className={`office ${broad ? 'broad' : ''}`} open={open} onOpenChange={(o) => { if (!o) onClose(); }}><div className="sheet-body">{children}</div></Sheet>
);

/** A button that does something on the server. While it works it cannot be pressed twice. */
export function Do({ step, done, children, className = 'button line', label }: { step: () => Promise<unknown>; done?: string; children: ReactNode; className?: string; label?: string }) {
  const act = useAct(), [busy, setBusy] = useState(false);
  return <button type="button" className={className} aria-label={label} aria-disabled={busy || undefined} onClick={async (e) => {
    if (busy) return;
    const button = e.currentTarget, part = button.closest<HTMLElement>('section.part');
    setBusy(true); await act(step, done); setBusy(false);
    // The matter is handled and its button gone: the keyboard goes on from the same part of the page.
    requestAnimationFrame(() => { if (part && !button.isConnected && document.activeElement === document.body) { part.tabIndex = -1; part.focus({ preventScroll: true }); } });
  }}>{children}</button>;
}

/** A button that first asks, for steps that cannot be taken back at once. */
export function Ask({ title, text, confirm, step, done, bad, className = 'button line', children }: { title: string; text: ReactNode; confirm: string; step: () => Promise<unknown>; done?: string; bad?: boolean; className?: string; children: ReactNode }) {
  const { t } = useOffice(), act = useAct(), [open, setOpen] = useState(false), [busy, setBusy] = useState(false);
  return (
    <>
      <button type="button" className={className} aria-haspopup="dialog" onClick={() => setOpen(true)}>{children}</button>
      <Panel title={title} open={open} onClose={() => setOpen(false)}>
        <div>{text}</div>
        <div className="actions">
          <button type="button" className={`button ${bad ? 'bad' : ''}`} aria-disabled={busy || undefined} onClick={async () => { if (busy) return; setBusy(true); if (await act(step, done)) setOpen(false); setBusy(false); }}>{confirm}</button>
          <button type="button" className="button line" onClick={() => setOpen(false)}>{t.common.cancel}</button>
        </div>
      </Panel>
    </>
  );
}
export const Sample = ({ on }: { on: boolean }) => { const { t } = useOffice(); return on ? <span className="small quiet"> ({t.common.sample.toLowerCase()})</span> : null; };
