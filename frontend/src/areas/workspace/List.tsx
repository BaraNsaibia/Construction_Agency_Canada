import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useEffect, useRef, useState, type MouseEvent, type ReactNode } from 'react';
import { useSearchParams } from 'react-router';
import { api } from '../../api/client.ts';
import { errorText, useAccountText } from '../account/text.ts';
import { useOffice, type PageOf } from './use-office.ts';

export interface Column<T> { name: string; label: string; cell: (row: T) => ReactNode; /** The name the server sorts by. Without it the column has a plain heading. */
  sort?: string; end?: boolean; nowrap?: boolean;
  /** Hidden on phones, or also on small laptops. */
  hide?: 'far' | 'farther' }
export type Filter = { name: string; label: string } & ({ kind: 'search' } | { kind: 'choice'; options: [string, string][]; all?: string } | { kind: 'flag' } | { kind: 'date' });

/** Filters live in the address, so a list can be linked to, reloaded and shared. */
export function useFilters() {
  const [params, setParams] = useSearchParams();
  return {
    params, get: (name: string) => params.getAll(name).join(','),
    set: (changes: Record<string, string>) => setParams((old) => {
      const next = new URLSearchParams(old);
      next.delete('page');
      for (const [name, value] of Object.entries(changes)) if (value) next.set(name, value); else next.delete(name);
      return next;
    }, { replace: true }),
  };
}

/** The part of the address that the API understands. Several values are written with commas. */
export function toQuery(params: URLSearchParams, names: string[], more: Record<string, string> = {}) {
  const query = new URLSearchParams();
  for (const name of names) for (const value of params.getAll(name).flatMap((v) => (name === 'q' ? [v] : v.split(',')))) if (value) query.append(name, value);
  for (const [name, value] of Object.entries(more)) if (value) query.set(name, value);
  return query.toString();
}

function Search({ label, value, onValue }: { label: string; value: string; onValue: (v: string) => void }) {
  const [text, setText] = useState(value), sent = useRef(value), wait = useRef(0);
  // A change from outside, such as Clear, replaces what was typed.
  useEffect(() => { if (value !== sent.current) { sent.current = value; setText(value); } }, [value]);
  // Whoever follows a link must not be brought back by a search that is still waiting, not even while the next page is being opened.
  useEffect(() => {
    const follow = (e: globalThis.MouseEvent) => { if (!e.ctrlKey && !e.metaKey && !e.shiftKey && (e.target as Element).closest('a[href]')) clearTimeout(wait.current); };
    document.addEventListener('click', follow, true);
    return () => { document.removeEventListener('click', follow, true); clearTimeout(wait.current); };
  }, []);
  const { t } = useOffice();
  return <label>{t.common.search}<input type="search" className="input" value={text} placeholder={label} maxLength={100} onChange={(e) => { const v = e.target.value; setText(v); clearTimeout(wait.current); wait.current = window.setTimeout(() => { sent.current = v.trim(); onValue(v.trim()); }, 250); }} /></label>;
}

export function Filters({ filters, children }: { filters: Filter[]; children?: ReactNode }) {
  const { t } = useOffice(), { get, set } = useFilters(), used = filters.some((x) => get(x.name)), [open, setOpen] = useState(false);
  // On a phone more than two of them would push the list off the screen, so they wait behind a button that counts the ones in use.
  const others = filters.filter((x) => x.kind !== 'search'), folds = others.length > 2, count = others.filter((x) => get(x.name)).length;
  return (
    <div className="filters" role="search" data-folded={(folds && !open) || undefined}>
      {filters.map((x) => x.kind === 'search' && <Search key={x.name} label={x.label} value={get(x.name)} onValue={(v) => set({ [x.name]: v })} />)}
      {folds && <button type="button" className="button line fold" aria-expanded={open} onClick={() => setOpen(!open)}>{t.common.filters}{count > 0 && <span className="count">{count}</span>}</button>}
      {others.map((x) => {
        const value = get(x.name);
        if (x.kind === 'flag') return <label key={x.name} className="check"><input type="checkbox" checked={value === 'true'} onChange={(e) => set({ [x.name]: e.target.checked ? 'true' : '' })} />{x.label}</label>;
        if (x.kind === 'date') return <label key={x.name}>{x.label}<input type="date" className="input" value={value} onChange={(e) => set({ [x.name]: e.target.value })} /></label>;
        return x.kind === 'choice' && <label key={x.name}>{x.label}<select className="input" value={x.options.some(([v]) => v === value) ? value : ''} onChange={(e) => set({ [x.name]: e.target.value })}><option value="">{x.all ?? t.common.all}</option>{x.options.map(([v, name]) => <option key={v} value={v}>{name}</option>)}</select></label>;
      })}
      {used && <button type="button" className="tool" onClick={() => set(Object.fromEntries(filters.map((x) => [x.name, ''])))}>{t.common.clear}</button>}
      {children}
    </div>
  );
}

/** A click anywhere in a row opens its record. Links, buttons and marked text keep their own meaning. */
function openRow(e: MouseEvent<HTMLTableRowElement>) {
  if ((e.target as Element).closest('a, button, input, select, label') || getSelection()?.toString()) return;
  const main = e.currentTarget.querySelector<HTMLElement>('td:first-child :is(a[href^="/"], button.link)');
  if (main && (e.ctrlKey || e.metaKey) && main instanceof HTMLAnchorElement) open(main.href, '_blank', 'noopener'); else main?.click();
}

export function Table<T>({ columns, rows, id, label, sort, onSort, busy }: { columns: Column<T>[]; rows: T[]; id: (row: T) => string | number; label: string; sort?: string; onSort?: (sort: string) => void; busy?: boolean }) {
  const { t } = useOffice();
  return (
    <div className="table-scroll" aria-busy={busy || undefined} role="region" aria-label={label} tabIndex={0}>
      <table className="grid-table">
        <thead><tr>{columns.map((c) => {
          const name = c.sort, by = onSort && name && sort?.replace('-', '') === name;
          return <th key={c.name} scope="col" className={`${c.end ? 'end' : ''} ${c.hide ?? ''}`} aria-sort={by ? (sort!.startsWith('-') ? 'descending' : 'ascending') : undefined}>{onSort && name ? <button type="button" title={t.common.sortBy(c.label)} onClick={() => onSort(sort === name ? `-${name}` : name)}>{c.label}</button> : c.label}</th>;
        })}</tr></thead>
        <tbody>{rows.map((row) => <tr key={id(row)} onClick={openRow}>{columns.map((c) => <td key={c.name} className={`${c.end ? 'end' : ''} ${c.nowrap ? 'nowrap' : ''} ${c.hide ?? ''}`}>{c.cell(row)}</td>)}</tr>)}</tbody>
      </table>
    </div>
  );
}

/** A table that asks the server for one page at a time, with the filters, order and page of the address. */
export function List<T>({ path, filters = [], fixed, columns, id, empty, label, order, tools }: { path: string; filters?: Filter[]; fixed?: Record<string, string>; columns: Column<T>[]; id: (row: T) => string | number; empty: ReactNode; label: string; order: string; tools?: ReactNode }) {
  const { t } = useOffice(), texts = useAccountText(), { params, set } = useFilters(), [, setParams] = useSearchParams();
  const sort = params.get('sort') ?? order, page = Math.max(1, Number(params.get('page')) || 1);
  const query = toQuery(params, filters.map((x) => x.name), { ...fixed, sort, page: page > 1 ? String(page) : '' });
  const list = useQuery({ queryKey: [path, query], queryFn: () => api<PageOf<T>>('GET', `${path}?${query}`), placeholderData: keepPreviousData });
  const go = (n: number) => setParams((old) => { const next = new URLSearchParams(old); if (n > 1) next.set('page', String(n)); else next.delete('page'); return next; });
  const data = list.data, used = filters.some((x) => params.get(x.name));
  return (
    <>
      {(filters.length > 0 || tools) && <Filters filters={filters}>{tools}</Filters>}
      {list.isError && <p role="alert" className="form-message mb-3" data-bad>{errorText(texts, list.error)}</p>}
      {!data ? !list.isError && <p role="status">{t.common.loading}…</p> : data.total === 0 && !used ? <div className="blank"><p className="max-w-[60ch]">{empty}</p></div> : (
        <>
          {data.items.length ? <Table columns={columns} rows={data.items} id={id} label={label} sort={sort} busy={list.isPlaceholderData} onSort={(s) => set({ sort: s === order ? '' : s })} /> : <p className="blank">{t.common.nothing}</p>}
          <nav className="pages" aria-label={label}>
            <p role="status" className="quiet">{t.common.range((data.page - 1) * data.page_size + 1, Math.min(data.total, data.page * data.page_size), data.total)}</p>
            {data.total > data.page_size && <div className="actions"><button type="button" className="button line" disabled={page <= 1} onClick={() => go(page - 1)}>{t.common.previous}</button><button type="button" className="button line" disabled={page * data.page_size >= data.total} onClick={() => go(page + 1)}>{t.common.next}</button></div>}
          </nav>
        </>
      )}
    </>
  );
}
