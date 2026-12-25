import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useState } from 'react';
import { ApiError, api, follow, type Schemas } from '../../api/client.ts';
import type { Action, Agent } from './surface.tsx';

/** One question with everything that came back. */
export interface Exchange { key: string | number; question: string; text: string; actions: Action[]; problem: string | null; running?: string }

/** Joins the saved messages: an answer that took several steps is still one answer. */
export function exchanges(turns: Schemas['Turn'][]): Exchange[] {
  const found: Exchange[] = [];
  for (const turn of turns) {
    if (turn.role === 'user') { if (turn.text) found.push({ key: turn.id, question: turn.text, text: '', actions: [], problem: null }); continue; }
    const last = found.at(-1);
    if (!last) continue;
    if (turn.text) last.text += (last.text && '\n\n') + turn.text;
    last.actions.push(...turn.actions);
    last.problem = turn.problem;
  }
  return found;
}

const path = (id: number) => `/assistant/conversations/${id}`;

/** One conversation: the saved part, and the answer that is being written. */
export function useTalk() {
  /** `at` is the place of the live answer: after everything that was said before. */
  const queries = useQueryClient(), [id, setId] = useState<number | null>(null), [live, setLive] = useState<Exchange & { at: number } | null>(null), [refusal, setRefusal] = useState<{ error: unknown; question: string } | null>(null);
  const saved = useQuery({
    queryKey: [id === null ? null : path(id)], queryFn: () => api<Schemas['Conversation']>('GET', path(id!)), enabled: id !== null,
    // An answer goes on when the browser lost it, for example after a reload.
    refetchInterval: (q) => (!live && q.state.data?.busy ? 2500 : false),
  });
  const before = saved.data ? exchanges(saved.data.turns) : [], at = before.length, unread = id !== null && !saved.data;
  const ask = useCallback(async (question: string, agent: Agent): Promise<boolean> => {
    // What was said before has to be here first.
    if (unread) return false;
    setRefusal(null);
    setLive({ key: 'live', question, text: '', actions: [], problem: null, at });
    const change = (next: (x: Exchange) => Partial<Exchange>) => setLive((x) => x && { ...x, ...next(x) });
    let asked = false;
    try {
      let key = id;
      if (key === null) { key = (await api<Schemas['Conversation']>('POST', '/assistant/conversations', { agent })).id; setId(key); }
      await follow(`${path(key)}/messages`, { text: question }, (name, data) => {
        asked = true;
        if (name === 'text') change((x) => ({ text: x.text + (data as { text: string }).text, running: undefined }));
        if (name === 'step') change((x) => ({ running: (data as { tool: string }).tool, text: x.text && `${x.text.trimEnd()}\n\n` }));
        if (name === 'action') change((x) => ({ actions: [...x.actions, data as Action], running: undefined }));
      });
    } catch (error) {
      // Once the answer has begun, it is finished on the server even if the connection is lost.
      if (!asked || !(error instanceof ApiError)) setRefusal({ error, question });
    }
    // The saved conversation takes over before the live answer goes, so nothing jumps.
    await queries.invalidateQueries();
    setLive(null);
    return asked;
  }, [id, queries, at, unread]);
  const show = useCallback((next: number | null) => { setId(next); setLive(null); setRefusal(null); }, []);
  // The saved conversation may already hold the same question and answer. Only one of them is shown.
  const list = live ? [...before.slice(0, live.at), live] : before;
  return { id, agent: saved.data?.agent, list, writing: live !== null, busy: live !== null || (saved.data?.busy ?? false), refusal, ask, show, loading: id !== null && saved.isPending && !live };
}
