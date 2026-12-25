import { useState } from 'react';
import { Link, useViewTransitionState } from 'react-router';
import { Render } from '../../../components/Render.tsx';
import { Stars } from '../../../components/Stars.tsx';
import { loadSite, useSite, type ShownProject } from '../../../content/live-site.ts';
import { PROJECT_CATEGORIES, type ProjectCategory } from '../../../content/types.ts';
import { useLocale } from '../../../i18n/index.tsx';

// Columns out of twelve. Rows alternate, like sheets of different sizes pinned to a wall.
const SPANS = ['lg:col-span-7', 'lg:col-span-5', 'lg:col-span-5', 'lg:col-span-7'];

/** The drawing appears under a mouse pointer. A phone does not need to fetch it. */
const HOVERS = matchMedia('(hover: hover)').matches;

/** The picture that grows into the project page, and shrinks back into its card on return. */
function Picture({ project }: { project: ShownProject }) {
  const { t, to } = useLocale(), moving = useViewTransitionState(to('project', project.slug));
  return (
    <div className="reveal field aspect-[4/3] lg:aspect-auto lg:h-[clamp(20rem,36vw,40rem)]" data-field={project.field} style={{ viewTransitionName: moving ? 'project' : undefined }}>
      {project.model ? <>
        <Render name={`${project.model}-main`} alt={t.projects.items[project.model].alt} className="grow-in" />
        {HOVERS && <div className="drawing" aria-hidden="true"><Render name={`${project.model}-drawing`} alt="" /></div>}
      </> : <Photo project={project} />}
    </div>
  );
}

/** The photograph chosen by the administrator. A project without one shows its name on a plain field. */
export const Photo = ({ project, eager }: { project: ShownProject; eager?: boolean }) => (project.picture
  ? <img src={`/api/v1/public/projects/${project.slug}/image`} alt={project.title} loading={eager ? 'eager' : 'lazy'} decoding="async" className="absolute inset-0 h-full w-full object-cover" />
  : <span className="display title-2 absolute inset-0 grid place-content-center p-6 text-center" aria-hidden="true">{project.title}</span>);

export function Projects() {
  const { t, to, month } = useLocale(), p = t.projects, { projects, failed } = useSite();
  const [category, setCategory] = useState<ProjectCategory | null>(null);
  const all = projects ?? [], shown = all.filter((x) => !category || x.category === category), kinds = PROJECT_CATEGORIES.filter((c) => all.some((x) => x.category === c));
  return (
    <section id="projects" className="panel field" data-field="paper">
      <div className="wrap pt-32 pb-28 max-lg:pt-24 max-lg:pb-16">
        <h2 className="title-2 rise">{p.title}</h2>
        <div className="mt-6 flex flex-wrap items-end justify-between gap-6">
          {/* Said about the sample projects. */}
          {all.length > 0 && all.every((x) => x.isSample) && <p className="text-xl">{p.text}</p>}
          {kinds.length > 1 && <div className="choices" role="group" aria-label={p.filter}>
            <button type="button" aria-pressed={!category} onClick={() => setCategory(null)}>{p.all}</button>
            {kinds.map((c) => <button key={c} type="button" aria-pressed={category === c} onClick={() => setCategory(c)}>{p.categories[c]}</button>)}
          </div>}
        </div>
        {failed ? <p className="mt-12 flex flex-wrap items-center gap-5" role="alert">{p.failed}<button type="button" className="button line" onClick={loadSite}>{p.retry}</button></p>
          : <p className={all.length ? 'sr-only' : 'mt-12'} role="status">{!projects ? `${p.loading}…` : all.length ? p.count(shown.length) : p.none}</p>}
        <ul className="mt-12 grid gap-x-6 gap-y-14 max-lg:mt-8 max-lg:gap-y-10 lg:grid-cols-12">
          {shown.map((x, i) => (
              <li key={x.slug} className={shown.length === 1 ? 'lg:col-span-9' : SPANS[i % 4]}>
                <Link to={to('project', x.slug)} viewTransition className="project-card block">
                  <Picture project={x} />
                  <div className="mt-4 flex flex-wrap items-baseline justify-between gap-x-8">
                    <h3 className="text-[1.625rem]">{x.title}</h3>
                    <span className="font-semibold">{p.status[x.status]}</span>
                  </div>
                  <p className="mt-1">{x.summary}</p>
                  <p className="mt-1">{[p.categories[x.category], x.location, x.end && month(x.end)].filter(Boolean).join(', ')}</p>
                  {x.rating && <p className="mt-2 flex flex-wrap items-center gap-x-3"><Stars value={x.rating.stars} label={p.rating.outOf(x.rating.stars)} /><span className="font-semibold">{x.rating.name}</span></p>}
                </Link>
              </li>
          ))}
        </ul>
        {all.some((x) => x.isSample) && <p className="sample mt-12">{t.sample.projects}</p>}
      </div>
    </section>
  );
}
