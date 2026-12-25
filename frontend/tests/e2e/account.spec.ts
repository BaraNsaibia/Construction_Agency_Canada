import { expect, test } from './helpers.ts';
import { ADMIN, CLIENT, PASSWORD, accessible, emailed, fresh, signIn } from './people.ts';

test('a client registers, confirms by email, signs out and signs in again', async ({ page }) => {
  const email = fresh('new');
  await page.goto('/');
  await page.getByRole('link', { name: 'Client login' }).first().click();
  await page.getByRole('link', { name: 'Create an account' }).click();
  await page.getByLabel('Full name').fill('Inès Fortin');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByRole('heading', { name: 'Check your email' })).toBeVisible();

  await page.goto((await emailed(email)).link);
  await expect(page).toHaveURL('/confirm-email');
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Confirm and sign in' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Hello, Inès Fortin' })).toBeVisible();
  await expect(page.getByText('Once we open a project for you')).toBeVisible();
  // With nothing going on yet, the four ways to begin are there.
  for (const way of ['Write to us', 'Book an appointment', 'Request a quote', 'Report a problem']) await expect(page.getByRole('navigation', { name: 'What would you like to do?' }).getByRole('link', { name: way })).toBeVisible();

  await page.reload();
  await expect(page.getByRole('heading', { level: 1, name: 'Hello, Inès Fortin' })).toBeVisible();
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page).toHaveURL('/login');
  await signIn(page, email, PASSWORD);
  await expect(page).toHaveURL('/portal');
  await page.goto('/login');
  await expect(page).toHaveURL('/portal');
});

test('an administrator arrives in the workspace, also in French', async ({ page }) => {
  await signIn(page, 'admin@corbel.example', ADMIN);
  await expect(page).toHaveURL('/workspace');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await page.getByRole('link', { name: 'Français' }).first().click();
  await expect(page).toHaveURL('/fr/bureau');
  await expect(page.getByRole('link', { name: 'Demandes', exact: true }).first()).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('lang', 'fr-CA');
});

test('a demonstration without a mail service offers no form that needs an email', async ({ page }) => {
  await page.route('**/api/v1/public/site', async (route) => { const answer = await route.fetch(); await route.fulfill({ json: { ...await answer.json(), sends_email: false } }); });
  for (const [address, sentence, back] of [['/register', 'This demonstration sends no emails', 'Sign in'], ['/fr/mot-de-passe-oublie', 'Cette démonstration n’envoie aucun courriel', 'Se connecter']]) {
    await page.goto(address);
    await expect(page.getByRole('main').getByText(sentence)).toBeVisible();
    await expect(page.getByRole('main').getByRole('textbox')).toHaveCount(0);
    await accessible(page);
    await page.getByRole('main').getByRole('link', { name: back }).click();
    await expect(page.getByRole('main').getByRole('textbox').first()).toBeVisible();
  }
});

test('details, password and other devices', async ({ page, browser }) => {
  const email = fresh('devices');
  await page.request.post('/api/v1/auth/register', { headers: { 'X-Corbel-Request': '1', Origin: 'http://localhost:4173' }, data: { full_name: 'Theo Lam', email, password: PASSWORD } });
  await page.goto((await emailed(email)).link);
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Confirm and sign in' }).click();
  await page.getByRole('link', { name: 'Your details' }).click();
  await page.getByLabel('Company').fill('Lam Studio');
  await page.getByRole('button', { name: 'Save details' }).click();
  await expect(page.getByText('Your details are saved.')).toBeVisible();

  const elsewhere = await browser.newContext({ baseURL: 'http://localhost:4173' }), other = await elsewhere.newPage();
  await signIn(other, email, PASSWORD);
  await other.getByRole('link', { name: 'Your details' }).click();
  await expect(other.getByLabel('Company')).toHaveValue('Lam Studio');
  await page.reload();
  await page.getByRole('button', { name: /^End session/ }).click();
  await expect(page.getByRole('button', { name: /^End session/ })).toHaveCount(0);
  await other.reload();
  await expect(other.getByText('Your session has ended.')).toBeVisible();
  await elsewhere.close();

  await page.getByLabel('Current password', { exact: true }).fill(PASSWORD);
  await page.getByLabel('New password', { exact: true }).fill('a different phrase');
  await page.getByRole('button', { name: 'Change password' }).click();
  await expect(page.getByText('Your password is changed.')).toBeVisible();
  await expect(page.getByLabel('New password', { exact: true })).toHaveValue('');
});

test('a forgotten password is replaced through the emailed link, in French', async ({ page }) => {
  const email = fresh('oubli');
  await page.request.post('/api/v1/auth/register', { headers: { 'X-Corbel-Request': '1', Origin: 'http://localhost:4173' }, data: { full_name: 'Zoé Roy', email, password: PASSWORD, language: 'fr' } });
  await emailed(email);
  await page.goto('/fr/connexion');
  await page.getByRole('link', { name: 'Mot de passe oublié?' }).click();
  await page.getByLabel('Courriel').fill(email);
  await page.getByRole('button', { name: 'Envoyer le lien' }).click();
  await expect(page.getByRole('heading', { name: 'Consultez vos courriels' })).toBeVisible();
  await page.goto((await emailed(email, 2)).link);
  await expect(page).toHaveURL('/fr/nouveau-mot-de-passe');
  await page.getByLabel('Nouveau mot de passe', { exact: true }).fill('une autre longue phrase');
  await page.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(page.getByText('Votre mot de passe est enregistré.')).toBeVisible();
  await page.getByLabel('Courriel').fill(email);
  await page.getByLabel('Mot de passe', { exact: true }).fill('une autre longue phrase');
  await page.getByRole('button', { name: 'Se connecter' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Bonjour Zoé Roy');
});

test.describe('refusals', () => {
  // The browser itself logs each refused request.
  test.use({ expected: /the server responded with a status of (401|422|500|502)|ERR_FAILED/ });

  test('wrong password and empty fields are explained beside the form', async ({ page }) => {
    await page.goto('/login');
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page.getByLabel('Email')).toBeFocused();
    await expect(page.getByLabel('Email')).toHaveAccessibleDescription('Please fill in this field.');
    await accessible(page);
    await signIn(page, 'client@corbel.example', 'not the password');
    await expect(page.getByRole('alert')).toHaveText('The email address or password is not correct.');
    await expect(page).toHaveURL('/login');
  });
  test('a weak password is explained and can be shown', async ({ page }) => {
    await page.goto('/register');
    await page.getByLabel('Full name').fill('A');
    await page.getByLabel('Email').fill('not an address');
    const password = page.getByLabel('Password', { exact: true });
    await password.fill('short');
    await page.getByRole('button', { name: 'Create account' }).click();
    await expect(page.getByLabel('Email')).toHaveAccessibleDescription('Enter an address such as name@example.com.');
    await page.getByLabel('Email').fill(fresh('weak'));
    await page.getByRole('button', { name: 'Create account' }).click();
    await expect(password).toHaveAccessibleDescription('Use at least 12 characters.');
    await page.getByRole('button', { name: 'Show: Password' }).click();
    await expect(password).toHaveAttribute('type', 'text');
  });
  test('an account page without a session leads to sign in', async ({ page }) => {
    await page.goto('/fr/compte');
    await expect(page).toHaveURL('/fr/connexion');
    await expect(page.getByText('Votre session a pris fin.')).toBeVisible();
  });
  test('a server that does not answer is said plainly', async ({ page }) => {
    await page.route('**/api/**', (r) => r.abort());
    await signIn(page, 'client@corbel.example', CLIENT);
    await expect(page.getByRole('alert')).toHaveText('We cannot reach our server right now. Please try again in a moment.');
  });
});

for (const path of ['/login', '/register', '/forgot-password', '/reset-password', '/fr/inscription', '/fr/confirmer-courriel']) {
  test(`${path} is accessible and fits a phone`, async ({ page }) => {
    await page.goto(path);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await accessible(page);
    await page.setViewportSize({ width: 360, height: 740 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  });
}
