import { Link } from 'react-router';
import { Loaded } from '../account/Loaded.tsx';
import { FileList } from './Files.tsx';
import { Empty, Page, Part, Row, Status } from './kit.tsx';
import { useDocuments, usePortal, useThreads } from './use-portal.ts';
import { THREAD_PAGE, useSubjects, useWrite } from './Write.tsx';

/** Every file, under the record it belongs to. */
export function DocumentsPage() {
  const { t, to } = usePortal(), documents = useDocuments();
  return (
    <Page title={t.documents.title}>
      <Loaded query={documents}>{(all) => (all.length ? [...Map.groupBy(all, (d) => d.owner_reference).entries()].map(([reference, files]) => (
        <Part key={reference} title={files[0].owner_title} action={<Link to={to(THREAD_PAGE[files[0].owner], reference)} className="text-link text-base">{reference}</Link>}><FileList files={files} /></Part>
      )) : <Empty text={t.documents.empty} />)}</Loaded>
    </Page>
  );
}

export function MessagesPage() {
  const { t, f, to } = usePortal(), threads = useThreads(), [first] = useSubjects(), { write, panel } = useWrite();
  return (
    <Page title={t.messages.title} action={first && <button type="button" className="button" aria-haspopup="dialog" onClick={() => write(first)}>{t.home.write}</button>}>
      <Loaded query={threads}>{(all) => (all.length ? (
        <ul className="border-t-2">{all.map((x) => <Row key={x.kind + x.reference} to={`${to(THREAD_PAGE[x.kind], x.reference)}#messages`} title={x.title} detail={<><span className="line-clamp-2">{!x.last_from_team && `${t.messages.you}: `}{x.last_message}</span>{f.moment(x.last_at)}</>} status={x.unread && <Status tone="wait">{t.messages.new}</Status>} />)}</ul>
      ) : <Empty text={t.messages.empty} />)}</Loaded>
      {panel}
    </Page>
  );
}
