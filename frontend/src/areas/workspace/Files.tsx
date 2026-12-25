import { useState } from 'react';
import { api, type Schemas } from '../../api/client.ts';
import { Uploads } from '../portal/Files.tsx';
import { FormButton } from './fields.tsx';
import { Ask, Do, Mark } from './kit.tsx';
import { useOffice } from './use-office.ts';

type File = Schemas['StaffDocument'];
export const fileLink = (id: number) => `/api/v1/documents/${id}/content`;
export const CATEGORIES = ['PLAN', 'DRAWING', 'CONTRACT', 'QUOTATION', 'INVOICE', 'PROGRESS_REPORT', 'INSPECTION', 'PHOTOGRAPH', 'ATTACHMENT'] as const;

/** Whether the client sees a file. Files that the client sent are theirs anyway. */
export function Sharing({ file }: { file: File }) {
  const { t, f } = useOffice(), d = t.document;
  if (file.owner === 'task') return <span className="quiet">{d.notShared}</span>;
  if (file.released_to_client_at) return <span title={f.briefMoment(file.released_to_client_at)}><Mark tone="good">{d.shared}</Mark></span>;
  return <Mark tone="idle">{d.notShared}</Mark>;
}

export function FileActions({ file }: { file: File }) {
  const { t } = useOffice(), d = t.document, path = `/documents/${file.id}`;
  return (
    <span className="actions !gap-x-4">
      <a href={fileLink(file.id)} download className="text-link" aria-label={`${d.download}: ${file.title}`}>{d.download}</a>
      {file.can_release && (file.released_to_client_at
        ? <Do className="text-link" step={() => api('POST', `${path}/withhold`)} label={`${d.withhold}: ${file.title}`}>{d.withhold}</Do>
        : <Do className="text-link" step={() => api('POST', `${path}/release`)} label={`${d.share}: ${file.title}`}>{d.share}</Do>)}
      {file.can_edit && (
        <>
          <FormButton className="text-link" label={`${t.common.edit}: ${file.title}`} spec={() => ({
            title: d.editTitle, submit: t.common.save, send: (v) => api('PATCH', path, v),
            fields: [{ kind: 'text', name: 'title', label: d.name, value: file.title, max: 200 }, { kind: 'choice', name: 'category', label: d.category, value: file.category, options: CATEGORIES.map((c) => [c, t.documentCategory[c]]) }],
          })}>{t.common.edit}</FormButton>
          <Ask className="text-link" title={d.deleteTitle} text={<><p className="font-semibold">{file.title}</p><p>{d.deleteText}</p></>} confirm={t.common.delete} bad step={() => api('DELETE', path)}>{t.common.delete}</Ask>
        </>
      )}
    </span>
  );
}

export function FileList({ files, upload, choose }: { files: File[]; upload?: string; choose?: boolean }) {
  const { t, f } = useOffice(), d = t.document, [category, setCategory] = useState<string>(choose ? 'PHOTOGRAPH' : 'ATTACHMENT');
  return (
    <div className="grid gap-4">
      {files.length ? (
        <ul className="lines">
          {files.map((x) => (
            <li key={x.id}>
              <div><p className="font-semibold break-words">{x.title}</p><p className="quiet small">{[t.documentCategory[x.category], f.size(x.size_bytes), x.uploaded_by, f.brief(x.created_at)].filter(Boolean).join(', ')}</p></div>
              <span className="flex flex-wrap items-center gap-x-5"><Sharing file={x} /><FileActions file={x} /></span>
            </li>
          ))}
        </ul>
      ) : <p className="quiet">{d.none}</p>}
      {upload && (
        <div className="grid gap-3">
          {choose && <label className="grid max-w-64 gap-1"><span className="label">{d.uploadAs}</span><select className="input" value={category} onChange={(e) => setCategory(e.target.value)}>{CATEGORIES.map((c) => <option key={c} value={c}>{t.documentCategory[c]}</option>)}</select></label>}
          <Uploads key={category} path={choose ? `${upload}?category=${category}` : upload} />
        </div>
      )}
    </div>
  );
}
