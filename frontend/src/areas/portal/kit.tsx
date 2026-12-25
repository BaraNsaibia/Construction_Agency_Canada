import type { UseQueryResult } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { ApiError, type Schemas } from '../../api/client.ts';
import { Loaded } from '../account/Loaded.tsx';
import { useSite } from '../../content/live-site.ts';
import { usePage } from '../public/use-page.ts';
import { usePortal } from './use-portal.ts';

/** Heading of a portal page: where it belongs, its name, and at most one main action. */
export function Page({ title, back, intro, action, children }: { title: string; back?: { to: string; label: string }; intro?: ReactNode; action?: ReactNode; children: ReactNode }) {
  usePage(title);
  return (
    <>
      <div className="portal-head">
        <div>
          {back && <Link to={back.to} className="text-link text-base">{back.label}</Link>}
          <h1>{title}</h1>
          {intro && <div className="mt-3 max-w-[60ch]">{intro}</div>}
        </div>
        {action}
      </div>
      {children}
    </>
  );
}

export const Part = ({ title, action, id, children }: { title: string; action?: ReactNode; id?: string; children: ReactNode }) => (
  <section className="portal-part" id={id}><div className="mb-5 flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1"><h2>{title}</h2>{action}</div>{children}</section>
);

/** One record: what it says when it does not exist, or is someone else's. */
export function Found<T>({ query, children }: { query: UseQueryResult<T>; children: (data: T) => ReactNode }) {
  const { t } = usePortal();
  if (query.error instanceof ApiError && [404, 422].includes(query.error.status)) return <Page title={t.common.notFoundTitle}><p>{t.common.notFound}</p></Page>;
  return <Loaded query={query}>{children}</Loaded>;
}

export type Tone = 'idle' | 'active' | 'wait' | 'good' | 'bad';
/** Always a word. The colour only helps to find it again. */
export const Status = ({ tone, children }: { tone: Tone; children: ReactNode }) => <span className="status" data-tone={tone}>{children}</span>;

export const TONE = {
  request: { NEW: 'idle', UNDER_REVIEW: 'active', INFO_REQUESTED: 'wait', APPROVED: 'good', REJECTED: 'bad', CONVERTED: 'good', CANCELLED: 'idle' },
  reservation: { PENDING: 'idle', CONFIRMED: 'good', REJECTED: 'bad', CANCELLED: 'idle', COMPLETED: 'idle' },
  remark: { NEW: 'idle', UNDER_REVIEW: 'active', IN_PROGRESS: 'active', RESOLVED: 'good', CLOSED: 'idle' },
  project: { PLANNING: 'idle', APPROVED: 'idle', IN_PROGRESS: 'active', ON_HOLD: 'wait', COMPLETED: 'good', CANCELLED: 'bad' },
  task: { TODO: 'idle', IN_PROGRESS: 'active', UNDER_REVIEW: 'active', COMPLETED: 'good', BLOCKED: 'wait' },
} satisfies { request: Record<Schemas['ClientRequest']['status'], Tone>; reservation: Record<Schemas['ClientReservation']['status'], Tone>; remark: Record<Schemas['ClientComplaint']['status'], Tone>; project: Record<Schemas['ClientProjectRow']['status'], Tone>; task: Record<Schemas['ClientTask']['status'], Tone> };

/** A line in a list that opens a record. */
export const Row = ({ to, title, detail, status }: { to: string; title: ReactNode; detail: ReactNode; status?: ReactNode }) => (
  <li className="portal-row"><div className="min-w-0"><Link to={to}>{title}</Link><p className="text-base">{detail}</p></div>{status}</li>
);

export const Empty = ({ text, to, action }: { text: string; to?: string; action?: string }) => (
  <div className="max-w-[52ch]"><p>{text}</p>{to && action && <Link to={to} className="button mt-5">{action}</Link>}</div>
);

export const Facts = ({ items }: { items: [string, ReactNode][] }) => (
  <dl className="facts">{items.filter(([, value]) => value !== null && value !== undefined && value !== '').map(([name, value]) => <div key={name}><dt>{name}</dt><dd>{value}</dd></div>)}</dl>
);

export function useServiceName() {
  return useSite().serviceName;
}
