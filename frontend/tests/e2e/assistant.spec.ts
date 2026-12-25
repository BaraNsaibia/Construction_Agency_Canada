import type { Page } from '@playwright/test';
import { expect, test } from './helpers.ts';
import { accessible, administrator, another, CLIENT, newClient, office, samples, saved, signIn } from './people.ts';

// Claude's side is played by backend/tests/scripted_claude.py. Everything else is the real thing: the API, the tools, the rights, the database.
const open = async (page: Page) => { await page.getByRole('button', { name: 'Assistant', exact: true }).click(); return page.getByRole('complementary', { name: 'Assistant' }); };
const ask = async (page: Page, question: string) => { const box = page.getByRole('textbox', { name: 'Your question' }); await box.fill(question); await box.press('Enter'); };
const daysFromNow = (n: number) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);

test('an answer shows the records it rests on, and stays while the page beside it changes', async ({ page }) => {
  await page.setViewportSize({ width: 1536, height: 860 });
  await office(page);
  await page.goto('/workspace/tasks');
  const column = await open(page);
  await expect(column.getByRole('textbox', { name: 'Your question' })).toBeFocused();
  await column.getByRole('button', { name: 'Show me all delayed construction projects.' }).click();
  await expect(column.getByText(/projects are delayed:/)).toBeVisible();
  // The figure beside the answer is the one in the database.
  const spent = saved("SELECT round(sum(c.amount)) AS total FROM cost_entries c JOIN projects p ON p.id = c.project_id WHERE p.slug = 'hillcrest'").total as number;
  await expect(column.getByText(`$${spent.toLocaleString('en-CA')}`)).toBeVisible();
  await column.getByRole('link', { name: 'Hillcrest House', exact: true }).click();
  await expect(page).toHaveURL(`/workspace/projects/${samples().project}`);
  await expect(page.getByRole('heading', { level: 1, name: 'Hillcrest House' })).toBeVisible();
  await expect(column.getByRole('heading', { name: 'Show me all delayed construction projects.' })).toBeVisible();
  await expect(column.getByText(/projects are delayed:/)).toBeVisible();
  await accessible(page);
  expect(saved("SELECT tool, risk, outcome FROM ai_action_logs WHERE tool = 'analyze_project_performance' ORDER BY id DESC LIMIT 1")).toEqual({ tool: 'analyze_project_performance', risk: 'READ', outcome: 'SUCCEEDED' });

  await column.getByRole('textbox', { name: 'Your question' }).press('Escape');
  await expect(column).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Assistant', exact: true })).toBeFocused();
  // A reload loses nothing: the conversation is in the database.
  await page.reload();
  const again = await open(page);
  await again.getByRole('button', { name: 'Earlier' }).click();
  await again.getByRole('button', { name: 'Show me all delayed construction projects.' }).first().click();
  await expect(again.getByText(/projects are delayed:/)).toBeVisible();
});

test('an answer that arrives later leaves the cursor where the person is typing', async ({ page }) => {
  await page.setViewportSize({ width: 1536, height: 860 });
  await office(page);
  let answer = () => {};
  const asked = new Promise<void>((resolve) => { answer = resolve; });
  await page.route('**/api/v1/assistant/conversations/*/messages', async (route) => { if (route.request().method() === 'POST') await asked; await route.continue(); });
  await page.goto('/workspace/tasks');
  const column = await open(page);
  await column.getByRole('button', { name: 'Show me all delayed construction projects.' }).click();
  await expect(column.getByRole('textbox', { name: 'Your question' })).toBeFocused();
  const search = page.getByRole('main').getByRole('searchbox');
  await search.pressSequentially('rail');
  answer();
  await expect(column.getByText(/projects are delayed:/)).toBeVisible();
  await expect(column.getByText('The answer is complete')).toBeAttached();
  await expect(search).toBeFocused();
  await page.keyboard.press('i');
  await expect(search).toHaveValue('raili');
});

test('a proposal changes nothing until an administrator approves it', async ({ page, browser }) => {
  test.slow();
  const name = `Order the railings ${Date.now()}`, admin = await administrator();
  const assignee = () => saved(`SELECT u.full_name AS name FROM tasks t LEFT JOIN employees e ON e.id = t.assignee_id LEFT JOIN users u ON u.id = e.user_id WHERE t.name = '${name}'`).name;
  await admin.post('/tasks', { project: samples().project, name, deadline: daysFromNow(3) });
  await admin.end();
  await page.setViewportSize({ width: 1536, height: 860 });
  await office(page, 'manager');
  await page.goto('/workspace');
  const column = await open(page);
  await ask(page, `Give the task ${name} to Daniel Roy`);
  const slip = column.getByRole('article', { name: 'Give a task to someone else' });
  await expect(slip).toContainText('Waiting for an administrator');
  await expect(slip).toContainText('An administrator decides.');
  await expect(slip.getByRole('button')).toHaveCount(0);
  expect(assignee()).toBeNull();

  const boss = await another(browser);
  await office(boss.page);
  await boss.page.goto('/workspace');
  await boss.page.getByRole('link', { name: 'Assistant actions to approve' }).click();
  await expect(boss.page).toHaveURL('/workspace/ai-actions');
  const waiting = boss.page.getByRole('listitem').filter({ hasText: name });
  await expect(waiting).toContainText('Claire Tremblay');
  await accessible(boss.page);
  await waiting.getByRole('button', { name: 'Approve and carry out' }).click();
  await expect(waiting).toHaveCount(0);
  expect(assignee()).toBe('Daniel Roy');
  await boss.page.getByRole('button', { name: 'Log' }).click();
  await expect(boss.page.getByRole('row').filter({ hasText: name }).first()).toContainText('Done');
  await boss.end();

  // The manager hears of it without asking again.
  await expect(slip).toContainText('Done');
  await expect(slip).toContainText('Decided by');
  await page.getByRole('button', { name: /^Notifications/ }).click();
  await expect(page.getByRole('dialog').getByText(`Your proposal for ${name} was approved.`)).toBeVisible();
});

test('a report is saved with its figures and can be opened and printed', async ({ page }) => {
  await office(page);
  await page.goto('/workspace');
  await open(page);
  await ask(page, "Generate this week's construction report");
  await page.getByRole('article', { name: 'Construction report' }).getByRole('link', { name: 'Open' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Site report' })).toBeVisible();
  await expect(page.getByText('Written by the assistant.')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Late tasks' })).toBeVisible();
  await accessible(page);
  await page.emulateMedia({ media: 'print' });
  await expect(page.getByRole('navigation')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Print' })).toBeHidden();
  await expect(page.getByRole('heading', { level: 1, name: 'Site report' })).toBeVisible();
});

test('a client sends a remark that the assistant prepared, or does not', async ({ page }) => {
  const email = await newClient(page, `Ines Roy ${Date.now()}`);
  const remarks = () => saved(`SELECT count(*)::int AS n FROM complaints x JOIN clients c ON c.id = x.client_id JOIN users u ON u.id = c.user_id WHERE u.email = '${email}'`).n;
  await page.getByRole('navigation').first().getByRole('link', { name: 'Assistant' }).click();
  await ask(page, 'I want to send a remark about dust');
  const slip = page.getByRole('article', { name: 'Your remark' });
  await expect(slip).toContainText('Not sent yet');
  expect(remarks()).toBe(0);
  await accessible(page);
  await slip.getByRole('button', { name: 'Do not send' }).click();
  await expect(slip.getByRole('button')).toHaveCount(0);
  expect(remarks()).toBe(0);

  await page.getByRole('button', { name: 'New question' }).click();
  await ask(page, 'I want to send a remark about dust after all');
  await slip.getByRole('button', { name: 'Send', exact: true }).click();
  await expect(slip).toContainText('Done');
  expect(remarks()).toBe(1);
  await slip.getByRole('link').first().click();
  await expect(page.getByRole('heading', { level: 1, name: 'Dust on the balcony' })).toBeVisible();
  // Their assistant knows of their own projects only, and they have none.
  await page.goto('/portal/assistant');
  await ask(page, 'Show my projects');
  await expect(page.getByText('None.')).toBeVisible();
  await expect(page.getByText('Hillcrest House')).toHaveCount(0);
});

test.describe('when it cannot answer', () => {
  test.use({ expected: /the server responded with a status of|Failed to load resource|ERR_/ });

  const notSetUp = (page: Page) => page.route('**/api/v1/assistant', (route) => route.fulfill({ json: { configured: false, agents: ['general'] } }));

  test('without a key it says so, and offers nothing that would not work', async ({ page }) => {
    await notSetUp(page);
    await office(page);
    await page.goto('/workspace');
    await open(page);
    await expect(page.getByRole('heading', { name: /not set up/i })).toBeVisible();
    await expect(page.getByRole('textbox', { name: 'Your question' })).toHaveCount(0);
  });
  test('a client without an assistant is led to messages', async ({ page }) => {
    await notSetUp(page);
    await signIn(page, 'client@corbel.example', CLIENT);
    await expect(page.getByRole('navigation').first().getByRole('link', { name: 'Messages' })).toBeVisible();
    await expect(page.getByRole('navigation').first().getByRole('link', { name: 'Assistant' })).toHaveCount(0);
    await page.goto('/portal/assistant');
    await expect(page.getByRole('main').getByRole('link', { name: /message/i })).toHaveAttribute('href', '/portal/messages');
  });
  test('a question that did not arrive comes back into the field', async ({ page }) => {
    await office(page);
    await page.goto('/workspace');
    await open(page);
    await page.route('**/messages', (route) => route.abort());
    await ask(page, 'Which projects are delayed?');
    await expect(page.getByRole('alert')).toBeVisible();
    await expect(page.getByRole('textbox', { name: 'Your question' })).toHaveValue('Which projects are delayed?');
  });
});
