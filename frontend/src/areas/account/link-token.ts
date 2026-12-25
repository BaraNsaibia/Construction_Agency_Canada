import { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router';

// Survives a change of language, which opens the same page at another address.
let kept: string | undefined;

/** The token after the # of an emailed link. It leaves the address bar at once, so it is not kept in the history. */
export function useLinkToken() {
  const { hash, pathname } = useLocation(), navigate = useNavigate();
  const [token] = useState(() => (kept = hash.match(/^#([\w-]{43})$/)?.[1] ?? kept));
  useEffect(() => { if (hash) navigate(pathname, { replace: true }); }, [hash, pathname, navigate]);
  return { token, spend: () => { kept = undefined; } };
}
