import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { useLocation } from 'react-router';
import { api, type Schemas } from '../../api/client.ts';
import { useSite } from '../../content/live-site.ts';
import { Loaded } from '../account/Loaded.tsx';
import { useForm } from '../account/use-form.ts';
import { Area, Form } from './form.tsx';
import { Part } from './kit.tsx';
import { usePortal } from './use-portal.ts';

const PLURAL = { project: 'projects', request: 'requests', complaint: 'complaints' } as const;

/** `brief` shows the end of it, in a panel over another page. */
export function Conversation({ kind, reference, closed, brief }: { kind: keyof typeof PLURAL; reference: string; closed?: boolean; brief?: boolean }) {
  const { t, f } = usePortal(), { named } = useSite(), queries = useQueryClient(), path = `/portal/${PLURAL[kind]}/${reference}/messages`;
  const messages = useQuery({ queryKey: [path], queryFn: () => api<Schemas['MessageOut'][]>('GET', path) });
  const last = messages.data?.at(-1)?.id;
  // Opening a record is reading it.
  useEffect(() => {
    void api('POST', '/notifications/read', { entity: kind, reference }).then(() => Promise.all(['/notifications/unread', '/notifications?page_size=30', '/portal/messages'].map((key) => queries.invalidateQueries({ queryKey: [key] }))), () => undefined);
  }, [kind, reference, last, queries]);
  // Links from the home page lead straight here. The page is only complete once the messages are.
  const shown = messages.isSuccess, { hash } = useLocation();
  useEffect(() => { if (shown && hash === '#messages') document.getElementById('messages')?.scrollIntoView(); }, [shown, hash]);
  const form = useForm({ body: '' });
  const send = () => {
    const missing = form.missing('body');
    if (missing.body) return form.refuse(missing, '');
    void form.run(async () => {
      await api('POST', path, { body: form.values.body });
      form.setValues({ body: '' });
      await queries.invalidateQueries();
    });
  };
  const inside = (
    <>
      <Loaded query={messages}>{(list) => (
        <>
          {list.length === 0 && !closed && <p className="max-w-[52ch]">{t.talk.empty}</p>}
          <ol className="talk" aria-live="polite">
            {(brief ? list.slice(-4) : list).map((m) => (
              <li key={m.id} data-mine={m.mine || undefined}>
                <p className="text-base"><b>{m.mine ? t.talk.you : m.author}</b>{m.from_team && `, ${named(t.talk.team)}`} <time dateTime={m.created_at}>{f.moment(m.created_at)}</time></p>
                <p className="whitespace-pre-wrap break-words">{m.body}</p>
              </li>
            ))}
          </ol>
        </>
      )}</Loaded>
      <div className={brief ? 'mt-6' : 'mt-8'}>{closed ? <p>{t.talk.closed}</p> : <Form state={form} onSubmit={send} submit={t.talk.send}><Area {...form.bind('body')} label={t.talk.label} hint={t.talk.hint} rows={3} maxLength={4000} /></Form>}</div>
    </>
  );
  return brief ? <div>{inside}</div> : <Part title={t.talk.title} id="messages">{inside}</Part>;
}
