import type { Page } from '@playwright/test';
import { expect, test } from './helpers.ts';
import { accessible, administrator, another, change, CLIENT, headers, newClient, office, pick, samples, saved, signIn } from './people.ts';

const dialog = (page: Page) => page.getByRole('dialog');

test('one request becomes a quotation, then a project with work in it', async ({ page, browser }) => {
  test.slow();
  const client = await another(browser), name = `Maude Tran ${Date.now()}`;
  await newClient(client.page, name);
  const sent = await client.page.request.post('/api/v1/portal/requests', { headers, data: { contact_name: name, service: 'houses', construction_type: 'Two-storey house', location: 'Longueuil, Quebec', description: 'A house for four people.', estimated_budget: '640000' } });
  expect(sent.ok(), await sent.text()).toBe(true);
  const ref = (await sent.json()).reference as string;

  await office(page);
  await page.goto('/workspace/requests');
  await page.getByRole('searchbox').fill(name);
  await page.getByRole('link', { name: ref }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'New houses' })).toBeVisible();
  await page.getByRole('button', { name: 'Start the review' }).click();
  await expect(page.getByText('Under review').first()).toBeVisible();
  await page.getByRole('button', { name: 'Assign a manager' }).click();
  await pick(page, 'Manager', 'Claire');
  await dialog(page).getByRole('button', { name: 'Save' }).click();
  await expect(dialog(page)).toHaveCount(0);
  const manager = saved(`SELECT u.full_name AS name FROM service_requests r JOIN employees e ON e.id = r.manager_id JOIN users u ON u.id = e.user_id WHERE r.reference = '${ref}'`).name as string;
  await expect(page.getByText(manager).first()).toBeVisible();

  // The team talks among itself. The client never sees it.
  await page.getByRole('tab', { name: 'Internal notes' }).click();
  await page.getByLabel('Note for the team').fill('Budget looks low.');
  await page.getByRole('button', { name: 'Add note' }).click();
  await expect(page.getByRole('list').getByText('Budget looks low.')).toBeVisible();
  await client.page.goto(`/portal/requests/${ref}`);
  await expect(client.page.getByText('A house for four people.')).toBeVisible();
  await expect(client.page.getByText('Budget looks low.')).toHaveCount(0);

  await page.getByRole('button', { name: 'New quotation' }).click();
  await expect(page).toHaveURL(/\/workspace\/quotations\/QUO-/);
  const quotation = page.url().split('/').at(-1)!;
  await pick(page, 'Add from the price list', 'Triple-glazed');
  await page.getByLabel('Quantity, 1').fill('100');
  await page.getByRole('button', { name: 'Add an item' }).click();
  await page.getByLabel('Description, 2').fill('Foundation');
  await page.getByLabel('Quantity, 2').fill('1');
  await page.getByLabel('Unit, 2').fill('lot');
  await page.getByLabel('Unit price, 2').fill('50 000,50');
  await page.getByLabel('Preliminary: an estimate the client cannot accept').uncheck();
  await page.getByLabel(/^Valid until/).fill(new Date(Date.now() + 30 * 864e5).toISOString().slice(0, 10));
  await expect(page.getByText('Save your changes before sending.')).toBeVisible();
  await page.getByRole('button', { name: 'Save draft' }).click();
  await expect(page.getByText('$144,000.50').first()).toBeVisible();
  await page.getByRole('button', { name: 'Send to the client' }).click();
  await expect(dialog(page)).toContainText('an official offer');
  await dialog(page).getByRole('button', { name: 'Send to the client' }).click();
  await expect(page.getByText('Sent', { exact: true }).first()).toBeVisible();

  await expect(client.page.getByRole('heading', { name: quotation })).toBeVisible();
  await client.page.getByRole('button', { name: 'Accept' }).click();
  await dialog(client.page).getByRole('button', { name: 'Accept' }).click();
  await expect(client.page.getByText('You accepted it')).toBeVisible();
  await expect(page.getByText('Accepted', { exact: true }).first()).toBeVisible();

  await page.goto(`/workspace/requests/${ref}`);
  await page.getByRole('button', { name: 'Approve' }).click();
  await dialog(page).getByRole('button', { name: 'Approve' }).click();
  await page.getByRole('button', { name: 'Open a project' }).click();
  await dialog(page).getByLabel('Title').fill('Tran House');
  await dialog(page).getByLabel('Category').selectOption('house');
  await dialog(page).getByRole('button', { name: 'Open a project' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Tran House' })).toBeVisible();
  const project = page.url().split('/').at(-1)!;
  expect(saved(`SELECT budget, status FROM projects WHERE reference = '${project}'`)).toEqual({ budget: 640000, status: 'PLANNING' });
  await client.page.goto(`/portal/projects/${project}`);
  await expect(client.page.getByRole('heading', { level: 1, name: 'Tran House' })).toBeVisible();

  await page.goto(`/workspace/tasks?project=${project}`);
  await page.getByRole('button', { name: 'New task' }).click();
  await dialog(page).getByLabel('Task', { exact: true }).fill('Survey the land');
  await dialog(page).getByRole('button', { name: /^(Add|Save|New task)$/ }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Survey the land' })).toBeVisible();
  await client.end();
});

test('a task moves on the board, and everyone sees it at once', async ({ page, browser }) => {
  const admin = await administrator(), name = `Order bolts ${Date.now()}`;
  const project = saved("SELECT reference FROM projects WHERE slug = 'hillcrest'").reference as string;
  await admin.post('/tasks', { project, name });
  await admin.end();
  const colleague = await another(browser);
  await office(page, 'manager');
  await office(colleague.page);
  const board = `/workspace/tasks?q=${encodeURIComponent(name)}`;
  await page.goto(board);
  await colleague.page.goto(board);
  const column = (p: Page, title: string) => p.locator('.board > section').filter({ has: p.getByRole('heading', { name: new RegExp(`^${title}`) }) });
  await expect(column(page, 'To do').getByRole('link', { name })).toBeVisible();
  await expect(column(colleague.page, 'To do').getByRole('link', { name })).toBeVisible();
  // A hand moves over the column before it lets go. The browser needs those moves to accept the drop.
  await column(page, 'To do').locator('.task-card').hover();
  await page.mouse.down();
  for (let i = 0; i < 3; i++) await column(page, 'In progress').hover({ position: { x: 60, y: 60 + i * 12 } });
  await page.mouse.up();
  await expect(column(page, 'In progress').getByRole('link', { name })).toBeVisible();
  await expect(column(colleague.page, 'In progress').getByRole('link', { name })).toBeVisible();

  // A blocked task always says why.
  await column(page, 'In progress').locator('.task-card').dragTo(column(page, 'Blocked'));
  await dialog(page).getByLabel('What blocks it?').fill('Supplier is closed');
  await dialog(page).getByRole('button', { name: 'Move to Blocked' }).click();
  await expect(column(colleague.page, 'Blocked').getByRole('link', { name })).toBeVisible();
  expect(saved(`SELECT status, blocked_reason FROM tasks WHERE name = '${name}'`)).toEqual({ status: 'BLOCKED', blocked_reason: 'Supplier is closed' });
  await colleague.end();
});

test('a result clicked right after typing opens, even when the delayed search comes due at that moment', async ({ page }) => {
  // The search waits 250 ms. Here it comes due right after the click, while the next page is only being opened.
  await page.addInitScript(() => {
    const later = window.setTimeout.bind(window), never = window.clearTimeout.bind(window), ID = 987654321;
    let search: (() => void) | undefined;
    window.setTimeout = ((run: () => void, ms?: number) => { if (ms !== 250) return later(run, ms); search = run; return ID; }) as typeof window.setTimeout;
    window.clearTimeout = (id) => { if (id === ID) search = undefined; else never(id); };
    window.addEventListener('click', (e) => { if ((e.target as Element).closest('td a')) search?.(); });
  });
  await office(page);
  await page.goto('/workspace/requests');
  const link = page.getByRole('row').nth(1).getByRole('link').first(), ref = (await link.innerText()).trim();
  await page.getByRole('searchbox').fill('REQ');
  await link.click();
  await page.waitForTimeout(1500);
  expect(new URL(page.url()).pathname).toBe(`/workspace/requests/${ref}`);
});

test('a booking is confirmed by the office and shown to the client', async ({ page, browser }) => {
  const client = await another(browser), name = `Oscar Bell ${Date.now()}`;
  await newClient(client.page, name);
  const days = [1, 21].map((n) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10));
  const kinds = await (await client.page.request.get('/api/v1/portal/appointment-types')).json(), kind = kinds[0].code;
  const free = await (await client.page.request.get(`/api/v1/portal/availability?type=${kind}&from=${days[0]}&to=${days[1]}`)).json();
  const booked = await client.page.request.post('/api/v1/portal/reservations', { headers, data: { type: kind, start: free.starts.at(-1) } });
  expect(booked.ok(), await booked.text()).toBe(true);
  const ref = (await booked.json()).reference as string;
  await client.page.goto('/portal/appointments');
  await expect(client.page.getByText('To be confirmed').first()).toBeVisible();

  await office(page);
  await page.goto(`/workspace/appointments?open=${ref}`);
  await expect(dialog(page)).toContainText(name);
  await dialog(page).getByRole('button', { name: 'Confirm', exact: true }).click();
  await dialog(page).last().getByLabel(/^Message to the client/).fill('Please ring at the side door.');
  await dialog(page).last().getByRole('button', { name: 'Confirm', exact: true }).click();
  await expect(client.page.getByText('Please ring at the side door.')).toBeVisible();
  await expect(client.page.getByText('Confirmed', { exact: true }).first()).toBeVisible();
  expect(saved(`SELECT status FROM reservations WHERE reference = '${ref}'`)).toEqual({ status: 'CONFIRMED' });
  await client.end();
});

test('what waits is handled one after the other, without opening a list', async ({ page, browser }) => {
  const client = await another(browser), stamp = Date.now(), names = [`Ada Quill ${stamp}`, `Ben Quill ${stamp}`];
  await newClient(client.page, names[0]);
  const refs: string[] = [];
  for (const name of names) {
    const sent = await client.page.request.post('/api/v1/portal/requests', { headers, data: { contact_name: name, service: 'houses', construction_type: 'Bungalow', location: 'Granby, Quebec', description: `A bungalow for ${name}.` } });
    expect(sent.ok(), await sent.text()).toBe(true);
    refs.push((await sent.json()).reference);
  }
  const status = (ref: string) => saved(`SELECT status FROM service_requests WHERE reference = '${ref}'`).status;
  // The oldest come first, so these two have waited longest.
  change(`UPDATE service_requests SET created_at = '2020-01-01' WHERE reference IN ('${refs.join("','")}')`);

  await office(page);
  await page.goto('/workspace');
  await page.getByRole('button', { name: names[0] }).click();
  const panel = dialog(page).first();
  await expect(panel.getByText(`A bungalow for ${names[0]}.`)).toBeVisible();
  await accessible(page);
  await panel.getByRole('button', { name: 'Start the review' }).click();
  await expect(panel.getByText('Under review', { exact: true }).first()).toBeVisible();
  await expect(panel.getByRole('button', { name: 'Start the review' })).toHaveCount(0);
  expect(status(refs[0])).toBe('UNDER_REVIEW');
  // The next one comes only when it is asked for.
  await panel.getByRole('button', { name: 'Next', exact: true }).click();
  await expect(panel.getByText(`A bungalow for ${names[1]}.`)).toBeVisible();
  await panel.getByRole('button', { name: 'Reject' }).click();
  await dialog(page).last().getByLabel(/^Reason/).fill('We do not build in Granby.');
  await dialog(page).last().getByRole('button', { name: 'Reject' }).click();
  await expect(panel.getByText('Rejected', { exact: true }).first()).toBeVisible();
  expect(status(refs[1])).toBe('REJECTED');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: names[1] })).toHaveCount(0);
  await client.end();
});

test('everything is found and started from one box, with the keyboard alone', async ({ page }) => {
  const { project, remark } = samples(), box = page.getByRole('combobox', { name: 'Find or create' });
  await office(page);
  await page.goto('/workspace/clients');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  // Enter counts even when it comes before the answer.
  await page.keyboard.press('Control+k');
  await box.fill(project);
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(`/workspace/projects/${project}`);
  await page.keyboard.press('Control+k');
  await box.fill(remark);
  await expect(page.getByRole('option', { name: new RegExp(remark) })).toBeVisible();
  await accessible(page);
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(`/workspace/remarks/${remark}`);
  await page.keyboard.press('Control+k');
  await box.fill('price');
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL('/workspace/prices');

  const name = `Sweep the attic ${Date.now()}`;
  await page.keyboard.press('Control+k');
  await box.fill('new task');
  await page.keyboard.press('Enter');
  await pick(page, 'Project', 'Hillcrest');
  await dialog(page).getByLabel('Task', { exact: true }).fill(name);
  await dialog(page).getByRole('button', { name: 'Add', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
  expect(saved(`SELECT p.reference FROM tasks t JOIN projects p ON p.id = t.project_id WHERE t.name = '${name}'`)).toEqual({ reference: project });
});

test('a click anywhere in a row opens its record', async ({ page }) => {
  const { project } = samples();
  await office(page);
  await page.goto('/workspace/projects?q=Hillcrest');
  await page.getByRole('row', { name: /Hillcrest House/ }).getByRole('cell').last().click();
  await expect(page).toHaveURL(`/workspace/projects/${project}`);
});

test.describe('roles', () => {
  test.use({ expected: /the server responded with a status of 40[34]/ });

  test('a site employee sees tasks, and neither budgets nor clients', async ({ page }) => {
    await signIn(page, 'site@corbel.example', CLIENT);
    await expect(page).toHaveURL('/workspace');
    const menu = page.getByRole('navigation').first();
    await expect(menu.getByRole('link', { name: 'Tasks', exact: true })).toBeVisible();
    for (const hidden of ['Clients', 'Price list', 'Accounts', 'Requests', 'Quotations', 'Ratings', 'Records', 'Assistant actions']) await expect(menu.getByRole('link', { name: hidden, exact: true })).toHaveCount(0);
    await page.getByRole('button', { name: 'Find or create' }).click();
    await page.getByRole('combobox', { name: 'Find or create' }).fill('c');
    await expect(page.getByRole('option', { name: 'Command centre' })).toBeVisible();
    for (const hidden of ['Clients', 'Price list', 'New project']) await expect(page.getByRole('option', { name: hidden, exact: true })).toHaveCount(0);
    await page.keyboard.press('Escape');
    expect((await (await page.request.get('/api/v1/desk')).json()).requests).toBeNull();
    await page.goto('/workspace/clients');
    await expect(page.getByRole('heading', { name: 'Your account does not open this page' })).toBeVisible();
    for (const path of ['/clients', '/quotations', '/cost-items', '/users', '/activity', '/ratings', '/ratings/summary', '/assistant/actions', '/assistant/reports']) expect((await page.request.get(`/api/v1${path}`)).status(), path).toBe(403);
    expect((await (await page.request.get('/api/v1/assistant')).json()).agents).toEqual([]);
    await expect(page.getByRole('button', { name: 'Assistant', exact: true })).toHaveCount(0);
  });
  test('a client has no way into the workspace', async ({ page }) => {
    await signIn(page, 'client@corbel.example', CLIENT);
    await expect(page).toHaveURL('/portal');
    await page.goto('/workspace/projects');
    await expect(page).not.toHaveURL(/workspace/);
    expect((await page.request.get('/api/v1/projects')).status()).toBe(403);
  });
});

const PAGES: [string, string][] = [
  ['', ''], ['requests', 'demandes'], ['quotations', 'soumissions'], ['appointments', 'rendez-vous'], ['remarks', 'remarques'], ['ratings', 'evaluations'], ['enquiries', 'messages-du-site'], ['projects', 'projets'], ['tasks', 'taches'], ['tasks?view=table', 'taches?view=table'], ['tasks?view=calendar', 'taches?view=calendar'],
  ['command-centre', 'centre-de-commande'], [`command-centre/${samples().project}`, `centre-de-commande/${samples().project}`], ['documents', 'documents'], ['clients', 'clients'], ['employees', 'equipe'], ['records', 'registres'], ['activity', 'journal'], ['ai-actions', 'actions-ia'], ['ai-actions?view=log', 'actions-ia?view=log'], ['ai-actions?view=reports', 'actions-ia?view=reports'], ['services', 'services'], ['website', 'site-web'], ['availability', 'disponibilites'], ['prices', 'prix'], ['users', 'utilisateurs'], ['account', 'compte'],
];
async function visit(page: Page, base: string, at: 0 | 1) {
  await office(page);
  for (const names of PAGES) {
    await page.goto(`${base}/${names[at]}`);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(page.locator('main [aria-busy=true]')).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), names[at]).toBeLessThanOrEqual(0);
    await accessible(page);
  }
}
test('every page of the workspace is accessible at a desk', async ({ page }) => { test.slow(); await visit(page, '/workspace', 0); });
test('every page of the workspace is accessible on a phone, in French', async ({ page }) => { test.slow(); await page.setViewportSize({ width: 390, height: 844 }); await visit(page, '/fr/bureau', 1); });

test.describe('before opening', () => {
test.use({ expected: /the server responded with a status of 422/ });
test('a new installation says what is missing, and what is entered is confirmed in plain sight', async ({ page }) => {
  await office(page);
  // The database of these tests is full. An empty one answers like this.
  await page.route('**/api/v1/public/site', (route) => route.fulfill({ json: { company: null, services: [], hours: [], projects: [], sends_email: true } }));
  await page.route('**/api/v1/company', (route) => (route.request().method() === 'GET' ? route.fulfill({ json: null }) : route.continue()));
  await page.goto('/workspace');
  const steps = page.getByRole('region', { name: 'Before you open' }).or(page.locator('section', { hasText: 'Before you open' }));
  await expect(steps.getByRole('link')).toHaveCount(3);
  await steps.getByRole('link', { name: /contact details/ }).click();
  await expect(page.getByText('Nothing is entered yet.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Enter details' })).toBeVisible();
  await page.unrouteAll();

  await page.goto('/workspace/website');
  await page.getByRole('button', { name: 'Edit' }).click();
  await dialog(page).getByLabel('Experience in figures').fill('18 | years in business');
  await dialog(page).getByRole('button', { name: 'Save' }).click();
  await expect(dialog(page).getByText('This value is not accepted.')).toBeVisible();
  await dialog(page).getByLabel('Experience in figures').fill('18 | years in business | 18 | ans d’activité');
  await dialog(page).getByRole('button', { name: 'Save' }).click();
  const said = page.locator('.say');
  await expect(said).toHaveText('Saved');
  // One line at the foot of the window, not a strip over the whole page.
  const box = (await said.boundingBox())!, height = page.viewportSize()!.height;
  expect(box.height).toBeLessThan(60);
  expect(box.y).toBeGreaterThan(height / 2);
  await expect(said).not.toHaveCSS('background-color', 'rgb(255, 255, 255)');
});
});
