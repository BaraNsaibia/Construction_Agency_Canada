import { Link } from 'react-router';
import { api, type Schemas } from '../../api/client.ts';
import { Stars } from '../../components/Stars.tsx';
import { Bars } from './charts.tsx';
import { Do, Head, Mark, Part, Sample, type Tone } from './kit.tsx';
import { List, type Column, type Filter } from './List.tsx';
import { useGet, useOffice } from './use-office.ts';

type Row = Schemas['StaffRating'];
type OfProject = Schemas['ProjectRating'];
const TONES = { waiting: 'wait', published: 'good', private: 'idle' } as const satisfies Record<string, Tone>;
const stateOf = (x: OfProject) => (x.published_at ? 'published' : x.may_publish ? 'waiting' : 'private');

/** Whether the website shows it, and under which name. */
function Shown({ x }: { x: OfProject }) {
  const r = useOffice().t.rating, state = stateOf(x);
  return <><Mark tone={TONES[state]}>{r.states[state]}</Mark>{x.public_name && <span className="quiet small block">{r.as(x.public_name)}</span>}</>;
}

/** Only an administrator decides, and only when the client allowed it. The server checks both again. */
export function Decide({ x, ready = true, className }: { x: OfProject; ready?: boolean; className?: string }) {
  const { t, admin } = useOffice(), r = t.rating, state = stateOf(x);
  if (!admin || state === 'private') return null;
  if (state === 'published') return <Do className={className} done={r.nowPrivate} step={() => api('POST', `/ratings/${x.id}/withhold?version=${x.version}`)}>{r.withhold}</Do>;
  return ready ? <Do className={className} done={r.nowPublic} step={() => api('POST', `/ratings/${x.id}/publish?version=${x.version}`)}>{r.publish}</Do> : <span className="quiet small">{r.notPublic}</span>;
}

export function Words({ x }: { x: OfProject }) {
  const r = useOffice().t.rating;
  return x.comment ? <p lang={x.language} className="max-w-[56ch] py-1 whitespace-pre-wrap break-words">{x.comment}</p> : <span className="quiet block">{r.noComment}</span>;
}

function Summary() {
  const { t, f, to } = useOffice(), r = t.rating, sum = useGet<Schemas['RatingSummary']>('/ratings/summary').data;
  if (!sum || sum.average === null) return null;
  return (
    <div className="mb-8 grid items-center gap-x-14 gap-y-6 sm:grid-cols-[auto_minmax(0,30rem)] sm:justify-start">
      <div><p className="quiet">{r.average}</p><p className="text-[2.75rem] leading-tight font-[640] tabular-nums">{f.number(sum.average)}</p><p>{r.of(sum.count)}</p></div>
      <Bars label={r.spread} rows={[5, 4, 3, 2, 1].map((n) => ({ key: String(n), name: r.count(n), value: sum.by_stars[n - 1], to: `${to('officeRatings')}?stars=${n}` }))} />
    </div>
  );
}

export function RatingsPage() {
  const { t, f, to, admin } = useOffice(), r = t.rating;
  const filters: Filter[] = [
    { kind: 'search', name: 'q', label: r.find }, { kind: 'choice', name: 'state', label: r.state, options: Object.entries(r.states) },
    { kind: 'choice', name: 'stars', label: r.stars, options: [5, 4, 3, 2, 1].map((n) => [String(n), r.count(n)]) },
  ];
  const columns: Column<Row>[] = [
    { name: 'project', label: r.project, sort: 'project', cell: (x) => <><Link to={to('officeProject', x.project_reference)}>{x.project_title}</Link><Sample on={x.is_demonstration} /><span className="quiet small block">{x.client_name}</span>
      {/* On a narrow screen the whole rating stands here, so that nobody decides without the words. */}
      <div className="near py-2"><Stars value={x.stars} label={r.outOf(x.stars)} /><Words x={x} /><div className="mt-2"><Shown x={x} /></div><div className="mt-2 empty:hidden"><Decide x={x} ready={x.project_is_public} className="text-link" /></div></div></> },
    { name: 'stars', label: r.stars, sort: 'stars', nowrap: true, hide: 'far', cell: (x) => <Stars value={x.stars} label={r.outOf(x.stars)} /> },
    { name: 'comment', label: r.comment, hide: 'far', cell: (x) => <Words x={x} /> },
    { name: 'given', label: r.given, sort: 'rated_at', nowrap: true, hide: 'farther', cell: (x) => f.brief(x.rated_at) },
    { name: 'state', label: r.state, hide: 'far', cell: (x) => <Shown x={x} /> },
    ...(admin ? [{ name: 'do', label: t.common.actions, end: true, hide: 'far' as const, cell: (x: Row) => <Decide x={x} ready={x.project_is_public} className="text-link" /> }] : []),
  ];
  return <><Head title={r.title} intro={r.text} /><Summary /><List path="/ratings" label={r.title} filters={filters} columns={columns} id={(x) => x.id} empty={r.empty} order="-rated_at" /></>;
}

/** On the page of the project it belongs to. */
export function ProjectRating({ rating: x }: { rating: OfProject }) {
  const { t, f, to } = useOffice(), r = t.rating;
  return (
    <Part title={r.ofProject} action={<Link className="text-link" to={to('officeRatings')}>{t.common.all}</Link>}>
      <Stars value={x.stars} label={r.outOf(x.stars)} /><Sample on={x.is_demonstration} />
      {x.comment && <p lang={x.language} className="mt-2 max-w-[70ch] whitespace-pre-wrap">{x.comment}</p>}
      <div className="mt-2"><Shown x={x} /><p className="quiet small">{r.given}: {f.brief(x.rated_at)}</p></div>
      <div className="mt-3"><Decide x={x} /></div>
    </Part>
  );
}
