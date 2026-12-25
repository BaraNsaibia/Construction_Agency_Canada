import { en } from '../src/content/en.ts';
import { fr } from '../src/content/fr.ts';
import { COMPANY, SAMPLES } from '../src/content/site.ts';
import { SERVICE_IDS } from '../src/content/types.ts';

/** The ratings are samples too. The website shows the short name, and says that it is a sample. */
const WORK = {
  hillcrest: { category: 'house', status: 'IN_PROGRESS', start: '2026-03-02', end: '2027-04-23' },
  'maple-row': { category: 'townhouse', status: 'COMPLETED', start: '2023-04-03', end: '2024-08-23', rating: { client: 'Priya Nair', email: 'priya@corbel.example', shown: 'Priya N.', stars: 4, language: 'en', comment: 'The houses were ready a month later than planned, but we were told early and we knew why. The work itself is excellent.' } },
  fieldstone: { category: 'renovation', status: 'COMPLETED', start: '2023-09-11', end: '2025-02-28', rating: { client: 'Marc-André Gagnon', email: 'marc-andre@corbel.example', shown: 'Marc-André G.', stars: 5, language: 'fr', comment: 'Ils ont réparé les murs de pierre sans rien leur enlever de leur caractère. L’agrandissement est lumineux, et la maison est enfin chaude en hiver.' } },
  lakeside: { category: 'cottage', status: 'COMPLETED', start: '2024-04-08', end: '2025-06-13', rating: { client: 'Julien Caron', email: 'julien@corbel.example', shown: 'Julien C.', stars: 5, language: 'fr', comment: 'Le chantier est resté propre et nous savions chaque semaine où en étaient les travaux. Le salon ouvert sur le lac est encore plus beau que sur les plans.' } },
  orchard: { category: 'house', status: 'COMPLETED', start: '2024-09-09', end: '2025-08-29', rating: { client: 'Helen Whitmore', email: 'helen@corbel.example', shown: 'Helen W.', stars: 5, language: 'en', comment: 'We wanted everything on one floor for later in life. They listened, and the kitchen looks straight out at the apple trees.' } },
  summit: { category: 'cottage', status: 'IN_PROGRESS', start: '2026-04-13', end: '2027-05-28' },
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
  };
}
