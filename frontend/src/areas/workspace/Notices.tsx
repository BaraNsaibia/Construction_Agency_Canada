import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router';
import { api, type Schemas } from '../../api/client.ts';
import type { PageKey } from '../../i18n/paths.ts';
import { Loaded } from '../account/Loaded.tsx';
import { Mark, Panel } from './kit.tsx';
import { useGet, useOffice } from './use-office.ts';

type Notice = Schemas['NotificationOut'];
const PAGE: Record<string, PageKey> = { project: 'officeProject', request: 'officeRequest', complaint: 'officeRemark', reservation: 'officeAppointments', task: 'officeTask', contact: 'officeEnquiries', approval: 'officeAgents' };

export function Notices() {
  const { t, f, to } = useOffice(), n = t.notices, [open, setOpen] = useState(false), queries = useQueryClient();
  const unread = useGet<Schemas['Unread']>('/notifications/unread').data?.count ?? 0, list = useGet<Schemas['Page_NotificationOut_']>(open ? '/notifications?page_size=40' : null);
  const read = (what: { entity?: Notice['entity_type']; reference?: string | null }) => void api('POST', '/notifications/read', what).then(() => queries.invalidateQueries(), () => undefined);
  const text = ({ kind, params }: Notice) => (n.text[`${kind}.${params.status}`] ?? n.text[kind] ?? n.text.OTHER)
    .replace('{title}', () => String(params.title ?? params.reference ?? '')).replace('{stars}', () => String(params.stars ?? '')).replace('{when}', () => (params.start ? f.briefMoment(String(params.start)) : ''));
  const link = (x: Notice) => {
    const page = PAGE[x.entity_type ?? ''] ?? 'office', reference = String(x.params.reference ?? '');
    return page === 'officeAppointments' ? `${to(page)}?open=${reference}` : to(page, reference);
  };
  return (
    <>
      <button type="button" className="tool" aria-haspopup="dialog" onClick={() => setOpen(true)}>{n.title}{unread > 0 && <> <span className="count">{unread > 99 ? '99+' : unread}</span></>}</button>
      <Panel title={n.title} open={open} onClose={() => setOpen(false)}>
        {unread > 0 && <p><button type="button" className="text-link" onClick={() => read({})}>{n.markAll}</button></p>}
        <Loaded query={list}>{(page) => (page.items.length ? (
          <ul className="lines">
            {page.items.map((x) => (
              <li key={x.id}>
                <div><Link to={link(x)} className={x.read_at ? '!font-normal' : ''} onClick={() => { setOpen(false); if (!x.read_at && x.entity_type) read({ entity: x.entity_type, reference: x.params.reference as string ?? null }); }}>{text(x)}</Link><p className="quiet small"><time dateTime={x.created_at}>{f.briefMoment(x.created_at)}</time></p></div>
                {!x.read_at && <Mark tone="wait">{n.new}</Mark>}
              </li>
            ))}
          </ul>
        ) : <p>{n.empty}</p>)}</Loaded>
      </Panel>
    </>
  );
}
