import { expect, test } from './helpers.ts';
import { accessible, another, headers, newClient, office, samples, saved } from './people.ts';

test('a client rates their house, and only an administrator puts it on the website', async ({ page, browser }) => {
  const client = await another(browser), name = `Vera Lindqvist ${Date.now()}`, slug = `cabin-${Date.now()}`, title = `Birch Cabin ${Date.now()}`;
  await newClient(client.page, name);
  await office(page);
  const id = saved(`SELECT c.id FROM clients c JOIN users u ON u.id = c.user_id WHERE u.full_name = '${name}'`).id;
  const call = async (method: 'post' | 'put', path: string, data: unknown) => { const r = await page.request[method](`/api/v1${path}`, { headers, data }); expect(r.ok(), await r.text()).toBe(true); return r; };
  const { reference } = await (await call('post', '/projects', { title, category: 'cottage', location: 'Magog, Quebec', client_id: id })).json();
  const version = () => saved(`SELECT version, status FROM projects WHERE reference = '${reference}'`).version;

  // There is nothing to rate before the work begins.
  await client.page.goto(`/portal/projects/${reference}`);
  await expect(client.page.getByRole('heading', { level: 1, name: title })).toBeVisible();
  await expect(client.page.getByRole('heading', { name: 'Your rating' })).toHaveCount(0);
  await call('post', `/projects/${reference}/status`, { status: 'COMPLETED', version: version() });

  await client.page.goto('/portal');
  await client.page.getByRole('link', { name: 'Rate it' }).click();
  const box = client.page.locator('#rating');
  await box.getByRole('button', { name: 'Send my rating' }).click();
  await expect(box.getByText('Choose one to five stars.')).toBeVisible();
  // The stars are a group of choices: the arrow keys work as well.
  await box.getByRole('radio', { name: '4 out of 5 stars' }).focus();
  await client.page.keyboard.press('Space');
  await client.page.keyboard.press('ArrowRight');
  await expect(box.getByRole('radio', { name: '5 out of 5 stars' })).toBeChecked();
  await box.getByLabel('In your own words').fill('Warm in January, and quiet.');
  await box.getByLabel('You may show my rating on your website').check();
  await expect(box.getByLabel('Name to show')).toHaveValue('Vera L.');
  await accessible(client.page);
  await box.getByRole('button', { name: 'Send my rating' }).click();
  await expect(box.getByText('Thank you. We have your rating.')).toBeVisible();
  const row = () => saved(`SELECT r.stars, r.comment, r.may_publish, r.public_name, r.published_at IS NOT NULL AS published, r.is_demonstration AS sample FROM project_ratings r JOIN projects p ON p.id = r.project_id WHERE p.reference = '${reference}'`);
  expect(row()).toEqual({ stars: 5, comment: 'Warm in January, and quiet.', may_publish: true, public_name: 'Vera L.', published: false, sample: false });

  // The project has to be on the website before its rating can be.
  await page.goto(`/workspace/ratings?q=${encodeURIComponent(title)}`);
  await expect(page.getByRole('row', { name: new RegExp(title) })).toContainText('Warm in January, and quiet.');
  await expect(page.getByRole('button', { name: 'Show on the website' })).toHaveCount(0);
  await call('put', `/projects/${reference}/website`, { is_public: true, slug, summary_en: 'A cabin.', summary_fr: 'Un chalet.', version: version() });
  const visitor = await another(browser);
  await visitor.page.goto(`/projects/${slug}`);
  await expect(visitor.page.getByRole('heading', { level: 1, name: title })).toBeVisible();
  await expect(visitor.page.getByText('What the owner says')).toHaveCount(0);

  await page.reload();
  await page.getByRole('button', { name: 'Show on the website' }).click();
  await expect(page.getByText('The website shows it now.')).toBeVisible();
  await expect(box.getByText('On our website, as Vera L.')).toBeVisible();
  await visitor.page.reload();
  await expect(visitor.page.getByText('What the owner says')).toBeVisible();
  await expect(visitor.page.getByText('Warm in January, and quiet.')).toBeVisible();
  await expect(visitor.page.getByRole('main').getByRole('img', { name: '5 out of 5 stars' })).toBeVisible();
  await expect(visitor.page.getByRole('main')).not.toContainText(name);
  await expect(visitor.page.getByText('Sample rating')).toHaveCount(0);
  await accessible(visitor.page);

  // Changed words are read again before anybody else sees them.
  await box.getByRole('button', { name: 'Change it' }).click();
  await box.getByLabel('In your own words').fill('Warm in January. The stairs creak.');
  await box.getByRole('button', { name: 'Save my rating' }).click();
  await expect(box.getByText('We read it before it can appear')).toBeVisible();
  expect(row()).toMatchObject({ comment: 'Warm in January. The stairs creak.', published: false });
  await visitor.page.reload();
  await expect(visitor.page.getByRole('heading', { level: 1, name: title })).toBeVisible();
  await expect(visitor.page.getByText('What the owner says')).toHaveCount(0);

  await box.getByRole('button', { name: 'Take it back' }).click();
  await client.page.getByRole('dialog').getByRole('button', { name: 'Take it back' }).click();
  await expect(box.getByRole('button', { name: 'Send my rating' })).toBeVisible();
  expect(row()).toBeNull();
  await call('put', `/projects/${reference}/website`, { is_public: false, slug, summary_en: 'A cabin.', summary_fr: 'Un chalet.', version: version() });
  for (const someone of [client, visitor]) await someone.end();
});

test('nobody rates the house of someone else, and nobody but an administrator publishes', async ({ page, browser }) => {
  const own = samples().project, rating = { stars: 1, comment: null, language: 'en', may_publish: true, public_name: 'X' };
  await newClient(page, 'Curious Neighbour');
  for (const method of ['put', 'delete'] as const) expect((await page.request[method](`/api/v1/portal/projects/${own}/rating`, { headers, data: rating })).status()).toBe(404);
  expect((await page.request.get('/api/v1/ratings', { headers })).status()).toBe(403);
  const manager = await another(browser);
  await office(manager.page, 'manager');
  await manager.page.goto('/workspace/ratings');
  // This project has no team, so it does not concern the manager.
  await expect(manager.page.getByRole('searchbox')).toBeVisible();
  await expect(manager.page.getByText('Orchard Bungalow')).toHaveCount(0);
  const { id, version } = saved("SELECT r.id, r.version FROM project_ratings r JOIN projects p ON p.id = r.project_id WHERE p.slug = 'orchard'");
  for (const action of ['publish', 'withhold']) expect((await manager.page.request.post(`/api/v1/ratings/${id}/${action}?version=${version}`, { headers })).status()).toBe(403);
  await manager.end();
});

test('the website says that a sample rating is a sample, in both languages', async ({ page }) => {
  await page.goto('/projects/lakeside');
  await expect(page.getByText('Sample rating')).toBeVisible();
  await expect(page.getByText('Written in French')).toBeVisible();
  await expect(page.locator('blockquote')).toHaveAttribute('lang', /^fr/);
  await page.goto('/fr/projets/orchard');
  await expect(page.getByText('Évaluation d’exemple')).toBeVisible();
  await expect(page.getByText('Écrit en anglais')).toBeVisible();
  await accessible(page);
});
