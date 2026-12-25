import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router';
import { ROOF, floorY } from '../../building/measures.ts';
import { CHAPTERS } from '../../building/timeline.ts';
import { Render } from '../../components/Render.tsx';
import { useLocale } from '../../i18n/index.tsx';
import { useSite } from '../../content/live-site.ts';
import { CompanySheet, Figures } from './sections/Company.tsx';
import { Contact } from './sections/Contact.tsx';
import { Projects } from './sections/Projects.tsx';
import { ServiceSheet } from './sections/ServiceSheet.tsx';
import { askFirstPicture } from './first-picture.ts';
import { SiteFooter } from './SiteFooter.tsx';
import { SiteHeader } from './SiteHeader.tsx';
import { Steady } from './Steady.ts';
import { usePage } from './use-page.ts';

/** Where each chapter begins on the page. The menu leads here, and the building follows them. */
const Marks = () => CHAPTERS.map((id, i) => <span key={id} id={id} data-chapter className="mark" style={{ '--at': i } as CSSProperties} />);

export function HomePage() {
  const { t, lang } = useLocale();
  usePage();
  const stage = useRef<HTMLDivElement>(null), canvas = useRef<HTMLCanvasElement>(null), labels = useRef<HTMLDivElement>(null);
  const story = useRef<HTMLElement>(null), header = useRef<HTMLElement>(null);
  const [fallback, setFallback] = useState(false), [reading, setReading] = useState(false);
  const [params, setParams] = useSearchParams(), asked = params.get('service'), site = useSite(), { services, named } = site;
  const open = services.find((s) => s.code === asked) ?? null;
  const [service, setService] = useState('');

  useEffect(() => {
    let stopped = false, stop = () => {};
    askFirstPicture();
    // The page is usable before the 3D code arrives.
    void import('./stage-loop.ts').then(({ startStage }) => {
      if (stopped) return;
      stop = startStage({ stage: stage.current!, canvas: canvas.current!, labels: labels.current!, story: story.current!, header: header.current, onFallback: () => setFallback(true) });
    });
    // Smooth scrolling starts once the first position is set, so returning visitors are not dragged through the page.
    const timer = setTimeout(() => { document.documentElement.dataset.smooth = ''; }, 300);
    return () => { stopped = true; clearTimeout(timer); delete document.documentElement.dataset.smooth; stop(); };
  }, []);

  const openService = (id: string | null) => setParams(id ? { service: id } : {}, { preventScrollReset: true, replace: true });
  const metres = new Intl.NumberFormat(`${lang}-CA`, { minimumFractionDigits: 2 });

  return (
    <>
      <Steady by={site} jump={useLocation()} />
      <SiteHeader ref={header} />
      <main className="story" ref={story} id="content" tabIndex={-1}>
        <div className="reel">
          <Marks />
          <div className="scene">
            <div className="stage" ref={stage}>
              {/* A fresh canvas per mount: a disposed WebGL context cannot be reused. */}
              <canvas ref={canvas} role="img" aria-label={t.home.scene} hidden={fallback} />
              {fallback && <Render className="still" name="hillcrest-main" alt={t.projects.items.hillcrest.alt} loading="eager" />}
              <div className="labels" ref={labels} aria-hidden="true">
                {Array.from({ length: ROOF + 1 }, (_, l) => <div key={l}>{l === 0 ? `±${metres.format(0)}` : `+${metres.format(floorY(l) - floorY(0))}`}</div>)}
              </div>
            </div>
            <section className="copy">
              <h1 className="title-1">{t.home.title}</h1>
              <p>{t.home.text}</p>
              <div className="mt-8 flex flex-wrap gap-3.5 max-lg:mt-5 max-lg:gap-2.5">
                <Link className="button accent" to={{ hash: '#contact' }}>{t.home.request}</Link>
                <Link className="button line" to={{ hash: '#projects' }}>{t.home.projects}</Link>
              </div>
            </section>
            <section className="copy right">
              <h2 className="title-2">{t.about.title}</h2>
              <p>{named(t.about.text)}</p>
              <Figures />
              <button type="button" className="text-link mt-5 max-lg:mt-2" aria-haspopup="dialog" onClick={() => setReading(true)}>{t.about.more}</button>
            </section>
            <section className="copy">
              <h2 className="title-2">{t.services.title}</h2>
              <ul className="story-lines">
                {services.map((s) => <li key={s.code}><button type="button" aria-haspopup="dialog" onClick={() => openService(s.code)}>{s.name}</button></li>)}
              </ul>
            </section>
          </div>
        </div>
        <Projects />
        <Contact service={service} onService={setService} />
        <SiteFooter />
      </main>
      <ServiceSheet service={open} onClose={() => openService(null)} onRequest={setService} />
      <CompanySheet open={reading} onClose={() => setReading(false)} />
    </>
  );
}
