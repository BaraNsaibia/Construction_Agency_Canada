import type { UseQueryResult } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { errorText, useAccountText } from './text.ts';

/** Waiting, failure and content of one request. */
export function Loaded<T>({ query, children }: { query: UseQueryResult<T>; children: (data: T) => ReactNode }) {
  const t = useAccountText();
  if (query.data !== undefined) return children(query.data);
  if (query.isError) return <div role="alert"><p className="form-message mb-4" data-bad>{errorText(t, query.error)}</p><button type="button" className="button line" onClick={() => query.refetch()}>{t.account.retry}</button></div>;
  return <p role="status">{t.account.loading}…</p>;
}
