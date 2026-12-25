import { expect, test as base, type Page } from '@playwright/test';

/** Fails a test when the page logs an error or requests anything from another host. */
export const test = base.extend<{ clean: void; expected: RegExp | null }>({
  /** An error that the test provokes on purpose. */
  expected: [null, { option: true }],
  clean: [async ({ page, expected }, use) => {
    const problems: string[] = [];
    page.on('pageerror', (e) => problems.push(e.message));
    page.on('console', (m) => { if (m.type() === 'error') problems.push(m.text()); });
    page.on('request', (r) => { if (!/^(http:\/\/localhost:4173|data:|blob:)/.test(r.url())) problems.push(`external request: ${r.url()}`); });
    await use();
    expect(problems.filter((p) => !expected?.test(p))).toEqual([]);
  }, { auto: true }],
});
export { expect };

export const stageReady = (page: Page) => expect(page.locator('.stage[data-ready]')).toBeAttached();
/** Jump to a section, with an offset in screen heights, and let the building settle. */
export async function goTo(page: Page, selector: string, screens = 0) {
  await page.evaluate(([s, n]) => {
    document.documentElement.style.scrollBehavior = 'auto';
    scrollTo(0, document.querySelector(s as string)!.getBoundingClientRect().top + scrollY + (n as number) * innerHeight);
  }, [selector, screens] as const);
  await page.waitForTimeout(300);
  await expect(page.locator('.stage')).not.toHaveAttribute('data-moving', { timeout: 30_000 });
  await page.waitForTimeout(1200);
}
