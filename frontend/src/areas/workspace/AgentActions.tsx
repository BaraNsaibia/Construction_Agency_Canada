import { useState } from 'react';
import { Link } from 'react-router';
import type { Schemas } from '../../api/client.ts';
import { Loaded } from '../account/Loaded.tsx';
import { Slip, Look } from '../assistant/Step.tsx';
import { useAssistant, type Action } from '../assistant/surface.tsx';
import { Head, Mark, Panel, type Tone } from './kit.tsx';
import { List, useFilters, type Column, type Filter } from './List.tsx';
import { useGet, useOffice, type PageOf } from './use-office.ts';

type Report = Schemas['ReportRow'];
const TONES: Record<Action['outcome'], Tone> = { SUCCEEDED: 'good', FAILED: 'bad', REFUSED: 'bad', AWAITING_APPROVAL: 'wait', AWAITING_CONFIRMATION: 'wait', REJECTED: 'idle', EXPIRED: 'idle', DECLINED: 'idle' };

function Waiting() {
  const { t } = useAssistant(), list = useGet<PageOf<Action>>('/assistant/actions?waiting=true&page_size=50');
  return <Loaded query={list}>{(page) => (page.items.length ? <ul className="slips">{page.items.map((a) => <li key={a.id}><Slip action={a} asked level="h2" /></li>)}</ul> : <p className="blank">{t.page.noneWaiting}</p>)}</Loaded>;
}

function Log() {
  const { t, f, pageFor } = useAssistant(), p = t.page, [open, setOpen] = useState<Action | null>(null);
  const columns: Column<Action>[] = [
    { name: 'action', label: p.action, cell: (a) => <button type="button" className="link" onClick={() => setOpen(a)}>{t.tools[a.tool] ?? a.tool}</button> },
    { name: 'about', label: p.about, hide: 'far', cell: (a) => { const page = pageFor(a.result?.link ?? a.summary?.link), title = a.summary?.title ?? (typeof a.result?.facts?.title === 'string' ? a.result.facts.title : undefined); return title ? (page ? <Link to={page}>{title}</Link> : title) : a.result ? <span className="quiet">{a.result.total == null ? '–' : a.result.total ? t.records(a.result.total) : t.nothing}</span> : '–'; } },
    { name: 'risk', label: p.risk, hide: 'farther', cell: (a) => p.risks[a.risk] },
    { name: 'outcome', label: p.outcome, cell: (a) => <Mark tone={TONES[a.outcome]}>{p.outcomes[a.outcome]}</Mark> },
    { name: 'by', label: p.by, hide: 'far', cell: (a) => a.by },
    { name: 'when', label: p.when, nowrap: true, cell: (a) => <time dateTime={a.created_at}>{f.briefMoment(a.created_at)}</time> },
  ];
  const filters: Filter[] = [{ kind: 'choice', name: 'risk', label: p.risk, options: Object.entries(p.risks) }, { kind: 'choice', name: 'outcome', label: p.outcome, options: Object.entries(p.outcomes) }];
  return (
    <>
      <List<Action> path="/assistant/actions" columns={columns} filters={filters} id={(a) => a.id} order="" empty={p.noLog} label={p.views.log} />
      <Panel title={open ? t.tools[open.tool] ?? open.tool : ''} open={open !== null} onClose={() => setOpen(null)}>{open && (open.risk === 'READ' ? <><p className="quiet">{t.card.asked(open.by, f.briefMoment(open.created_at))}</p><Look action={open} open /></> : <Slip action={open} asked level="h3" />)}</Panel>
    </>
  );
}

function Reports() {
  const { t, f, to, pageOf } = useAssistant(), p = t.page;
  const columns: Column<Report>[] = [
    { name: 'title', label: p.report, cell: (r) => <Link to={to('officeReport', String(r.id))}>{r.title}</Link> },
    { name: 'kind', label: p.kind, hide: 'far', cell: (r) => p.kinds[r.kind] },
    { name: 'about', label: p.about, hide: 'far', cell: (r) => { const ref = r.project_reference ?? r.request_reference; return ref ? <Link to={pageOf(ref)!}>{ref}</Link> : r.kind === 'project' ? p.all : '–'; } },
    { name: 'period', label: p.period, nowrap: true, hide: 'farther', cell: (r) => (r.period_start && r.period_end ? p.to(f.brief(r.period_start), f.brief(r.period_end)) : '–') },
    { name: 'by', label: p.author, hide: 'farther', cell: (r) => r.created_by },
    { name: 'created', label: p.created, nowrap: true, cell: (r) => <time dateTime={r.created_at}>{f.briefMoment(r.created_at)}</time> },
  ];
  return <List<Report> path="/assistant/reports" columns={columns} filters={[{ kind: 'choice', name: 'kind', label: p.kind, options: Object.entries(p.kinds) }]} id={(r) => r.id} order="" empty={p.noReports} label={p.views.reports} />;
}

const VIEWS = ['waiting', 'log', 'reports'] as const;
export function AgentActionsPage() {
  const { t: office } = useOffice(), { t } = useAssistant(), { get, set } = useFilters(), view = VIEWS.find((v) => v === get('view')) ?? 'waiting';
  return (
    <>
      <Head title={office.nav.officeAgents} intro={t.page.intro} />
      <div className="tabs" role="group" aria-label={t.page.view}>{VIEWS.map((v) => <button key={v} type="button" aria-pressed={v === view} onClick={() => set({ view: v === 'waiting' ? '' : v, risk: '', outcome: '', kind: '' })}>{t.page.views[v]}</button>)}</div>
      {view === 'waiting' ? <Waiting /> : view === 'log' ? <Log /> : <Reports />}
    </>
  );
}
