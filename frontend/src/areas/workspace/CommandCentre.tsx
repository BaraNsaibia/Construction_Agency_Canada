import { useMemo, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router';
import { api, type Schemas } from '../../api/client.ts';
import { Loaded } from '../account/Loaded.tsx';
import { useModelText, useNames } from '../model/Panels.tsx';
import { STATUSES, type Status } from '../model/pieces.ts';
import { Stage, useSelection } from '../model/Stage.tsx';
import { Tree } from '../model/Tree.tsx';
import { usePage } from '../public/use-page.ts';
import { Ask, Do, Found, Head, Meter, Sample, State } from './kit.tsx';
import { DraftNote, RevisionList, Upload } from './ModelRevisions.tsx';
import { Attention, Selection } from './ModelSelection.tsx';
import { Panel } from './kit.tsx';
import { useGet, useOffice, type PageOf } from './use-office.ts';

type View = Schemas['ModelView'];

/** Every project with its model, and what state its parts are in. */
export function ModelsPage() {
  const { t, f, to } = useOffice(), x = t.model, m = useModelText(), query = useGet<Schemas['ModelRow'][]>('/models');
  return (
    <>
      <Head title={x.title} intro={x.text} />
      <Loaded query={query}>{(rows) => (rows.length === 0 ? <p className="blank">{x.noProjects}</p> : (
        <div className="table-scroll" tabIndex={0} role="region" aria-label={x.title}>
          <table className="grid-table">
            <thead><tr><th scope="col">{x.find}</th><th scope="col" className="far">{t.project.status}</th><th scope="col" className="farther">{t.project.progress}</th><th scope="col">{x.parts}</th><th scope="col" className="end far">{x.revision}</th></tr></thead>
            <tbody>
              {rows.map((r) => {
                const counts = STATUSES.map((s) => [s, r.counts[s] ?? 0] as [Status, number]).filter(([, n]) => n > 0);
                return (
                  <tr key={r.reference}>
                    <td><Link to={to('officeModelOf', r.reference)}>{r.title}</Link><Sample on={r.is_demonstration} /><span className="quiet small block">{r.location}</span></td>
                    <td className="far"><State of="project" is={r.status} /></td>
                    <td className="farther"><Meter value={r.progress_pct} /></td>
                    <td>{counts.length ? <div className="model-row"><span className="state-bar" aria-hidden="true">{counts.map(([s, n]) => <i key={s} data-state={s} style={{ flexGrow: n }} />)}</span><p className="small">{counts.map(([s, n]) => `${n} ${m.state[s].toLowerCase()}`).join(', ')}</p></div> : <span className="quiet">{x.noneYet}</span>}</td>
                    <td className="end far">{r.revision ? f.number(r.revision) : '–'}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ))}</Loaded>
    </>
  );
}

function Room({ view, revision }: { view: View; revision: string | null }) {
  const { t, to, own } = useOffice(), x = t.model, m = useModelText(), [params, setParams] = useSearchParams(), base = `/projects/${view.project_reference}/model`;
  usePage(`${view.project_title}, ${x.title}`);
  const tasks = useGet<PageOf<Schemas['TaskRow']>>(`/tasks?project=${view.project_reference}&page_size=100`).data?.items ?? [];
  const parts = view.components, names = useNames(parts, view.level_names), [several, setSeveral] = useState(false), [listing, setListing] = useState(false);
  const ofTask = (id: number) => parts.filter((p) => p.task_ids.includes(id)).map((p) => p.key);
  const [selected, select] = useSelection(params.get('task') ? ofTask(Number(params.get('task'))) : params.getAll('part'));
  const chosen = useMemo(() => parts.filter((p) => selected.has(p.key)), [parts, selected]);
  const pending = view.revisions.some((r) => r.status === 'CONVERTING' || (r.status === 'READY' && !r.is_current && r.revision > (view.revisions.find((c) => c.is_current)?.revision ?? 0)));
  const go = (n: number | null) => { setListing(false); setParams(n === null ? {} : { revision: String(n) }); };
  const share = view.released
    ? <Do step={() => api('PUT', `${base}/release`, { released: false })}>{x.stop}</Do>
    : <Ask title={x.shareTitle} text={x.shareText} confirm={x.share} step={() => api('PUT', `${base}/release`, { released: true })}>{x.share}</Ask>;
  return (
    <div className="command">
      <header className="command-head">
        <div><h1>{view.project_title}</h1><p className="quiet small"><Link className="text-link" to={to('officeModel')}>{x.title}</Link>{view.is_demonstration && <span className="ml-4">{m.sample}</span>}</p></div>
        <div className="actions items-center">
          {view.is_current && <span className="quiet small">{view.released ? x.shared : x.team}</span>}
          {view.can_manage && view.is_current && share}
          {view.revisions.length > 0 && <button type="button" className="button line" aria-haspopup="dialog" onClick={() => setListing(true)}>{x.revisions} ({view.revisions.length}){pending && <i className="dot" aria-label={x.state.READY} />}</button>}
          <Link className="button line" to={to('officeProject', view.project_reference)}>{t.common.openIn(own({ name_en: 'the project', name_fr: 'le projet' }))}</Link>
        </div>
      </header>
      {view.revision !== null ? (
        <>
          <Stage url={`/api/v1${base}/revisions/${view.revision}/file`} parts={parts} names={names} selected={selected} onSelect={(keys, more) => select(keys, more || (several && keys.length > 0))} />
          <aside className="command-side">
            {revision && !view.is_current && <DraftNote view={view} onGo={go} />}
            <section aria-live="polite" className="command-top">
              {chosen.length > 0 ? <Selection parts={chosen} names={names} tasks={tasks} base={base} manage={view.can_manage} onClear={() => select([], false)} /> : <Attention parts={parts} tasks={tasks} onShow={(id) => select(ofTask(id), false)} />}
            </section>
            <section className="command-list">
              <header><h2>{m.parts}</h2><label className="check small"><input type="checkbox" checked={several} onChange={(e) => setSeveral(e.target.checked)} />{m.several}</label></header>
              <Tree parts={parts} names={names} selected={selected} onSelect={select} several={several} />
            </section>
          </aside>
        </>
      ) : (
        <div className="command-empty"><h2>{x.noModel}</h2>{view.can_manage ? <><p>{x.noModelText}</p><Upload base={base} onDone={go} /></> : <p>{x.noModelOther}</p>}{view.revisions.length > 0 && <RevisionList view={view} onGo={go} />}</div>
      )}
      <Panel title={x.revisions} open={listing} onClose={() => setListing(false)}>{listing && <>{view.can_manage && <Upload base={base} onDone={go} />}<RevisionList view={view} onGo={go} /></>}</Panel>
    </div>
  );
}

export function ModelPage() {
  const { slug = '' } = useParams(), [params] = useSearchParams(), revision = params.get('revision');
  const query = useGet<View>(`/projects/${slug}/model${revision ? `?revision=${encodeURIComponent(revision)}` : ''}`);
  return <Found query={query}>{(view) => <Room key={`${view.project_reference}/${view.revision}`} view={view} revision={revision} />}</Found>;
}
