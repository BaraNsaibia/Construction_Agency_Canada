import type { OfficeText } from './types.ts';

export const en: OfficeText = {
  signOut: 'Sign out', demonstration: 'Demonstration account.',
  title: 'Messages', count: (total, waiting) => `${total === 1 ? '1 message' : `${total} messages`}, ${waiting} to answer`, found: (n) => (n === 1 ? '1 match' : `${n} matches`),
  search: 'Search', kind: 'Kind', kinds: { all: 'All kinds', REQUEST: 'Quote requests', QUESTION: 'Questions' },
  show: 'Show', shows: { all: 'All', waiting: 'To answer', answered: 'Answered' },
  one: { REQUEST: 'Quote request', QUESTION: 'Question' },
  waiting: 'To answer', sample: 'Sample', none: 'Nothing yet. What people send through the form on the website appears here.', noMatch: 'No message matches.', reset: 'Show all messages',
  pages: 'Pages', page: (n, of) => `Page ${n} of ${of}`, newer: 'Newer', older: 'Older',
  back: 'All messages', message: 'Message', received: (when) => `Received ${when}`, reference: 'Reference', email: 'Email', phone: 'Phone', noPhone: 'Not given', place: 'Project location', service: 'Service',
  write: 'Answer by email', call: 'Call', subject: { REQUEST: (reference) => `Your quote request ${reference}`, QUESTION: 'Your question' }, greeting: (name) => `Hello ${name},`,
  answered: 'Mark as answered', answeredBy: (who, when) => (who ? `Marked as answered by ${who}, ${when}.` : `Marked as answered, ${when}.`), reopen: 'Put back with the ones to answer',
};
