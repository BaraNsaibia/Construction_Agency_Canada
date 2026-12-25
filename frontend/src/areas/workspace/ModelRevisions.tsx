import { useQueryClient } from '@tanstack/react-query';
import { useId, useState } from 'react';
import { api, type Schemas } from '../../api/client.ts';
import { upload } from '../../api/upload.ts';
import { errorText, useAccountText } from '../account/text.ts';
import { Ask, Mark, type Tone } from './kit.tsx';
import { useOffice } from './use-office.ts';

type View = Schemas['ModelView'];
type Revision = Schemas['Revision'];
const LARGEST = 100 * 1024 * 1024;

/** Sends one model file. A GLB can be checked at once, an IFC file is converted first. */
export function Upload({ base, onDone }: { base: string; onDone: (revision: number | null) => void }) {
  const { t, f } = useOffice(), x = t.model, texts = useAccountText(), queries = useQueryClient(), id = useId();
  const [state, setState] = useState<{ name: string; share: number } | null>(null), [problem, setProblem] = useState('');
  const send = async (file: File) => {
    setProblem(!/\.(glb|ifc)$/i.test(file.name) ? x.wrongFile : file.size > LARGEST ? x.tooLarge : '');
    if (!/\.(glb|ifc)$/i.test(file.name) || file.size > LARGEST) return;
    setState({ name: file.name, share: 0 });
    try {
      const made = await upload<Schemas['Imported']>(`${base}/files`, file, (share) => setState({ name: file.name, share }));
      await queries.invalidateQueries();
      if (made.status === 'READY') onDone(made.revision);
    } catch (error) { setProblem(errorText(texts, error)); }
    setState(null);
  };
  return (
    <div className="chooser">
      <input id={id} type="file" className="sr-only" accept=".glb,.ifc" aria-describedby={`${id}-hint`} disabled={state !== null} onChange={(e) => { const file = e.target.files?.[0]; e.target.value = ''; if (file) void send(file); }} />
      <label htmlFor={id} className="button line" aria-disabled={state !== null || undefined}>{x.choose}</label>
      <p id={`${id}-hint`} className="quiet small mt-2">{x.chooseHint}</p>
      <div role="status" className="mt-1">{state && <p><b className="font-semibold break-all">{state.name}</b><br />{x.sending(f.percent(state.share * 100))}</p>}</div>
      <div role="alert">{problem && <p className="field-problem">{problem}</p>}</div>
    </div>
  );
}

function Findings({ revision }: { revision: Revision }) {
  const { t } = useOffice(), x = t.model, { report } = revision;
  if (revision.status === 'FAILED') return <p>{t.errors[`MODEL_${report.problem}`] ?? t.errors.MODEL_NOT_CONVERTED}</p>;
  return (
    <>
      {(report.unnamed ?? 0) > 0 && <p>{x.unnamed(report.unnamed!)}</p>}
      {(report.duplicates ?? []).length > 0 && <p>{x.twice} {report.duplicates!.slice(0, 8).join(', ')}{report.duplicates!.length > 8 && ' …'}</p>}
      {(report.guessed ?? 0) > 0 && <p>{x.guessed(report.guessed!)}</p>}
    </>
  );
}

function Steps({ view, revision, onGo }: { view: View; revision: Revision; onGo: (revision: number | null) => void }) {
  const { t } = useOffice(), x = t.model, path = `/projects/${view.project_reference}/model/revisions/${revision.revision}`, n = revision.revision;
  if (!view.can_manage || revision.is_current) return null;
  return (
    <div className="actions">
      {revision.status === 'READY' && <Ask title={x.publishTitle(n)} text={x.publishText} confirm={x.publish} step={async () => { await api('POST', `${path}/publish`); onGo(null); }}>{x.publish}</Ask>}
      {revision.status !== 'CONVERTING' && <Ask className="button line" title={x.discardTitle(n)} text={x.discardText} confirm={x.discard} bad step={async () => { await api('DELETE', path); onGo(null); }}>{x.discard}</Ask>}
    </div>
  );
}

/** What a draft would change, before anybody else sees it. */
export function DraftNote({ view, onGo }: { view: View; onGo: (revision: number | null) => void }) {
  const { t } = useOffice(), x = t.model, revision = view.revisions.find((r) => r.revision === view.revision), c = view.comparison;
  if (!revision) return null;
  return (
    <section className="draft-note">
      <p className="font-semibold">{x.draft(revision.revision)}</p>
      <p>{c ? x.compare(c.kept, c.added, c.removed) : x.firstDraft(view.components.length)}</p>
      {c && c.removed_with_tasks.length > 0 && <p><b>{x.losing}</b> {c.removed_with_tasks.slice(0, 12).join(', ')}{c.removed_with_tasks.length > 12 && ' …'}</p>}
      <Findings revision={revision} />
      <Steps view={view} revision={revision} onGo={onGo} />
      <button type="button" className="text-link small" onClick={() => onGo(null)}>{x.back}</button>
    </section>
  );
}

export function RevisionList({ view, onGo }: { view: View; onGo: (revision: number | null) => void }) {
  const { t, f } = useOffice(), x = t.model, current = view.revisions.find((r) => r.is_current)?.revision ?? 0;
  const about = (r: Revision): [Tone, string] => (r.is_current ? ['good', x.state.CURRENT] : r.status === 'FAILED' ? ['bad', x.state.FAILED] : r.status === 'CONVERTING' ? ['active', x.state.CONVERTING] : r.revision < current ? ['idle', x.state.EARLIER] : ['wait', x.state.READY]);
  return (
    <ul className="lines">
      {view.revisions.map((r) => {
        const [tone, text] = about(r);
        return (
          <li key={r.revision} className="!grid gap-2">
            <div className="flex flex-wrap justify-between gap-x-4"><b className="font-semibold">{x.revision} {r.revision}</b><Mark tone={tone}>{text}</Mark></div>
            <p className="quiet small break-all">{[r.original_name, r.size_bytes && f.size(r.size_bytes), (r.report.parts ?? 0) > 0 && `${r.report.parts} ${x.parts.toLowerCase()}`, r.uploaded_by, f.briefMoment(r.created_at)].filter(Boolean).join(', ')}</p>
            {!r.is_current && r.status !== 'CONVERTING' && <div className="small"><Findings revision={r} /></div>}
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">{r.status === 'READY' && r.revision !== view.revision && <button type="button" className="text-link" onClick={() => onGo(r.is_current ? null : r.revision)}>{r.is_current ? x.back : x.check}</button>}<Steps view={view} revision={r} onGo={onGo} /></div>
          </li>
        );
      })}
    </ul>
  );
}
