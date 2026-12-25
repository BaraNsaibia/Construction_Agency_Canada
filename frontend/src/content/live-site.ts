import { useMemo, useSyncExternalStore } from 'react';
import { api, type Schemas } from '../api/client.ts';
import type { FieldName } from '../building/colour.ts';
import type { ModelId } from '../building/models/index.ts';
import { useLocale } from '../i18n/index.tsx';
import { COMPANY, SAMPLES } from './site.ts';
import type { ProjectCategory, ServiceId } from './types.ts';

type Site = Schemas['Site'];
interface Loaded { site: Site | null; failed: boolean }

// The company, its services and its published projects come from the database. What was read last is kept for this
// visit, so a page opened from another one is complete at once. After an update the fields can differ, so a copy only
// counts for the build that wrote it: the address of this file carries a fingerprint. During development it does not.
const KEPT = 'corbel-site', BUILD = import.meta.url;
const kept = () => {
  try { const copy = JSON.parse(sessionStorage.getItem(KEPT) ?? 'null') as { build?: string; site: Site } | null; return !import.meta.env.DEV && copy?.build === BUILD ? copy.site : null; } catch { return null; }
};
export function forgetSite() { try { sessionStorage.removeItem(KEPT); } catch { /* Nothing was kept. */ } }
let state: Loaded = { site: kept(), failed: false }, asked = false;
const readers = new Set<() => void>();
const change = (next: Loaded) => { state = next; readers.forEach((tell) => tell()); };

export function loadSite() {
  asked = true;
  void api<Site>('GET', '/public/site').then((site) => {
    try { sessionStorage.setItem(KEPT, JSON.stringify({ build: BUILD, site })); } catch { /* Reading works without storage. */ }
    change({ site, failed: false });
  }, () => change({ ...state, failed: state.site === null }));
}
const subscribe = (tell: () => void) => { readers.add(tell); if (!asked) loadSite(); return () => { readers.delete(tell); }; };

export interface ShownProject { slug: string; title: string; summary: string; category: ProjectCategory; location: string; status: 'IN_PROGRESS' | 'COMPLETED'; start: string | null; end: string | null; field: FieldName; picture: boolean; isSample: boolean; /** By the client, with their consent. */ rating: Schemas['PublicRating'] | null; /** The demonstration house with renders and a 3D model of its own. */ model: ModelId | null }

export function useSite() {
  const { site, failed } = useSyncExternalStore(subscribe, () => state), { lang, t } = useLocale();
  return useMemo(() => {
    const own = (en: string, fr: string) => (lang === 'fr' ? fr || en : en || fr);
    const projects = site?.projects.map((p, i): ShownProject => {
      const sample = p.is_demonstration ? SAMPLES.find((s) => s.slug === p.slug) : undefined;
      return {
        slug: p.slug, title: sample?.title === p.title ? t.projects.items[sample.slug].title : p.title, summary: own(p.summary_en, p.summary_fr), category: p.category, status: p.status, start: p.start_date, end: p.end_date, picture: p.has_image, isSample: p.is_demonstration, rating: p.rating,
        location: sample?.location.en === p.location ? sample.location[lang] : p.location, field: sample?.field ?? (i % 2 ? 'stone' : 'mist'), model: sample?.slug ?? null,
      };
    });
    // Without an answer from the server the list of services still helps a reader. The contact details could be wrong, so they are left out.
    const services = site ? site.services.map((s) => ({ code: s.code, name: own(s.name_en, s.name_fr), summary: own(s.summary_en, s.summary_fr) })) : failed ? Object.entries(t.services.items).map(([code, s]) => ({ code, name: s.name, summary: s.summary })) : [];
    // Days in a row with the same hours are said together: Monday to Friday, 09:00–12:00, 13:00–17:00.
    const names = new Intl.DateTimeFormat(`${lang}-CA`, { weekday: 'long', timeZone: 'UTC' }), day = (n: number) => { const name = names.format(new Date(Date.UTC(2026, 0, 4 + n))); return name[0].toUpperCase() + name.slice(1); };
    const spans: { from: number; to: number; hours: string }[] = [];
    for (let n = 1; n <= 7; n++) {
      const open = site?.hours.filter((h) => h.weekday === n).map((h) => `${h.starts.slice(0, 5)}–${h.ends.slice(0, 5)}`).join(', ') ?? '', last = spans.at(-1);
      if (open && last?.to === n - 1 && last.hours === open) last.to = n; else if (open) spans.push({ from: n, to: n, hours: open });
    }
    const hours = spans.map((s) => ({ days: s.from === s.to ? day(s.from) : t.contact.daySpan(day(s.from), day(s.to)), hours: s.hours }));
    const name = site?.company?.name ?? COMPANY.name;
    return { failed, loaded: site !== null, sendsEmail: site?.sends_email ?? true, hours, company: site?.company ?? null, name, /** The texts are written with the working name. */ named: (text: string) => text.replaceAll(COMPANY.name, name), services, projects: projects ?? null, serviceName: (code: string) => services.find((s) => s.code === code)?.name ?? t.services.items[code as ServiceId]?.name ?? code };
  }, [site, failed, lang, t]);
}
