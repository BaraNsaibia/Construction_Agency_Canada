/** Answers of a request that was not sent yet. Kept for this tab and this person only, and never the files. */
const KEY = 'corbel-request-draft';

export function readDraft(owner: string): Record<string, string> | undefined {
  try {
    const found = JSON.parse(sessionStorage.getItem(KEY) ?? 'null') as { owner?: unknown; values?: unknown } | null;
    if (found?.owner === owner && found.values && typeof found.values === 'object') return Object.fromEntries(Object.entries(found.values).filter(([, v]) => typeof v === 'string'));
  } catch { /* Storage is turned off, or holds something else. */ }
}
export function keepDraft(owner: string, values: Record<string, string>) { try { sessionStorage.setItem(KEY, JSON.stringify({ owner, values })); } catch { /* Nothing is kept. */ } }
export function forgetDraft() { try { sessionStorage.removeItem(KEY); } catch { /* Nothing was kept. */ } }
