import { lazy, Suspense, useState, type ReactNode } from 'react';
import { Finish, Guard, Legend, Levels, Tools, useHover, useModelText, useShown, START, type LevelChoice, type Names } from './Panels.tsx';
import type { ModelPart, Status } from './pieces.ts';

// Everything 3D arrives after the page, so the list of parts is there first.
const Viewer = lazy(() => import('./Viewer.tsx').then((m) => ({ default: m.Viewer })));
const hasWebGL = () => { try { return !!document.createElement('canvas').getContext('webgl2'); } catch { return false; } };

/** The model with its tools: views, storeys, section, exploded view, colours and the status filter. */
export function Stage({ url, parts, names, selected, onSelect, children }: { url: string; parts: ModelPart[]; names: Names; selected: ReadonlySet<string>; onSelect: (keys: string[], more: boolean) => void; children?: ReactNode }) {
  const t = useModelText(), [state, setState] = useState(START), [level, setLevel] = useState<LevelChoice | null>(null), [only, setOnly] = useState<ReadonlySet<Status>>(new Set());
  const [webgl] = useState(hasWebGL), shown = useShown(level, only, !!state.cut || state.apart > 0, selected), hover = useHover(parts, names);
  return (
    <section className="model-stage" aria-label={t.title}>
      <div className="model-top"><Legend parts={parts} only={only} onOnly={setOnly} />{webgl && <Finish state={state} onState={setState} />}</div>
      <div className="model-view">
        {webgl ? (
          <Guard key={url} fallback={(retry) => <div className="model-note"><p>{t.failed}</p><button type="button" className="button mt-4" onClick={async () => { (await import('./Viewer.tsx')).forgetModel(url); retry(); }}>{t.retry}</button></div>}>
            <Suspense fallback={<div className="model-note"><p role="status">{t.loading}</p></div>}>
              <Viewer url={url} parts={parts} shown={shown} finish={state.finish} apart={state.apart} cut={state.cut} camera={state.camera} selected={selected} onPick={(key, more) => onSelect(key ? [key] : [], more)} onHover={hover.onHover} />
            </Suspense>
            {hover.label}
          </Guard>
        ) : <div className="model-note"><p>{t.noWebgl}</p></div>}
        <Levels parts={parts} names={names} choice={level} onChoice={setLevel} />
        {children}
      </div>
      {webgl && <Tools state={state} onState={setState} selection={selected.size > 0} />}
    </section>
  );
}

/** Selected parts, by key. Choosing the only selected part again lets it go. */
export function useSelection(start: string[] = []) {
  const [selected, setSelected] = useState<ReadonlySet<string>>(() => new Set(start));
  const select = (keys: string[], more: boolean) => setSelected((old) => {
    if (!more) return keys.length === 1 && old.size === 1 && old.has(keys[0]) ? new Set() : new Set(keys);
    const next = new Set(old), all = keys.every((k) => next.has(k));
    for (const k of keys) if (all) next.delete(k); else next.add(k);
    return next;
  });
  return [selected, select] as const;
}
