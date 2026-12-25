import { Link } from 'react-router';
import type { Schemas } from '../../api/client.ts';
import type { PageKey } from '../../i18n/paths.ts';
import { FileActions, Sharing } from './Files.tsx';
import { Head } from './kit.tsx';
import { List, type Column } from './List.tsx';
import { useGet, useOffice, type PageOf } from './use-office.ts';

const PAGE = { project: 'officeProject', request: 'officeRequest', complaint: 'officeRemark', task: 'officeTask' } satisfies Record<Schemas['StaffDocument']['owner'], PageKey>;

export function DocumentsPage() {
  const { t, f, to } = useOffice(), d = t.document, projects = useGet<PageOf<Schemas['ProjectRow']>>('/projects?page_size=100&sort=title').data?.items ?? [];
  const columns: Column<Schemas['StaffDocument']>[] = [
    { name: 'title', label: d.name, sort: 'title', cell: (x) => <><b className="font-semibold break-words">{x.title}</b><span className="quiet small block">{t.documentCategory[x.category]}</span></> },
    { name: 'owner', label: d.belongs, hide: 'far', cell: (x) => <Link to={to(PAGE[x.owner], x.owner_reference)}>{x.owner_title}</Link> },
    { name: 'by', label: d.by, hide: 'farther', cell: (x) => x.uploaded_by ?? '–' }, { name: 'added', label: d.added, sort: 'created_at', nowrap: true, hide: 'farther', cell: (x) => f.brief(x.created_at) },
    { name: 'size', label: d.size, sort: 'size_bytes', end: true, nowrap: true, hide: 'farther', cell: (x) => f.size(x.size_bytes) }, { name: 'sharing', label: d.sharing, hide: 'far', cell: (x) => <Sharing file={x} /> },
    { name: 'actions', label: t.common.actions, cell: (x) => <FileActions file={x} /> },
  ];
  return (
    <><Head title={d.title} /><List path="/documents" label={d.title} columns={columns} id={(x) => x.id} empty={d.empty} order="-created_at" filters={[
      { kind: 'search', name: 'q', label: d.find }, { kind: 'choice', name: 'category', label: d.category, options: Object.entries(t.documentCategory) },
      { kind: 'choice', name: 'project', label: t.task.project, options: projects.map((p) => [p.reference, p.title]) }, { kind: 'choice', name: 'released', label: d.sharing, options: [['true', d.shared], ['false', d.notShared]] },
    ]} /></>
  );
}
