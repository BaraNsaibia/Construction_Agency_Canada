import { useState } from 'react';
import { Link, useViewTransitionState } from 'react-router';
import { Render } from '../../../components/Render.tsx';
import { Stars } from '../../../components/Stars.tsx';
import { loadSite, useSite, type ShownProject } from '../../../content/live-site.ts';
import { PROJECT_CATEGORIES, type ProjectCategory } from '../../../content/types.ts';
import { useLocale } from '../../../i18n/index.tsx';

/** The drawing appears under a mouse pointer. A phone does not need to fetch it. */
const HOVERS = matchMedia('(hover: hover)').matches;

/** The picture that grows into the project page, and shrinks back into its card on return. */
function Picture({ project }: { project: ShownProject }) {
  const { t, to } = useLocale(), moving = useViewTransitionState(to('project', project.slug));
  return (
    <div className="reveal field aspect-[4/3]" data-field={project.field} style={{ viewTransitionName: moving ? 'project' : undefined }}>
      {project.model ? <>
        <Render name={`${project.model}-main`} alt={t.projects.items[project.model].alt} className="grow-in" />
        {HOVERS && <div className="drawing" aria-hidden="true"><Render name={`${project.model}-drawing`} alt="" /></div>}
      </> : <Plain title={project.title} />}
    </div>
  );
}

/** A project without pictures shows its name on a plain field. */
export const Plain = ({ title }: { title: string }) => <span className="display absolute inset-0 grid place-content-center p-4 text-center text-[clamp(1.25rem,3vw,3rem)]" aria-hidden="true">{title}</span>;

export function Projects() {
  const { t, to, month } = useLocale(), p = t.projects, { projects, failed } = useSite();
  const [category, setCategory] = useState<ProjectCategory | null>(null);
  const all = projects ?? [], shown = all.filter((x) => !category || x.category === category), kinds = PROJECT_CATEGORIES.filter((c) => all.some((x) => x.category === c));
  return (
    <section id="projects" className="panel field scroll-mt-[4.5rem]" data-field="paper">
      <div className="wrap pt-12 pb-14 max-lg:pt-8 max-lg:pb-9">
        <div className="flex flex-wrap items-end justify-between gap-x-10 gap-y-3">
          <h2 className="title-2 rise">{p.title}</h2>
          {kinds.length > 1 && <div className="choices max-lg:hidden" role="group" aria-label={p.filter}>
            <button type="button" aria-pressed={!category} onClick={() => setCategory(null)}>{p.all}</button>
            {kinds.map((c) => <button key={c} type="button" aria-pressed={category === c} onClick={() => setCategory(c)}>{p.categories[c]}</button>)}
          </div>}
        </div>
        {failed ? <p className="mt-6 flex flex-wrap items-center gap-5" role="alert">{p.failed}<button type="button" className="button line" onClick={loadSite}>{p.retry}</button></p>
          : <p className={all.length ? 'sr-only' : 'mt-6'} role="status">{!projects ? `${p.loading}…` : all.length ? p.count(shown.length) : p.none}</p>}
        <ul className="mt-9 grid grid-cols-2 gap-x-6 gap-y-9 max-lg:mt-5 max-lg:gap-x-3.5 max-lg:gap-y-6 lg:grid-cols-3">
          {shown.map((x) => (
              <li key={x.slug}>
                <Link to={to('project', x.slug)} viewTransition className="project-card block">
                  <Picture project={x} />
                  <div className="mt-2.5 flex flex-wrap items-baseline justify-between gap-x-6">
                    <h3 className="text-[1.375rem] max-lg:text-[1.0625rem]">{x.title}</h3>
                    <span className="text-base font-semibold">{p.status[x.status]}</span>
                  </div>
                  <p className="text-base max-lg:hidden">{x.summary}</p>
                  <p className="text-base max-lg:leading-snug">{x.location}{x.end && <span className="max-lg:hidden">, {month(x.end)}</span>}</p>
                  {x.rating && <p className="mt-1 flex flex-wrap items-center gap-x-3 text-base"><Stars value={x.rating.stars} label={p.rating.outOf(x.rating.stars)} className="max-lg:text-[1rem]" /><span className="font-semibold max-lg:hidden">{x.rating.name}</span></p>}
                </Link>
              </li>
          ))}
        </ul>
        {all.some((x) => x.isSample) && <p className="sample mt-8 max-lg:mt-5">{t.sample.projects}</p>}
      </div>
    </section>
  );
}
