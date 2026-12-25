import AxeBuilder from '@axe-core/playwright';
import { request as http, type Page } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { expect } from './helpers.ts';

// Accounts of the throwaway test stack. See compose.test.yaml.
export const PASSWORD = 'blue crane over water', ADMIN = 'test-only-administrator', BOSS = 'admin@corbel.example';
const MAILBOX = 'http://127.0.0.1:8026/api/v1', SITE = 'http://localhost:4173';
const headers = { 'X-Corbel-Request': '1', Origin: SITE };

const unique = () => `${Date.now()}-${Math.floor(Math.random() * 1e6)}`;
export const fresh = (name: string) => `${name}-${unique()}@corbel.example`;

/** The newest message sent to an address that says a certain thing. */
export async function emailed(to: string, text: string): Promise<{ Subject: string; Text: string; link: string }> {
  const box = await http.newContext();
  let message = { Subject: '', Text: '' };
  await expect(async () => {
    const found = await (await box.get(`${MAILBOX}/search`, { params: { query: `to:"${to}" "${text}"` } })).json();
    expect(found.messages.length).toBeGreaterThan(0);
    message = await (await box.get(`${MAILBOX}/message/${found.messages[0].ID}`)).json();
  }).toPass({ timeout: 20_000 });
  await box.dispose();
  return { ...message, link: message.Text.match(/http:\/\/localhost:4173(\S+)/)?.[1] ?? '' };
}

export async function signIn(page: Page, email: string, password: string) {
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in' }).click();
}

let cookies: Awaited<ReturnType<ReturnType<Page['context']>['cookies']>> | undefined;
/** Signs in as the administrator, without the form. Once per worker, because the server limits how often anybody can sign in. */
export async function office(page: Page) {
  if (cookies) return page.context().addCookies(cookies);
  const r = await page.request.post('/api/v1/auth/login', { headers, data: { email: BOSS, password: ADMIN } });
  expect(r.ok(), await r.text()).toBe(true);
  cookies = await page.context().cookies();
}

const psql = (sql: string) => execFileSync('docker', ['exec', '-i', 'corbel-test-db-1', 'psql', '-U', 'corbel_owner', '-d', 'corbel', '-v', 'ON_ERROR_STOP=1', '-qAt'], { encoding: 'utf8', input: sql }).trim();
export const change = (sql: string) => psql(sql);
/** Questions of one sender, without the form, which takes only a few in an hour. Returns the sender's name and the newest reference. */
export function question(name: string, count = 1, text = 'Do you also build in winter?'): [name: string, reference: string] {
  const sender = `${name} ${unique()}`;
  const ids = psql(`INSERT INTO contact_submissions (name, email, message, created_at) SELECT '${sender}', 'sender@corbel.example', '${text} ' || n, now() - make_interval(mins => ${count} - n) FROM generate_series(1, ${count}) n RETURNING id`);
  return [sender, `Q-${ids.split('\n').at(-1)}`];
}
/** Another administrator, the way the documentation says. The invitation arrives by email. */
export async function invite(name: string, email: string, language: 'en' | 'fr') {
  execFileSync('docker', ['exec', 'corbel-test-api-1', 'python', '-m', 'app.first_admin', '--name', name, '--email', email, '--language', language], { stdio: ['ignore', 'ignore', 'inherit'] });
  return (await emailed(email, name)).link;
}

export const accessible = async (page: Page) => expect((await new AxeBuilder({ page }).analyze()).violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(', ')}`), page.url()).toEqual([]);
