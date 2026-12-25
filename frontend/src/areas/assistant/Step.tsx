import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router';
import { api } from '../../api/client.ts';
import { useAssistant, type Action } from './surface.tsx';
import { Pairs, useValues, type Row } from './values.tsx';

const FEW = 3;

/** The records a step returned. Each one opens its own page. */
export function Records({ rows, few = FEW }: { rows: Row[]; few?: number }) {
  const { t } = useAssistant(), { head } = useValues(), [all, setAll] = useState(false), shown = all ? rows : rows.slice(0, few);
  return (
    <>
      <ul className="records">
        {shown.map((row, i) => { const { title, to, used } = head(row); return <li key={i}>{to ? <Link to={to}>{title}</Link> : <b>{title}</b>}<Pairs row={row} used={used} /></li>; })}
      </ul>
      {rows.length > few && <button type="button" className="text-link" aria-expanded={all} onClick={() => setAll(!all)}>{all ? t.showFewer : t.showAll(rows.length)}</button>}
    </>
  );
}

function Found({ action, few }: { action: Action; few?: number }) {
  const { t } = useAssistant(), result = action.result!, rows = (result.rows ?? []) as Row[], facts = (result.facts ?? {}) as Row, total = result.total ?? rows.length;
  return (
    <>
      {Object.keys(facts).length > 0 && <Pairs row={facts} />}
      {rows.length > 0 && <Records rows={rows} few={few} />}
      {total > rows.length && <p className="quiet">{t.more(total - rows.length)}</p>}
      {result.notes?.map((note) => <p key={note} className="quiet">{t.notes[note] ?? note}</p>)}
    </>
  );
}

/** Something the assistant looked up: one line, with the records behind it. */
export function Look({ action, open: atFirst }: { action: Action; open: boolean }) {
  const { t, problem, pageFor } = useAssistant(), [open, setOpen] = useState(atFirst), name = t.tools[action.tool] ?? action.tool, page = pageFor(action.result?.link);
  if (!action.result) return <div className="look"><p className="status" data-tone="bad">{name}</p><p>{problem(action.error_code ?? 'SERVER_ERROR')}</p></div>;
  const rows = action.result.rows?.length ?? 0, total = action.result.total ?? rows, facts = Object.keys(action.result.facts ?? {}).length > 0;
  return (
    <div className="look">
      <div className="look-head">
        {rows || facts ? <button type="button" aria-expanded={open} onClick={() => setOpen(!open)}>{name}</button> : <span>{name}</span>}
        <span className="quiet">{total > 0 ? t.records(total) : !facts && t.nothing}</span>
        {page && <Link to={page} className="text-link" aria-label={`${t.open}: ${name}`}>{t.open}</Link>}
      </div>
      {open && (rows > 0 || facts) && <div className="look-body"><Found action={action} /></div>}
    </div>
  );
}

const TONE: Record<Action['outcome'], string> = { SUCCEEDED: 'good', FAILED: 'bad', REFUSED: 'bad', AWAITING_APPROVAL: 'wait', AWAITING_CONFIRMATION: 'wait', REJECTED: 'idle', EXPIRED: 'idle', DECLINED: 'idle' };

function Decide({ action }: { action: Action }) {
  const { t, explain } = useAssistant(), queries = useQueryClient(), [busy, setBusy] = useState(false), [refusal, setRefusal] = useState('');
  const mine = action.outcome === 'AWAITING_CONFIRMATION', base = mine ? `/assistant/actions/${action.id}` : `/assistant/approvals/${action.approval_id}`;
  const step = async (name: string) => {
    if (busy) return;
    setBusy(true); setRefusal('');
    // A refusal also changes what the card says, so the screen asks again either way.
    try { await api('POST', `${base}/${name}`); } catch (error) { setRefusal(explain(error)); }
    await queries.invalidateQueries();
    setBusy(false);
  };
  return (
    <>
      {refusal && <p role="alert" className="form-message" data-bad>{refusal}</p>}
      <div className="actions">
        <button type="button" className="button" aria-disabled={busy || undefined} onClick={() => step(mine ? 'confirm' : 'approve')}>{mine ? t.card.send : t.card.approve}</button>
        <button type="button" className="button line" aria-disabled={busy || undefined} onClick={() => step(mine ? 'decline' : 'reject')}>{mine ? t.card.drop : t.card.reject}</button>
      </div>
    </>
  );
}

/** A step that changes something: what it is about, what would change, and what really happened. Drawn from the log. */
export function Slip({ action, asked, level }: { action: Action; asked?: boolean; level?: 'h2' | 'h3' }) {
  const { t, f, admin, pageFor, problem, Part } = useAssistant(), Title = level ?? Part, { show, label, code } = useValues(), c = t.card, { summary, outcome, result } = action;
  const word = { SUCCEEDED: c.done, FAILED: c.failed, REFUSED: c.refused, AWAITING_APPROVAL: c.waiting, AWAITING_CONFIRMATION: c.prepared, REJECTED: c.rejected, EXPIRED: c.expired, DECLINED: c.declined }[outcome];
  const page = pageFor(result?.link ?? summary?.link), late = action.expires_at !== null && new Date(action.expires_at) < new Date(), waits = outcome.startsWith('AWAITING') && !late;
  const changes = (summary?.changes ?? []) as { field: string; before: unknown; after: unknown }[];
  return (
    <article className="slip" data-outcome={outcome} aria-label={t.tools[action.tool] ?? action.tool}>
      <header><Title>{t.tools[action.tool] ?? action.tool}</Title><span className="status" data-tone={TONE[outcome]}>{outcome.startsWith('AWAITING') && late ? c.expired : word}</span></header>
      {summary && <p>{page ? <Link to={page}>{summary.title}</Link> : <b>{summary.title}</b>}{summary.reference && <span className="quiet"> {summary.reference}</span>}</p>}
      {changes.length > 0 && (
        <dl className="changes">
          {changes.map((x) => <div key={x.field}><dt>{label(x.field)}</dt><dd>{x.before !== null && <><del><span className="sr-only">{c.from} </span>{show(x.field, x.before)}</del><span className="sr-only"> {c.to} </span></>}<ins>{x.after === null ? c.none : show(x.field, x.after)}</ins></dd></div>)}
          {summary?.reason && <div><dt>{c.reason}</dt><dd>{code(summary.reason)}</dd></div>}
        </dl>
      )}
      {result && <div className="slip-result"><Found action={action} />{page && !summary && <p><Link to={page} className="text-link">{t.openRecord}</Link></p>}</div>}
      {action.error_code && outcome !== 'EXPIRED' && <p>{problem(action.error_code)} {c.nothing}</p>}
      {asked && <p className="quiet">{c.asked(action.by, f.briefMoment(action.created_at))}</p>}
      {action.decided_by && action.decided_at && <p className="quiet">{c.decided(action.decided_by, f.briefMoment(action.decided_at))}</p>}
      {waits && <><p className="quiet">{action.expires_at && (outcome === 'AWAITING_CONFIRMATION' ? c.sendUntil : c.until)(f.briefMoment(action.expires_at))}</p>{outcome === 'AWAITING_CONFIRMATION' || admin ? <Decide action={action} /> : <p>{c.onlyAdmin}</p>}</>}
    </article>
  );
}
