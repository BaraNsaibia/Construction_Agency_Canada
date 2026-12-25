import { useState } from 'react';
import { Link, useParams } from 'react-router';
import type { Schemas } from '../../api/client.ts';
import { Sheet } from '../../components/Sheet.tsx';
import { Stars } from '../../components/Stars.tsx';
import { Loaded } from '../account/Loaded.tsx';
import { BuildingModel } from './BuildingModel.tsx';
import { Conversation } from './Conversation.tsx';
import { Elevation } from './Elevation.tsx';
import { FileList, contentPath } from './Files.tsx';
import { Empty, Facts, Found, Page, Part, Row, Status, TONE } from './kit.tsx';
import { Rating } from './Rating.tsx';
import { Schedule } from './Schedule.tsx';
import { usePortal, useProject, useProjects } from './use-portal.ts';

export function ProjectsPage() {
  const { t, f, to } = usePortal(), projects = useProjects();
  return (
    <Page title={t.project.title}>
      <Loaded query={projects}>{(list) => (list.length ? <ul className="border-t-2">{list.map((p) => <Row key={p.reference} to={to('myProject', p.reference)} title={p.title} detail={`${p.location}. ${f.percent(p.progress_pct)}. ${p.reference}`} status={<span className="flex flex-wrap items-center gap-x-6 gap-y-1">{p.stars ? <Stars value={p.stars} label={t.rating.outOf(p.stars)} /> : p.can_rate && <Link to={`${to('myProject', p.reference)}#rating`} className="text-link text-base" aria-label={`${t.rating.action}: ${p.title}`}>{t.rating.action}</Link>}<Status tone={TONE.project[p.status]}>{t.project.status[p.status]}</Status></span>} />)}</ul> : <Empty text={t.project.empty} to={to('requestNew')} action={t.request.action} />)}</Loaded>
    </Page>
  );
}

function Photos({ list }: { list: Schemas['ClientDocument'][] }) {
  const { t, f } = usePortal(), [open, setOpen] = useState<Schemas['ClientDocument']>();
  if (!list.length) return <Empty text={t.project.noPhotos} />;
  return (
    <>
      <ul className="photos">
        {list.map((d) => (
          <li key={d.id}>
            <button type="button" aria-label={t.project.openPhoto(d.title)} onClick={() => setOpen(d)}><img src={contentPath(d.id)} alt="" loading="lazy" decoding="async" /></button>
            <p className="mt-2 font-semibold">{d.title}</p><p className="text-base">{f.day(d.created_at)}</p>
          </li>
        ))}
      </ul>
      <Sheet title={open?.title ?? ''} field="ink" full open={!!open} onOpenChange={() => setOpen(undefined)}>
        {open && <div className="p-(--gutter)"><img src={contentPath(open.id)} alt={open.title} className="mx-auto max-h-[78vh] max-w-full object-contain" /><p className="mt-4 text-center">{f.day(open.created_at)}</p></div>}
      </Sheet>
    </>
  );
}

/** The page is long. These lead to its parts, and stay in sight while it scrolls. */
const Jump = ({ label, parts }: { label: string; parts: [string, string][] }) => <nav className="jump" aria-label={label}><ul>{parts.map(([id, name]) => <li key={id}><a href={`#${id}`}>{name}</a></li>)}</ul></nav>;

export function ProjectPage() {
  const { slug = '' } = useParams(), { t, f, to } = usePortal(), project = useProject(slug), p = t.project;
  return (
    <Found query={project}>{(d) => {
      const photos = d.documents.filter((x) => x.category === 'PHOTOGRAPH' && x.mime_type !== 'image/heic'), papers = d.documents.filter((x) => !photos.includes(x)), planned = d.tasks.length > 0 || d.milestones.length > 0;
      const parts = ([d.levels.length > 0 && ['levels', p.levels], ['news', p.updates], planned && ['schedule', p.schedule], ['photos', p.photos], ['documents', p.documents], ['messages', t.talk.title]] as const).filter((x) => x !== false).map(([id, name]): [string, string] => [id, name]);
      return (
        <Page title={d.title} back={{ to: to('projects'), label: p.title }} intro={<><p>{d.description}</p><p>{d.location}. {d.reference}</p></>} action={<a href="#messages" className="button">{t.home.write}</a>}>
          <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
            <div className="progress max-w-md" role="progressbar" aria-label={p.progress} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(Number(d.progress_pct))}><span style={{ width: `${d.progress_pct}%` }} /></div>
            <p className="font-semibold tabular-nums">{f.percent(d.progress_pct)}</p><Status tone={TONE.project[d.status]}>{p.status[d.status]}</Status>
          </div>
          <div className="mt-7"><Facts items={[[p.start, d.start_date && f.day(d.start_date)], [p.due, d.deadline && f.day(d.deadline)], [p.manager, d.manager_name]]} /></div>
          <Jump label={p.jump} parts={parts} />
          {d.status === 'COMPLETED' && <Rating project={d} />}
          {d.levels.length > 0 && <Part title={p.levels} id="levels"><Elevation levels={d.levels} /><BuildingModel reference={d.reference} /></Part>}
          <Part title={p.updates} id="news">
            {d.updates.length ? <ol className="grid max-w-[64ch] gap-7">{d.updates.map((u) => <li key={u.released_at}><h3>{u.title}</h3><p className="text-base">{f.day(u.released_at)}</p><p className="mt-1 whitespace-pre-wrap">{u.body}</p></li>)}</ol> : <Empty text={p.noUpdates} />}
          </Part>
          {planned && <Part title={p.schedule} id="schedule"><Schedule project={d} /></Part>}
          <Part title={p.photos} id="photos"><Photos list={photos} /></Part>
          <Part title={p.documents} id="documents">{papers.length ? <FileList files={papers} /> : <Empty text={p.noDocuments} />}</Part>
          {d.status !== 'COMPLETED' && <Rating project={d} />}
          <Conversation kind="project" reference={d.reference} />
        </Page>
      );
    }}</Found>
  );
}
