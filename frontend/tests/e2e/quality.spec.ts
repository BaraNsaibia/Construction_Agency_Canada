import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { expect, goTo, stageReady, test } from './helpers.ts';

async function audit(page: Page, where: string) {
  const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
  expect(violations.map((v) => `${where}: ${v.id} ${v.nodes.map((n) => n.target.join(' ')).join(' | ')}`)).toEqual([]);
}

for (const home of ['/', '/fr']) {
  test(`accessibility of every chapter at ${home}`, async ({ page }) => {
    await page.goto(home);
    await stageReady(page);
    for (const id of ['#home', '#about', '#structure', '#services', '#projects', '#building', '#contact', '#request']) {
      await goTo(page, id, id === '#projects' || id === '#request' ? 0 : 0.05);
      await audit(page, id);
    }
  });
}
for (const path of ['/projects/orchard', '/fr/projets/lakeside', '/explore/maple-row', '/privacy', '/fr/mentions-legales', '/login']) {
  test(`accessibility of ${path}`, async ({ page }) => {
    await page.goto(path);
    await page.waitForTimeout(1200);
    await audit(page, path);
  });
}

for (const [width, height] of [[1024, 768], [1280, 800], [1366, 768], [1440, 860], [2560, 1300]]) {
  for (const home of ['/', '/fr']) {
    test(`building labels stay clear of the text at ${width} by ${height} on ${home}`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await page.goto(home);
      await stageReady(page);
      for (const [id, copy] of [['#about', '#about .copy > *'], ['#services', '#services .copy > *']]) {
        await goTo(page, id, 0.2);
        const clashes = await page.evaluate((selector) => {
          const labels = [...document.querySelectorAll('.labels > div')].map((el) => el.getBoundingClientRect()).filter((r) => r.width > 0);
          const text = [...document.querySelectorAll(selector)].map((el) => { const range = document.createRange(); range.selectNodeContents(el); return range.getBoundingClientRect(); });
          return labels.filter((l) => l.right > innerWidth || text.some((t) => l.left < t.right && l.right > t.left && l.top < t.bottom && l.bottom + 1 > t.top)).length;
        }, copy);
        expect(clashes, id).toBe(0);
      }
      const lines = await page.evaluate(() => { const el = document.querySelector('#building .title-2')!; return Math.round(el.getBoundingClientRect().height / parseFloat(getComputedStyle(el).lineHeight)); });
      expect(lines).toBeLessThanOrEqual(2);
    });
  }
}

for (const [width, height] of [[360, 740], [390, 844], [768, 1024], [1024, 768], [1330, 700], [1440, 860], [1920, 1080], [2560, 1300]]) {
  test(`nothing is cut off at ${width} by ${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    for (const path of ['/', '/fr', '/projects/fieldstone', '/fr/explorer/summit']) {
      await page.goto(path);
      await page.waitForTimeout(500);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), path).toBeLessThanOrEqual(0);
      // Each chapter's text must fit between the header and the bottom of the screen.
      const tooTall = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('.copy')].filter((el) => {
        const head = document.querySelector('header')!.offsetHeight, own = el.getBoundingClientRect();
        const top = el.firstElementChild!.getBoundingClientRect().top - own.top, bottom = el.lastElementChild!.getBoundingClientRect().bottom - own.top;
        return top < head - 4 || bottom > innerHeight + 1;
      }).map((el) => el.parentElement!.id));
      expect(tooTall, path).toEqual([]);
      const squeezed = await page.evaluate(() => [...document.querySelectorAll('.copy > p')].filter((p) => p.getBoundingClientRect().width < 280).map((p) => p.textContent));
      expect(squeezed, path).toEqual([]);
    }
  });
}

test('company data kept by an older version of the site is not used', async ({ page }) => {
  await page.goto('/');
  await stageReady(page);
  await page.evaluate(() => sessionStorage.setItem('corbel-site', JSON.stringify({ company: { name: 'Old name' }, services: [], projects: [], hours: [] })));
  await page.reload();
  await stageReady(page);
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(page.getByText('Old name')).toHaveCount(0);
});

test.describe('when the code of a page cannot be loaded', () => {
  test.use({ expected: /./ });
  test('a clear page appears, and loading it again brings the page back', async ({ page }) => {
    await page.goto('/fr');
    await page.route(/\/assets\/pages-.*\.js/, (route) => route.abort());
    await page.getByRole('link', { name: 'Espace client' }).first().click();
    await expect(page.getByRole('heading', { name: 'Cette page n’a pas pu s’afficher.' })).toBeVisible();
    await expect(page.getByText('Unexpected Application Error')).toHaveCount(0);
    await page.unrouteAll();
    await page.getByRole('button', { name: 'Recharger la page' }).click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(/connexion|connecter/i);
  });
});
