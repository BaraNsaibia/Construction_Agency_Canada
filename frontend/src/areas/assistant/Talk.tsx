import { useQuery } from '@tanstack/react-query';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { api, type Schemas } from '../../api/client.ts';
import { Prose } from './Prose.tsx';
import { Look, Slip } from './Step.tsx';
import { useAssistant, type Agent } from './surface.tsx';
import type { Exchange, useTalk } from './use-talk.ts';

export const useOverview = (enabled = true) => useQuery({ queryKey: ['/assistant'], queryFn: () => api<Schemas['Assistant']>('GET', '/assistant'), enabled, staleTime: 60_000 });

function Answer({ x, writing }: { x: Exchange; writing: boolean }) {
  const { t, problem, Question, Part } = useAssistant(), looks = x.actions.filter((a) => a.risk === 'READ'), steps = x.actions.filter((a) => a.risk !== 'READ');
  return (
    <li className="exchange">
      <Question className="question">{x.question}</Question>
      {x.text && <Prose text={x.text} />}
      {steps.map((a) => <Slip key={a.id} action={a} />)}
      {writing && <p className="working">{x.running ? `${t.tools[x.running] ?? x.running}…` : !x.text && `${t.answering}…`}</p>}
      {x.problem && <p className="form-message" data-bad>{problem(x.problem)}</p>}
      {looks.length > 0 && <section className="basis" aria-label={t.basis}><Part>{t.basis}</Part>{looks.map((a) => <Look key={a.id} action={a} open={looks.length === 1} />)}</section>}
    </li>
  );
}

function Earlier({ onChoose, onBack }: { onChoose: (id: number) => void; onBack: () => void }) {
  const { t, f } = useAssistant(), list = useQuery({ queryKey: ['/assistant/conversations'], queryFn: () => api<Schemas['ConversationRow'][]>('GET', '/assistant/conversations') });
  return (
    <div className="talk-scroll">
      <button type="button" className="text-link" onClick={onBack}>{t.back}</button>
      {!list.data ? <p role="status">{t.loading}…</p> : list.data.length === 0 ? <p>{t.noEarlier}</p> : (
        <ul className="lines">{list.data.map((x) => <li key={x.id}><div><button type="button" className="link text-left" onClick={() => onChoose(x.id)}>{x.title}</button><p className="quiet small">{t.agents[x.agent]}, <time dateTime={x.updated_at}>{f.briefMoment(x.updated_at)}</time></p></div></li>)}</ul>
      )}
    </div>
  );
}

/** Asking and reading. The same for the team and for clients; only the assistants and the words around it differ. */
export function Talk({ talk, agents, setUp, history, onHistory }: { talk: ReturnType<typeof useTalk>; agents: Agent[]; setUp: boolean; history: boolean; onHistory: (open: boolean) => void }) {
  const { t, side, admin, to, explain, Question } = useAssistant(), [chosen, setChosen] = useState<Agent>(agents[0]), [text, setText] = useState('');
  const agent = talk.agent ?? chosen, field = useRef<HTMLTextAreaElement>(null), scroll = useRef<HTMLDivElement>(null), last = useRef(0);
  const newest = talk.list.at(-1), size = `${talk.list.length} ${newest?.text.length} ${newest?.actions.length} ${newest?.running}`;
  // Follows the answer down until its question is at the top, unless the reader scrolled away to read something.
  useEffect(() => {
    const box = scroll.current, question = box?.querySelector('.exchange:last-child');
    if (!box || !question) return;
    const paged = box.scrollHeight <= box.clientHeight, inside = paged ? document.documentElement : box, top = paged ? 24 : box.getBoundingClientRect().top + 16;
    if (inside.scrollTop < last.current - 8) return;
    inside.scrollTop += Math.max(0, question.getBoundingClientRect().top - top);
    last.current = inside.scrollTop;
  }, [size]);
  // On opening, on coming back from earlier conversations, and on starting a new one. Not when a first question gives the conversation its number.
  useEffect(() => { if (!history) field.current?.focus({ preventScroll: true }); }, [history]);
  useEffect(() => { if (talk.id === null) field.current?.focus({ preventScroll: true }); }, [talk.id]);
  const send = async (question: string) => {
    if (!question.trim() || talk.busy) return;
    setText(''); last.current = 0;
    // Now, and not when the answer is there: by then the person may be typing somewhere else.
    field.current?.focus({ preventScroll: true });
    if (!(await talk.ask(question.trim(), agent))) setText(question);
  };
  const submit = (e: FormEvent) => { e.preventDefault(); void send(text); };
  if (history) return <Earlier onBack={() => onHistory(false)} onChoose={(id) => { talk.show(id); onHistory(false); }} />;
  return (
    <>
      <div className="talk-scroll" ref={scroll}>
        {!setUp && <div className="set-up"><Question>{t.setUp.title}</Question><p>{side === 'portal' ? t.setUp.client : admin ? t.setUp.admin : t.setUp.team}</p>{side === 'portal' && <Link to={to('messages')} className="text-link">{t.setUp.messages}</Link>}</div>}
        {talk.loading && <p role="status">{t.loading}…</p>}
        {talk.list.length > 0 ? <ol>{talk.list.map((x, i) => <Answer key={x.key} x={x} writing={talk.busy && i === talk.list.length - 1} />)}</ol> : !talk.loading && setUp && (
          <div className="blank-talk">
            <p>{side === 'portal' ? t.introClient : t.intro}</p>
            <Question>{t.suggestions}</Question>
            <ul>{t.examples[agent].map((x) => <li key={x}><button type="button" onClick={() => send(x)}>{x}</button></li>)}</ul>
          </div>
        )}
        {talk.refusal && <p role="alert" className="form-message" data-bad>{explain(talk.refusal.error)}</p>}
      </div>
      {setUp && (
        <form className="ask" onSubmit={submit}>
          {agents.length > 1 && <label className="ask-about"><span>{t.about}</span><select className="input" value={agent} disabled={talk.id !== null} onChange={(e) => setChosen(e.target.value as Agent)}>{agents.map((a) => <option key={a} value={a}>{t.agents[a]}</option>)}</select></label>}
          <label><span className="sr-only">{t.ask}</span><textarea ref={field} className="input" rows={2} maxLength={4000} placeholder={t.ask} title={t.hint} value={text} onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void send(text); } }} /></label>
          <div className="ask-foot"><p className="quiet small">{t.check}</p><button type="submit" className="button" aria-disabled={talk.busy || !text.trim() || undefined}>{t.send}</button></div>
          <p role="status" className="sr-only">{talk.busy ? t.answering : talk.list.length > 0 ? t.ready : ''}</p>
        </form>
      )}
    </>
  );
}
