/** Every sentence of the administrator's inbox. Both languages must provide all of it. */
export interface OfficeText {
  signOut: string; demonstration: string;
  title: string; count: (total: number, waiting: number) => string; found: (n: number) => string;
  search: string; kind: string; kinds: { all: string; REQUEST: string; QUESTION: string };
  show: string; shows: { all: string; waiting: string; answered: string };
  one: { REQUEST: string; QUESTION: string };
  waiting: string; sample: string; none: string; noMatch: string; reset: string;
  pages: string; page: (n: number, of: number) => string; newer: string; older: string;
  back: string; message: string; received: (when: string) => string; reference: string; email: string; phone: string; noPhone: string; place: string; service: string;
  write: string; call: string; subject: { REQUEST: (reference: string) => string; QUESTION: string }; greeting: (name: string) => string;
  answered: string; answeredBy: (who: string | null, when: string) => string; reopen: string;
}
