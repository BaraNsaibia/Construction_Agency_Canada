import { MODELS } from '../src/building/models/index.ts';
import { hillcrestServices } from '../src/building/models/hillcrest-services.ts';
import { en } from '../src/content/en.ts';
import { fr } from '../src/content/fr.ts';
import { COMPANY, SAMPLES } from '../src/content/site.ts';
import { SERVICE_IDS } from '../src/content/types.ts';

const WORK = {
  hillcrest: { category: 'house', status: 'IN_PROGRESS', start: '2026-03-02', end: '2027-04-23', progress: 60 },
  'maple-row': { category: 'townhouse', status: 'COMPLETED', start: '2023-04-03', end: '2024-08-23', progress: 100 },
  fieldstone: { category: 'renovation', status: 'COMPLETED', start: '2023-09-11', end: '2025-02-28', progress: 100 },
  lakeside: { category: 'cottage', status: 'COMPLETED', start: '2024-04-08', end: '2025-06-13', progress: 100 },
  orchard: { category: 'house', status: 'COMPLETED', start: '2024-09-09', end: '2025-08-29', progress: 100 },
  summit: { category: 'cottage', status: 'IN_PROGRESS', start: '2026-04-13', end: '2027-05-28', progress: 55 },
};

/** Samples, which the website marks as samples. A real company enters its own, or none. */
const FIGURES = [
  { value_en: '18', label_en: 'years in business', value_fr: '18', label_fr: 'ans d’activité' },
  { value_en: '140', label_en: 'homes handed over', value_fr: '140', label_fr: 'maisons livrées' },
  { value_en: '65', label_en: 'people on staff', value_fr: '65', label_fr: 'personnes dans l’équipe' },
  { value_en: '9 in 10', label_en: 'finished by the planned date', value_fr: '9 sur 10', label_fr: 'terminés à la date prévue' },
];

export function seedContent() {
  return {
    company: { name: COMPANY.name, email: COMPANY.email, phone: COMPANY.phone, address: `${COMPANY.street}, ${COMPANY.city.en}`, latitude: 45.5017, longitude: -73.5673, currency: COMPANY.currency, time_zone: COMPANY.timeZone, figures: FIGURES },
    services: SERVICE_IDS.map((id) => ({ code: id, name_en: en.services.items[id].name, name_fr: fr.services.items[id].name, summary_en: en.services.items[id].summary, summary_fr: fr.services.items[id].summary })),
    projects: SAMPLES.map(({ slug, title, location }) => ({ slug, title, location: location.en, summary_en: en.projects.items[slug].summary, summary_fr: fr.projects.items[slug].summary, ...WORK[slug] })),
    hillcrest: [...MODELS.hillcrest().components, ...hillcrestServices().components].map(({ key, category, level }) => ({ key, category, level })),
  };
}
