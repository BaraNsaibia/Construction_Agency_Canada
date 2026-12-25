import type { Schemas } from '../../api/client.ts';

type RequestStatus = Schemas['ClientRequest']['status'];
type ReservationStatus = Schemas['ClientReservation']['status'];
type RemarkStatus = Schemas['ClientComplaint']['status'];
export type RemarkCategory = Schemas['ClientComplaint']['category'];
type TaskStatus = Schemas['ClientTask']['status'];
type ProjectStatus = Schemas['ClientProjectRow']['status'];
interface Empty { empty: string; action: string }

/** Every sentence of the client portal. Both languages must provide all of it. */
export interface PortalText {
  nav: { label: string; menu: string; signOut: string; home: string; projects: string; requests: string; appointments: string; remarks: string; documents: string; messages: string; assistant: string; account: string; project: string; tabs: string; unread: (n: number) => string };
  write: { title: string; about: string; whole: string; kind: Record<'project' | 'request' | 'complaint', (title: string) => string> };
  common: { demonstration: string; optional: string; back: string; next: string; change: string; notFoundTitle: string; notFound: string; all: string };
  home: {
    title: (name: string) => string; quiet: string; attention: string; question: (place: string) => string; answer: string; quotation: (place: string) => string; quotationOpen: string; unread: (title: string) => string; read: string;
    built: (title: string, percent: string) => string; milestone: string; latest: string; open: string; noProject: string; finished: (title: string) => string;
    appointments: string; noAppointments: string; requests: string; quick: string; write: string; report: string;
  };
  notices: {
    title: string; unread: (n: number) => string; empty: string; markAll: string; new: string;
    text: Record<'REQUEST_RECEIVED' | 'COMPLAINT_RECEIVED' | 'RESERVATION_RECEIVED' | 'RESERVATION_CONFIRMED' | 'RESERVATION_REJECTED' | 'RESERVATION_CANCELLED' | 'RESERVATION_MOVED' | 'QUOTATION_ISSUED' | 'PROJECT_STATUS' | 'PROJECT_UPDATE' | 'DOCUMENT_RELEASED' | 'RATING_PUBLISHED' | 'MESSAGE' | 'OTHER', string>;
    requestStatus: Record<RequestStatus, string>; remarkStatus: Record<RemarkStatus, string>;
  };
  project: {
    title: string; empty: string; status: Record<ProjectStatus, string>; progress: string; start: string; due: string; manager: string;
    jump: string; openModel: string; modelHint: string; modelList: string;
    levels: string; levelsText: string; level: (n: number) => string; ground: string; foundation: string; roof: string;
    updates: string; noUpdates: string; schedule: string; scheduleText: string; now: string; next: string; done: string; milestones: string; reached: string; planned: string; late: string; today: string;
    task: Record<TaskStatus, string>; photos: string; noPhotos: string; documents: string; noDocuments: string; openPhoto: (title: string) => string;
  };
  rating: {
    title: string; action: string; running: string; finished: string; stars: string; outOf: (n: number) => string; words: [string, string, string, string, string]; pick: string; comment: string; commentHint: string;
    publish: string; publishText: string; name: string; nameHint: string; send: string; save: string; thanks: string; given: (date: string) => string; private: string; waiting: (name: string) => string; published: (name: string) => string; again: string;
    change: string; withdraw: string; withdrawTitle: string; withdrawText: string; keep: string;
  };
  files: { download: string; add: string; hint: string; chosen: string; remove: (name: string) => string; waiting: string; done: string; retry: string; tooLarge: string; wrongType: string; category: Record<Schemas['ClientDocument']['category'], string> };
  talk: { title: string; empty: string; label: string; send: string; you: string; team: string; closed: string; hint: string };
  request: Empty & {
    title: string; new: string; status: Record<RequestStatus, string>; steps: [string, string, string, string]; step: (n: number, of: number) => string;
    service: string; choose: string; type: string; typeHint: string; description: string; descriptionHint: string; more: string; location: string; start: string; budget: string; budgetHint: string;
    appointment: string; appointmentHint: string; date: string; time: string; name: string; phone: string; files: string; send: string; draft: string; discard: string;
    receivedTitle: string; received: (reference: string) => string; view: string; book: string;
    history: string; details: string; withdraw: string; withdrawTitle: string; withdrawText: string; keep: string; question: string;
  };
  quotation: {
    title: string; status: Record<Schemas['ClientQuotation']['status'], string>; preliminary: string; preliminaryText: string; issued: (date: string) => string; valid: (date: string) => string; answered: (date: string) => string;
    item: string; quantity: string; unit: string; price: string; amount: string; subtotal: string; tax: (rate: string) => string; total: string; notes: string;
    accept: string; acceptTitle: string; acceptText: (total: string) => string; decline: string; declineTitle: string; declineText: string; keep: string; project: string; openProject: string;
  };
  appointment: Empty & {
    title: string; new: string; status: Record<ReservationStatus, string>; upcoming: string; past: string; cancelAsked: string;
    kind: string; minutes: (n: number) => string; about: string; noProject: string; when: string; zone: string; previous: string; following: string; loading: string; noneInMonth: string; pickDay: string;
    times: (day: string) => string; free: (n: number) => string; full: string; where: string; whereHint: string; note: string; submit: string; chosen: string; pickTime: string;
    receivedTitle: string; received: string; list: string; with: string; move: string; moveTitle: string; moveText: (when: string) => string; moveSubmit: string; cancel: string; cancelTitle: string; cancelPending: string; cancelConfirmed: string; reason: string; cancelSubmit: string; keep: string; moved: string; from: string;
  };
  remark: Empty & {
    title: string; intro: string; new: string; category: Record<RemarkCategory, string>; status: Record<RemarkStatus, string>; categoryLabel: string; project: string; noProject: string; subject: string; description: string; files: string; send: string;
    receivedTitle: string; received: (reference: string) => string; view: string; progress: string; notYet: string;
  };
  documents: { title: string; empty: string };
  messages: { title: string; empty: string; you: string; new: string };
}
