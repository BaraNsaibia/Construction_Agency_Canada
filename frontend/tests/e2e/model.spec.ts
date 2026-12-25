import type { Page } from '@playwright/test';
import { fileURLToPath } from 'node:url';
import { expect, test } from './helpers.ts';
import { accessible, another, headers, newClient, office, pick, samples, saved, signIn, CLIENT } from './people.ts';

const HILLCREST = samples().project, CENTRE = `/workspace/command-centre/${HILLCREST}`, IFC = fileURLToPath(new URL('./files/two-storeys.ifc', import.meta.url));
const count = (page: Page, state: string) => page.getByRole('button', { name: new RegExp(`^${state} \\d+$`) });
const number = async (page: Page, state: string) => Number((await count(page, state).textContent())!.match(/\d+$/)![0]);
const drawn = async (page: Page) => { await page.waitForSelector('.model-view canvas'); await page.waitForTimeout(2500); };
/** The picture without the labels over it. */
const picture = async (page: Page) => (await page.locator('.model-view canvas').screenshot()).toString('base64');

test('completing a task recolours its parts in a browser that is already open', async ({ page, browser }) => {
  test.slow();
  await office(page, 'manager');
  await page.goto(CENTRE);
  await drawn(page);
  const done = await number(page, 'Completed'), before = await picture(page);
  const parts = Number(saved("SELECT count(*) AS n FROM component_task_links x JOIN tasks t ON t.id = x.task_id WHERE t.name = 'Outside walls, upper floor'").n);
  expect(parts).toBeGreaterThan(0);

  const other = await another(browser);
  await office(other.page, 'manager');
  await other.page.goto('/workspace/tasks');
  await other.page.getByRole('searchbox').fill('Outside walls, upper');
  await other.page.getByRole('link', { name: 'Outside walls, upper floor' }).click();
  await other.page.getByRole('group', { name: 'Change status' }).getByRole('button', { name: 'Completed' }).click();

  await expect(count(page, 'Completed')).toHaveText(`Completed${done + parts}`, { timeout: 15_000 });
  await expect.poll(() => picture(page).then((now) => now === before), { timeout: 15_000 }).toBe(false);

  // As it was, for the tests that follow.
  const task = saved("SELECT id, version FROM tasks WHERE name = 'Outside walls, upper floor'");
  const back = await other.page.request.post(`/api/v1/tasks/${task.id}/status`, { headers, data: { status: 'IN_PROGRESS', completion_pct: '70', version: task.version } });
  expect(back.ok(), await back.text()).toBe(true);
  await expect(count(page, 'Completed')).toHaveText(`Completed${done}`, { timeout: 15_000 });
  await other.end();
});

test('a part is found by click, by list and by filter, and its task can be changed there', async ({ page }) => {
  await office(page, 'manager');
  await page.goto(CENTRE);
  await drawn(page);
  const box = (await page.locator('.model-view canvas').boundingBox())!;
  await page.mouse.click(box.x + box.width * 0.62, box.y + box.height * 0.42);
  await expect(page.getByRole('button', { name: 'Clear the selection' })).toBeVisible();
  // The list opens where the part is.
  await expect(page.locator('.tree-list button[aria-pressed=true]')).toBeInViewport();
  await page.getByRole('button', { name: 'Clear the selection' }).click();

  await page.getByRole('searchbox', { name: 'Search parts' }).fill('W-HOUSE-1-FRONT');
  await page.locator('.tree-list').getByRole('button', { name: /^W-HOUSE-1-FRONT/ }).click();
  await expect(page.getByRole('heading', { name: /W-HOUSE-1-FRONT/ })).toBeVisible();
  await expect(page.getByLabel('Status: Outside walls, upper floor')).toHaveValue('IN_PROGRESS');
  await accessible(page);
  await page.getByRole('searchbox', { name: 'Search parts' }).fill('');
  await page.getByRole('button', { name: 'Clear the selection' }).click();

  await count(page, 'Blocked').click();
  await expect(count(page, 'Blocked')).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'Show in the model: Windows, upper floors' }).click();
  await expect(page.getByRole('heading', { name: /^\d+ parts selected$/ })).toBeVisible();
  for (const name of ['Plan', 'Front', 'Zoom to selection', 'Overview']) { await page.getByRole('button', { name, exact: true }).click(); }
  await page.getByLabel('Section', { exact: true }).selectOption('along');
  await page.getByLabel('Position of the section').fill('0.3');
  await page.getByLabel('Separate the levels').fill('1');
  await page.getByRole('button', { name: 'Materials', exact: true }).click();
  await expect(page.locator('.model-view canvas')).toBeVisible();
});

test('an IFC file becomes a model with linked tasks, and nobody else sees it before', async ({ page, browser }) => {
  test.slow();
  await office(page);
  const made = await page.request.post('/api/v1/projects', { headers, data: { title: `Annex ${Date.now()}`, category: 'renovation', location: 'Laval, Quebec', start_date: '2026-01-05', deadline: '2027-12-01' } });
  expect(made.ok(), await made.text()).toBe(true);
  const { reference } = await made.json() as { reference: string };
  expect((await page.request.post('/api/v1/tasks', { headers, data: { project: reference, name: 'Pour the slab', deadline: '2027-06-01' } })).ok()).toBe(true);
  await page.goto(`/workspace/command-centre/${reference}`);
  await expect(page.getByRole('heading', { name: 'This project has no 3D model yet.' })).toBeVisible();
  await page.getByLabel('Choose a GLB or IFC file').setInputFiles({ name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('no') });
  await expect(page.getByRole('alert')).toContainText('Choose a file that ends in');
  await page.getByLabel('Choose a GLB or IFC file').setInputFiles(IFC);
  await page.getByRole('button', { name: 'Check it' }).click({ timeout: 90_000 });
  await expect(page.getByText('parts were found.')).toBeVisible();
  await drawn(page);
  await page.getByRole('button', { name: 'Make it current' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Make it current' }).click();
  await expect(page.getByText('Only the team sees this model')).toBeVisible();

  await page.getByRole('searchbox', { name: 'Search parts' }).fill('Slab Ground');
  await page.locator('.tree-list').getByRole('button', { name: /Slab Ground/ }).click();
  await expect(page.getByText('No task is linked to this part.')).toBeVisible();
  await pick(page, 'Link a task', 'Pour the slab');
  await expect(count(page, 'Not started')).toHaveText('Not started1');
  await page.getByLabel('Status: Pour the slab').selectOption('IN_PROGRESS');
  await expect(count(page, 'In progress')).toHaveText('In progress1');
  expect(saved(`SELECT count(*) AS n FROM component_task_links x JOIN tasks t ON t.id = x.task_id JOIN projects p ON p.id = t.project_id WHERE p.reference = '${reference}'`).n).toBe(1);

  // Somebody of the team who does not work on it cannot tell that it exists.
  const site = await another(browser);
  await office(site.page, 'site');
  expect((await site.page.request.get(`/api/v1/projects/${reference}/model`)).status()).toBe(404);
  await site.end();
});

test('a client sees the shared model of their own project, without delays or reasons', async ({ page, browser }) => {
  await signIn(page, 'client@corbel.example', CLIENT);
  await page.waitForURL(/\/portal/);
  await page.goto(`/portal/projects/${HILLCREST}`);
  await page.getByRole('button', { name: 'Look at the house in 3D' }).click();
  await drawn(page);
  await expect(count(page, 'Completed')).toBeVisible();
  await expect(count(page, 'Blocked')).toHaveCount(0);
  await expect(count(page, 'Delayed')).toHaveCount(0);
  await expect(page.getByText('The windows have not arrived.')).toHaveCount(0);
  await page.getByText('All parts as a list').click();
  await page.getByRole('searchbox', { name: 'Search parts' }).fill('G-HOUSE-1-FRONT');
  await page.locator('.tree-list').getByRole('button', { name: /^G-HOUSE-1-FRONT/ }).click();
  await expect(page.locator('.client-model-said')).toContainText('In progress');
  await accessible(page);
  const answer = await page.request.get(`/api/v1/portal/projects/${HILLCREST}/model`);
  expect(JSON.stringify(await answer.json())).not.toMatch(/BLOCKED|DELAYED|task|assignee/);

  const stranger = await another(browser);
  await newClient(stranger.page, 'Someone Else');
  for (const path of ['model', 'model/file']) expect((await stranger.page.request.get(`/api/v1/portal/projects/${HILLCREST}/${path}`)).status()).toBe(404);
  await stranger.end();
});
