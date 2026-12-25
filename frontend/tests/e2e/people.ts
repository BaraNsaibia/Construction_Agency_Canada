import AxeBuilder from '@axe-core/playwright';
import { request as http, type APIRequestContext, type Browser, type Page } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { expect } from './helpers.ts';

// Accounts of the throwaway test stack. See compose.test.yaml.
export const PASSWORD = 'blue crane over water', CLIENT = 'test-only-client', ADMIN = 'test-only-administrator';
const MAILBOX = 'http://127.0.0.1:8026/api/v1', SITE = 'http://localhost:4173';
export const headers = { 'X-Corbel-Request': '1', Origin: SITE };

export const fresh = (name: string) => `${name}-${Date.now()}-${Math.floor(Math.random() * 1e6)}@corbel.example`;

/** References of the sample records. They carry the year in which the database was filled. */
export function samples() {
  const newest = (table: string, more = '') => `(SELECT reference FROM ${table} WHERE is_demonstration ${more} ORDER BY id DESC LIMIT 1)`;
  return saved(`SELECT (SELECT reference FROM projects WHERE slug = 'hillcrest') AS project, ${newest('service_requests')} AS request, ${newest('complaints')} AS remark, ${newest('reservations')} AS reservation`) as Record<'project' | 'request' | 'remark' | 'reservation', string>;
}

/** The newest message sent to an address, once there are enough of them. */
export async function emailed(to: string, count = 1): Promise<{ Subject: string; Text: string; link: string }> {
  const box = await http.newContext();
  let message = { Subject: '', Text: '' }, link = '';
  await expect(async () => {
    const found = await (await box.get(`${MAILBOX}/search`, { params: { query: `to:"${to}"` } })).json();
    expect(found.messages.length).toBeGreaterThanOrEqual(count);
    message = await (await box.get(`${MAILBOX}/message/${found.messages[0].ID}`)).json();
    link = message.Text.match(/http:\/\/localhost:4173(\S+)/)?.[1] ?? '';
  }).toPass({ timeout: 20_000 });
  await box.dispose();
  return { ...message, link };
}

export async function signIn(page: Page, email: string, password: string) {
  if (!page.url().endsWith('/login')) await page.goto('/login');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in' }).click();
}

/** Registers someone and leaves the page signed in, on the portal's home page. */
export async function newClient(page: Page, name: string, language = 'en', email = fresh('client'), already = 0) {
  expect((await page.request.post('/api/v1/auth/register', { headers, data: { full_name: name, email, password: PASSWORD, language } })).ok()).toBe(true);
  await page.goto((await emailed(email, already + 1)).link);
  await page.locator('input[name=password]').fill(PASSWORD);
  await page.locator('form button[type=submit]').click();
  await expect(page.getByRole('heading', { level: 1 })).toContainText(name);
  return email;
}

const sessions = new Map<string, Awaited<ReturnType<ReturnType<Page['context']>['cookies']>>>();
/** An administrator who works through the API, for what a test needs but does not look at. */
export async function administrator(): Promise<{ post: (path: string, data: unknown) => Promise<void>; end: () => Promise<void> }> {
  const context: APIRequestContext = await http.newContext({ baseURL: SITE, extraHTTPHeaders: headers, storageState: { cookies: sessions.get('admin') ?? [], origins: [] } });
  const post = async (path: string, data: unknown) => { const r = await context.post(`/api/v1${path}`, { data }); expect(r.ok(), `${path}: ${r.status()} ${await r.text()}`).toBe(true); };
  if (!sessions.has('admin')) { await post('/auth/login', { email: 'admin@corbel.example', password: ADMIN }); sessions.set('admin', (await context.storageState()).cookies); }
  return { post, end: () => context.dispose() };
}

const psql = (sql: string) => execFileSync('docker', ['exec', 'corbel-test-db-1', 'psql', '-U', 'corbel_owner', '-d', 'corbel', '-v', 'ON_ERROR_STOP=1', '-Atc', sql], { encoding: 'utf8' }).trim();
/** Puts a record in a state that takes weeks to reach, such as a date long past. */
export const change = (sql: string) => void psql(sql);
/** What the database really holds. One row, as JSON. */
export function saved(sql: string) {
  const text = psql(`SELECT row_to_json(r) FROM (${sql}) r`);
  expect(text.split('\n')).toHaveLength(1);
  return JSON.parse(text || 'null') as Record<string, unknown>;
}

export const accessible = async (page: Page) => expect((await new AxeBuilder({ page }).analyze()).violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(', ')}`), page.url()).toEqual([]);

/** Signs in as somebody of the team, without the form. Once per worker, because the server limits how often anybody can sign in. */
export async function office(page: Page, who: 'admin' | 'manager' | 'site' = 'admin') {
  const known = sessions.get(who);
  if (known) return page.context().addCookies(known);
  const r = await page.request.post('/api/v1/auth/login', { headers, data: { email: `${who}@corbel.example`, password: who === 'admin' ? ADMIN : CLIENT } });
  expect(r.ok(), await r.text()).toBe(true);
  sessions.set(who, await page.context().cookies());
}
/** Someone else, in a browser of their own. */
export async function another(browser: Browser) {
  const context = await browser.newContext({ baseURL: 'http://localhost:4173' });
  return { page: await context.newPage(), end: () => context.close() };
}
/** Finds a record in a search field and chooses it. */
export async function pick(page: Page, label: string, text: string) {
  const box = page.getByRole('combobox', { name: label });
  await box.click();
  await box.fill(text);
  await page.getByRole('option', { name: new RegExp(text) }).first().click();
}
