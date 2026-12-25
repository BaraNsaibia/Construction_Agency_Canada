import { Component, Suspense, useCallback, useMemo, useRef, useState, type ReactNode } from 'react';
import { Link, useParams } from 'react-router';
import { useLoader } from '@react-three/fiber';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { describeComponents } from '../../../building/info.ts';
import { loadTextures } from '../../../building/materials.ts';
import { MODELS } from '../../../building/models/index.ts';
import type { ModelId } from '../../../building/models/index.ts';
import { useSite } from '../../../content/live-site.ts';
import { useLocale } from '../../../i18n/index.tsx';
import { translatePath } from '../../../i18n/paths.ts';
import { media } from '../../../media.ts';
import { MessagePage } from '../MessagePage.tsx';
import { usePage } from '../use-page.ts';
import { PartsList } from './PartsList.tsx';
import { Viewer, type CameraRequest, type ViewName } from './Viewer.tsx';

const TOUCH = matchMedia('(pointer: coarse)').matches;
const VIEWS: ViewName[] = ['axonometric', 'front', 'side', 'back', 'top'];
const hasWebGL = () => { try { return !!document.createElement('canvas').getContext('webgl2'); } catch { return false; } };

class Guard extends Component<{ fallback: (retry: () => void) => ReactNode; children: ReactNode }, { failed: boolean }> {
  override state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  override render() { return this.state.failed ? this.props.fallback(() => this.setState({ failed: false })) : this.props.children; }
}

export function ExplorerPage() {
  const { slug } = useParams(), { projects, failed } = useSite(), project = projects?.find((p) => p.slug === slug);
  // The house by the lake is opened from the home page, so it can always be seen, also where it is not published as a project.
  const model = project?.model ?? (slug === 'lakeside' ? slug : null);
  if (!projects && !failed) return <main className="field min-h-screen" data-field="mist" aria-busy="true" />;
  return model ? <Explorer key={model} slug={model} back={project ? 'project' : 'home'} /> : <MessagePage />;
}

function Explorer({ slug, back }: { slug: ModelId; back: 'project' | 'home' }) {
  const { t, to, lang } = useLocale(), e = t.explorer, text = t.projects.items[slug];
  usePage(`${text.title}, ${e.title}`, text.summary);
  const model = useMemo(() => MODELS[slug](), [slug]);
  const [textures] = useState(loadTextures);
  const parts = useMemo(() => describeComponents(model), [model]);
  const levelName = useCallback((level: number) => (level < 0 ? e.below : level === model.roof ? t.explorer.levels.at(-1)! : t.explorer.levels[level]), [e, t, model]);
  const levels = useMemo(() => [...new Set(parts.map((p) => p.level))].filter((l) => l >= 0).sort((a, b) => b - a), [parts]);
  const [selected, setSelected] = useState<string | null>(null), [maxLevel, setMaxLevel] = useState(levels[0]), [separate, setSeparate] = useState(false);
  const [camera, setCamera] = useState<CameraRequest>({ name: 'axonometric', id: 0 }), [webgl] = useState(hasWebGL);
  const url = media(`models/${slug}.glb`), part = parts.find((p) => p.key === selected);
  const metres = new Intl.NumberFormat(`${lang}-CA`, { maximumFractionDigits: 2, minimumFractionDigits: 1 });
  const other = lang === 'en' ? 'fr' : 'en', about = useRef<HTMLElement>(null);

  const select = (key: string | null) => {
    setSelected(key);
    // A part chosen in the list may sit on a level that is switched off.
    const level = parts.find((p) => p.key === key)?.level;
    if (level !== undefined && level > maxLevel) setMaxLevel(level);
  };

  return (
    <main className="explorer field" data-field="mist">
      <header className="explorer-head">
        {back === 'project' ? <Link to={to('project', slug)} viewTransition className="text-link">{e.back}</Link> : <Link to={{ pathname: to('home'), hash: '#building' }} className="text-link">{t.notFound.back}</Link>}
        <h1>{text.title}</h1>
        <span>{t.sample.model}</span>
        <Link to={translatePath(to('explore', slug), other)} lang={other} className="text-link ml-auto" title={t.nav.switchLabel}>{t.nav.switchTo}</Link>
      </header>

      <div className="explorer-model">
        {webgl ? (
          <Guard fallback={(retry) => <div className="explorer-note"><p>{e.failed}</p><button type="button" className="button mt-5" onClick={() => { useLoader.clear(GLTFLoader, url); retry(); }}>{e.retry}</button></div>}>
            <Suspense fallback={<div className="explorer-note"><p role="status">{e.loading}</p></div>}>
              <Viewer url={url} textures={textures} model={model} view={model.view} camera={camera} maxLevel={maxLevel} separate={separate} selected={selected} onSelect={select} />
            </Suspense>
          </Guard>
        ) : <div className="explorer-note"><p>{e.noWebgl}</p></div>}
        {part && webgl && <button type="button" className="explorer-picked" onClick={() => about.current?.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' })}><span>{e.categories[part.category].name}</span><span>{e.details}</span></button>}
      </div>

      <section className="explorer-tools" aria-label={e.views}>
        <div className="choices" role="group" aria-label={e.views}>
          {VIEWS.map((name) => <button key={name} type="button" aria-pressed={camera.name === name} onClick={() => setCamera({ name, id: camera.id + 1 })}>{e.view[name]}</button>)}
        </div>
        <div className="flex min-w-0 max-w-full flex-wrap items-center gap-x-5 gap-y-2">
          <label className="flex min-w-0 max-w-full items-center gap-3 font-semibold">{e.show}
            <select className="input min-w-0 shrink !w-auto !min-h-11 !py-1 font-normal" value={maxLevel} onChange={(ev) => setMaxLevel(Number(ev.target.value))}>
              {levels.map((l) => <option key={l} value={l}>{l === levels[0] ? e.everything : e.upTo(levelName(l))}</option>)}
            </select>
          </label>
          <label className="flex min-h-11 items-center gap-2.5 font-semibold"><input type="checkbox" className="size-5 accent-ink" checked={separate} onChange={(ev) => setSeparate(ev.target.checked)} />{e.separate}</label>
        </div>
        <p className="explorer-help">{TOUCH ? e.helpTouch : e.help}</p>
      </section>

      <aside className="explorer-side field" data-field="white">
        <section aria-live="polite" ref={about}>
          <h2>{part ? e.categories[part.category].name : e.selected}</h2>
          {part ? (
            <>
              <p>{e.categories[part.category].text}</p>
              <dl className="mt-3">
                <div className="rule"><dt>{e.level}</dt><dd>{levelName(part.level)}</dd></div>
                <div className="rule"><dt>{e.size}</dt><dd>{part.size.map((v) => metres.format(v)).join(' × ')} m<br /><small>{e.dimensions}</small></dd></div>
                <div className="rule"><dt>{e.material}</dt><dd>{[...new Set(part.materials.map((m) => e.materials[m]))].join(', ')}</dd></div>
              </dl>
              <button type="button" className="text-link mt-2 min-h-11" onClick={() => setSelected(null)}>{e.clear}</button>
            </>
          ) : <p>{e.nothing}</p>}
        </section>
        <h2 className="rule-strong mt-5 pt-4">{e.parts}</h2>
        <PartsList parts={parts} levelName={levelName} selected={selected} onSelect={select} />
      </aside>
    </main>
  );
}
