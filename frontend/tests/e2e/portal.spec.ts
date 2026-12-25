import { createHash } from 'node:crypto';
import { expect, test } from './helpers.ts';
import { CLIENT, PASSWORD, accessible, administrator, emailed, newClient, samples, saved, signIn } from './people.ts';

const PDF = Buffer.from('%PDF-1.4\n1 0 obj<</Type/Catalog>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n');
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
const reference = async (text: Promise<string | null>) => (await text)!.match(/(REQ|REM)-\d{4}-\d{4}/)![0];

test('a request is sent in four steps, stored whole, answered live and followed to its decision', async ({ page }) => {
  const email = await newClient(page, 'Nora Petit');
  await page.getByRole('link', { name: 'Request a quote' }).click();

  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByLabel('Service')).toBeFocused();
  await expect(page.getByLabel('Service')).toHaveAccessibleDescription('Please fill in this field.');
  await page.getByLabel('Service').selectOption('renovation');
  await page.getByLabel('What kind of house').fill('Triplex');
  await page.getByLabel('Describe your project').fill('New kitchen on two floors.\nThe bearing wall must go.');
  await page.getByLabel('Anything else').fill('Tenants stay on the ground floor.');
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByRole('heading', { name: 'Where and when?' })).toBeFocused();

  // What was typed survives a reload.
  await page.reload();
  await expect(page.getByText('We kept your answers from earlier.')).toBeVisible();
  await expect(page.getByLabel('What kind of house')).toHaveValue('Triplex');
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByLabel('Project location').fill('Verdun, Quebec');
  await page.getByLabel('When would you like to start?').fill('2020-01-01');
  await page.getByLabel('Budget').fill('about ten');
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByLabel('When would you like to start?')).toHaveAccessibleDescription('This date has already passed.');
  await expect(page.getByLabel('Budget')).toHaveAccessibleDescription('This value is not accepted.');
  await page.getByLabel('When would you like to start?').fill('2030-05-01');
  await page.getByLabel('Budget').fill('$85,000.50');
  await page.getByLabel('Day', { exact: false }).fill('2030-02-05');
  await page.getByLabel('Time', { exact: false }).fill('14:30');
  await page.getByRole('button', { name: 'Continue' }).click();

  await expect(page.getByLabel('Contact name')).toHaveValue('Nora Petit');
  await page.getByLabel('Phone').fill('+1 514-555-0101');
  await page.getByLabel('Add files').setInputFiles([
    { name: 'Plan du rez-de-chaussée.pdf', mimeType: 'application/pdf', buffer: PDF }, { name: 'kitchen.png', mimeType: 'image/png', buffer: PNG }, { name: 'notes.exe', mimeType: 'application/octet-stream', buffer: PNG },
  ]);
  await expect(page.getByText('This type of file is not accepted')).toBeVisible();
  await page.getByRole('button', { name: 'Remove notes.exe' }).click();
  await page.getByLabel('Add files').setInputFiles(Array.from({ length: 19 }, (_, i) => ({ name: `extra-${i}.png`, mimeType: 'image/png', buffer: PNG })));
  await expect(page.getByText('You can add at most 20 files here.')).toBeVisible();
  for (let i = 0; i < 18; i++) await page.getByRole('button', { name: /^Remove extra-/ }).first().click();
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByText('$85,001')).toBeVisible();
  await expect(page.getByText('kitchen.png')).toBeVisible();
  await accessible(page);
  await page.getByRole('button', { name: 'Send request' }).click();

  await expect(page.getByRole('heading', { name: 'We have your request' })).toBeVisible();
  const ref = await reference(page.getByText('Your reference is').textContent());
  await expect(page.getByText('Saved', { exact: true })).toHaveCount(2);

  const row = saved(`SELECT r.*, s.code AS service, u.email AS owner, (SELECT count(*) FROM notifications n JOIN users a ON a.id = n.user_id JOIN roles x ON x.id = a.role_id WHERE x.code = 'ADMIN' AND n.params->>'reference' = r.reference) AS told
    FROM service_requests r JOIN services s ON s.id = r.service_id JOIN clients c ON c.id = r.client_id JOIN users u ON u.id = c.user_id WHERE r.reference = '${ref}'`);
  expect(row).toMatchObject({ status: 'NEW', service: 'renovation', owner: email, contact_name: 'Nora Petit', contact_email: email, contact_phone: '+1 514-555-0101', construction_type: 'Triplex', location: 'Verdun, Quebec', description: 'New kitchen on two floors.\nThe bearing wall must go.', additional_requirements: 'Tenants stay on the ground floor.', estimated_budget: 85000.5, desired_start: '2030-05-01', told: 1 });
  expect(new Date(row.preferred_appointment as string).toISOString()).toBe('2030-02-05T19:30:00.000Z');
  const file = saved(`SELECT original_name, mime_type, encode(sha256, 'hex') AS sum FROM documents d JOIN service_requests r ON r.id = d.request_id WHERE r.reference = '${ref}' AND mime_type = 'application/pdf'`);
  expect(file).toEqual({ original_name: 'Plan du rez-de-chaussée.pdf', mime_type: 'application/pdf', sum: createHash('sha256').update(PDF).digest('hex') });
  expect((await emailed(email, 2)).Text).toContain(ref);

  // The office asks something. The open page learns of it by itself.
  await page.getByRole('link', { name: 'Home' }).click();
  await expect(page.getByText('Nothing needs your answer today.')).toBeVisible();
  const office = await administrator();
  await office.post(`/requests/${ref}/status`, { status: 'INFO_REQUESTED', message: 'Is the wall made of brick?' });
  await expect(page.getByText('We have a question about your request for Verdun, Quebec.').first()).toBeVisible();
  // It can be answered without leaving the page.
  await page.getByRole('button', { name: 'Answer: Verdun, Quebec' }).click();
  await expect(page.getByRole('dialog').getByText('Is the wall made of brick?').first()).toBeVisible();
  await accessible(page);
  await page.getByLabel('Your message').fill('Yes, brick.');
  await page.getByRole('button', { name: 'Send message' }).click();
  await expect(page.getByRole('list').getByText('Yes, brick.')).toBeVisible();
  await expect(page.getByLabel('Your message')).toHaveValue('');
  await page.getByRole('link', { name: 'Open the whole conversation' }).click();
  await expect(page).toHaveURL(`/portal/requests/${ref}#messages`);
  await expect(page.getByRole('list').getByText('Yes, brick.')).toBeVisible();
  await expect(page.getByText('Under review').first()).toBeVisible();
  expect(saved(`SELECT status FROM service_requests WHERE reference = '${ref}'`)).toEqual({ status: 'UNDER_REVIEW' });

  const download = page.waitForEvent('download');
  await page.getByRole('link', { name: 'Download: Plan du rez-de-chaussée' }).click();
  expect((await download).suggestedFilename()).toBe('Plan du rez-de-chaussée.pdf');

  await page.getByRole('button', { name: 'Withdraw this request' }).click();
  await accessible(page);
  await page.getByRole('dialog').getByRole('button', { name: 'Withdraw this request' }).click();
  await expect(page.getByText('This conversation is closed.')).toBeVisible();
  expect(saved(`SELECT status FROM service_requests WHERE reference = '${ref}'`)).toEqual({ status: 'CANCELLED' });
  await office.end();
});

test.describe('two people want the same time', () => {
  test.use({ expected: /the server responded with a status of 409/ });
  test('only the first gets it, then moves and cancels', async ({ page, browser }) => {
    test.setTimeout(90_000);
    await newClient(page, 'First Person');
    const context = await browser.newContext({ baseURL: 'http://localhost:4173' }), rival = await context.newPage();
    await newClient(rival, 'Second Person');
    const choose = async (p: typeof page) => {
      await p.goto('/portal/appointments/new');
      await p.getByRole('radio', { name: 'Architecture consultation' }).check();
      await p.getByRole('button', { name: 'Next month' }).click();
      await p.getByRole('button', { name: 'Next month' }).click();
      await p.getByRole('button', { name: /, \d+ free times?$/ }).last().click();
      const times = p.getByRole('group', { name: /^Free times on/ }).getByRole('button');
      const name = (await times.first().textContent())!;
      await times.first().click();
      return name;
    };
    const time = await choose(page);
    expect(await choose(rival)).toBe(time);
    await accessible(page);
    await page.getByLabel('What would you like to discuss?').fill('First sketches');
    await page.getByRole('button', { name: 'Ask for this appointment' }).click();
    await expect(page.getByRole('heading', { name: 'We hold this time for you' })).toBeVisible();
    await rival.getByRole('button', { name: 'Ask for this appointment' }).click();
    // Architects are few: the same person cannot be in two places.
    await expect(rival.getByRole('alert').getByText('This time is no longer free.')).toBeVisible();
    await expect(rival.getByRole('group', { name: /^Free times on/ }).getByRole('button', { name: time, exact: true })).toHaveCount(0);
    await context.close();

    await page.getByRole('link', { name: 'See my appointments' }).click();
    await expect(page.getByText('To be confirmed')).toBeVisible();
    await page.getByRole('link', { name: /^Move: Architecture consultation/ }).click();
    await page.getByRole('button', { name: 'Next month' }).click();
    await page.getByRole('button', { name: /, \d+ free times?$/ }).last().click();
    await page.getByRole('group', { name: /^Free times on/ }).getByRole('button').last().click();
    await page.getByRole('button', { name: 'Move to this time' }).click();
    await page.getByRole('link', { name: 'See my appointments' }).click();
    await expect(page.getByText('Moved to another time')).toBeVisible();

    const move = await page.getByRole('link', { name: /^Move: / }).getAttribute('href');
    const ref = move!.match(/RES-\d{4}-\d{4}/)![0], office = await administrator();
    await office.post(`/reservations/${ref}/confirm`, { message: 'Bring your sketches.' });
    await expect(page.getByText('Bring your sketches.')).toBeVisible();
    await expect(page.getByText('Confirmed', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: /^Cancel: / }).click();
    await page.getByRole('dialog').getByLabel('Reason').fill('Ill');
    await page.getByRole('dialog').getByRole('button', { name: 'Cancel appointment' }).click();
    await expect(page.getByText('You asked us to cancel this')).toBeVisible();
    expect(saved(`SELECT status, cancellation_reason FROM reservations WHERE reference = '${ref}'`)).toEqual({ status: 'CONFIRMED', cancellation_reason: 'Ill' });
    await office.post(`/reservations/${ref}/cancel`, {});
    await expect(page.getByText('Cancelled', { exact: true }).first()).toBeVisible();
    await office.end();
  });
});

test.describe('from an email, without a session', () => {
  test.use({ expected: /the server responded with a status of 401/ });
  test('a remark with a photo is stored and followed step by step, in French', async ({ page }) => {
    const email = await newClient(page, 'Luc Morin', 'fr');
    await expect(page).toHaveURL('/fr/portail');
    await page.getByRole('link', { name: 'Remarques' }).click();
    await page.getByRole('link', { name: 'Écrire une remarque' }).click();
    await page.getByLabel('De quoi s’agit-il?').selectOption('TECHNICAL_ISSUE');
    await page.getByLabel('Objet').fill('Porte qui coince');
    await page.getByLabel('Que s’est-il passé?').fill('La porte d’entrée frotte.');
    await page.getByLabel('Ajouter des fichiers').setInputFiles({ name: 'porte.png', mimeType: 'image/png', buffer: PNG });
    await page.getByRole('button', { name: 'Envoyer la remarque' }).click();
    await expect(page.getByText('Enregistré', { exact: true })).toBeVisible();
    const ref = await reference(page.getByText('Votre référence est').textContent());
    expect(saved(`SELECT category, subject, description, status, (SELECT count(*) FROM documents d WHERE d.complaint_id = c.id) AS files FROM complaints c WHERE reference = '${ref}'`))
      .toEqual({ category: 'TECHNICAL_ISSUE', subject: 'Porte qui coince', description: 'La porte d’entrée frotte.', status: 'NEW', files: 1 });

    await page.getByRole('link', { name: 'Ouvrir la remarque' }).click();
    await expect(page.locator('[aria-current=step]')).toContainText('Reçue');
    const office = await administrator();
    await office.post(`/complaints/${ref}/status`, { status: 'UNDER_REVIEW', version: 1 });
    await office.post(`/complaints/${ref}/messages`, { body: 'Nous passons jeudi.' });
    await expect(page.locator('[aria-current=step]')).toContainText('À l’étude');
    await expect(page.getByText('Nous passons jeudi.')).toBeVisible();
    await office.end();
    // The link in the email leads here, also through signing in.
    const message = await emailed(email, 4);
    expect(message.link).toBe(`/fr/portail/remarques/${ref}`);
    await page.getByRole('button', { name: 'Se déconnecter' }).click();
    await expect(page).toHaveURL('/fr/connexion');
    await page.goto(message.link);
    await page.locator('input[name=email]').fill(email);
    await page.locator('input[name=password]').fill(PASSWORD);
    await page.getByRole('button', { name: 'Se connecter' }).click();
    await expect(page).toHaveURL(message.link);
    await expect(page.getByRole('heading', { level: 1, name: 'Porte qui coince' })).toBeVisible();
  });
});

test.describe('records of someone else', () => {
  test.use({ expected: /the server responded with a status of 404/ });
  test('look exactly as if they did not exist', async ({ page }) => {
    const their = samples();
    await newClient(page, 'Curious Person');
    for (const path of [`/portal/projects/${their.project}`, `/portal/requests/${their.request}`, `/portal/remarks/${their.remark}`, '/portal/requests/REQ-2099-9999']) {
      await page.goto(path);
      await expect(page.getByRole('heading', { level: 1 })).toHaveText('We cannot find this page');
    }
    await expect(page.getByText('Hillcrest House')).toHaveCount(0);
  });
});

test('every page is accessible and fits a phone, in both languages', async ({ page }) => {
  test.setTimeout(180_000);
  await signIn(page, 'client@corbel.example', CLIENT);
  await expect(page.getByRole('heading', { name: /^Hillcrest House is \d+% complete$/ })).toBeVisible();
  await expect(page.getByText('Budget')).toHaveCount(0);
  const own = samples(), paths = {
    en: ['/portal', '/portal/projects', `/portal/projects/${own.project}`, '/portal/requests', '/portal/requests/new', `/portal/requests/${own.request}`, '/portal/appointments', '/portal/appointments/new', `/portal/appointments/${own.reservation}/move`, '/portal/remarks', '/portal/remarks/new', `/portal/remarks/${own.remark}`, '/portal/documents', '/portal/messages', '/portal/assistant', '/account'],
    fr: ['/fr/portail', `/fr/portail/projets/${own.project}`, `/fr/portail/demandes/${own.request}`, '/fr/portail/demandes/nouvelle', '/fr/portail/rendez-vous', '/fr/portail/rendez-vous/nouveau', `/fr/portail/remarques/${own.remark}`, '/fr/portail/documents', '/fr/portail/messages', '/fr/portail/assistant', '/fr/compte'],
  };
  for (const path of [...paths.en, ...paths.fr]) {
    await page.setViewportSize({ width: 1440, height: 860 });
    await page.goto(path);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(page.getByText(/^(Loading|Chargement|Looking for|Recherche des)/)).toHaveCount(0);
    await page.waitForTimeout(900);
    await accessible(page);
    await page.setViewportSize({ width: 360, height: 740 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), path).toBeLessThanOrEqual(0);
  }
  await page.getByRole('button', { name: 'Menu' }).click();
  await accessible(page);
  await page.getByRole('dialog').getByRole('link', { name: 'Projets' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page).toHaveURL('/fr/portail/projets');
  await page.getByRole('button', { name: /^Notifications/ }).click();
  await expect(page.getByRole('dialog').getByRole('listitem').first()).toBeVisible();
  await accessible(page);
});

test('from the first page of a phone, a client writes to the team, books and finds the house', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page, 'client@corbel.example', CLIENT);
  const own = samples(), bar = page.getByRole('navigation', { name: 'Most used pages' }), words = `Which door stays open? ${Date.now()}`;
  await page.getByRole('button', { name: 'Write to us' }).click();
  await expect(page.getByLabel('What is it about?')).toHaveValue(`project|${own.project}`);
  await page.getByLabel('Your message').fill(words);
  await page.getByRole('button', { name: 'Send message' }).click();
  await expect(page.getByRole('dialog').getByRole('list').getByText(words)).toBeVisible();
  expect(saved(`SELECT p.reference FROM messages m JOIN projects p ON p.id = m.project_id WHERE m.body = '${words}'`)).toEqual({ reference: own.project });
  // Another subject shows another conversation.
  await page.getByLabel('What is it about?').selectOption({ index: 1 });
  await expect(page.getByRole('dialog').getByText(words)).toHaveCount(0);
  await page.keyboard.press('Escape');

  await bar.getByRole('link', { name: 'Appointments' }).click();
  await expect(page).toHaveURL('/portal/appointments');
  await expect(bar.getByRole('link', { name: 'Appointments' })).toHaveAttribute('aria-current', 'page');
  await bar.getByRole('link', { name: 'Project', exact: true }).click();
  await expect(page).toHaveURL(`/portal/projects/${own.project}`);
  await page.getByRole('navigation', { name: 'On this page' }).getByRole('link', { name: 'Documents' }).click();
  await expect(page.getByRole('heading', { name: 'Documents' })).toBeInViewport();
  await page.goto('/portal');
  await page.getByRole('link', { name: 'Report a problem' }).click();
  await expect(page.getByLabel('What is it?')).toHaveValue('PROJECT_PROBLEM');
});

test('a visitor sends a request and a question from the website', async ({ page }) => {
  const email = `visitor-${Date.now()}@corbel.example`;
  await page.goto('/#request');
  await page.getByRole('button', { name: 'Send request' }).click();
  await expect(page.getByLabel('Full name')).toBeFocused();
  await page.getByLabel('Full name').fill('Sam Visitor');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Service').selectOption('extensions');
  await page.getByLabel('Project location').fill('Gatineau');
  await page.getByLabel('What do you need?').fill('A garage beside the house.');
  await page.getByRole('button', { name: 'Send request' }).click();
  await expect(page.getByRole('heading', { name: 'We have your request' })).toBeFocused();
  const ref = await reference(page.getByText('Your reference is').textContent());
  expect(saved(`SELECT client_id, contact_name, contact_email, contact_phone, location, description, status FROM service_requests WHERE reference = '${ref}'`))
    .toEqual({ client_id: null, contact_name: 'Sam Visitor', contact_email: email, contact_phone: null, location: 'Gatineau', description: 'A garage beside the house.', status: 'NEW' });
  expect((await emailed(email)).Text).toContain(ref);

  await page.getByRole('button', { name: 'Write something else' }).click();
  await page.getByRole('button', { name: 'A question' }).click();
  await page.getByLabel('Your question').fill('Do you work in winter?');
  await page.getByRole('button', { name: 'Send question' }).click();
  await expect(page.getByRole('heading', { name: 'We have your question' })).toBeVisible();
  expect(saved(`SELECT name, message FROM contact_submissions WHERE email = '${email}'`)).toEqual({ name: 'Sam Visitor', message: 'Do you work in winter?' });

  // An account with the same address, once confirmed, holds the earlier request.
  await newClient(page, 'Sam Visitor', 'en', email, 1);
  await page.getByRole('link', { name: 'Gatineau', exact: true }).click();
  await expect(page).toHaveURL(`/portal/requests/${ref}`);
});
