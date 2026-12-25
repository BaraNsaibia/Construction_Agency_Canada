import { useMemo, useState } from 'react';
import { SurfaceContext, useAssistant, type Surface } from '../assistant/surface.tsx';
import { Talk, useOverview } from '../assistant/Talk.tsx';
import { useTalk } from '../assistant/use-talk.ts';
import { Loaded } from '../account/Loaded.tsx';
import { Page } from './kit.tsx';
import { usePortal } from './use-portal.ts';

function Room() {
  const { t } = useAssistant(), overview = useOverview(), talk = useTalk(), [history, setHistory] = useState(false);
  const tools = overview.data?.configured && (
    <div className="flex flex-wrap gap-x-6">
      {(talk.id !== null || history) && <button type="button" className="text-link" onClick={() => { talk.show(null); setHistory(false); }}>{t.new}</button>}
      {!history && <button type="button" className="text-link" onClick={() => setHistory(true)}>{t.earlier}</button>}
    </div>
  );
  return <Page title={t.title} action={tools}><Loaded query={overview}>{(o) => <div className="assistant alone"><Talk talk={talk} agents={o.agents} setUp={o.configured} history={history} onHistory={setHistory} /></div>}</Loaded></Page>;
}

export function AssistantPage() {
  const { t } = usePortal();
  const surface = useMemo<Surface>(() => ({
    side: 'portal', admin: false,
    codes: { project_status: t.project.status, task_status: t.project.task, request_status: t.request.status, quotation_status: t.quotation.status, appointment_status: t.appointment.status, remark_status: t.remark.status, other: t.remark.category },
  }), [t]);
  return <SurfaceContext value={surface}><Room /></SurfaceContext>;
}
