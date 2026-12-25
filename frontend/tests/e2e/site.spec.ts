import { expect, goTo, stageReady, test } from './helpers.ts';

test('navigation reaches every section and marks the current one', async ({ page }) => {
  await page.goto('/');
  await stageReady(page);
  await page.evaluate(() => { document.documentElement.style.scrollBehavior = 'auto'; });
  const nav = page.getByRole('navigation', { name: 'Main' });
  for (const name of ['About', 'How we build', 'Services', 'Projects', '3D house', 'Contact', 'Home']) {
    await nav.getByRole('link', { name, exact: true }).click();
    await expect(nav.locator('[aria-current]')).toHaveText(name);
  }
});

test('a service can be read and then requested', async ({ page }) => {
  await page.goto('/');
  await stageReady(page);
  await goTo(page, '#services', 0.3);
  await page.getByRole('button', { name: 'House renovation' }).click();
  const sheet = page.getByRole('dialog', { name: 'House renovation' });
  await expect(sheet.getByText('Structural repairs')).toBeVisible();
  await sheet.getByRole('button', { name: 'Request this service' }).click();
  await expect(sheet).toBeHidden();
  await expect(page.locator('#request')).toBeInViewport();
  await expect(page.locator('#request-title')).toBeFocused();
  await expect(page.getByLabel('Service')).toHaveValue('renovation');
});

test('projects can be filtered and opened, and Back returns to the same place', async ({ page }) => {
  await page.goto('/');
  await stageReady(page);
  await goTo(page, '#projects');
  // At least the six samples: another test may be showing a project of its own.
  await expect(page.locator('.project-card').nth(5)).toBeAttached();
  await page.getByRole('button', { name: 'Townhouses', exact: true }).click();
  await expect(page.locator('.project-card')).toHaveCount(1);
  await page.getByRole('button', { name: 'All', exact: true }).click();
  await page.getByRole('link', { name: /Maple Row/ }).scrollIntoViewIfNeeded();
  const before = await page.evaluate(() => scrollY);
  await page.getByRole('link', { name: /Maple Row/ }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Maple Row' })).toBeVisible();
  await expect(page).toHaveTitle('Maple Row | Corbel');
  await page.goBack();
  await expect.poll(async () => Math.abs((await page.evaluate(() => scrollY)) - before)).toBeLessThan(5);
});

test('switching language keeps the page', async ({ page }) => {
  await page.goto('/projects/fieldstone');
  await page.getByRole('link', { name: 'Français' }).click();
  await expect(page).toHaveURL('/fr/projets/fieldstone');
  await expect(page.getByRole('heading', { level: 1, name: 'Maison des Champs' })).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('lang', 'fr-CA');
});

test('the drawing slider works from the keyboard', async ({ page }) => {
  await page.goto('/projects/orchard');
  const slider = page.getByRole('slider', { name: 'Line drawing' });
  await slider.focus();
  await slider.press('End');
  await expect(slider).toHaveValue('100');
  await expect(page.locator('main .drawing')).toHaveCSS('clip-path', /inset\(0(px|%)?( 0(px|%)?)*\)/);
});

test('unknown addresses are explained in both languages', async ({ page }) => {
  await page.goto('/projects/none');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('This page is not on the drawings.');
  await page.goto('/fr/rien');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Cette page n’est pas sur les plans.');
});

test('the phone menu keeps focus inside and returns it', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  const button = page.getByRole('button', { name: 'Menu' });
  await button.focus();
  await page.keyboard.press('Enter');
  const menu = page.getByRole('dialog', { name: 'Menu' });
  await expect(menu).toBeVisible();
  for (let i = 0; i < 15; i++) await page.keyboard.press('Tab');
  expect(await menu.evaluate((el) => el.contains(document.activeElement))).toBe(true);
  await page.keyboard.press('Escape');
  await expect(menu).toBeHidden();
  await expect(button).toBeFocused();
});

test('when the projects arrive late, the section a visitor chose stays in place', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 800 });
  const top = () => page.locator('#building').evaluate((el) => Math.round(el.getBoundingClientRect().top) + 0);
  for (const settled of [true, false]) {
    let release = () => {};
    const gate = new Promise<void>((done) => { release = done; });
    await page.route('**/api/v1/public/site', async (route) => { await gate; await route.continue(); });
    await page.goto('/');
    await page.evaluate(() => sessionStorage.clear());
    await page.reload();
    await stageReady(page);
    if (settled) await goTo(page, '#building', 0.3);
    else await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: '3D house' }).click();
    const before = await top(), height = await page.evaluate(() => document.documentElement.scrollHeight);
    release();
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollHeight)).toBeGreaterThan(height + 500);
    await expect.poll(top).toBe(settled ? before : 0);
    await page.unroute('**/api/v1/public/site');
  }
});

test('floors open in the scroll story, and close again', async ({ page }) => {
  await page.goto('/');
  await stageReady(page);
  await goTo(page, '#building', 0.3);
  const shot = () => page.locator('.stage').screenshot();
  const whole = await shot();
  const level = page.getByRole('button', { name: 'Upper floor', exact: true });
  await level.click();
  await expect(level).toHaveAttribute('aria-pressed', 'true');
  await page.waitForTimeout(1500);
  const cut = await shot();
  expect(cut.equals(whole)).toBe(false);
  await page.getByRole('button', { name: 'Whole house' }).click();
  await page.waitForTimeout(1500);
  expect((await shot()).equals(whole)).toBe(true);
});

test('reduced motion snaps to a settled chapter', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  await stageReady(page);
  await goTo(page, '#home', 1.5);
  const field = await page.locator('.stage').evaluate((el) => [getComputedStyle(el).getPropertyValue('--above'), getComputedStyle(el).getPropertyValue('--below')]);
  expect(new Set(field).size).toBe(1);
});

test('without WebGL the page and the explorer still work', async ({ page }) => {
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, kind: string, ...rest: unknown[]) { return kind.startsWith('webgl') ? null : (original as (...a: unknown[]) => unknown).call(this, kind, ...rest); } as typeof original;
  });
  // three.js logs its own error when the context is missing; that is the situation under test.
  await page.addInitScript(() => { const log = console.error; console.error = (...a: unknown[]) => { if (!String(a[0]).includes('WebGL')) log(...a); }; });
  await page.goto('/');
  await expect(page.locator('.stage .still')).toBeVisible();
  await page.goto('/explore/lakeside');
  await expect(page.getByText('This browser cannot show 3D')).toBeVisible();
  await page.getByRole('button', { name: /C-STEEL/ }).click();
  await expect(page.getByRole('heading', { level: 2, name: 'Post' })).toBeVisible();
});

test('on a phone the closing text can be read and used until it has left the screen', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/fr');
  await stageReady(page);
  const copy = page.locator('#contact .copy'), button = copy.getByRole('link', { name: 'Demander une soumission' });
  for (const screens of [0, 0.1, 0.2]) {
    await goTo(page, '#contact', screens);
    await expect(copy).toHaveCSS('opacity', '1');
    await expect(button).toBeInViewport({ ratio: 1 });
  }
  await button.click();
  await expect(page.getByRole('heading', { name: 'Demander une soumission' })).toBeInViewport();
});
