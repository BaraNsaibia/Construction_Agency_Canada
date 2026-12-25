import { expect, test } from './helpers.ts';
import { ADMIN, BOSS, PASSWORD, accessible, change, emailed, fresh, invite, office, signIn } from './people.ts';

test('the administration is reached from the foot of the website, and left again', async ({ page }) => {
  await page.goto('/privacy');
  await page.getByRole('link', { name: 'Administration' }).click();
  await expect(page).toHaveURL('/login');
  await signIn(page, BOSS, ADMIN);
  await expect(page).toHaveURL('/workspace');
  await expect(page.getByRole('heading', { level: 1, name: 'Messages' })).toBeVisible();
  await page.goto('/login');
  await expect(page).toHaveURL('/workspace');
  await page.getByRole('link', { name: 'Français' }).click();
  await expect(page).toHaveURL('/fr/bureau');
  await expect(page.locator('html')).toHaveAttribute('lang', 'fr-CA');
  await page.getByRole('button', { name: 'Se déconnecter' }).click();
  await expect(page).toHaveURL('/fr/connexion');
  expect((await page.request.get('/api/v1/inbox')).status()).toBe(401);
});

test('a visitor finds no account to create and no client area', async ({ page }) => {
  for (const address of ['/register', '/portal', '/fr/portail', '/account', '/workspace/projects']) {
    await page.goto(address);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(address.startsWith('/fr') ? 'Cette page n’est pas sur les plans.' : 'This page is not on the drawings.');
  }
});

test('a demonstration without a mail service offers no form that needs an email', async ({ page }) => {
  await page.route('**/api/v1/public/site', async (route) => { const answer = await route.fetch(); await route.fulfill({ json: { ...await answer.json(), sends_email: false } }); });
  for (const [address, sentence, back] of [['/forgot-password', 'This demonstration sends no emails', 'Back to sign in'], ['/fr/mot-de-passe-oublie', 'Cette démonstration n’envoie aucun courriel', 'Retour à la connexion']]) {
    await page.goto(address);
    await expect(page.getByRole('main').getByText(sentence)).toBeVisible();
    await expect(page.getByRole('main').getByRole('textbox')).toHaveCount(0);
    await accessible(page);
    await page.getByRole('main').getByRole('link', { name: back }).click();
    await expect(page.getByRole('main').getByRole('textbox').first()).toBeVisible();
  }
});

test('an invited administrator chooses a password, changes it, and replaces a forgotten one, in French', async ({ page }) => {
  test.slow();
  const email = fresh('zoe');
  await page.goto(await invite('Zoé Roy', email, 'fr'));
  await expect(page).toHaveURL('/fr/nouveau-mot-de-passe');
  const fill = (label: string, value: string) => page.getByLabel(label, { exact: true }).fill(value), press = (name: string) => page.getByRole('button', { name }).click();
  await fill('Nouveau mot de passe', PASSWORD);
  await press('Enregistrer');
  await expect(page.getByText('Votre mot de passe est enregistré.')).toBeVisible();
  await fill('Courriel', email); await fill('Mot de passe', PASSWORD); await press('Se connecter');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Messages');

  await page.getByRole('link', { name: 'Mot de passe' }).click();
  await fill('Mot de passe actuel', PASSWORD); await fill('Nouveau mot de passe', 'une autre longue phrase'); await press('Changer le mot de passe');
  await expect(page.getByText('Votre mot de passe est modifié.')).toBeVisible();
  await expect(page.getByLabel('Nouveau mot de passe', { exact: true })).toHaveValue('');
  await press('Se déconnecter');

  await page.getByRole('link', { name: 'Mot de passe oublié?' }).click();
  await fill('Courriel', email); await press('Envoyer le lien');
  await expect(page.getByRole('heading', { name: 'Consultez vos courriels' })).toBeVisible();
  await page.goto((await emailed(email, 'une heure')).link);
  await fill('Nouveau mot de passe', 'encore une longue phrase'); await press('Enregistrer');
  await fill('Courriel', email); await fill('Mot de passe', 'encore une longue phrase'); await press('Se connecter');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Messages');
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
    await signIn(page, fresh('nobody'), 'not the password');
    await expect(page.getByRole('alert')).toHaveText('The email address or password is not correct.');
    await expect(page).toHaveURL('/login');
  });
  test('a weak password is explained and can be shown', async ({ page }) => {
    await office(page);
    await page.goto('/workspace/account');
    await page.getByLabel('Current password', { exact: true }).fill(ADMIN);
    const password = page.getByLabel('New password', { exact: true });
    await password.fill('short');
    await page.getByRole('button', { name: 'Change password' }).click();
    await expect(password).toHaveAccessibleDescription('Use at least 12 characters.');
    await page.getByRole('button', { name: 'Show: New password' }).click();
    await expect(password).toHaveAttribute('type', 'text');
  });
  test('without a session a message leads to the sign-in page', async ({ page }) => {
    await page.goto('/fr/bureau/messages/Q-1');
    await expect(page).toHaveURL('/fr/connexion');
    await expect(page.getByText('Votre session a pris fin.')).toHaveCount(0);
  });
  test('a session that ends while somebody reads leads to the sign-in page, and back to the same place', async ({ page }) => {
    const email = fresh('ends');
    await page.goto(await invite('Theo Lam', email, 'en'));
    await page.getByLabel('New password', { exact: true }).fill(PASSWORD);
    await page.getByRole('button', { name: 'Save password' }).click();
    await signIn(page, email, PASSWORD);
    await expect(page.getByRole('heading', { level: 1, name: 'Messages' })).toBeVisible();
    change(`DELETE FROM sessions WHERE user_id = (SELECT id FROM users WHERE email = '${email}')`);
    await page.getByRole('button', { name: 'Answered', exact: true }).click();
    await expect(page.getByText('Your session has ended.')).toBeVisible();
    await signIn(page, email, PASSWORD);
    await expect(page).toHaveURL('/workspace?show=answered');
  });
  test('a server that does not answer is said plainly', async ({ page }) => {
    await page.route('**/api/**', (r) => r.abort());
    await page.goto('/login');
    await signIn(page, BOSS, ADMIN);
    await expect(page.getByRole('alert')).toHaveText('We cannot reach our server right now. Please try again in a moment.');
  });
});

for (const path of ['/login', '/forgot-password', '/reset-password', '/fr/connexion', '/fr/nouveau-mot-de-passe']) {
  test(`${path} is accessible and fits a phone`, async ({ page }) => {
    await page.goto(path);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await accessible(page);
    await page.setViewportSize({ width: 360, height: 740 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  });
}
