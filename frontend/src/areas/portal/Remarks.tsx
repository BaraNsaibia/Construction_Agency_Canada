import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router';
import { api, type Schemas } from '../../api/client.ts';
import type { RemarkCategory } from '../../content/portal/types.ts';
import { Loaded } from '../account/Loaded.tsx';
import { Conversation } from './Conversation.tsx';
import { FileList, PickFiles, Uploads } from './Files.tsx';
import { useForm } from '../account/use-form.ts';
import { Area, Choice, Form, Text } from './form.tsx';
import { Empty, Found, Page, Part, Row, Status, TONE } from './kit.tsx';
import { usePortal, useProjects, useRemark, useRemarks } from './use-portal.ts';

const ORDER = ['NEW', 'UNDER_REVIEW', 'IN_PROGRESS', 'RESOLVED', 'CLOSED'] as const;

export function RemarksPage() {
  const { t, f, to } = usePortal(), r = t.remark, remarks = useRemarks();
  return (
    <Page title={r.title} intro={<p>{r.intro}</p>} action={!!remarks.data?.length && <Link to={to('remarkNew')} className="button">{r.new}</Link>}>
      <Loaded query={remarks}>{(list) => (list.length ? <ul className="border-t-2">{list.map((x) => <Row key={x.reference} to={to('remark', x.reference)} title={x.subject} detail={`${r.category[x.category]}${x.project_title ? `, ${x.project_title}` : ''}. ${x.reference}, ${f.day(x.created_at)}`} status={<Status tone={TONE.remark[x.status]}>{r.status[x.status]}</Status>} />)}</ul> : <Empty text={r.empty} to={to('remarkNew')} action={r.action} />)}</Loaded>
    </Page>
  );
}

function NewRemark({ projects }: { projects: Schemas['ClientProjectRow'][] }) {
  const { t, to } = usePortal(), r = t.remark, queries = useQueryClient(), [files, setFiles] = useState<File[]>([]), [sent, setSent] = useState('');
  const [params] = useSearchParams(), about = params.get('about') ?? '';
  const form = useForm({ category: about in r.category ? about : 'REMARK', project: projects.length === 1 ? projects[0].reference : '', subject: '', description: '' });
  if (sent) return (
    <Page title={r.receivedTitle} intro={<p role="status">{r.received(sent)}</p>}>
      {files.length > 0 && <div className="mb-9 max-w-[36rem]"><Uploads path={`/portal/complaints/${sent}/files`} initial={files} canAdd={false} keepDone /></div>}
      <Link to={to('remark', sent)} className="button">{r.view}</Link>
    </Page>
  );
  const send = () => {
    const missing = form.missing('subject', 'description');
    if (Object.keys(missing).length) return form.refuse(missing);
    void form.run(async () => {
      const { reference } = await api<Schemas['Receipt']>('POST', '/portal/complaints', { ...form.values, project: form.values.project || null });
      setSent(reference);
      void queries.invalidateQueries();
    });
  };
  return (
    <Page title={r.new} back={{ to: to('remarks'), label: r.title }}>
      <Form state={form} onSubmit={send} submit={r.send}>
        <Choice {...form.bind('category')} label={r.categoryLabel} options={Object.entries(r.category) as [RemarkCategory, string][]} />
        {projects.length > 0 && <Choice {...form.bind('project')} label={r.project} empty={r.noProject} options={projects.map((p) => [p.reference, p.title])} />}
        <Text {...form.bind('subject')} label={r.subject} maxLength={160} />
        <Area {...form.bind('description')} label={r.description} maxLength={4000} />
        <div><p className="mb-3 font-semibold">{r.files} <span className="font-normal">({t.common.optional})</span></p><PickFiles files={files} onFiles={setFiles} /></div>
      </Form>
    </Page>
  );
}
export function RemarkNewPage() {
  return <Loaded query={useProjects()}>{(projects) => <NewRemark projects={projects} />}</Loaded>;
}

export function RemarkPage() {
  const { slug = '' } = useParams(), { t, f, to } = usePortal(), r = t.remark, remark = useRemark(slug);
  return (
    <Found query={remark}>{(d) => {
      const at = ORDER.indexOf(d.status);
      return (
        <Page title={d.subject} back={{ to: to('remarks'), label: r.title }} intro={<p>{r.category[d.category]}{d.project_title && `, ${d.project_title}`}. {d.reference}</p>}>
          <p className="max-w-[64ch] whitespace-pre-wrap break-words">{d.description}</p>
          <Part title={r.progress}>
            <ol className="steps across">{ORDER.map((s, i) => { const when = d.history.findLast((h) => h.status === s)?.created_at; return <li key={s} data-done={i <= at || undefined} aria-current={i === at ? 'step' : undefined}><p className="font-semibold">{r.status[s]}</p><p className="text-base">{i <= at && when ? f.day(when) : r.notYet}</p></li>; })}</ol>
          </Part>
          <Part title={r.files}>
            {d.documents.length > 0 && <div className="mb-6"><FileList files={d.documents} /></div>}
            <Uploads path={`/portal/complaints/${d.reference}/files`} canAdd={d.status !== 'CLOSED'} />
          </Part>
          <Conversation kind="complaint" reference={d.reference} closed={d.status === 'CLOSED'} />
        </Page>
      );
    }}</Found>
  );
}
