import { MutationCache, QueryCache, QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query';
import { useEffect, useState, type ReactNode } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { ApiError, api, type Schemas } from '../../api/client.ts';
import { useSignedIn } from '../../api/signed-in.ts';
import { useLocale } from '../../i18n/index.tsx';
import { Loaded } from './Loaded.tsx';

const ME = ['me'];
const ended = (error: unknown) => error instanceof ApiError && error.status === 401;
const retry = (count: number, error: Error) => count < 2 && error instanceof ApiError && (error.status === 0 || error.status >= 500);

function connect() {
  // A refusal anywhere means that the session may be over. Asking who we are settles it.
  const check = (error: unknown) => { if (ended(error)) void client.invalidateQueries({ queryKey: ME }); };
  const client: QueryClient = new QueryClient({
    defaultOptions: { queries: { retry, staleTime: 10_000 } },
    queryCache: new QueryCache({ onError: (error, query) => { if (query.queryKey[0] !== ME[0]) check(error); } }),
    mutationCache: new MutationCache({ onError: check }),
  });
  return client;
}

function Gate({ children }: { children: (me: Schemas['Me']) => ReactNode }) {
  const { to } = useLocale(), navigate = useNavigate(), { pathname, search } = useLocation(), signedIn = useSignedIn(), [before] = useState(signedIn);
  const me = useQuery({ queryKey: ME, queryFn: () => api<Schemas['Me']>('GET', '/auth/me') }), refused = ended(me.error);
  useEffect(() => { if (refused) navigate(to('login'), { replace: true, state: { note: before ? 'ended' : undefined, from: pathname + search } }); }, [refused, navigate, to, pathname, search, before]);
  if (refused) return null;
  return me.data ? children(me.data) : <main id="content" className="wrap py-16"><Loaded query={me}>{() => null}</Loaded></main>;
}

/** Pages behind the sign-in. A new visit starts empty, so nothing of an earlier account can appear. */
export function Session({ children }: { children: (me: Schemas['Me']) => ReactNode }) {
  const [client] = useState(connect);
  return <QueryClientProvider client={client}><Gate>{children}</Gate></QueryClientProvider>;
}
