import type { Page } from '@playwright/test';
import { expect, stageReady, test } from './helpers.ts';

const SECTIONS = ['home', 'about', 'services', 'projects'];
/** Where the page is once everything has come to rest: a section, exactly, with its own text and nobody else's. */
async function arrivesAt(page: Page, section: string) {
  await expect(async () => {
    const [at, moving, texts] = await page.evaluate((ids) => [
      ids.filter((id) => Math.abs(document.getElementById(id)!.getBoundingClientRect().top) < 2).join(),
      document.querySelector('.stage')!.hasAttribute('data-moving'),
      [...document.querySelectorAll('.copy')].map((c) => Number(getComputedStyle(c).opacity)),
    ] as const, SECTIONS);
    expect([at, moving]).toEqual([section, false]);
    expect(texts).toEqual([0, 1, 2].map((i) => (i === Math.min(2, SECTIONS.indexOf(section)) ? 1 : 0)));
  }).toPass({ timeout: 6000, intervals: [50] });
}
async function open(page: Page) {
  await page.goto('/');
  await stageReady(page);
  await expect(page.locator('.project-card')).toHaveCount(6);
  await arrivesAt(page, 'home');
  // Longer than the pause between two turns of the wheel.
  await page.waitForTimeout(400);
}
/** All four sections, down and up again. */
const TOUR: [1 | -1, string][] = [[1, 'about'], [1, 'services'], [1, 'projects'], [-1, 'services'], [-1, 'about'], [-1, 'home'], [-1, 'home']];

test.describe('at a desk', () => {
  test.use({ viewport: { width: 1440, height: 860 } });

  test('one notch of the wheel leads to the next section, all the way', async ({ page }) => {
    await open(page);
    await page.mouse.move(700, 500);
    for (const [way, section] of TOUR) {
      await page.mouse.wheel(0, way * 100);
      await arrivesAt(page, section);
      await page.waitForTimeout(250);
    }
  });

  test('several notches in one go, or a swipe on a touchpad that rolls out, turn one page', async ({ page }) => {
    await open(page);
    await page.mouse.move(700, 500);
    for (let i = 0; i < 5; i++) { await page.mouse.wheel(0, 100); await page.waitForTimeout(40); }
    await arrivesAt(page, 'about');
    await page.waitForTimeout(400);
    // At a steady pace, as a touchpad does, whatever else the computer has to do.
    const steps: Promise<void>[] = [];
    for (let i = 0; i < 80; i++) { steps.push(page.mouse.wheel(0, Math.max(1, Math.round(i < 8 ? 6 + i * 14 : 104 * 0.955 ** (i - 8))))); await page.waitForTimeout(12); }
    await Promise.all(steps);
    await arrivesAt(page, 'services');
  });

  test('a change can be turned back while it plays', async ({ page }) => {
    await open(page);
    await page.mouse.move(700, 500);
    await page.mouse.wheel(0, 100);
    await page.waitForTimeout(400);
    await expect(page.locator('.stage')).toHaveAttribute('data-moving');
    await page.mouse.wheel(0, -100);
    await arrivesAt(page, 'home');
  });

  test('the keys turn pages too, and leave form fields alone', async ({ page }) => {
    await open(page);
    for (const [key, section] of [['ArrowDown', 'about'], ['Space', 'services'], ['PageDown', 'projects'], ['ArrowUp', 'services'], ['Shift+Space', 'about'], ['PageUp', 'home']]) {
      await page.keyboard.press(key);
      await arrivesAt(page, section);
    }
    const about = page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Contact' });
    await about.click();
    const text = page.locator('#contact textarea');
    await text.fill('A house');
    await text.press('Space');
    await expect(text).toHaveValue('A house ');
  });

  test('wherever the scroll bar is let go, the page comes to rest at a section', async ({ page }) => {
    await open(page);
    for (const [screens, section] of [[0.3, 'home'], [0.7, 'about'], [1.6, 'services'], [2.05, 'services'], [2.5, 'projects']] as const) {
      await page.evaluate((n) => scrollTo({ top: n * innerHeight, behavior: 'instant' }), screens);
      await arrivesAt(page, section);
    }
  });

  test('a link is not set back when the page tidies up its position in the same moment', async ({ page }) => {
    await open(page);
    await page.evaluate(() => { document.getElementById('about')!.scrollIntoView({ behavior: 'instant' }); dispatchEvent(new Event('scrollend')); });
    await arrivesAt(page, 'about');
  });

  test('a window that changes its size keeps its section', async ({ page }) => {
    await open(page);
    for (const section of SECTIONS) {
      if (section !== 'home') { await page.keyboard.press('ArrowDown'); await arrivesAt(page, section); }
      for (const height of [700, 860]) { await page.setViewportSize({ width: 1440, height }); await page.waitForTimeout(300); }
      await arrivesAt(page, section);
    }
  });

  test('coming up from the projects, the wheel stops at the services', async ({ page }) => {
    await open(page);
    await page.evaluate(() => scrollTo({ top: document.getElementById('projects')!.offsetTop + 400, behavior: 'instant' }));
    await page.waitForTimeout(500);
    await page.mouse.move(700, 500);
    for (let i = 0; i < 12; i++) { await page.mouse.wheel(0, -100); await page.waitForTimeout(30); }
    await arrivesAt(page, 'services');
  });

  test('when the computer is held up, the projects glide in late instead of leaping', async ({ page }) => {
    await open(page);
    for (const section of ['about', 'services']) { await page.keyboard.press('ArrowDown'); await arrivesAt(page, section); }
    const steps = page.evaluate(() => new Promise<number[]>((done) => {
      const seen = [scrollY], start = performance.now();
      let held = false;
      const look = () => {
        seen.push(scrollY);
        if (!held && scrollY > seen[0] + 20) { held = true; for (const until = performance.now() + 300; performance.now() < until;); }
        if (performance.now() - start < 2500) requestAnimationFrame(look); else done(seen.slice(1).map((y, i) => y - seen[i]));
      };
      requestAnimationFrame(look);
    }));
    await page.keyboard.press('ArrowDown');
    expect(Math.max(...await steps)).toBeLessThan(200);
    await arrivesAt(page, 'projects');
  });

  test('with reduced motion the next section is there at once', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await open(page);
    await page.mouse.move(700, 500);
    for (const [way, section] of TOUR.slice(0, 4)) {
      await page.mouse.wheel(0, way * 100);
      await arrivesAt(page, section);
      await page.waitForTimeout(250);
    }
  });
});

test.describe('on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });

  async function fingerOn(page: Page) {
    const cdp = await page.context().newCDPSession(page);
    const send = (type: 'touchStart' | 'touchMove' | 'touchEnd', y?: number) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: y === undefined ? [] : [{ x: 200, y }] });
    return { send, async swipe(from: number, distance: number, steps: number) {
      await send('touchStart', from);
      for (let i = 1; i <= steps; i++) { await send('touchMove', from + (distance * i) / steps); await page.waitForTimeout(8); }
      await send('touchEnd');
    } };
  }

  test('one swipe leads to the next section, whether short or hard', async ({ page }) => {
    await open(page);
    const finger = await fingerOn(page);
    for (const [distance, steps] of [[60, 12], [560, 5]]) for (const [way, section] of TOUR) {
      await finger.swipe(way > 0 ? 700 : 150, -way * distance, steps);
      await arrivesAt(page, section);
    }
  });

  test('on the way back up no swipe is lost, not even during a change', async ({ page }) => {
    await open(page);
    const finger = await fingerOn(page), down = () => finger.swipe(700, -120, 6), up = () => finger.swipe(200, 120, 6);
    for (const section of ['about', 'services', 'projects']) { await down(); await arrivesAt(page, section); }
    await up();
    await page.waitForTimeout(150);
    await up();
    await arrivesAt(page, 'about');
    for (const section of ['services', 'projects']) { await down(); await arrivesAt(page, section); }
    // From further down the page rolls by itself, and is taken along without stopping at the edge.
    await page.evaluate(() => scrollBy({ top: 300, behavior: 'instant' }));
    await page.waitForTimeout(500);
    await finger.swipe(150, 560, 6);
    await arrivesAt(page, 'services');
  });

  test('a phone that decodes slowly shows the way back as fully as the way there', async ({ page }) => {
    // One picture after another, 8 ms each.
    await page.addInitScript(() => {
      const Real = window.VideoDecoder;
      window.VideoDecoder = class extends Real {
        constructor({ output, error }: VideoDecoderInit) {
          let free = 0;
          super({ error, output: (picture) => {
            free = Math.max(performance.now(), free) + 8;
            setTimeout(() => { if (this.state === 'closed') picture.close(); else output(picture); }, free - performance.now());
          } });
        }
      };
      // Counts the different film pictures that are painted.
      const gl = WebGLRenderingContext.prototype, bind = gl.bindTexture, load = gl.texImage2D, paint = gl.drawArrays, seen = new Set<number>(), numbers = new WeakMap<WebGLTexture, number>();
      let bound: WebGLTexture | null = null, count = 0;
      gl.bindTexture = function (target, texture) { bound = texture; bind.call(this, target, texture); };
      gl.texImage2D = function (this: WebGLRenderingContext, ...all: unknown[]) { if (bound) numbers.set(bound, ++count); (load as (...all: unknown[]) => void).apply(this, all); } as typeof load;
      gl.drawArrays = function (...all) { if (bound) seen.add(numbers.get(bound) ?? 0); paint.apply(this, all); };
      Object.assign(window, { seen });
    });
    await open(page);
    const finger = await fingerOn(page), shown = async (distance: number, section: string) => {
      await page.waitForTimeout(600);
      await page.evaluate(() => (window as unknown as { seen: Set<number> }).seen.clear());
      await finger.swipe(distance < 0 ? 700 : 200, distance, 6);
      await arrivesAt(page, section);
      return page.evaluate(() => (window as unknown as { seen: Set<number> }).seen.size);
    };
    await shown(-120, 'about');
    const there = await shown(-120, 'services'), back = await shown(120, 'about');
    expect(there).toBeGreaterThan(40);
    expect(back / there).toBeGreaterThan(0.5);
  });

  test('a finger that stops half way does not stop the house', async ({ page }) => {
    await open(page);
    const finger = await fingerOn(page);
    await finger.send('touchStart', 600);
    for (let y = 590; y >= 550; y -= 10) await finger.send('touchMove', y);
    await arrivesAt(page, 'about');
    await finger.send('touchEnd');
    await arrivesAt(page, 'about');
  });

  test('a tap still opens a service, and the menu leads to every section', async ({ page }) => {
    await open(page);
    for (const [name, section] of [['Services', 'services'], ['About', 'about'], ['Projects', 'projects'], ['Services', 'services']]) {
      await page.getByRole('button', { name: 'Menu' }).tap();
      await page.getByRole('dialog').getByRole('link', { name, exact: true }).tap();
      await arrivesAt(page, section);
    }
    await page.locator('.story-lines button').first().tap();
    await expect(page.getByRole('dialog')).toBeVisible();
  });
});
