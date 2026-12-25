import type { Page } from '@playwright/test';
import { expect, goTo, stageReady, test } from './helpers.ts';
import { CLIENT, office, samples, saved, signIn } from './people.ts';

test.use({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });

/** What a thumb would miss, and the fields that make an iPhone zoom into the page. */
const problems = (page: Page) => page.evaluate(() => {
  const seen = (e: Element) => { const r = e.getBoundingClientRect(), s = getComputedStyle(e); return r.width > 1 && r.height > 1 && s.visibility !== 'hidden' && s.opacity !== '0' && !e.closest('[inert], .sr-only'); };
  const name = (e: Element) => (e.getAttribute('aria-label') ?? (e as HTMLElement).innerText ?? e.tagName).trim().slice(0, 30), found: string[] = [];
  for (const e of document.querySelectorAll<HTMLElement>('main :is(button, select, input, textarea, a.button), header :is(button, a)')) {
    if (!seen(e)) continue;
    const { height } = e.getBoundingClientRect(), tick = e instanceof HTMLInputElement && /checkbox|radio|range|file/.test(e.type);
    if (!tick && height < 34) found.push(`${name(e)} is ${Math.round(height)} high`);
    if (!tick && /INPUT|SELECT|TEXTAREA/.test(e.tagName) && parseFloat(getComputedStyle(e).fontSize) < 16) found.push(`${name(e)} has small type`);
  }
  if (document.documentElement.scrollWidth > innerWidth) found.push('the page goes on sideways');
  return found;
});

test('the workspace can be used with a thumb', async ({ page }) => {
  test.slow();
  await office(page);
  const { project, request } = samples(), quotation = saved('SELECT reference FROM quotations ORDER BY id LIMIT 1').reference as string;
  for (const path of ['', '/projects', `/projects/${project}`, '/tasks', '/appointments', `/requests/${request}`, `/quotations/${quotation}`, '/prices', `/command-centre/${project}`]) {
    await page.goto(`/workspace${path}`);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(page.locator('main [aria-busy=true]')).toHaveCount(0);
    expect(await problems(page), path).toEqual([]);
  }
});

test('the portal can be used with a thumb', async ({ page }) => {
  await signIn(page, 'client@corbel.example', CLIENT);
  await expect(page).toHaveURL(/portal/);
  for (const path of ['', `/projects/${samples().project}`, '/requests/new', '/appointments/new', '/messages']) {
    await page.goto(`/portal${path}`);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    expect(await problems(page), path).toEqual([]);
  }
});

test('filters wait behind a button that counts the ones in use', async ({ page }) => {
  await office(page);
  await page.goto('/workspace/tasks?view=table&late=true');
  const button = page.getByRole('button', { name: 'Filters', exact: false }).first(), status = page.getByLabel('Priority');
  await expect(button).toContainText('1');
  await expect(status).toBeHidden();
  await button.click();
  await expect(status).toBeVisible();
  await expect(page.getByRole('searchbox')).toBeVisible();
});

test('a week of appointments is a list of days', async ({ page }) => {
  await office(page);
  await page.goto('/workspace/appointments');
  const start = await page.evaluate(async () => (await (await fetch('/api/v1/reservations?sort=start&page_size=100')).json()).items.find((r: { status: string }) => r.status === 'CONFIRMED').start as string);
  await page.goto(`/workspace/appointments?week=${start.slice(0, 10)}`);
  const days = page.getByRole('region', { name: 'Week' });
  await days.getByRole('button').first().click();
  await expect(page.getByRole('dialog', { name: 'Appointment' })).toBeVisible();
});

test('touching a part of the house says what it is, and leads to the details', async ({ page }) => {
  await page.goto('/explore/hillcrest');
  await expect(page.getByText('pinch to zoom')).toBeVisible();
  const canvas = page.locator('.explorer-model canvas');
  await expect(canvas).toBeVisible();
  const picked = page.locator('.explorer-picked');
  await expect(async () => {
    const box = (await canvas.boundingBox())!;
    await page.touchscreen.tap(box.x + box.width * 0.62, box.y + box.height * 0.5);
    await expect(picked).toBeVisible({ timeout: 1500 });
  }).toPass();
  await picked.click();
  await expect(page.locator('.explorer-side section').first()).toBeInViewport({ ratio: 0.9 });
});

test('without film the chapters dissolve into each other, and come to rest', async ({ page }) => {
  await page.addInitScript(() => { Reflect.deleteProperty(window, 'VideoDecoder'); });
  await page.goto('/');
  await stageReady(page);
  const films: string[] = [];
  page.on('request', (r) => { if (r.url().includes('.bin')) films.push(r.url()); });
  await goTo(page, '#services', 0.1);
  await expect(page.locator('.stage')).not.toHaveAttribute('data-moving');
  expect(films).toEqual([]);
});

test('the film comes back after the phone took its memory for another app', async ({ page }) => {
  await page.addInitScript(() => {
    const Original = window.VideoDecoder, made: { decoder: VideoDecoder; init: VideoDecoderInit }[] = [];
    window.VideoDecoder = class extends Original { constructor(init: VideoDecoderInit) { super(init); made.push({ decoder: this, init }); } };
    Object.assign(window, { made });
  });
  await page.goto('/');
  await stageReady(page);
  await goTo(page, '#about', 0.1);
  const canvas = page.locator('.stage canvas'), look = () => page.locator('.stage').screenshot(), before = await look();
  await canvas.evaluate((el: HTMLCanvasElement) => {
    const graphics = el.getContext('webgl')!.getExtension('WEBGL_lose_context')!;
    graphics.loseContext();
    setTimeout(() => graphics.restoreContext(), 500);
  });
  await expect(canvas).toBeHidden();
  await expect(canvas).toBeVisible();
  await expect(page.locator('.stage')).not.toHaveAttribute('data-moving');
  await expect(async () => expect((await look()).equals(before)).toBe(true)).toPass();

  // The decoder is taken back as well. The next move starts another.
  const count = await page.evaluate(() => {
    const { made } = window as unknown as { made: { decoder: VideoDecoder; init: VideoDecoderInit }[] }, last = made.at(-1)!;
    if (last.decoder.state !== 'closed') last.decoder.close();
    last.init.error(new DOMException('Codec reclaimed due to inactivity.', 'QuotaExceededError'));
    return made.length;
  });
  await goTo(page, '#structure', 0.1);
  expect(await page.evaluate(() => (window as unknown as { made: unknown[] }).made.length)).toBeGreaterThan(count);
});

test('the 3D view is made anew after the phone took its memory for another app', async ({ page }) => {
  await page.goto('/explore/hillcrest');
  const canvas = page.locator('.explorer-model canvas'), view = page.locator('.explorer-model');
  await expect(canvas).toBeVisible();
  await page.waitForTimeout(2500);
  const before = await view.screenshot();
  await canvas.evaluate((el: HTMLCanvasElement) => {
    el.dataset.old = '';
    const graphics = el.getContext('webgl2')!.getExtension('WEBGL_lose_context')!;
    graphics.loseContext();
    setTimeout(() => graphics.restoreContext(), 300);
  });
  await expect(page.locator('.explorer-model canvas:not([data-old])')).toBeVisible();
  await expect(async () => expect((await view.screenshot()).equals(before)).toBe(true)).toPass({ timeout: 15_000 });
});

test('a decoder that falls silent is replaced', async ({ page }) => {
  await page.addInitScript(() => {
    const Original = window.VideoDecoder, pictures: number[] = [];
    window.VideoDecoder = class extends Original {
      constructor(init: VideoDecoderInit) {
        const mine = pictures.push(0) - 1;
        // The first one takes everything and answers nothing.
        super({ ...init, output: (f) => { if (mine === 0) { f.close(); return; } pictures[mine]++; init.output(f); } });
      }
    };
    Object.assign(window, { pictures });
  });
  await page.goto('/');
  await stageReady(page);
  const pictures = () => page.evaluate(() => (window as unknown as { pictures: number[] }).pictures);
  await expect(async () => {
    await page.evaluate(() => scrollBy(0, 90));
    expect((await pictures())[1] ?? 0).toBeGreaterThan(5);
  }).toPass();
  expect(await pictures()).toHaveLength(2);
});

test.describe('on a bad connection', () => {
  test.use({ expected: /Failed to load resource/ });
  test('the film is asked for again when its list or a part does not arrive', async ({ page }) => {
    let lists = 0, parts = 0;
    await page.route('**/film/film.json*', (route) => (++lists === 1 ? route.abort() : route.continue()));
    // The first download never ends, as when a phone leaves one network for another.
    await page.route('**/film/tall-0.bin*', (route) => { if (++parts > 1) return route.continue(); });
    await page.goto('/');
    await stageReady(page);
    await expect(async () => expect([lists, parts]).toEqual([2, 2])).toPass({ timeout: 25_000 });
    await expect(page.locator('.stage')).not.toHaveAttribute('data-moving');
  });
});

test('scrolling loads the film step by step', async ({ page }) => {
  const films: string[] = [];
  page.on('request', (r) => { const part = /film\/(\w+-\d)\.bin/.exec(r.url()); if (part) films.push(part[1]); });
  await page.goto('/');
  await stageReady(page);
  await expect(() => expect(films).toEqual(['tall-0', 'tall-1'])).toPass();
  await page.waitForTimeout(1500);
  expect(films).toEqual(['tall-0', 'tall-1']);
  await goTo(page, '#about', 0.1);
  await expect(() => expect(films).toContain('tall-2')).toPass();
});

for (const [width, height] of [[844, 390], [667, 375], [932, 430]]) {
  test(`held sideways at ${width} by ${height}, the text stands beside the house`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    for (const path of ['/', '/fr']) {
      await page.goto(path);
      await stageReady(page);
      const badly = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('.copy')].filter((copy) => {
        const own = copy.getBoundingClientRect(), head = document.querySelector('header')!.offsetHeight;
        return [...copy.children].some((e) => { const r = e.getBoundingClientRect(); return r.right > innerWidth * 0.56 || r.top - own.top < head - 8 || r.bottom - own.top > innerHeight; });
      }).map((copy) => copy.parentElement!.id));
      expect(badly, path).toEqual([]);
    }
  });
}
