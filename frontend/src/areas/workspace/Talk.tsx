import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { api, type Schemas } from '../../api/client.ts';
import { Loaded } from '../account/Loaded.tsx';
import { useForm } from '../account/use-form.ts';
import { Area, Form } from '../portal/form.tsx';
import { useGet, useOffice } from './use-office.ts';

const ENTITY = { projects: 'project', requests: 'request', complaints: 'complaint' } as const;

function Thread({ path, items, empty }: { path: string; items: { id: number; author: string; body: string; created_at: string; team: boolean }[]; empty: string }) {
  const { f, t } = useOffice(), end = useRef<HTMLOListElement>(null);
  useEffect(() => { if (end.current) end.current.scrollTop = end.current.scrollHeight; }, [path, items.length]);
  if (!items.length) return <p className="quiet">{empty}</p>;
  return (
    <ol className="thread" ref={end} tabIndex={0} aria-live="polite">
      {items.map((m) => <li key={m.id} data-team={m.team || undefined}><p className="small quiet"><b className="text-(--ink)">{m.author}</b>, {m.team ? t.talk.team.toLowerCase() : t.talk.client.toLowerCase()}, <time dateTime={m.created_at}>{f.briefMoment(m.created_at)}</time></p><p className="break-words whitespace-pre-wrap">{m.body}</p></li>)}
    </ol>
  );
}

function Write({ path, label, submit }: { path: string; label: string; submit: string }) {
  const form = useForm({ body: '' }), queries = useQueryClient();
  const send = () => {
    const missing = form.missing('body');
    if (missing.body) return form.refuse(missing, '');
    void form.run(async () => { await api('POST', path, { body: form.values.body }); form.setValues({ body: '' }); await queries.invalidateQueries(); });
  };
  return <Form state={form} onSubmit={send} submit={submit}><Area {...form.bind('body')} label={label} rows={3} maxLength={4000} /></Form>;
}

/** What the client reads, and what only the team reads. The two never share a field, so nobody writes in the wrong one. */
export function Talk({ kind, reference, closed }: { kind: keyof typeof ENTITY; reference: string; closed?: boolean }) {
  const { t } = useOffice(), [side, setSide] = useState<'messages' | 'notes'>('messages'), base = `/${kind}/${reference}`, queries = useQueryClient();
  const messages = useGet<Schemas['MessageOut'][]>(`${base}/messages`), notes = useGet<Schemas['NoteOut'][]>(`${base}/notes`), last = messages.data?.at(-1)?.id;
  // Opening a record is reading it.
  useEffect(() => { void api('POST', '/notifications/read', { entity: ENTITY[kind], reference }).then(() => queries.invalidateQueries({ queryKey: ['/notifications/unread'] }), () => undefined); }, [kind, reference, last, queries]);
  return (
    <section className="part">
      <div className="tabs" role="tablist">
        {(['messages', 'notes'] as const).map((s) => <button key={s} type="button" role="tab" aria-selected={side === s} onClick={() => setSide(s)}>{t.talk[s]}{s === 'notes' && !!notes.data?.length && ` (${notes.data.length})`}</button>)}
      </div>
      {side === 'messages' ? (
        <div className="grid gap-4" role="tabpanel">
          <p className="quiet small">{t.talk.messagesText}</p>
          <Loaded query={messages}>{(list) => <Thread path={base} items={list.map((m) => ({ ...m, team: m.from_team }))} empty={t.talk.emptyMessages} />}</Loaded>
          {!closed && <Write key={base} path={`${base}/messages`} label={t.talk.message} submit={t.talk.send} />}
        </div>
      ) : (
        <div className="notes-field grid gap-4" role="tabpanel">
          <p className="small font-semibold">{t.talk.notesText}</p>
          <Loaded query={notes}>{(list) => <Thread path={`${base}/n`} items={list.map((n) => ({ ...n, team: true }))} empty={t.talk.emptyNotes} />}</Loaded>
          <Write key={`${base}/n`} path={`${base}/notes`} label={t.talk.note} submit={t.talk.addNote} />
        </div>
      )}
    </section>
  );
}
