import { useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { api, type Schemas } from '../../api/client.ts';
import type { PageKey } from '../../i18n/paths.ts';
import { Loaded } from '../account/Loaded.tsx';
import { Elsewhere } from '../account/Session.tsx';
import { Facts, Found, Head, Panel, showTab } from './kit.tsx';
import { Filters, List, Table, toQuery, useFilters, type Column } from './List.tsx';
import { useGet, useOffice, type PageOf } from './use-office.ts';

type Kind = Schemas['ColumnOut']['kind'];
type Cells = Record<string, string | number | boolean | null | object>;
const TABLES = ['users', 'clients', 'employees', 'projects', 'tasks', 'requests', 'reservations', 'complaints', 'documents', 'notifications', 'ai_actions'] as const;
type Name = (typeof TABLES)[number];
/** The page of the workspace that shows the same record with everything one can do with it. */
const PAGE: Partial<Record<Name, [PageKey, string]>> = { clients: ['officeClient', 'id'], employees: ['officeEmployee', 'id'], projects: ['officeProject', 'reference'], tasks: ['officeTask', 'id'], requests: ['officeRequest', 'reference'], complaints: ['officeRemark', 'reference'] };

function useCells(table: Name) {
  const { t, f, lang } = useOffice();
  const words: Partial<Record<Name, Record<string, string>>> = { projects: t.status.project, tasks: { ...t.status.task, ...t.priority }, requests: t.status.request, reservations: t.status.reservation, complaints: { ...t.complaintCategory, ...t.status.complaint }, documents: t.documentCategory };
  const code = (value: string) => ({ ...t.role, ...t.category, ...t.client.languages, ...words[table] } as Record<string, string>)[value] ?? value;
  const show = (kind: Kind, value: Cells[string]) => {
    if (value === null || value === undefined || value === '') return '–';
    if (kind === 'flag') return value ? t.common.yes : t.common.no;
    if (kind === 'date') return f.brief(String(value));
    if (kind === 'time') return f.briefMoment(String(value));
    if (kind === 'money') return f.cents(String(value));
    if (kind === 'percent') return f.percent(String(value));
    if (kind === 'code') return code(String(value));
    if (kind === 'json') return <code className="block text-[.8125rem] break-all whitespace-pre-wrap">{JSON.stringify(value, null, 1)}</code>;
    return kind === 'number' ? Number(value).toLocaleString(`${lang}-CA`) : String(value);
  };
  return { code, show };
}

function Explorer({ table }: { table: Name }) {
  const { t, to } = useOffice(), r = t.records, { params, get, set } = useFilters(), [, setParams] = useSearchParams(), { code, show } = useCells(table), [open, setOpen] = useState<number | null>(null);
  const sort = get('sort') || '-id', page = Math.max(1, Number(get('page')) || 1), base = toQuery(params, ['q', 'only'], { sort });
  const list = useQuery({ queryKey: [`/records/${table}`, base, page], queryFn: () => api<Schemas['RecordPage']>('GET', `/records/${table}?${base}&page=${page}`), placeholderData: keepPreviousData });
  const one = useGet<Schemas['Record']>(open === null ? null : `/records/${table}/${open}`), column = (name: string) => r.column[name] ?? name;
  const go = (n: number) => setParams((old) => { const next = new URLSearchParams(old); next.set('page', String(n)); return next; });
  return (
    <Loaded query={list}>{(data) => (
      <>
        <Filters filters={[{ kind: 'search', name: 'q', label: t.common.search }, ...(data.options.length ? [{ kind: 'choice', name: 'only', label: r.filter, options: data.options.map((o) => [o, code(o)] as [string, string]) } as const] : [])]}>
          <a className="button line ml-auto" href={`/api/v1/records/${table}/export?${base}`} download>{r.export}</a>
        </Filters>
        {data.items.length ? <Table label={r.table[table]} busy={list.isPlaceholderData} rows={data.items as Cells[]} id={(x) => Number(x.id)} sort={sort} onSort={(s) => set({ sort: s })} columns={[
          { name: 'id', label: column('id'), sort: 'id', cell: (x) => <button type="button" className="link" aria-label={`${r.record} ${x.id}`} onClick={() => setOpen(Number(x.id))}>{String(x.id)}</button> },
          ...data.columns.map((c, i): Column<Cells> => ({ name: c.name, label: column(c.name), sort: c.kind === 'json' ? undefined : c.name, end: c.kind === 'money' || c.kind === 'number', nowrap: c.kind === 'date' || c.kind === 'time' || c.kind === 'money', hide: i > 5 ? 'farther' : i > 1 ? 'far' : undefined, cell: (x) => (c.kind === 'text' ? <span className="line-clamp-2 max-w-[34ch]">{show(c.kind, x[c.name])}</span> : show(c.kind, x[c.name])) })),
        ]} /> : <p className="blank">{t.common.nothing}</p>}
        <nav className="pages" aria-label={r.table[table]}><p role="status" className="quiet">{t.common.range((data.page - 1) * data.page_size + 1, Math.min(data.total, data.page * data.page_size), data.total)}</p>{data.total > data.page_size && <div className="actions"><button type="button" className="button line" disabled={page <= 1} onClick={() => go(page - 1)}>{t.common.previous}</button><button type="button" className="button line" disabled={page * data.page_size >= data.total} onClick={() => go(page + 1)}>{t.common.next}</button></div>}</nav>
        <Panel title={`${r.table[table]}, ${column('id')} ${open}`} broad open={open !== null} onClose={() => setOpen(null)}>
          {open !== null && <Found query={one}>{(x) => {
            const values = x.values as Cells, page_ = PAGE[table], key = page_ && (page_[1] === 'id' ? x.id : values[page_[1]]);
            return <>{page_ && key && <p><Link className="button" to={to(page_[0], String(key))}>{t.common.open}</Link></p>}<Facts items={x.columns.map((c) => [column(c.name), show(c.kind, values[c.name])])} /></>;
          }}</Found>}
        </Panel>
      </>
    )}</Loaded>
  );
}

export function RecordsPage() {
  const { t, to } = useOffice(), r = t.records, { slug } = useParams(), table = TABLES.find((x) => x === slug);
  if (slug && !table) return <Elsewhere page="officeRecords" />;
  return (
    <>
      <Head title={r.title} intro={r.text} />
      <nav ref={showTab} className="tabs" aria-label={r.title}>{TABLES.map((x) => <Link key={x} to={to('officeTable', x)} aria-current={x === (table ?? 'users') ? 'page' : undefined}>{r.table[x]}</Link>)}</nav>
      <Explorer key={table ?? 'users'} table={table ?? 'users'} />
    </>
  );
}

const ENTITY: Record<string, PageKey> = { project: 'officeProject', request: 'officeRequest', complaint: 'officeRemark', quotation: 'officeQuotation', task: 'officeTask', client: 'officeClient', employee: 'officeEmployee' };
export function ActivityPage() {
  const { t, f, to } = useOffice(), a = t.activity;
  const said = (changes: Record<string, unknown>) => Object.entries(changes).filter(([, v]) => v !== null && v !== '').map(([k, v]) => `${k}: ${typeof v === 'object' ? JSON.stringify(v) : String(v)}`).join('. ');
  const columns: Column<PageOf<Schemas['ActivityOut']>['items'][number]>[] = [
    { name: 'when', label: a.when, nowrap: true, cell: (x) => f.briefMoment(x.created_at) }, { name: 'who', label: a.who, cell: (x) => x.user_name ?? <span className="quiet">{t.overview.system}</span> },
    { name: 'what', label: a.what, cell: (x) => { const page = ENTITY[x.entity_type ?? ''], byId = ['task', 'client', 'employee'].includes(x.entity_type ?? ''), key = byId ? x.entity_id : (x.changes as Record<string, unknown>).reference, text = a.action[x.action] ?? x.action; return page && key ? <Link to={to(page, String(key))}>{text}</Link> : text; } },
    { name: 'details', label: a.details, hide: 'far', cell: (x) => <span className="quiet small line-clamp-2 max-w-[70ch] break-words">{said(x.changes as Record<string, unknown>)}</span> },
  ];
  return <><Head title={a.title} intro={a.text} /><List path="/activity" label={a.title} filters={[{ kind: 'choice', name: 'action', label: a.find, all: a.all, options: Object.entries(a.action).sort((x, y) => x[1].localeCompare(y[1])) }]} columns={columns} id={(x) => x.id} empty={a.empty} order="" /></>;
}
