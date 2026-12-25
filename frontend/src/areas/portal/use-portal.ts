import { useQuery, type UseQueryResult } from '@tanstack/react-query';
import { useMemo } from 'react';
import { api, type Schemas } from '../../api/client.ts';
import { en } from '../../content/portal/en.ts';
import { fr } from '../../content/portal/fr.ts';
import { useLocale } from '../../i18n/index.tsx';
import { formats } from './formats.ts';

export function usePortal() {
  const { lang, to, t: site } = useLocale(), f = useMemo(() => formats(lang), [lang]);
  return { t: lang === 'fr' ? fr : en, f, lang, to, site };
}

function useGet<T>(path: string, enabled = true): UseQueryResult<T> {
  return useQuery({ queryKey: [path], queryFn: () => api<T>('GET', path), enabled });
}
export const useProjects = () => useGet<Schemas['ClientProjectRow'][]>('/portal/projects');
export const useProject = (reference: string) => useGet<Schemas['ClientProjectDetail']>(`/portal/projects/${reference}`);
export const useBuilding = (reference: string | null) => useGet<Schemas['ClientModel']>(`/portal/projects/${reference}/model`, reference !== null);
export const useRequests = () => useGet<Schemas['ClientRequest'][]>('/portal/requests');
export const useRequest = (reference: string) => useGet<Schemas['ClientRequestDetail']>(`/portal/requests/${reference}`);
export const useReservations = () => useGet<Schemas['ClientReservation'][]>('/portal/reservations');
export const useAppointmentTypes = () => useGet<Schemas['AppointmentTypeOut'][]>('/portal/appointment-types');
export const useRemarks = () => useGet<Schemas['ClientComplaint'][]>('/portal/complaints');
export const useRemark = (reference: string) => useGet<Schemas['ClientComplaintDetail']>(`/portal/complaints/${reference}`);
export const useDocuments = () => useGet<Schemas['ClientDocumentWithOwner'][]>('/portal/documents');
export const useThreads = () => useGet<Schemas['Thread'][]>('/portal/messages');
export const useNotices = () => useGet<Schemas['Page_NotificationOut_']>('/notifications?page_size=30');
export const useUnread = () => useGet<Schemas['Unread']>('/notifications/unread');
export const useMe = () => useQuery({ queryKey: ['me'], queryFn: () => api<Schemas['Me']>('GET', '/auth/me') });

export const isLive = (r: Schemas['ClientReservation']) => (r.status === 'PENDING' || r.status === 'CONFIRMED') && new Date(r.end) > new Date();
