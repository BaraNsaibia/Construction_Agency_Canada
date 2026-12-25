import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router';
import { api } from '../../api/client.ts';
import { NoEmail } from '../../components/NoEmail.tsx';
import { Loaded } from '../account/Loaded.tsx';
import { errorText, useAccountText } from '../account/text.ts';
import { usePage } from '../public/use-page.ts';
import { Letter, type Inbox, type Message } from './Letter.tsx';
import { useOffice } from './use-office.ts';

const SHOWS = ['all', 'waiting', 'answered'] as const, KINDS = ['REQUEST', 'QUESTION'] as const;
const EVERY = 30_000;

/** The filters live in the address, so a language change, a reload and Back keep them. */
function useFilters() {
  const [params, setParams] = useSearchParams(), q = params.get('q') ?? '', page = Math.max(1, Math.trunc(Number(params.get('page'))) || 1);
  const kind = KINDS.find((k) => k === params.get('kind')) ?? null, show = SHOWS.find((s) => s === params.get('show')) ?? 'all';
  const change = (next: Record<string, string>) => setParams((old) => {
    const all = { ...Object.fromEntries(old), page: '', ...next };
    return Object.fromEntries(Object.entries(all).filter(([, v]) => v));
  }, { replace: true, preventScrollReset: true });
  const asked = new URLSearchParams({ page: String(page), ...(q && { q }), ...(kind && { kind }), ...(show !== 'all' && { handled: String(show === 'answered') }) }).toString();
  return { q, kind, show, page, change, asked, search: params.size ? `?${params}` : '', filtered: !!q || !!kind || show !== 'all' };
}
type Filters = ReturnType<typeof useFilters>;

function Tools({ f, waiting }: { f: Filters; waiting: number }) {
  const { t } = useOffice(), [text, setText] = useState(f.q), { change, q } = f, input = useRef<HTMLInputElement>(null), latest = useRef(change);
  useEffect(() => { latest.current = change; });
  // Not while somebody types: the address follows the field, a little later.
  useEffect(() => { if (document.activeElement !== input.current) setText(q); }, [q]);
  useEffect(() => {
    if (text.trim() === q) return;
    const timer = setTimeout(() => latest.current({ q: text.trim() }), 250);
    return () => clearTimeout(timer);
  }, [text, q]);
  return (
    <form role="search" className="grid grid-cols-2 gap-2.5" onSubmit={(e) => { e.preventDefault(); change({ q: text.trim() }); }}>
      <div className="choices col-span-2" role="group" aria-label={t.show}>
        {SHOWS.map((s) => <button key={s} type="button" aria-pressed={f.show === s} onClick={() => change({ show: s === 'all' ? '' : s })}>{t.shows[s]}{s === 'waiting' && waiting > 0 && ` (${waiting})`}</button>)}
      </div>
      <input ref={input} type="search" className="input" name="q" aria-label={t.search} placeholder={t.search} maxLength={100} value={text} onChange={(e) => setText(e.target.value)} />
      <select className="input" aria-label={t.kind} value={f.kind ?? ''} onChange={(e) => change({ kind: e.target.value })}><option value="">{t.kinds.all}</option>{KINDS.map((k) => <option key={k} value={k}>{t.kinds[k]}</option>)}</select>
    </form>
  );
}

function Entry({ message: m, search, current }: { message: Message; search: string; current: boolean }) {
  const { t, lang, to, short } = useOffice(), service = lang === 'fr' ? m.service_fr : m.service_en;
  return (
    <li>
      <Link to={{ pathname: to('message', m.reference), search }} state={{ fromList: true }} className="entry" aria-current={current || undefined} data-waiting={!m.handled_at || undefined}>
        <span className="entry-top"><b>{m.name}</b><time dateTime={m.created_at}>{short(m.created_at)}</time></span>
        <span className="block">{!m.handled_at && <span className="sr-only">{t.waiting}. </span>}{t.one[m.kind]}{service && `: ${service}`}{m.is_demonstration && ` (${t.sample.toLowerCase()})`}</span>
        <span className="entry-words">{m.message}</span>
      </Link>
    </li>
  );
}

function List({ data, f, shown }: { data: Inbox; f: Filters; shown?: string }) {
  const { t } = useOffice(), last = Math.max(1, Math.ceil(data.total / data.page_size));
  const turn = (page: number, name: string, possible: boolean) => <button type="button" className="button line" disabled={!possible} onClick={() => f.change({ page: String(page) })}>{name}</button>;
  if (!data.items.length) return <div className="py-6"><p>{f.filtered || f.page > 1 ? t.noMatch : t.none}</p>{(f.filtered || f.page > 1) && <button type="button" className="button line mt-4" onClick={() => f.change({ q: '', kind: '', show: '' })}>{t.reset}</button>}</div>;
  return (
    <>
      <ul className="entries">{data.items.map((m) => <Entry key={m.reference} message={m} search={f.search} current={m.reference === shown} />)}</ul>
      {last > 1 && <nav aria-label={t.pages} className="flex items-center justify-between gap-3 py-4">{turn(data.page - 1, t.newer, data.page > 1)}<span>{t.page(data.page, last)}</span>{turn(data.page + 1, t.older, data.page < last)}</nav>}
    </>
  );
}

/** On a large screen the list with the chosen message beside it. On a phone one or the other. */
export function InboxPage() {
  const { t, to } = useOffice(), texts = useAccountText(), { slug } = useParams(), f = useFilters(), navigate = useNavigate();
  const fromList = !!(useLocation().state as { fromList?: boolean } | null)?.fromList, heading = useRef<HTMLHeadingElement>(null);
  const list = useQuery({ queryKey: ['inbox', f.asked], queryFn: () => api<Inbox>('GET', `/inbox?${f.asked}`), placeholderData: keepPreviousData, refetchInterval: EVERY });
  const listed = list.data?.items.find((m) => m.reference === slug), waiting = list.data?.waiting ?? 0;
  // A message can be opened from an email, or have left the list because it was answered.
  const single = useQuery({ queryKey: ['message', slug], queryFn: () => api<Message>('GET', `/inbox/${encodeURIComponent(slug!)}`), enabled: !!slug && !listed && !list.isPending });
  const open = slug ? listed ?? single.data : list.data?.items[0];
  usePage(waiting ? `(${waiting}) ${t.title}` : t.title);
  useEffect(() => { if (slug && fromList && !matchMedia('(width >= 56.25rem)').matches) heading.current?.focus({ preventScroll: true }); }, [slug, fromList]);

  return (
    <main id="content" tabIndex={-1} className="inbox" data-open={slug ? '' : undefined}>
      <div className="inbox-list">
        <h1 className="title-3">{t.title}</h1>
        <div className="inbox-rest">
          <p role="status" className="mt-1 mb-4">{list.data ? (f.filtered ? t.found(list.data.total) : t.count(list.data.total, waiting)) : '\u00a0'}</p>
          <Tools f={f} waiting={waiting} />
          {list.isError && list.data && <p role="alert" className="form-message mt-4" data-bad>{errorText(texts, list.error)}</p>}
          <div className="mt-4"><Loaded query={list}>{(data) => <List data={data} f={f} shown={open?.reference} />}</Loaded></div>
          <NoEmail className="py-4 text-base" />
        </div>
      </div>
      <section className="inbox-message" aria-label={t.message}>
        {slug && <Link className="text-link lg:hidden" to={{ pathname: to('office'), search: f.search }} onClick={(e) => { if (fromList) { e.preventDefault(); navigate(-1); } }}>{t.back}</Link>}
        {open ? <Letter key={open.reference} message={open} heading={heading} onChange={() => { if (!slug) navigate({ pathname: to('message', open.reference), search: f.search }, { replace: true }); }} />
          : slug && <Loaded query={single}>{() => null}</Loaded>}
      </section>
    </main>
  );
}
