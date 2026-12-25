import { useState } from 'react';
import { Link } from 'react-router';
import { Icon, type IconName } from '../../components/Icon.tsx';
import { Sheet } from '../../components/Sheet.tsx';
import type { PageKey } from '../../i18n/paths.ts';
import { Conversation } from './Conversation.tsx';
import { usePortal, useProjects, useRemarks, useRequest, useRequests } from './use-portal.ts';

export type Kind = 'project' | 'request' | 'complaint';
export interface Subject { kind: Kind; reference: string }
export const THREAD_PAGE = { project: 'myProject', request: 'request', complaint: 'remark' } as const satisfies Record<Kind, PageKey>;

/** Everything that can still be written about. The house under construction comes first. */
export function useSubjects(): (Subject & { title: string })[] {
  const projects = useProjects().data ?? [], requests = useRequests().data ?? [], remarks = useRemarks().data ?? [];
  const running = projects.filter((p) => !['COMPLETED', 'CANCELLED'].includes(p.status)), finished = projects.filter((p) => p.status === 'COMPLETED');
  return [
    ...running.map((p) => ({ kind: 'project' as const, reference: p.reference, title: p.title })),
    ...requests.filter((r) => ['NEW', 'UNDER_REVIEW', 'INFO_REQUESTED', 'APPROVED'].includes(r.status)).map((r) => ({ kind: 'request' as const, reference: r.reference, title: r.location })),
    ...remarks.filter((r) => r.status !== 'CLOSED').map((r) => ({ kind: 'complaint' as const, reference: r.reference, title: r.subject })),
    ...finished.map((p) => ({ kind: 'project' as const, reference: p.reference, title: p.title })),
  ];
}

/** What the office asked about a request, right above the answer. */
function Asked({ reference }: { reference: string }) {
  const { t } = usePortal(), request = useRequest(reference).data;
  const question = request?.status === 'INFO_REQUESTED' && request.history.findLast((h) => h.status === 'INFO_REQUESTED')?.message;
  return question ? <section className="attention field" data-field="amber"><h2>{t.request.question}</h2><p className="mt-2 whitespace-pre-wrap">{question}</p></section> : null;
}

/** Reads and answers a conversation without leaving the page. */
export function Write({ about, onAbout, onClose }: { about: Subject | null; onAbout: (subject: Subject) => void; onClose: () => void }) {
  const { t, to } = usePortal(), w = t.write, subjects = useSubjects(), key = about && `${about.kind}|${about.reference}`;
  const listed = subjects.some((s) => `${s.kind}|${s.reference}` === key);
  return (
    <Sheet title={w.title} field="white" open={about !== null} onOpenChange={(open) => { if (!open) onClose(); }}>
      {about && (
        <div className="portal-write">
          {listed && subjects.length > 1 && (
            <label className="grid gap-1.5 font-semibold">{w.about}
              <select className="input" value={key!} onChange={(e) => { const [kind, reference] = e.target.value.split('|'); onAbout({ kind: kind as Kind, reference }); }}>
                {subjects.map((s) => <option key={`${s.kind}|${s.reference}`} value={`${s.kind}|${s.reference}`}>{w.kind[s.kind](s.title)}</option>)}
              </select>
            </label>
          )}
          {about.kind === 'request' && <Asked reference={about.reference} />}
          <Conversation key={key} kind={about.kind} reference={about.reference} brief />
          <p><Link className="text-link" to={`${to(THREAD_PAGE[about.kind], about.reference)}#messages`} onClick={onClose}>{w.whole}</Link></p>
        </div>
      )}
    </Sheet>
  );
}

/** The four things that clients come for, one touch away. */
export function Quick({ onWrite }: { onWrite: (subject: Subject) => void }) {
  const { t, to } = usePortal(), subjects = useSubjects(), first = subjects[0];
  const link = (icon: IconName, name: string, page: string) => <li><Link to={page}><Icon name={icon} size={26} />{name}</Link></li>;
  return (
    <nav aria-label={t.home.quick}>
      <ul className="quick">
        {first ? <li><button type="button" aria-haspopup="dialog" onClick={() => onWrite(first)}><Icon name="message" size={26} />{t.home.write}</button></li> : link('message', t.home.write, to('remarkNew'))}
        {link('visit', t.appointment.action, to('appointmentNew'))}
        {link('request', t.request.action, to('requestNew'))}
        {link('report', t.home.report, `${to('remarkNew')}?about=PROJECT_PROBLEM`)}
      </ul>
    </nav>
  );
}

/** Keeps which conversation is open. The page places the panel. */
export function useWrite() {
  const [about, setAbout] = useState<Subject | null>(null);
  return { write: setAbout, panel: <Write about={about} onAbout={setAbout} onClose={() => setAbout(null)} /> };
}
