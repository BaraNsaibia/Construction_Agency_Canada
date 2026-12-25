import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router';
import { api, type Schemas } from '../../api/client.ts';
import type { PageKey } from '../../i18n/paths.ts';
import { Sheet } from '../../components/Sheet.tsx';
import { Loaded } from '../account/Loaded.tsx';
import { useNotices, usePortal, useUnread } from './use-portal.ts';

type Notice = Schemas['NotificationOut'];
const PAGE: Record<string, PageKey> = { project: 'myProject', request: 'request', complaint: 'remark', reservation: 'appointments' };

/** The sentence of a notification, in the language of the page. */
export function useNoticeText() {
  const { t, f } = usePortal(), n = t.notices;
  return ({ kind, params }: Notice) => {
    const status = params.status ?? '';
    const text = kind === 'REQUEST_STATUS' ? n.requestStatus[status as 'NEW'] : kind === 'COMPLAINT_STATUS' ? n.remarkStatus[status as 'NEW'] : n.text[kind as 'OTHER'];
    return (text ?? n.text.OTHER).replace('{title}', () => params.title ?? params.reference ?? '').replace('{status}', () => t.project.status[status as 'PLANNING']?.toLowerCase() ?? status).replace('{when}', () => (params.start ? f.moment(params.start) : ''));
  };
}

export function NoticeList({ items, onOpen }: { items: Notice[]; onOpen?: () => void }) {
  const { t, f, to } = usePortal(), text = useNoticeText(), queries = useQueryClient();
  const read = (n: Notice) => {
    onOpen?.();
    if (!n.read_at && n.entity_type) void api('POST', '/notifications/read', { entity: n.entity_type, reference: n.params.reference ?? null }).then(() => queries.invalidateQueries(), () => undefined);
  };
  return (
    <ul>
      {items.map((n) => (
        <li key={n.id} className="portal-row">
          <div>
            <Link to={to(PAGE[n.entity_type ?? ''] ?? 'portal', n.params.reference)} onClick={() => read(n)} className="!font-medium">{text(n)}</Link>
            <p className="text-base"><time dateTime={n.created_at}>{f.moment(n.created_at)}</time></p>
          </div>
          {!n.read_at && <span className="status" data-tone="wait">{t.notices.new}</span>}
        </li>
      ))}
    </ul>
  );
}

export function Notices() {
  const { t } = usePortal(), [open, setOpen] = useState(false), queries = useQueryClient();
  const unread = useUnread().data?.count ?? 0, notices = useNotices();
  const readAll = () => api('POST', '/notifications/read', {}).then(() => queries.invalidateQueries());
  return (
    <>
      <button type="button" className="tool" aria-haspopup="dialog" onClick={() => setOpen(true)}>
        <svg viewBox="0 0 20 20" width="22" height="22" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.75" className="sm:hidden"><path d="M3 15h14M5 15V9a5 5 0 0 1 10 0v6M8.5 17.5h3" /></svg>
        <span className="max-sm:sr-only">{t.notices.title}</span>{unread > 0 && <> <span className="count">{unread > 99 ? '99+' : unread}</span> <span className="sr-only">{t.notices.unread(unread)}</span></>}
      </button>
      <Sheet title={t.notices.title} field="white" open={open} onOpenChange={setOpen}>
        <div className="p-(--gutter)">
          {unread > 0 && <button type="button" className="text-link mb-4" onClick={readAll}>{t.notices.markAll}</button>}
          <Loaded query={notices}>{(page) => (page.items.length ? <NoticeList items={page.items} onOpen={() => setOpen(false)} /> : <p>{t.notices.empty}</p>)}</Loaded>
        </div>
      </Sheet>
    </>
  );
}
