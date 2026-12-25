import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useId, useRef, useState } from 'react';
import { ApiError, type Schemas } from '../../api/client.ts';
import { ACCEPTED, MAX_FILES, fileProblem, upload } from '../../api/upload.ts';
import { errorText, useAccountText } from '../account/text.ts';
import { usePortal } from './use-portal.ts';

export const contentPath = (id: number) => `/api/v1/portal/documents/${id}/content`;

export function FileList({ files }: { files: Schemas['ClientDocument'][] }) {
  const { t, f } = usePortal();
  return (
    <ul>
      {files.map((d) => (
        <li key={d.id} className="portal-row">
          <div className="min-w-0"><p className="font-semibold break-words">{d.title}</p><p className="text-base">{t.files.category[d.category]}, {f.day(d.created_at)}, {f.size(d.size_bytes)}</p></div>
          <a href={contentPath(d.id)} download className="text-link" aria-label={`${t.files.download}: ${d.title}`}>{t.files.download}</a>
        </li>
      ))}
    </ul>
  );
}

/** The button that opens the file chooser. */
export function Chooser({ onFiles }: { onFiles: (files: File[]) => void }) {
  const { t } = usePortal(), id = useId();
  return (
    <div className="chooser">
      <input id={id} type="file" multiple className="sr-only" accept={ACCEPTED.map((e) => `.${e}`).join()} aria-describedby={`${id}-hint`}
        onChange={(e) => { onFiles([...e.target.files ?? []]); e.target.value = ''; }} />
      <label htmlFor={id} className="button line">{t.files.add}</label>
      <p id={`${id}-hint`} className="mt-2.5 text-base">{t.files.hint}</p>
    </div>
  );
}

/** Files that wait until the form is sent. */
export function PickFiles({ files, onFiles }: { files: File[]; onFiles: (files: File[]) => void }) {
  const { t, f } = usePortal(), texts = useAccountText(), [tooMany, setTooMany] = useState(false);
  const put = (next: File[]) => { setTooMany(next.length > MAX_FILES); onFiles(next.slice(0, MAX_FILES)); };
  return (
    <div className="grid gap-4">
      {files.length > 0 && (
        <ul aria-label={t.files.chosen}>
          {files.map((file, i) => {
            const problem = fileProblem(file);
            return (
              <li key={`${file.name}-${file.lastModified}-${i}`} className="portal-row">
                <div className="min-w-0"><p className="font-semibold break-words">{file.name}</p><p className={problem ? 'field-problem !mt-0' : 'text-base'}>{problem ? t.files[problem] : f.size(file.size)}</p></div>
                <button type="button" className="text-link" aria-label={t.files.remove(file.name)} onClick={() => put(files.filter((_, n) => n !== i))}>{t.files.remove('').trim()}</button>
              </li>
            );
          })}
        </ul>
      )}
      <div role="alert" className="empty:hidden">{tooMany && <p className="field-problem !mt-0">{texts.errors.TOO_MANY_FILES}</p>}</div>
      <Chooser onFiles={(more) => put([...files, ...more])} />
    </div>
  );
}

interface Sending { key: number; file: File; share: number; state: 'waiting' | 'sending' | 'done' | 'failed'; error?: string }

/** Sends files one after the other. Those that fail can be tried again without choosing them again. */
export function Uploads({ path, initial = [], canAdd = true, keepDone }: { path: string; initial?: File[]; canAdd?: boolean; keepDone?: boolean }) {
  const { t, f } = usePortal(), texts = useAccountText(), queries = useQueryClient(), next = useRef(0), running = useRef(false);
  const make = (file: File): Sending => {
    const problem = fileProblem(file);
    return { key: next.current++, file, share: 0, state: problem ? 'failed' : 'waiting', error: problem && t.files[problem] };
  };
  const [list, setList] = useState<Sending[]>(() => initial.map(make));
  const change = (key: number, to: Partial<Sending>) => setList((l) => l.map((s) => (s.key === key ? { ...s, ...to } : s)));
  const waiting = list.find((s) => s.state === 'waiting'), busy = list.some((s) => s.state === 'waiting' || s.state === 'sending');

  useEffect(() => {
    if (!waiting || running.current) return;
    running.current = true;
    change(waiting.key, { state: 'sending' });
    upload(path, waiting.file, (share) => change(waiting.key, { share }))
      .then(async () => { await queries.invalidateQueries(); change(waiting.key, { state: 'done' }); })
      .catch((error: unknown) => change(waiting.key, { state: 'failed', error: errorText(texts, error instanceof ApiError ? error : undefined) }))
      .finally(() => { running.current = false; setList((l) => [...l]); });
  }, [waiting, list, path, queries, texts]);
  useEffect(() => {
    if (!busy) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    addEventListener('beforeunload', warn);
    return () => removeEventListener('beforeunload', warn);
  }, [busy]);

  // A saved file appears in the list of the record itself, unless this is the only place that shows it.
  const shown = keepDone ? list : list.filter((s) => s.state !== 'done');
  return (
    <div className="grid gap-4">
      {shown.length > 0 && (
        <ul role="status">
          {shown.map((s) => (
            <li key={s.key} className="portal-row">
              <div className="min-w-0 flex-1"><p className="font-semibold break-words">{s.file.name}</p>
                {s.state === 'failed' ? <p className="field-problem !mt-0">{s.error}</p> : <p className="text-base">{s.state === 'done' ? t.files.done : s.state === 'waiting' ? t.files.waiting : f.percent(s.share * 100)}</p>}
              </div>
              {s.state === 'failed' && (fileProblem(s.file)
                ? <button type="button" className="text-link" aria-label={t.files.remove(s.file.name)} onClick={() => setList((l) => l.filter((x) => x.key !== s.key))}>{t.files.remove('').trim()}</button>
                : <button type="button" className="text-link" aria-label={`${t.files.retry}: ${s.file.name}`} onClick={() => change(s.key, { state: 'waiting', error: undefined, share: 0 })}>{t.files.retry}</button>)}
            </li>
          ))}
        </ul>
      )}
      {canAdd && <Chooser onFiles={(files) => setList((l) => [...l, ...files.map(make)])} />}
    </div>
  );
}
