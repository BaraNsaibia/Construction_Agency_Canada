import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { FIELD } from '../../src/building/colour.ts';
import { MODELS } from '../../src/building/models/index.ts';
import { en as accountEn } from '../../src/content/account/en.ts';
import { fr as accountFr } from '../../src/content/account/fr.ts';
import { en as officeEn } from '../../src/content/office/en.ts';
import { fr as officeFr } from '../../src/content/office/fr.ts';
import { en } from '../../src/content/en.ts';
import { fr } from '../../src/content/fr.ts';
import { SAMPLES } from '../../src/content/site.ts';
import { SERVICE_IDS } from '../../src/content/types.ts';
import { seedContent } from '../../scripts/seed-content.ts';
import { href, translatePath } from '../../src/i18n/paths.ts';

/** Every text with the path that leads to it. */
function texts(value: unknown, path = ''): [string, string][] {
  if (typeof value === 'string') return [[path, value]];
  if (value && typeof value === 'object') return Object.entries(value).flatMap(([k, v]) => texts(v, `${path}.${k}`));
  return [];
}

describe('both languages', () => {
  it('have the same entries, including list lengths, and none is empty', () => {
    for (const [english, french] of [[en, fr], [accountEn, accountFr], [officeEn, officeFr]]) {
      expect(texts(french).map(([k]) => k)).toEqual(texts(english).map(([k]) => k));
      for (const [path, text] of [...texts(english), ...texts(french)]) expect(text.trim(), path).not.toBe('');
    }
  });
  it('cover every project, material and component category', () => {
    for (const t of [en, fr]) {
      expect(Object.keys(t.projects.items).sort()).toEqual(SAMPLES.map((p) => p.slug).sort());
      for (const p of SAMPLES) expect(en.projects.items[p.slug].title).toBe(p.title);
      for (const create of Object.values(MODELS)) {
        const m = create();
        for (const c of m.components) expect(t.explorer.categories[c.category].name).toBeTruthy();
        for (const p of m.parts) expect(t.explorer.materials[p.material]).toBeTruthy();
      }
    }
  });
  it('counts projects correctly', () => {
    expect([en.projects.count(1), en.projects.count(2), fr.projects.count(0), fr.projects.count(2)]).toEqual(['1 project', '2 projects', '0 projet', '2 projets']);
  });
});

describe('language switch', () => {
  it.each([['/', '/fr'], ['/projects/orchard', '/fr/projets/orchard'], ['/explore/summit', '/fr/explorer/summit'], ['/privacy', '/fr/confidentialite'], ['/login', '/fr/connexion'], ['/workspace', '/fr/bureau'], ['/workspace/messages/Q-12', '/fr/bureau/messages/Q-12'], ['/workspace/account', '/fr/bureau/compte']])('%s and %s are the same page', (a, b) => {
    expect(translatePath(a, 'fr')).toBe(b);
    expect(translatePath(b, 'en')).toBe(a);
  });
  it('falls back to the home page', () => { expect(translatePath('/nowhere/at/all', 'fr')).toBe('/fr'); });
});

describe('what the server shares with the website', () => {
  it('emails link to pages that exist', () => {
    const python = readFileSync('../backend/app/modules/auth/emails.py', 'utf8'), inbox = readFileSync('../backend/app/modules/inbox/emails.py', 'utf8');
    for (const lang of ['en', 'fr'] as const) {
      for (const [kind, page] of [['RESET_PASSWORD', 'reset'], ['INVITATION', 'reset'], ['PASSWORD_CHANGED', 'forgot']] as const) expect(python).toContain(`"${kind}": "${href(lang, page)}"`);
      expect(inbox).toContain(`"${lang}": "${href(lang, 'message')}"`);
    }
  });
  it('the database starts with the content of the website (npm run assets:seed)', () => {
    expect(JSON.parse(readFileSync('../backend/app/seed_data/website.json', 'utf8'))).toEqual(JSON.parse(JSON.stringify(seedContent())));
  });
});

describe('design tokens', () => {
  it('match between CSS and the 3D stage', () => {
    const css = readFileSync('src/styles/index.css', 'utf8');
    for (const [name, value] of Object.entries(FIELD)) expect(css).toContain(`--color-${name}: ${value};`);
  });
  it('every service has its own image', () => { for (const id of SERVICE_IDS) expect(readFileSync(`public/renders/service-${id}.webp`).length).toBeGreaterThan(5000); });
});
