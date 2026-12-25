import type { QueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';

/** Refetches what is on screen when the server says that something of this person changed.
 *  Messages carry no content. A hidden tab lets go of its connection and catches up when it returns. */
export function useLive(queries: QueryClient, enabled: boolean) {
  useEffect(() => {
    if (!enabled) return;
    let source: EventSource | undefined;
    const refresh = () => { void queries.invalidateQueries(); };
    const stop = () => { source?.close(); source = undefined; };
    const start = () => {
      if (source) return;
      source = new EventSource('/api/v1/events');
      source.onmessage = refresh;
      source.onerror = () => {
        // The browser tries again by itself, except after a refusal. Then the session has ended: asking who we are shows it.
        if (source?.readyState === EventSource.CLOSED) { stop(); void queries.invalidateQueries({ queryKey: ['me'] }); }
      };
    };
    const onVisible = () => { if (document.hidden) stop(); else { start(); refresh(); } };
    if (!document.hidden) start();
    document.addEventListener('visibilitychange', onVisible);
    return () => { document.removeEventListener('visibilitychange', onVisible); stop(); };
  }, [queries, enabled]);
}
