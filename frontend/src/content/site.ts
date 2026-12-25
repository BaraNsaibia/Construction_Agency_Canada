import type { FieldName } from '../building/colour.ts';
import type { ModelId } from '../building/models/index.ts';

/**
 * What the pages need before the database answers. The name, the contact details, the services and the projects that
 * visitors see come from the database: see live-site.ts. The sample values below also fill an empty local database.
 */
export const COMPANY = {
  name: 'Corbel',
  email: 'hello@corbel.example',
  phone: '+1 514-555-0142',
  street: '120 Example Street',
  city: { en: 'Montréal, Quebec', fr: 'Montréal (Québec)' },
  currency: 'CAD',
  timeZone: 'America/Toronto',
} as const;

/** The demonstration houses: the ones with renders, drawings and a 3D model. French names are used while a project still has this title and place. */
export interface Sample { slug: ModelId; title: string; location: { en: string; fr: string }; field: FieldName }
export const SAMPLES: Sample[] = [
  { slug: 'hillcrest', title: 'Hillcrest House', location: { en: 'Hudson, Quebec', fr: 'Hudson (Québec)' }, field: 'mist' },
  { slug: 'lakeside', title: 'Lakeside House', location: { en: 'Magog, Quebec', fr: 'Magog (Québec)' }, field: 'stone' },
  { slug: 'fieldstone', title: 'Fieldstone House', location: { en: 'Saint-Antoine-sur-Richelieu, Quebec', fr: 'Saint-Antoine-sur-Richelieu (Québec)' }, field: 'stone' },
  { slug: 'maple-row', title: 'Maple Row', location: { en: 'Ottawa, Ontario', fr: 'Ottawa (Ontario)' }, field: 'mist' },
  { slug: 'orchard', title: 'Orchard Bungalow', location: { en: 'Rougemont, Quebec', fr: 'Rougemont (Québec)' }, field: 'mist' },
  { slug: 'summit', title: 'Summit Chalet', location: { en: 'Mont-Tremblant, Quebec', fr: 'Mont-Tremblant (Québec)' }, field: 'stone' },
];
