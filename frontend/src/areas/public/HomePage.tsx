import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router';
import { LAKE_ROOF, ROOF, floorY } from '../../building/measures.ts';
import { Render } from '../../components/Render.tsx';
import { useLocale } from '../../i18n/index.tsx';
import { useSite } from '../../content/live-site.ts';
import { Company } from './sections/Company.tsx';
import { Projects } from './sections/Projects.tsx';
import { Request } from './sections/Request.tsx';
import { ServiceSheet } from './sections/ServiceSheet.tsx';
import { askFirstPicture } from './first-picture.ts';
import { SiteFooter } from './SiteFooter.tsx';
import { SiteHeader } from './SiteHeader.tsx';
import type { StageControls } from './stage-loop.ts';
import { Steady } from './Steady.ts';
import { usePage } from './use-page.ts';

const Chapter = ({ id, side, last, children }: { id: string; side?: 'right'; last?: boolean; children: ReactNode }) => (
  <section id={id} data-chapter className={`chapter ${last ? 'last' : ''}`}><div className={`copy ${side ?? ''}`}>{children}</div></section>
);

export function HomePage() {
  const { t, to, lang } = useLocale();
  usePage();
  const stage = useRef<HTMLDivElement>(null), canvas = useRef<HTMLCanvasElement>(null), labels = useRef<HTMLDivElement>(null);
  const story = useRef<HTMLElement>(null), header = useRef<HTMLElement>(null), controls = useRef<StageControls>(null);
  const [floor, setFloor] = useState(LAKE_ROOF), [fallback, setFallback] = useState(false);
  const [params, setParams] = useSearchParams(), asked = params.get('service'), site = useSite(), { services } = site;
  const open = services.find((s) => s.code === asked) ?? null;
  const [service, setService] = useState('');

  useEffect(() => {
    let stopped = false;
    askFirstPicture();
    // The page is usable before the 3D code arrives.
    void import('./stage-loop.ts').then(({ startStage }) => {
      if (stopped) return;
      controls.current = startStage({ stage: stage.current!, canvas: canvas.current!, labels: labels.current!, story: story.current!, header: header.current, onFallback: () => setFallback(true) });
    });
    // Smooth scrolling starts once the first position is set, so returning visitors are not dragged through the page.
    const timer = setTimeout(() => { document.documentElement.dataset.smooth = ''; }, 300);
    return () => { stopped = true; clearTimeout(timer); delete document.documentElement.dataset.smooth; controls.current?.stop(); controls.current = null; };
  }, []);

  const pickFloor = (level: number) => { setFloor(level); controls.current?.showFloor(level); };
  const openService = (id: string | null) => setParams(id ? { service: id } : {}, { preventScrollReset: true, replace: true });
  const metres = new Intl.NumberFormat(`${lang}-CA`, { minimumFractionDigits: 2 });

  return (
    <>
      <div className="stage" ref={stage}>
        {/* A fresh canvas per mount: a disposed WebGL context cannot be reused. */}
        <canvas ref={canvas} role="img" aria-label={t.home.scene} hidden={fallback} />
        {fallback && <Render className="still" name="hillcrest-main" alt={t.projects.items.hillcrest.alt} loading="eager" />}
      </div>
      <div className="labels" ref={labels} aria-hidden="true">
        {Array.from({ length: ROOF + 2 }, (_, i) => i - 1).map((l) => (
          <div key={l} data-level={l}>
            <span className="height">{l === 0 ? `±${metres.format(0)}` : `+${metres.format(floorY(l) - floorY(0))}`}</span>
            <span className="use">{l < 0 ? <b>{t.building.foundations}</b> : <><b>{t.building.levels[l]}</b><span>{t.building.uses[l]}</span></>}</span>
          </div>
        ))}
      </div>
      <Steady by={site} jump={useLocation()} />
      <SiteHeader ref={header} />
      <main className="story" ref={story} id="content" tabIndex={-1}>
        <Chapter id="home">
          <h1 className="title-1">{t.home.title}</h1>
          <p>{t.home.text}</p>
          <div className="mt-8 flex flex-wrap gap-3.5 max-lg:mt-5 max-lg:gap-2.5">
            <Link className="button accent" to={{ hash: '#request' }}>{t.home.request}</Link>
            <Link className="button line" to={{ hash: '#projects' }}>{t.home.projects}</Link>
          </div>
        </Chapter>
        <Chapter id="about" side="right"><h2 className="title-2">{t.about.title}</h2><p>{t.about.text}</p></Chapter>
        <div data-cover="before"><Company /><div className="runway" /></div>
        <Chapter id="structure"><h2 className="title-2">{t.structure.title}</h2><p>{t.structure.text}</p></Chapter>
        <Chapter id="services">
          <h2 className="title-2">{t.services.title}</h2>
          <ul className="story-lines">
            {services.map((s) => <li key={s.code}><button type="button" aria-haspopup="dialog" onClick={() => openService(s.code)}>{s.name}</button></li>)}
          </ul>
        </Chapter>
        <div data-cover="during"><Projects /></div>
        <Chapter id="building" side="right">
          <h2 className="title-2">{t.building.title}</h2>
          <p>{t.building.text}</p>
          <div className="floors" role="group" aria-label={t.building.choose}>
            {Array.from({ length: LAKE_ROOF + 1 }, (_, i) => LAKE_ROOF - i).map((l) => <button key={l} type="button" aria-pressed={floor === l} onClick={() => pickFloor(l)}>{l === LAKE_ROOF ? t.building.whole : t.building.levels[l]}</button>)}
          </div>
          <Link className="text-link" to={to('explore', 'lakeside')} viewTransition>{t.building.open}</Link>
        </Chapter>
        <Chapter id="contact" last>
          <h2 className="title-2">{t.contact.title}</h2>
          <p>{t.contact.text}</p>
          <Link className="button accent mt-8" to={{ hash: '#request' }}>{t.nav.quote}</Link>
        </Chapter>
        <Request service={service} onService={setService} />
        <SiteFooter />
      </main>
      <ServiceSheet service={open} onClose={() => openService(null)} onRequest={(id) => setService(id)} />
    </>
  );
}
