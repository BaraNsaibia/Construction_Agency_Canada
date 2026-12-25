import type { MaterialName } from '../building/types.ts';
import type { Category } from '../building/types.ts';

export const SERVICE_IDS = ['houses', 'extensions', 'renovation', 'architecture', 'kitchens', 'finishing', 'maintenance', 'consulting'] as const;
export type ServiceId = (typeof SERVICE_IDS)[number];

export const PROJECT_CATEGORIES = ['house', 'townhouse', 'cottage', 'renovation'] as const;
export type ProjectCategory = (typeof PROJECT_CATEGORIES)[number];

export interface ServiceText { name: string; summary: string; description: string; includes: string[] }
export interface ProjectText { title: string; summary: string; description: string[]; scope: string[]; alt: string }

/** Every sentence shown on the public site. Both languages must provide all of it. */
export interface Dictionary {
  meta: { title: string; description: string };
  skip: string;
  nav: { home: string; about: string; structure: string; services: string; projects: string; building: string; contact: string; login: string; account: string; quote: string; menu: string; close: string; main: string; switchTo: string; switchLabel: string };
  sample: { figures: string; projects: string; contact: string; site: string; model: string; noEmail: string };
  home: { title: string; text: string; request: string; projects: string; scene: string };
  about: { title: string; text: string };
  company: {
    title: string; intro: string[];
    mission: { title: string; text: string }; vision: { title: string; text: string };
    valuesTitle: string; values: { name: string; text: string }[];
    teamTitle: string; teamText: string; team: { role: string; text: string }[];
    statsTitle: string;
  };
  structure: { title: string; text: string };
  services: { title: string; hint: string; includes: string; request: string; items: Record<ServiceId, ServiceText> };
  projects: {
    title: string; text: string; loading: string; failed: string; retry: string; none: string; filter: string; all: string; view: string; count: (n: number) => string;
    categories: Record<ProjectCategory, string>; status: { IN_PROGRESS: string; COMPLETED: string };
    facts: { category: string; location: string; start: string; completed: string; planned: string; status: string; scope: string };
    rating: { title: string; outOf: (n: number) => string; sample: string; written: Record<'en' | 'fr', string> };
    explore: string; back: string; next: string; images: { detail: string; drawing: string; night: string };
    items: Record<string, ProjectText>;
  };
  building: { title: string; text: string; choose: string; whole: string; /** From the ground up. The last one is the roof. */ levels: string[]; uses: string[]; foundations: string; open: string };
  contact: {
    title: string; text: string; email: string; phone: string; address: string; hours: string; daySpan: (first: string, last: string) => string;
    map: { show: string; note: string; title: string; open: string };
    form: { title: string; kind: string; quote: string; question: string; name: string; email: string; phone: string; optional: string; service: string; choose: string; location: string; message: string; send: string; sendQuestion: string; yourQuestion: string; account: string; accountLink: string;
      receivedTitle: string; received: (reference: string) => string; questionTitle: string; questionText: string; again: string };
  };
  footer: { about: string; services: string; site: string; contact: string; legal: string; privacy: string; terms: string };
  explorer: {
    title: string; back: string; loading: string; failed: string; retry: string; noWebgl: string; help: string; helpTouch: string; details: string;
    views: string; view: { axonometric: string; front: string; side: string; back: string; top: string };
    show: string; upTo: (level: string) => string; everything: string; separate: string;
    parts: string; search: string; none: string; selected: string; nothing: string; clear: string; below: string;
    size: string; level: string; material: string; dimensions: string;
    categories: Record<Category, { name: string; text: string }>;
    materials: Record<MaterialName, string>;
  };
  notFound: { title: string; text: string; back: string };
  problem: { title: string; text: string; again: string };
  privacy: LegalText;
  legal: LegalText;
}
export interface LegalText { title: string; draft: string; sections: { title: string; text: string }[] }
