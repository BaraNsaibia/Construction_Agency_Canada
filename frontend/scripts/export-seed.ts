// Copies the website's sample content into the file that fills a new database, so both say the same thing.
// Run: npm run assets:seed
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { seedContent } from './seed-content.ts';

const target = fileURLToPath(new URL('../../backend/app/seed_data/website.json', import.meta.url));
writeFileSync(target, `${JSON.stringify(seedContent(), null, 1)}\n`);
console.log(`Wrote ${target}`);
