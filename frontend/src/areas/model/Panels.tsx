import { Component, useMemo, useState, type ReactNode } from 'react';
import { en } from '../../content/model/en.ts';
import { fr } from '../../content/model/fr.ts';
import { useLocale } from '../../i18n/index.tsx';
import type { CameraRequest, ViewName } from './CameraRig.tsx';
import { STATUSES, type ModelPart, type Status } from './pieces.ts';
import type { Cut } from './Viewer.tsx';

export const useModelText = () => { const { lang } = useLocale(); return lang === 'fr' ? fr : en; };

/** Names of kinds and levels. A model may bring its own names for its storeys. */
export function useNames(parts: ModelPart[], given: Record<string, string>) {
  const { t: site } = useLocale(), t = useModelText();
  return useMemo(() => {
    const kinds = site.explorer.categories as Record<string, { name: string }>, top = Math.max(...parts.map((p) => p.level)), roof = parts.some((p) => p.level === top && p.category === 'roof');
    return {
      kind: (category: string) => (kinds[category] ?? kinds.other).name, kinds: Object.entries(kinds).map(([key, k]): [string, string] => [key, k.name]),
      level: (n: number) => given[String(n)] ?? (roof && n === top && n > 0 ? t.roof : t.level(n)),
    };
  }, [parts, given, site, t]);
}
export type Names = ReturnType<typeof useNames>;

const tally = (parts: ModelPart[]) => { const n = new Map<Status, number>(); for (const p of parts) n.set(p.status, (n.get(p.status) ?? 0) + 1); return n; };

export function StatusBar({ parts }: { parts: ModelPart[] }) {
  const n = tally(parts);
  return <span className="state-bar" aria-hidden="true">{STATUSES.map((s) => n.has(s) && <i key={s} data-state={s} style={{ flexGrow: n.get(s) }} />)}</span>;
}

/** What each colour means and how many parts have it. Choosing one lets the others fade. */
export function Legend({ parts, only, onOnly }: { parts: ModelPart[]; only: ReadonlySet<Status>; onOnly: (only: Set<Status>) => void }) {
  const t = useModelText(), n = tally(parts);
  const toggle = (s: Status) => { const next = new Set(only); if (!next.delete(s)) next.add(s); onOnly(next); };
  return (
    <div className="state-key" role="group" aria-label={`${t.filter}. ${t.filterText}`}>
      {STATUSES.map((s) => n.has(s) && <button key={s} type="button" aria-pressed={only.has(s)} onClick={() => toggle(s)}><i data-state={s} aria-hidden="true" /><span>{t.state[s]}</span><b>{n.get(s)}</b></button>)}
      {only.size > 0 && <button type="button" className="text-link" onClick={() => onOnly(new Set())}>{t.all}</button>}
    </div>
  );
}

export interface LevelChoice { level: number; only: boolean }
/** The storeys as on a section drawing, each with the state of its parts. */
export function Levels({ parts, names, choice, onChoice }: { parts: ModelPart[]; names: Names; choice: LevelChoice | null; onChoice: (choice: LevelChoice | null) => void }) {
  const t = useModelText(), levels = useMemo(() => [...Map.groupBy(parts, (p) => p.level)].sort(([a], [b]) => b - a), [parts]);
  if (levels.length < 2) return null;
  const only = choice && <label className="check small"><input type="checkbox" checked={choice.only} onChange={(e) => onChoice({ ...choice, only: e.target.checked })} />{t.only}</label>;
  return (
    <>
    <div className="level-menu">
      <select className="input" aria-label={t.levels} value={choice?.level ?? ''} onChange={(e) => onChoice(e.target.value === '' ? null : { level: Number(e.target.value), only: choice?.only ?? false })}>
        <option value="">{t.whole}</option>{levels.map(([level]) => <option key={level} value={level}>{names.level(level)}</option>)}
      </select>
      {only}
    </div>
    <div className="level-rail" role="group" aria-label={t.levels}>
      <button type="button" aria-pressed={choice === null} onClick={() => onChoice(null)}>{t.whole}</button>
      {levels.map(([level, items]) => <button key={level} type="button" aria-pressed={choice?.level === level} aria-label={choice?.only ? names.level(level) : t.upTo(names.level(level))} onClick={() => onChoice(choice?.level === level ? null : { level, only: choice?.only ?? false })}><span>{names.level(level)}</span><StatusBar parts={items} /></button>)}
      {only}
    </div>
    </>
  );
}

const VIEWS: Exclude<ViewName, 'frame'>[] = ['overview', 'plan', 'front', 'right', 'back', 'left'];
export interface ViewState { camera: CameraRequest; finish: 'status' | 'materials'; apart: number; cut: Cut | null }
export const START: ViewState = { camera: { name: 'overview', id: 0 }, finish: 'status', apart: 0, cut: null };

export function Finish({ state, onState }: { state: ViewState; onState: (state: ViewState) => void }) {
  const t = useModelText();
  return <div className="switch" role="group" aria-label={t.colour}>{(['status', 'materials'] as const).map((f) => <button key={f} type="button" aria-pressed={state.finish === f} onClick={() => onState({ ...state, finish: f })}>{t[f]}</button>)}</div>;
}

export function Tools({ state, onState, selection }: { state: ViewState; onState: (state: ViewState) => void; selection: boolean }) {
  const t = useModelText(), { camera, apart, cut } = state, look = (name: ViewName) => onState({ ...state, camera: { name, id: camera.id + 1 } });
  return (
    <>
    <div className="model-tools">
      <div className="switch" role="group" aria-label={t.views}>{VIEWS.map((name) => <button key={name} type="button" aria-pressed={camera.name === name} onClick={() => look(name)}>{t.view[name]}</button>)}<button type="button" disabled={!selection} onClick={() => look('frame')}>{t.frame}</button></div>
      <label className="slide">{t.separate}<input type="range" min={0} max={1} step={0.02} value={apart} onChange={(e) => onState({ ...state, apart: Number(e.target.value) })} /></label>
      <label className="slide">{t.cut}
        <select className="input" aria-label={t.cut} value={cut?.axis ?? 'none'} onChange={(e) => { const axis = e.target.value; onState({ ...state, cut: axis === 'none' ? null : { axis: axis as Cut['axis'], at: cut?.at ?? 0.55 } }); }}>
          {(['none', 'level', 'across', 'along'] as const).map((a) => <option key={a} value={a}>{t.cuts[a]}</option>)}
        </select>
      </label>
    </div>
    <div className="model-help"><p>{matchMedia('(pointer: coarse)').matches ? t.helpTouch : t.help}</p>{cut && <label className="slide"><span className="sr-only">{t.cutAt}</span><input type="range" min={0.01} max={0.99} step={0.005} value={cut.at} onChange={(e) => onState({ ...state, cut: { ...cut, at: Number(e.target.value) } })} /></label>}</div>
    </>
  );
}

/** Which parts are drawn, faint or left out, from the chosen storey and statuses. */
export function useShown(choice: LevelChoice | null, only: ReadonlySet<Status>, open: boolean, selected: ReadonlySet<string>) {
  return useMemo(() => (p: ModelPart): 'full' | 'faint' | 'hidden' => {
    if (choice && (choice.only ? p.level !== choice.level : p.level > choice.level)) return 'hidden';
    // What lies in the ground shows when the building is taken apart, or when somebody asks for it.
    if (p.level < 0 && !open && !selected.has(p.key) && choice?.level !== p.level && !only.has(p.status)) return 'hidden';
    return only.size && !only.has(p.status) ? 'faint' : 'full';
  }, [choice, only, open, selected]);
}

export class Guard extends Component<{ fallback: (retry: () => void) => ReactNode; children: ReactNode }, { failed: boolean }> {
  override state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  override render() { return this.state.failed ? this.props.fallback(() => this.setState({ failed: false })) : this.props.children; }
}

/** Remembers a small label that follows the pointer over the model. */
export function useHover(parts: ModelPart[], names: Names) {
  const t = useModelText(), [hover, setHover] = useState<{ key: string; x: number; y: number } | null>(null), part = hover && parts.find((p) => p.key === hover.key);
  return {
    onHover: (key: string | null, x: number, y: number) => setHover((old) => (key ? { key, x, y } : old && null)),
    label: hover && part && <p className="model-tip" style={{ left: hover.x, top: hover.y }}><b>{part.name === part.key ? names.kind(part.category) : part.name}</b> {part.name === part.key && part.key}<span><i data-state={part.status} />{t.state[part.status]}</span></p>,
  };
}
