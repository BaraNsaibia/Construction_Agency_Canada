import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query';
import { useEffect, useState, type ReactNode } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router';
import { ApiError, api, type Schemas } from '../../api/client.ts';
import { useLocale } from '../../i18n/index.tsx';
import type { PageKey } from '../../i18n/paths.ts';
import { Loaded } from './Loaded.tsx';

const retry = (count: number, error: Error) => count < 2 && error instanceof ApiError && (error.status === 0 || error.status >= 500);

function Gate({ children }: { children: (me: Schemas['Me']) => ReactNode }) {
  const { to } = useLocale(), navigate = useNavigate(), { pathname } = useLocation();
  const me = useQuery({ queryKey: ['me'], queryFn: () => api<Schemas['Me']>('GET', '/auth/me') });
  const refused = me.error instanceof ApiError && me.error.status === 401;
  useEffect(() => { if (refused) navigate(to('login'), { replace: true, state: { note: 'ended', from: pathname } }); }, [refused, navigate, to, pathname]);
  if (refused) return null;
  return me.data ? children(me.data) : <main id="content" className="wrap py-16"><Loaded query={me}>{() => null}</Loaded></main>;
}

/** Pages behind the sign-in. A new visit starts empty, so nothing of an earlier account can appear. */
export function Session({ children }: { children: (me: Schemas['Me']) => ReactNode }) {
  const [client] = useState(() => new QueryClient({ defaultOptions: { queries: { retry, staleTime: 30_000 } } }));
  return <QueryClientProvider client={client}><Gate>{children}</Gate></QueryClientProvider>;
}

/** Leads people on to the pages that are meant for them. */
export const Elsewhere = ({ page }: { page: PageKey }) => <Navigate to={useLocale().to(page)} replace />;
