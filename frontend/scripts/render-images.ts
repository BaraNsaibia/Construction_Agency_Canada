// Takes the website's pictures of the houses, each averaged from many exposures.
// Usage: node scripts/render-images.ts [name filter]
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { Shot } from '../tools/studio.ts';
import { openStudio } from './studio.ts';

type Named = Shot & { file: string };
const TAKES = 96, SIZE = { width: 1600, height: 1120 };

/** The four pictures of a project. The drawing lies exactly over the main picture. */
const project = (model: Shot['model'], front: Partial<Shot>, detail: Partial<Shot>, night: Partial<Shot> = front): Named[] => [
  { file: `${model}-main`, model, ...front },
  { file: `${model}-drawing`, model, look: 'drawing', ...front },
  { file: `${model}-detail`, model, ...detail },
  { file: `${model}-night`, model, look: 'night', ...night },
];

const SHOTS: Named[] = [
  ...project('hillcrest', { view: { distance: 47, height: 4.6 } }, { view: { azimuth: 0.18, elevation: 0.0, distance: 19, height: 2.4 }, x: 0.22 }, { view: { azimuth: 0.3, distance: 42, height: 4.4 } }),
  ...project('maple-row', { view: { distance: 45, height: 4.4 }, y: 0.02 }, { view: { azimuth: -0.3, elevation: 0.02, distance: 21, height: 3.7 } }, { view: { azimuth: -0.35, distance: 34, height: 4.4 } }),
  ...project('fieldstone', { view: { distance: 44, height: 4.4 } }, { view: { azimuth: 0.5, elevation: 0.0, distance: 21, height: 3.2 }, x: 0.2 }, { view: { azimuth: 0.3, distance: 38, height: 4.2 } }),
  ...project('lakeside', { view: { azimuth: 0.42, distance: 42, height: 3.4 } }, { view: { azimuth: 0.7, elevation: 0.02, distance: 19, height: 3 }, x: 0.1 }, { view: { azimuth: 0.2, distance: 36, height: 3.2 } }),
  ...project('orchard', { view: { distance: 42, height: 3.2 }, y: 0.02 }, { view: { azimuth: 0.35, elevation: 0.0, distance: 17, height: 2.3 }, x: -0.1 }, { view: { azimuth: -0.2, distance: 36, height: 3 } }),
  ...project('summit', { view: { distance: 40, height: 4.8 } }, { view: { azimuth: 0.62, elevation: -0.04, distance: 19, height: 4.2 }, x: 0.06 }, { view: { azimuth: 0.2, distance: 34, height: 4.8 } }),
  { file: 'service-houses', model: 'hillcrest', view: { azimuth: -0.5, elevation: 0.14, distance: 50, height: 4.4 } },
  { file: 'service-extensions', model: 'fieldstone', view: { azimuth: 0.1, elevation: 0.02, distance: 25, height: 3.4 }, x: -0.22 },
  { file: 'service-renovation', model: 'fieldstone', view: { azimuth: -0.35, elevation: 0.02, distance: 26, height: 4.6 }, x: 0.1 },
  { file: 'service-architecture', model: 'orchard', look: 'drawing', view: { azimuth: 0.5, elevation: 0.2, distance: 42, height: 3 } },
  { file: 'service-kitchens', model: 'lakeside', view: { azimuth: 0.55, elevation: 0.62, distance: 21, height: 1.6, cut: 2.9 }, x: -0.12 },
  { file: 'service-finishing', model: 'hillcrest', view: { azimuth: 0.35, elevation: 0.8, distance: 34, height: 2, cut: 5.6 }, x: -0.12 },
  { file: 'service-maintenance', model: 'maple-row', view: { azimuth: -0.35, elevation: 0.24, distance: 26, height: 9 } },
  { file: 'service-consulting', model: 'hillcrest', look: 'frame', view: { azimuth: 0.6, elevation: 0.14, distance: 46, height: 5.4, works: 0, shadow: 0.34 } },
];

/** Pictures of the demonstration project under construction. They are sample files of the seed, not part of the website. */
const PROGRESS: Named[] = [
  { file: 'progress-ground', model: 'hillcrest', look: 'site', view: { azimuth: 0.4, elevation: 0.24, distance: 44, height: 2, cut: 3.1, swing: -0.6 } },
  { file: 'progress-frame', model: 'hillcrest', look: 'site', view: { azimuth: 0.6, elevation: 0.08, distance: 52, height: 6, swing: -1.1 } },
  { file: 'progress-inside', model: 'hillcrest', look: 'site', view: { azimuth: 0.2, elevation: 0.02, distance: 24, height: 3.6, works: 0 }, x: -0.16 },
  { file: 'progress-walls', model: 'hillcrest', look: 'site', clad: '^(PLINTH|CHIMNEY|CANOPY|R-.*|[WG]-(HOUSE|GARAGE)-0-.*|W-HALL-0-.*|W-HOUSE-1-(LEFT|BACK)|W-STUDIO-.*)$', view: { azimuth: -0.5, elevation: 0.05, distance: 44, height: 5 } },
];

const website = fileURLToPath(new URL('../public/renders/', import.meta.url)), seed = fileURLToPath(new URL('../../backend/app/seed_data/files/', import.meta.url));
for (const folder of [website, seed]) mkdirSync(folder, { recursive: true });
const filter = process.argv[2] ?? '', studio = await openStudio();
try {
  for (const { file, ...shot } of [...SHOTS, ...PROGRESS].filter((s) => s.file.includes(filter))) {
    const folder = file.startsWith('progress') ? seed : website, data = await studio.shoot({ ...SIZE, takes: TAKES, webp: shot.look === 'drawing' ? 0.9 : 0.82, shot });
    writeFileSync(`${folder}${file}.webp`, data);
    console.log(file, `${Math.round(data.length / 1024)} KB`);
  }
} finally {
  await studio.close();
}
