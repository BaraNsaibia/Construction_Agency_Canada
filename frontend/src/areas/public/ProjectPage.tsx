import { useState } from 'react';
import { Link, useParams } from 'react-router';
import type { ModelId } from '../../building/models/index.ts';
import { Render } from '../../components/Render.tsx';
import { Stars } from '../../components/Stars.tsx';
import { useSite, type ShownProject } from '../../content/live-site.ts';
import { useLocale } from '../../i18n/index.tsx';
import { MessagePage } from './MessagePage.tsx';
import { PageShell } from './PageShell.tsx';
import { Photo } from './sections/Projects.tsx';
import { usePage } from './use-page.ts';

export function ProjectPage() {
  const { slug } = useParams(), { projects, failed } = useSite(), { t } = useLocale(), index = projects?.findIndex((p) => p.slug === slug) ?? -1;
  if (!projects && !failed) return <PageShell field="mist"><div className="wrap field min-h-[80vh] pt-40" data-field="mist"><p role="status">{t.projects.loading}…</p></div></PageShell>;
  return projects && index >= 0 ? <Detail key={slug} project={projects[index]} next={projects.length > 1 ? projects[(index + 1) % projects.length] : null} /> : <MessagePage />;
}

/** The render, with a line drawing that can be pulled down over it. */
function Overlay({ model }: { model: ModelId }) {
  const p = useLocale().t.projects, [drawn, setDrawn] = useState(35);
  return (
    <>
      <div className="reveal mx-auto aspect-[10/7] max-h-[82vh] w-full" style={{ viewTransitionName: 'project' }}>
        <Render name={`${model}-main`} alt={p.items[model].alt} loading="eager" />
        <div className="drawing" style={{ clipPath: `inset(0 0 ${100 - drawn}% 0)`, transition: 'none' }} aria-hidden="true"><Render name={`${model}-drawing`} alt="" loading="eager" /></div>
      </div>
      <div className="wrap flex flex-wrap items-center gap-x-5 gap-y-2 py-5">
        <label htmlFor="drawn" className="font-semibold">{p.images.drawing}</label>
        <input id="drawn" type="range" min={0} max={100} value={drawn} onChange={(e) => setDrawn(e.target.valueAsNumber)} className="h-11 w-72 max-w-full accent-ink" />
      </div>
    </>
  );
}

const QUOTES = { en: ['“', '”'], fr: ['«\u00a0', '\u00a0»'] } as const;

/** What the owner of the house thinks of it, in the language they wrote in. */
function Owner({ rating: r, field }: { rating: NonNullable<ShownProject['rating']>; field: ShownProject['field'] }) {
  const { t, lang, month } = useLocale(), x = t.projects.rating, [open, close] = QUOTES[r.language];
  return (
    <figure className="field" data-field={field}>
      <div className="wrap grid gap-x-20 gap-y-8 py-24 lg:grid-cols-[auto_1fr]">
        <div><h2 className="text-xl">{x.title}</h2><Stars value={r.stars} label={x.outOf(r.stars)} className="mt-4 text-[2.25rem]" /></div>
        <div>
          {r.comment && <blockquote lang={r.language} className="title-3 max-w-[26ch] font-semibold leading-tight tracking-tight whitespace-pre-wrap [text-indent:-.45em]">{open}{r.comment}{close}</blockquote>}
          <figcaption className={r.comment ? 'mt-8' : ''}><b className="font-semibold">{r.name}</b>, {month(r.rated_at.slice(0, 10))}{r.comment && r.language !== lang && `. ${x.written[r.language]}`}{r.is_demonstration && <span className="sample block">{x.sample}</span>}</figcaption>
        </div>
      </div>
    </figure>
  );
}

function Detail({ project, next }: { project: ShownProject; next: ShownProject | null }) {
  const { t, to, month } = useLocale(), p = t.projects, { model } = project, text = model && p.items[model];
  usePage(project.title, project.summary);
  const facts = ([
    [p.facts.category, p.categories[project.category]], [p.facts.location, project.location], [p.facts.status, p.status[project.status]],
    [p.facts.start, project.start && month(project.start)], [project.status === 'COMPLETED' ? p.facts.completed : p.facts.planned, project.end && month(project.end)], [p.facts.scope, text && text.scope.join(', ')],
  ] as const).filter(([, value]) => value);
  return (
    <PageShell field={project.field}>
      <div className="field" data-field={project.field}>
        <div className="wrap grid gap-x-10 gap-y-6 pt-32 pb-10 lg:grid-cols-[1fr_auto] lg:items-end">
          <div>
            <Link className="text-link" to={{ pathname: to('home'), hash: '#projects' }} viewTransition>{p.back}</Link>
            <h1 className="title-1 mt-6">{project.title}</h1>
            <p className="mt-5 max-w-[40ch] text-2xl">{project.summary}</p>
          </div>
          {model && <Link className="button justify-self-start" to={to('explore', project.slug)} viewTransition>{p.explore}</Link>}
        </div>
        {model ? <Overlay model={model} /> : project.picture && <div className="reveal mx-auto aspect-[10/7] max-h-[82vh] w-full" style={{ viewTransitionName: 'project' }}><Photo project={project} eager /></div>}
      </div>

      <div className="field" data-field="white">
        <div className={`wrap grid gap-x-20 gap-y-12 py-24 ${text ? 'lg:grid-cols-[1.2fr_1fr]' : ''}`}>
          {text && <div className="grid content-start gap-6 text-[clamp(1.25rem,1.7vw,1.625rem)] leading-normal">{text.description.map((d) => <p key={d}>{d}</p>)}</div>}
          <div className={text ? '' : 'max-w-2xl'}><dl>{facts.map(([k, v]) => <div key={k} className="rule grid grid-cols-[minmax(8rem,1fr)_1.6fr] gap-4 py-3"><dt className="font-semibold">{k}</dt><dd>{v}</dd></div>)}</dl>{project.isSample && <p className="sample mt-3">{t.sample.projects}</p>}</div>
        </div>
        {project.rating && <Owner rating={project.rating} field={project.field} />}
        {model && (
          <div className="grid lg:grid-cols-[1.35fr_1fr]">
            <figure className="field reveal aspect-[10/7]" data-field="mist"><Render name={`${model}-detail`} alt={`${project.title}. ${p.images.detail}`} className="grow-in" /></figure>
            <figure className="field reveal max-lg:aspect-[10/7]" data-field="ink"><Render name={`${model}-night`} alt={`${project.title}. ${p.images.night}`} className="grow-in lg:absolute lg:inset-0" /></figure>
          </div>
        )}
      </div>

      {next && (
        <Link to={to('project', next.slug)} viewTransition className="field group block" data-field={next.field}>
          <div className="wrap grid items-center gap-8 py-16 lg:grid-cols-2">
            <div><span className="font-semibold">{p.next}</span><span className="display title-2 mt-3 block decoration-[3px] underline-offset-8 group-hover:underline">{next.title}</span></div>
            <div className="reveal field aspect-[10/7]" data-field={next.field}>{next.model ? <Render name={`${next.model}-main`} alt="" className="grow-in" /> : <Photo project={next} />}</div>
          </div>
        </Link>
      )}
    </PageShell>
  );
}
