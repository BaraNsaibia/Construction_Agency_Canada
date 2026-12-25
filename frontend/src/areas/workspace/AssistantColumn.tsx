import { useCallback, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { Sheet } from '../../components/Sheet.tsx';
import { SurfaceContext, useAssistant, type Surface } from '../assistant/surface.tsx';
import { Talk, useOverview } from '../assistant/Talk.tsx';
import { useTalk } from '../assistant/use-talk.ts';
import { useOffice } from './use-office.ts';

/** Gives the assistant the workspace's own words for every status. */
export function OfficeSurface({ children }: { children: ReactNode }) {
  const { t, admin } = useOffice();
  const surface = useMemo<Surface>(() => ({
    side: 'office', admin,
    codes: { project_status: t.status.project, task_status: t.status.task, request_status: t.status.request, quotation_status: t.status.quotation, appointment_status: t.status.reservation, remark_status: t.status.complaint, priority: t.priority, suggested_priority: t.priority, other: { ...t.category, ...t.costCategory, ...t.complaintCategory } },
  }), [t, admin]);
  return <SurfaceContext value={surface}>{children}</SurfaceContext>;
}

const wide = () => matchMedia('(width >= 90rem)');
const watchWide = (tell: () => void) => { const m = wide(); m.addEventListener('change', tell); return () => m.removeEventListener('change', tell); };

/** Lives in the frame of the workspace, so a conversation stays while the pages beside it change. */
export function useAssistantColumn() {
  const [open, setOpen] = useState(false), [history, setHistory] = useState(false), talk = useTalk(), roomy = useSyncExternalStore(watchWide, () => wide().matches), opener = useRef<HTMLButtonElement>(null);
  const close = useCallback(() => { setOpen(false); opener.current?.focus({ preventScroll: true }); }, []);
  return { open, setOpen, close, history, setHistory, talk, roomy, opener, beside: open && roomy };
}
type Column = ReturnType<typeof useAssistantColumn>;

export function AssistantTool({ column: c }: { column: Column }) {
  const { t } = useAssistant();
  return <button type="button" ref={c.opener} className="tool" aria-expanded={c.open} onClick={() => (c.open ? c.close() : c.setOpen(true))}>{t.title}</button>;
}

/** Beside the page where there is room for both, over it elsewhere. */
export function AssistantColumn({ column: c }: { column: Column }) {
  const { t } = useAssistant(), overview = useOverview(c.open).data, { talk } = c;
  const tools = (
    <div className="actions">
      {(talk.id !== null || c.history) && <button type="button" className="tool" onClick={() => { talk.show(null); c.setHistory(false); }}>{t.new}</button>}
      {!c.history && <button type="button" className="tool" onClick={() => c.setHistory(true)}>{t.earlier}</button>}
    </div>
  );
  const body = overview ? <Talk talk={talk} agents={overview.agents} setUp={overview.configured} history={c.history} onHistory={c.setHistory} /> : <p role="status" className="talk-scroll">{t.loading}…</p>;
  if (c.roomy) return c.open && <aside className="assistant beside" aria-label={t.title} onKeyDown={(e) => { if (e.key === 'Escape') c.close(); }}><header><h2>{t.title}</h2>{tools}<button type="button" className="tool" onClick={c.close}>{t.close}</button></header>{body}</aside>;
  return <Sheet title={t.title} field="white" className="office assistant over" open={c.open} onOpenChange={(o) => { if (o) c.setOpen(true); else c.close(); }} returnTo={() => c.opener.current}><div className="over-tools">{tools}</div>{body}</Sheet>;
}
