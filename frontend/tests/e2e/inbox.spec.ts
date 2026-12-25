import { expect, stageReady, test } from './helpers.ts';
import { ADMIN, BOSS, accessible, change, emailed, fresh, office, question, signIn } from './people.ts';

test('a quote request goes from the website to the inbox, by email too, and is marked as answered', async ({ page, browser }) => {
  test.slow();
  const email = fresh('ines'), name = `Inès ${email.slice(5, 18)}`;
  await page.goto('/');
  await stageReady(page);
  await page.getByLabel('Full name').fill(name);
  await page.getByLabel('Email', { exact: true }).fill(email);
  await page.getByLabel('Phone (optional)').fill('+1 514 555-0177');
  await page.getByLabel('Service').selectOption({ label: 'Extensions' });
  await page.getByLabel('Project location').fill('Longueuil');
  await page.getByLabel('What do you need?').fill('A studio above the garage.\nWith its own stairs.');
  await page.getByRole('button', { name: 'Send request' }).click();
  const reference = (await page.getByRole('status').filter({ hasText: 'REQ-' }).innerText()).match(/REQ-\d{4}-\d{4,}/)![0];
  // The visitor gets a receipt, the administrator a link that leads through the sign-in to this one message.
  await emailed(email, reference);
  const { link } = await emailed(BOSS, name);
  expect(link).toBe(`/workspace/messages/${reference}`);

  const context = await browser.newContext({ baseURL: 'http://localhost:4173' }), desk = await context.newPage();
  await desk.goto(link);
  await signIn(desk, BOSS, ADMIN);
  await expect(desk).toHaveURL(link);
  const letter = desk.getByRole('region', { name: 'Message' });
  await expect(letter.getByRole('heading', { name })).toBeVisible();
  await expect(letter).toContainText('A studio above the garage.\nWith its own stairs.', { useInnerText: true });
  for (const text of ['Quote request', 'Extensions', 'Longueuil', '+1 514 555-0177', reference]) await expect(letter).toContainText(text);
  await expect(letter.getByRole('link', { name: 'Answer by email' })).toHaveAttribute('href', new RegExp(`^mailto:${email}\\?subject=Your%20quote%20request%20${reference}&body=Hello`));
  await expect(letter.getByRole('link', { name: 'Call' })).toHaveAttribute('href', 'tel:+15145550177');

  const entry = desk.getByRole('listitem').filter({ hasText: name });
  await expect(entry).toContainText('To answer');
  await letter.getByRole('button', { name: 'Mark as answered' }).click();
  await expect(letter.getByText(/^Marked as answered by/)).toBeVisible();
  await expect(entry).not.toContainText('To answer');
  expect(change(`SELECT count(*) FROM service_requests WHERE reference = '${reference}' AND handled_at IS NOT NULL`)).toBe('1');
  await letter.getByRole('button', { name: 'Put back' }).click();
  await expect(entry).toContainText('To answer');
  await context.close();
});

test('a question asked in French is there as well', async ({ page }) => {
  const email = fresh('luc'), name = `Luc ${email.slice(4, 17)}`;
  await page.goto('/fr');
  await stageReady(page);
  await page.getByRole('button', { name: 'Une question', exact: true }).click();
  await page.locator('#contact [name=contact_name]').fill(name);
  await page.locator('#contact [name=contact_email]').fill(email);
  await page.locator('#contact [name=description]').fill('Construisez-vous en hiver?');
  await page.locator('#contact form button[type=submit]').click();
  await expect(page.locator('#contact').getByRole('status')).toBeVisible();
  await office(page);
  await page.goto(`/fr/bureau?q=${encodeURIComponent(name)}`);
  await expect(page.getByRole('region', { name: 'Message' })).toContainText('Construisez-vous en hiver?');
  await expect(page.getByRole('listitem').filter({ hasText: name })).toContainText('Question');
});

test('search, filters and pages work together, and the address keeps them', async ({ page }) => {
  await office(page);
  const [name] = question('Pages', 27);
  await page.goto('/workspace');
  await page.getByRole('searchbox').fill(name);
  await expect(page.getByText('27 matches')).toBeVisible();
  const entries = page.locator('.entries > li');
  await expect(entries).toHaveCount(25);
  await page.getByRole('button', { name: 'Older' }).click();
  await expect(entries).toHaveCount(2);
  await expect(page.getByText('Page 2 of 2')).toBeVisible();
  await page.reload();
  await expect(entries).toHaveCount(2);
  await expect(page.getByRole('searchbox')).toHaveValue(name);

  await page.getByRole('region', { name: 'Message' }).getByRole('button', { name: 'Mark as answered' }).click();
  await expect(page.getByText(/^Marked as answered by/)).toBeVisible();
  const read = await page.getByRole('region', { name: 'Message' }).locator('.letter-words').innerText();
  await page.getByRole('button', { name: /^To answer/ }).click();
  await expect(page.getByText('26 matches')).toBeVisible();
  // The message that was being read stays open.
  await expect(page.getByRole('region', { name: 'Message' })).toContainText(read);
  await page.getByRole('button', { name: 'Answered', exact: true }).click();
  await expect(entries).toHaveCount(1);
  await page.getByRole('combobox', { name: 'Kind' }).selectOption({ label: 'Quote requests' });
  await expect(page.getByText('No message matches.')).toBeVisible();
  await page.getByRole('button', { name: 'Show all messages' }).click();
  await expect(page).toHaveURL(/\/workspace\/messages\/Q-\d+$/);
  await expect(page.getByRole('searchbox')).toHaveValue('');
});

test('a message that arrives while the page is open appears by itself', async ({ page }) => {
  await office(page);
  await page.clock.install();
  await page.goto('/workspace');
  await expect(page.locator('.entries > li').first()).toBeVisible();
  const [name] = question('Later');
  await page.clock.runFor(31_000);
  await expect(page.getByRole('listitem').filter({ hasText: name })).toBeVisible();
  await expect(page).toHaveTitle(/^\(\d+\) Messages \| /);
});

test('on a phone the list leads to a message, and Back to the same place in the list', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await office(page);
  const [name] = question('Phone', 14);
  await page.goto(`/workspace?q=${encodeURIComponent(name)}`);
  const list = page.locator('.inbox-rest'), letter = page.getByRole('region', { name: 'Message' });
  await expect(list).toBeVisible();
  await expect(letter).toBeHidden();
  const last = page.locator('.entries > li').last();
  await last.scrollIntoViewIfNeeded();
  const before = await page.evaluate(() => scrollY);
  expect(before).toBeGreaterThan(200);
  await last.getByRole('link').click();
  await expect(letter.getByRole('heading', { name })).toBeFocused();
  await expect(list).toBeHidden();
  expect(await page.evaluate(() => scrollY)).toBe(0);
  await letter.getByRole('link', { name: 'All messages' }).click();
  await expect(list).toBeVisible();
  await expect.poll(async () => Math.abs((await page.evaluate(() => scrollY)) - before)).toBeLessThan(5);
});

test('list and message are accessible in both languages, on a desk and on a phone', async ({ page }) => {
  await office(page);
  const [name, reference] = question('Access');
  for (const [width, height] of [[1440, 860], [390, 844]]) {
    await page.setViewportSize({ width, height });
    for (const path of ['/workspace', `/workspace/messages/${reference}`, `/fr/bureau/messages/${reference}`, '/fr/bureau/compte']) {
      await page.goto(path);
      if (path.includes('messages')) await expect(page.getByRole('heading', { name })).toBeVisible(); else await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      await expect(page.getByText(/^(Loading|Chargement)…$/)).toHaveCount(0);
      await accessible(page);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), path).toBeLessThanOrEqual(0);
    }
  }
});

test.describe('when the server refuses', () => {
  test.use({ expected: /the server responded with a status of (404|500)/ });
  test('a message stays unanswered, and a wrong address is explained', async ({ page }) => {
    await office(page);
    const [, reference] = question('Refused');
    await page.route('**/handled', (r) => r.fulfill({ status: 500, json: { error: { code: 'SERVER_ERROR', message: '' } } }));
    await page.goto(`/workspace/messages/${reference}`);
    await page.getByRole('button', { name: 'Mark as answered' }).click();
    await expect(page.getByRole('alert')).toHaveText('Something went wrong on our side. Nothing was saved. Please try again.');
    await expect(page.getByRole('button', { name: 'Mark as answered' })).toBeVisible();
    await page.goto('/workspace/messages/Q-99999999');
    await expect(page.getByRole('alert')).toContainText('We cannot find this message.');
  });
});
