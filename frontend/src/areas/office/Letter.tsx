import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { ReactNode, Ref } from 'react';
import { api, type Schemas } from '../../api/client.ts';
import { errorText, useAccountText } from '../account/text.ts';
import { useOffice } from './use-office.ts';

export type Message = Schemas['Message'];
export type Inbox = Schemas['Inbox'];

/** One message with everything its sender gave, and the ways to answer. */
export function Letter({ message: m, heading, onChange }: { message: Message; heading: Ref<HTMLHeadingElement>; onChange: () => void }) {
  const { t, lang, full } = useOffice(), texts = useAccountText(), queries = useQueryClient();
  const mark = useMutation({
    mutationFn: (handled: boolean) => api<Message>('PUT', `/inbox/${m.reference}/handled`, { handled }),
    onSuccess: (saved) => {
      queries.setQueryData(['message', saved.reference], saved);
      queries.setQueriesData<Inbox>({ queryKey: ['inbox'] }, (old) => old && { ...old, items: old.items.map((x) => (x.reference === saved.reference ? saved : x)) });
      void queries.invalidateQueries({ queryKey: ['inbox'] });
      onChange();
    },
  });
  const subject = m.kind === 'REQUEST' ? t.subject.REQUEST(m.reference) : t.subject.QUESTION;
  const mail = `mailto:${encodeURIComponent(m.email).replace('%40', '@')}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(`${t.greeting(m.name)}\r\n\r\n`)}`, phone = m.phone && `tel:${m.phone.replace(/[^+\d]/g, '')}`;
  const facts: [string, ReactNode][] = [
    [t.email, <a className="text-link" href={mail}>{m.email}</a>],
    [t.phone, phone ? <a className="text-link" href={phone}>{m.phone}</a> : t.noPhone],
    ...(m.kind === 'REQUEST' ? [[t.service, lang === 'fr' ? m.service_fr : m.service_en], [t.place, m.location], [t.reference, m.reference]] as [string, ReactNode][] : []),
  ];
  return (
    <article>
      <p className="flex flex-wrap items-baseline justify-between gap-x-8"><span className="font-semibold">{t.one[m.kind]}{m.is_demonstration && ` (${t.sample.toLowerCase()})`}</span><time dateTime={m.created_at}>{t.received(full(m.created_at))}</time></p>
      <h2 ref={heading} tabIndex={-1} className="title-3 mt-3 outline-none">{m.name}</h2>
      <p className="letter-words">{m.message}</p>
      <dl className="mt-7">{facts.map(([name, value]) => <div key={name} className="rule grid grid-cols-[8rem_minmax(0,1fr)] gap-4 py-2 [overflow-wrap:anywhere] max-sm:grid-cols-[6.5rem_minmax(0,1fr)]"><dt className="font-semibold">{name}</dt><dd>{value}</dd></div>)}</dl>
      <div className="mt-7 flex flex-wrap items-center gap-3">
        <a className="button" href={mail}>{t.write}</a>
        {phone && <a className="button line" href={phone}>{t.call}</a>}
        {!m.handled_at && <button type="button" className="button line" aria-disabled={mark.isPending || undefined} onClick={() => mark.isPending || mark.mutate(true)}>{t.answered}</button>}
      </div>
      <div role="status">{m.handled_at && <p className="mt-5 flex flex-wrap items-center gap-x-5">{t.answeredBy(m.handled_by, full(m.handled_at))} <button type="button" className="text-link" aria-disabled={mark.isPending || undefined} onClick={() => mark.isPending || mark.mutate(false)}>{t.reopen}</button></p>}</div>
      {mark.isError && <p role="alert" className="form-message mt-5" data-bad>{errorText(texts, mark.error)}</p>}
    </article>
  );
}
