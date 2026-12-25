import { Link } from 'react-router';
import { api, type Schemas } from '../../api/client.ts';
import { Loaded } from '../account/Loaded.tsx';
import { companyDay } from '../portal/formats.ts';
import { FormButton, PEOPLE, ofEmployee, ofTask, type FieldSpec } from './fields.tsx';
import { Ask, Do, Mark, Meter, Part } from './kit.tsx';
import { Table } from './List.tsx';
import { useGet, useOffice } from './use-office.ts';

type Detail = Schemas['ProjectDetail'];
type Milestone = Schemas['MilestoneOut'];
type News = Schemas['UpdateOut'];

export function Milestones({ x }: { x: Detail }) {
  const { t, f } = useOffice(), p = t.project, path = `/projects/${x.reference}/milestones`, today = companyDay(new Date());
  const fields = (m?: Milestone): FieldSpec[] => [
    { kind: 'text', name: 'title', label: p.milestone, value: m?.title, max: 160 }, { kind: 'date', name: 'due_on', label: p.due, value: m?.due_on }, { kind: 'date', name: 'reached_on', label: p.reached, value: m?.reached_on ?? '', optional: true },
    { kind: 'check', name: 'client_visible', label: p.visible, value: String(m?.client_visible ?? true) },
  ];
  return (
    <Part title={p.milestones} action={x.can_manage && <FormButton spec={() => ({ title: p.addMilestone, submit: t.common.add, fields: fields(), send: (v) => api('POST', path, v) })}>{p.addMilestone}</FormButton>}>
      {x.milestones.length ? (
        <ul className="lines">
          {x.milestones.map((m) => (
            <li key={m.id}>
              <div><p className="font-semibold">{m.title}</p><p className="quiet small">{p.due} {f.brief(m.due_on)}{m.client_visible && `. ${p.visible}`}</p></div>
              {m.reached_on ? <Mark tone="good">{p.reached} {f.brief(m.reached_on)}</Mark> : <Mark tone={m.due_on < today ? 'late' : 'idle'}>{m.due_on < today ? t.common.late : p.notReached}</Mark>}
              {x.can_manage && <span className="actions !gap-x-4"><FormButton className="text-link" label={`${t.common.edit}: ${m.title}`} spec={() => ({ title: t.common.edit, submit: t.common.save, fields: fields(m), send: (v) => api('PATCH', `${path}/${m.id}`, v) })}>{t.common.edit}</FormButton><Ask className="text-link" title={t.common.delete} text={m.title} confirm={t.common.delete} bad step={() => api('DELETE', `${path}/${m.id}`)}>{t.common.delete}</Ask></span>}
            </li>
          ))}
        </ul>
      ) : <p className="quiet">{p.noMilestones}</p>}
    </Part>
  );
}

export function Team({ x }: { x: Detail }) {
  const { t, to, manager } = useOffice(), p = t.project, path = `/projects/${x.reference}/members`;
  return (
    <Part title={p.team} action={x.can_manage && (
      <FormButton spec={() => ({ title: p.addMember, submit: t.common.add, fields: [{ kind: 'lookup', name: 'employee', label: p.person, path: PEOPLE, map: ofEmployee }, { kind: 'choice', name: 'role', label: p.role, value: 'MEMBER', options: Object.entries(t.memberRole) }], send: (v) => api('PUT', `${path}/${v.employee}`, { role: v.role }) })}>{p.addMember}</FormButton>
    )}>
      {x.members.length ? (
        <Table label={p.team} rows={x.members} id={(m) => m.employee_id} columns={[
          { name: 'person', label: p.person, cell: (m) => <>{manager ? <Link to={to('officeEmployee', String(m.employee_id))}>{m.name}</Link> : <b className="font-semibold">{m.name}</b>}{!m.is_active && <span className="quiet small"> ({p.inactive})</span>}<span className="quiet small block">{m.job_title}</span></> },
          { name: 'role', label: p.role, cell: (m) => t.memberRole[m.role] },
          { name: 'open', label: p.openTasks, end: true, cell: (m) => m.open_tasks },
          ...(x.can_manage ? [{ name: 'edit', label: '', end: true, cell: (m: Schemas['Member']) => (
            <span className="actions justify-end !gap-x-4">
              <Do className="text-link" label={`${m.role === 'MANAGER' ? p.makeMember : p.makeManager}: ${m.name}`} step={() => api('PUT', `${path}/${m.employee_id}`, { role: m.role === 'MANAGER' ? 'MEMBER' : 'MANAGER' })}>{m.role === 'MANAGER' ? p.makeMember : p.makeManager}</Do>
              <Ask className="text-link" title={p.removeMember(m.name)} text={p.removeMemberText} confirm={t.common.remove} bad step={() => api('DELETE', `${path}/${m.employee_id}`)}>{t.common.remove}</Ask>
            </span>
          ) }] : []),
        ]} />
      ) : <p className="quiet">{p.noTeam}</p>}
    </Part>
  );
}

export function Costs({ x }: { x: Detail }) {
  const { t, f } = useOffice(), p = t.project, path = `/projects/${x.reference}/costs`, costs = useGet<Schemas['ProjectCosts']>(path);
  return (
    <Loaded query={costs}>{(c) => {
      const budget = c.budget === null ? null : Number(c.budget), spent = Number(c.spent), left = budget === null ? null : budget - spent;
      return (
        <>
          <Part title={p.budget} action={!x.is_archived && (
            <FormButton className="button" spec={() => ({
              title: p.addCost, submit: t.common.add,
              fields: [
                { kind: 'choice', name: 'category', label: p.category, options: Object.entries(t.costCategory) }, { kind: 'text', name: 'description', label: p.description, max: 200 }, { kind: 'money', name: 'amount', label: p.amount, hint: p.amountHint },
                { kind: 'date', name: 'incurred_on', label: p.date, value: companyDay(new Date()) }, { kind: 'lookup', name: 'task_id', label: p.forTask, path: `/tasks?project=${x.reference}`, map: ofTask, optional: true },
              ],
              send: (v) => api('POST', path, { ...v, task_id: v.task_id ? Number(v.task_id) : null }),
            })}>{p.addCost}</FormButton>
          )}>
            <dl className="facts big">
              <div><dt>{p.budget}</dt><dd>{budget === null ? p.noBudget : f.cents(budget)}</dd></div><div><dt>{p.spent}</dt><dd>{f.cents(spent)}</dd></div>
              {left !== null && <div><dt>{left < 0 ? p.over : p.left}</dt><dd>{left < 0 ? <Mark tone="bad">{f.cents(-left)}</Mark> : f.cents(left)}</dd></div>}
              {budget !== null && budget > 0 && <div><dt>{p.spent}, %</dt><dd><Meter value={(spent / budget) * 100} mark={Number(x.progress_pct)} label={`${f.percent((spent / budget) * 100)}. ${p.progress}: ${f.percent(x.progress_pct)}`} tone={spent > budget ? 'late' : undefined} /></dd></div>}
            </dl>
            {c.by_category.length > 0 && <div className="mt-5"><h3 className="mb-1">{p.by}</h3><ul className="bars">{c.by_category.map((k) => <li key={k.category}><span>{t.costCategory[k.category]}</span><i aria-hidden="true"><b style={{ width: `${Math.max(0, (Number(k.amount) / Math.max(...c.by_category.map((o) => Number(o.amount)), 1)) * 100)}%` }} /></i><span className="end nowrap">{f.cents(k.amount)}</span></li>)}</ul></div>}
          </Part>
          <Part title={t.common.details}>
            {c.entries.length ? (
              <Table label={p.tabs.costs} rows={c.entries} id={(e) => e.id} columns={[
                { name: 'date', label: p.date, nowrap: true, cell: (e) => f.brief(e.incurred_on) },
                { name: 'text', label: p.description, cell: (e) => <>{e.description}{e.task_name && <span className="quiet small block">{e.task_name}</span>}</> },
                { name: 'category', label: p.category, hide: 'far', cell: (e) => t.costCategory[e.category] },
                { name: 'by', label: p.recordedBy, hide: 'farther', cell: (e) => e.recorded_by },
                { name: 'amount', label: p.amount, end: true, nowrap: true, cell: (e) => f.cents(e.amount) },
                { name: 'edit', label: '', end: true, cell: (e) => !x.is_archived && <Ask className="text-link" title={p.removeCost} text={`${e.description}, ${f.cents(e.amount)}`} confirm={t.common.delete} bad step={() => api('DELETE', `${path}/${e.id}`)}>{t.common.delete}</Ask> },
              ]} />
            ) : <p className="quiet">{p.noCosts}</p>}
          </Part>
        </>
      );
    }}</Loaded>
  );
}

export function NewsFromSite({ x }: { x: Detail }) {
  const { t, f } = useOffice(), p = t.project, path = `/projects/${x.reference}/updates`;
  const fields = (n?: News): FieldSpec[] => [{ kind: 'text', name: 'title', label: p.newsTitle, value: n?.title, max: 160 }, { kind: 'area', name: 'body', label: p.newsBody, value: n?.body, max: 4000 }, { kind: 'check', name: 'release', label: p.release, value: String(!!n?.released_to_client_at) }];
  return (
    <Part title={p.tabs.news} action={x.can_manage && <FormButton className="button" spec={() => ({ title: p.addUpdate, submit: t.common.add, fields: x.client ? fields() : fields().slice(0, 2), send: (v) => api('POST', path, v) })}>{p.addUpdate}</FormButton>}>
      {x.updates.length ? (
        <ul className="lines">
          {x.updates.map((n) => (
            <li key={n.id}>
              <div className="max-w-[80ch] !basis-full"><h3>{n.title}</h3><p className="quiet small">{n.author}, {f.briefMoment(n.created_at)}</p><p className="mt-1 whitespace-pre-wrap">{n.body}</p></div>
              {n.released_to_client_at ? <Mark tone="good">{p.released(f.brief(n.released_to_client_at))}</Mark> : <Mark tone="idle">{p.onlyTeam}</Mark>}
              {x.can_manage && <span className="actions !gap-x-4">
                {!n.released_to_client_at && x.client && <Do className="text-link" label={`${p.show}: ${n.title}`} step={() => api('PATCH', `${path}/${n.id}`, { title: n.title, body: n.body, release: true })}>{p.show}</Do>}
                <FormButton className="text-link" label={`${t.common.edit}: ${n.title}`} spec={() => ({ title: t.common.edit, submit: t.common.save, fields: fields(n).slice(0, 2), send: (v) => api('PATCH', `${path}/${n.id}`, { ...v, release: !!n.released_to_client_at }) })}>{t.common.edit}</FormButton>
                <Ask className="text-link" title={p.removeNews} text={n.title} confirm={t.common.delete} bad step={() => api('DELETE', `${path}/${n.id}`)}>{t.common.delete}</Ask>
              </span>}
            </li>
          ))}
        </ul>
      ) : <p className="quiet">{p.noNews}</p>}
    </Part>
  );
}

export function OnWebsite({ x }: { x: Detail }) {
  const { t, to } = useOffice(), p = t.project, path = `/projects/${x.reference}/website`, site = useGet<Schemas['Publishing']>(path), files = useGet<Schemas['StaffDocument'][]>(`/projects/${x.reference}/files`);
  const photos = (files.data ?? []).filter((d) => ['image/jpeg', 'image/png', 'image/webp'].includes(d.mime_type));
  return (
    <Loaded query={site}>{(s) => (
      <Part title={p.website} action={!x.is_archived && (
        <FormButton className="button" spec={() => ({
          title: p.website, intro: p.websiteText, submit: t.common.save, send: (v) => api('PUT', path, { ...v, summary_en: v.summary_en ?? '', summary_fr: v.summary_fr ?? '', cover_document_id: v.cover_document_id ? Number(v.cover_document_id) : null, version: s.version }),
          fields: [
            { kind: 'check', name: 'is_public', label: p.isPublic, value: String(s.is_public) }, { kind: 'text', name: 'slug', label: p.slug, hint: p.slugHint, value: s.slug ?? '', optional: true, max: 80 },
            { kind: 'area', name: 'summary_en', label: p.summaryEn, value: s.summary_en, optional: true, max: 600 }, { kind: 'area', name: 'summary_fr', label: p.summaryFr, value: s.summary_fr, optional: true, max: 600 },
            { kind: 'choice', name: 'cover_document_id', label: p.cover, value: s.cover_document_id ? String(s.cover_document_id) : '', optional: true, empty: p.noCover, options: photos.map((d) => [String(d.id), d.title]) },
          ],
        })}>{t.common.edit}</FormButton>
      )}>
        <div className="grid max-w-[80ch] gap-4">
          <p className="quiet">{p.websiteText}</p>
          <p>{s.is_public ? <Mark tone="good">{t.records.column.public}</Mark> : <Mark tone="idle">{t.document.notShared}</Mark>}{s.is_public && s.slug && <> <Link className="text-link ml-4" to={to('project', s.slug)}>{p.onSite}</Link></>}</p>
          {s.slug && <dl className="facts"><div><dt>{p.slug}</dt><dd>{s.slug}</dd></div><div><dt>{p.summaryEn}</dt><dd>{s.summary_en || '–'}</dd></div><div><dt>{p.summaryFr}</dt><dd>{s.summary_fr || '–'}</dd></div></dl>}
        </div>
      </Part>
    )}</Loaded>
  );
}
