import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import { api, type Schemas } from '../../api/client.ts';
import { Loaded } from '../account/Loaded.tsx';
import { Elevation } from '../portal/Elevation.tsx';
import { Split, TASK_TONES } from './charts.tsx';
import { FileList } from './Files.tsx';
import { FormButton } from './fields.tsx';
import { Ask, Do, Facts, Found, Meter, Part, Sample, State, TitleBlock, showTab } from './kit.tsx';
import { Costs, Milestones, NewsFromSite, OnWebsite, Team } from './ProjectTabs.tsx';
import { useProjectFields } from './Projects.tsx';
import { ProjectRating } from './Ratings.tsx';
import { Talk } from './Talk.tsx';
import { NewTask, TASK_STATUSES } from './TaskPage.tsx';
import { Timeline } from './Timeline.tsx';
import { useGet, useOffice } from './use-office.ts';

type Detail = Schemas['ProjectDetail'];
const STATUSES = ['PLANNING', 'APPROVED', 'IN_PROGRESS', 'ON_HOLD', 'COMPLETED', 'CANCELLED'] as const;

function Actions({ x }: { x: Detail }) {
  const { t, f, to, admin } = useOffice(), p = t.project, path = `/projects/${x.reference}`, version = x.version, fields = useProjectFields(), navigate = useNavigate();
  if (x.is_archived) {
    return (
      <div className="action-list">
        <p>{p.isArchived}</p>
        {admin && <Do className="button" step={() => api('POST', `${path}/restore?version=${version}`)}>{p.restore}</Do>}
        {x.can_delete && <FormButton spec={() => ({ title: p.deleteTitle, intro: p.deleteText(x.reference), submit: p.delete, done: t.common.done, fields: [{ kind: 'text', name: 'reference', label: p.deleteField }], send: async (v) => { await api('POST', `${path}/delete`, { ...v, version }); navigate(to('officeProjects'), { replace: true }); } })}>{p.delete}</FormButton>}
      </div>
    );
  }
  return (
    <div className="action-list">
      <FormButton spec={() => ({ title: p.changeStatus, intro: p.statusText, submit: t.common.save, fields: [{ kind: 'choice', name: 'status', label: p.status, value: x.status, options: STATUSES.map((s) => [s, t.status.project[s]]) }], send: (v) => api('POST', `${path}/status`, { ...v, version }) })}>{p.changeStatus}</FormButton>
      <FormButton spec={() => ({ title: p.edit, intro: admin ? p.budgetWarning : undefined, submit: t.common.save, fields: fields(x), send: (v) => api('PATCH', path, { ...v, ...('client_id' in v ? { client_id: v.client_id ? Number(v.client_id) : null } : {}), version }) })}>{p.edit}</FormButton>
      <FormButton spec={() => ({ title: p.setProgress, submit: t.common.save, fields: [{ kind: 'number', name: 'progress_pct', label: p.percent, hint: p.percentHint, value: x.progress_override_pct ? f.number(x.progress_override_pct) : '', optional: true }, { kind: 'area', name: 'reason', label: p.reason, value: x.progress_override_reason ?? '', max: 1000, when: (v) => v.progress_pct.trim() !== '' }], send: (v) => api('POST', `${path}/progress`, v) })}>{p.setProgress}</FormButton>
      {admin && <Ask title={p.archiveTitle} text={p.archiveText} confirm={p.archive} step={() => api('POST', `${path}/archive?version=${version}`)}>{p.archive}</Ask>}
    </div>
  );
}

function Summary({ x }: { x: Detail }) {
  const { t, f, to, own } = useOffice(), p = t.project, services = useGet<Schemas['ServiceRow'][]>('/services').data ?? [], service = services.find((s) => s.code === x.service);
  const count = (s: string) => x.task_counts.find((c) => c.status === s)?.count ?? 0;
  return (
    <div className="record">
      <div>
        <Part title={p.tasks} action={<Link className="text-link" to="?tab=schedule">{p.openSchedule}</Link>}>
          {x.task_counts.length ? <Split label={p.tasks} parts={TASK_STATUSES.map((s) => ({ key: s, name: t.status.task[s], value: count(s), color: TASK_TONES[s], to: `${to('officeTasks')}?view=table&project=${x.reference}&status=${s}` }))} /> : <p className="quiet">{p.noTasks}</p>}
        </Part>
        <Part title={p.levels} action={x.has_model && <Link className="text-link" to={to('officeModelOf', x.reference)}>{p.openModel}</Link>}>{x.levels.length ? <Elevation levels={x.levels} small /> : <p className="quiet">{p.noLevels}</p>}</Part>
        <Milestones x={x} />
        <Part title={p.description}><p className={`max-w-[80ch] whitespace-pre-wrap ${x.description ? '' : 'quiet'}`}>{x.description || '–'}</p></Part>
      </div>
      <aside>
        {x.can_manage && <Part title={t.common.actions}><Actions x={x} /></Part>}
        <Part title={t.common.details}>
          <Facts items={[
            [p.category, t.category[x.category as 'house']], [p.service, service && own(service)], [p.request, x.request_reference && <Link className="text-link" to={to('officeRequest', x.request_reference)}>{x.request_reference}</Link>],
            [p.client, x.client && <><Link className="text-link" to={to('officeClient', String(x.client.id))}>{x.client.name}</Link>{'\n'}{[x.client.email, x.client.phone].filter(Boolean).join('\n')}</>],
          ]} />
        </Part>
        {x.rating && <ProjectRating rating={x.rating} />}
        <Part title={p.progressHistory}>
          <p className="quiet small mb-2">{x.progress_override_pct ? p.progressManual(x.progress_override_reason ?? '') : p.progressAuto}</p>
          <ol className="lines">{x.progress_history.slice(0, 8).map((h, i) => <li key={i}><div><b className="font-semibold">{f.percent(h.progress_pct)}</b> <span className="quiet small">{h.is_override ? p.byHand : p.byTasks}, {f.briefMoment(h.created_at)}{h.changed_by && `, ${h.changed_by}`}</span>{h.reason && <p className="small">{h.reason}</p>}</div></li>)}</ol>
        </Part>
      </aside>
    </div>
  );
}

export function ProjectPage() {
  const { t, f, to, admin } = useOffice(), p = t.project, { slug = '' } = useParams(), [params] = useSearchParams();
  const files = useGet<Schemas['StaffDocument'][]>(params.get('tab') === 'files' ? `/projects/${slug}/files` : null);
  return (
    <Found query={useGet<Detail>(`/projects/${slug}`)}>{(x) => {
      const tabs = (['summary', 'schedule', 'team', 'costs', 'files', 'news', 'talk', 'website'] as const).filter((k) => (k !== 'costs' || x.can_manage || admin) && (k !== 'website' || admin));
      const tab = tabs.find((k) => k === params.get('tab')) ?? 'summary';
      return (
        <>
          <TitleBlock title={x.title} line={<>{x.reference}, {x.location}<Sample on={x.is_demonstration} /></>} back={{ to: to('officeProjects'), label: p.title }} cells={[
            [p.status, x.is_archived ? p.archived : <State of="project" is={x.status} />], [p.progress, <Meter value={Number(x.progress_pct)} />], [p.client, x.client_name ?? p.noClient], [p.manager, x.manager_name ?? t.common.nobody], [p.start, x.start_date && f.brief(x.start_date)], [x.completed_on ? p.completed : p.deadline, (x.completed_on ?? x.deadline) && f.brief((x.completed_on ?? x.deadline)!)],
          ]} />
          <nav ref={showTab} className="tabs" aria-label={x.title}>{tabs.map((k) => <Link key={k} to={k === 'summary' ? '?' : `?tab=${k}`} replace preventScrollReset aria-current={k === tab ? 'page' : undefined}>{p.tabs[k]}</Link>)}</nav>
          {tab === 'summary' && <Summary x={x} />}
          {tab === 'schedule' && <><div className="actions mb-4 justify-end">{x.can_manage && !x.is_archived && <NewTask project={x.reference} />}<Link className="button line" to={`${to('officeTasks')}?project=${x.reference}`}>{t.task.views.board}</Link></div><Timeline project={x.reference} /></>}
          {tab === 'team' && <Team x={x} />}
          {tab === 'costs' && <Costs x={x} />}
          {tab === 'files' && <Part title={t.common.files}><Loaded query={files}>{(list) => <FileList files={list} choose upload={x.is_archived ? undefined : `/projects/${x.reference}/files`} />}</Loaded></Part>}
          {tab === 'news' && <NewsFromSite x={x} />}
          {tab === 'talk' && <div className="max-w-[52rem]"><Talk kind="projects" reference={x.reference} closed={!x.client_name || x.is_archived} /></div>}
          {tab === 'website' && <OnWebsite x={x} />}
        </>
      );
    }}</Found>
  );
}
