import { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router';

// Survives a change of language, which opens the same page at another address.
const kept: Record<string, string> = {};

/** The token after the # of an emailed link. It leaves the address bar at once, so it is not kept in the history. */
export function useLinkToken(kind: 'verify' | 'reset') {
  const { hash, pathname } = useLocation(), navigate = useNavigate();
  const [token] = useState(() => {
    const found = hash.match(/^#([\w-]{43})$/)?.[1];
    if (found) kept[kind] = found;
    return kept[kind];
  });
  useEffect(() => { if (hash) navigate(pathname, { replace: true }); }, [hash, pathname, navigate]);
  return { token, spend: () => { delete kept[kind]; } };
}
