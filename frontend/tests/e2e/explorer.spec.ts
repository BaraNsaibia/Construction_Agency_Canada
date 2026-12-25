import { expect, test } from './helpers.ts';

test('a part can be picked in the model and in the list', async ({ page }) => {
  await page.goto('/explore/hillcrest');
  const canvas = page.locator('.explorer-model canvas');
  await expect(canvas).toBeVisible();
  await expect(page.getByText('Loading the model')).toBeHidden();
  await page.waitForTimeout(1200);
  const box = (await canvas.boundingBox())!;
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await expect(page.locator('.parts [aria-pressed=true]')).toHaveCount(1);
  await page.getByRole('button', { name: 'Clear selection' }).click();
  await page.getByRole('searchbox').fill('stair');
  await expect(page.locator('.parts button')).toHaveCount(2);
  await page.getByRole('button', { name: /ST-1/ }).click();
  await expect(page.getByText('Connects two floors.')).toBeVisible();
});

test('choosing a part on a hidden level shows that level again', async ({ page }) => {
  await page.goto('/explore/hillcrest');
  const show = page.getByRole('combobox', { name: 'Show' });
  await show.selectOption({ label: 'Up to Ground floor' });
  await page.getByRole('button', { name: /J-HOUSE-2$/ }).click();
  await expect(show).toHaveValue('2');
});

test('views and separated levels change the picture', async ({ page }) => {
  await page.goto('/explore/maple-row');
  await page.waitForTimeout(2500);
  const shot = () => page.locator('.explorer-model').screenshot();
  const first = await shot();
  await page.getByRole('button', { name: 'Above' }).click();
  await page.waitForTimeout(1800);
  const above = await shot();
  expect(above.equals(first)).toBe(false);
  await page.getByRole('checkbox', { name: 'Separate the levels' }).check();
  await page.getByRole('button', { name: 'Front', exact: true }).click();
  await page.waitForTimeout(1800);
  expect((await shot()).equals(above)).toBe(false);
});

test.describe('with a damaged file', () => {
  test.use({ expected: /fieldstone\.glb/ });
  test('a model that fails to load can be tried again', async ({ page }) => {
  let fail = true;
  await page.route(/fieldstone\.glb/, (route) => (fail ? route.fulfill({ status: 200, body: 'not a model' }) : route.continue()));
  await page.goto('/explore/fieldstone');
  await expect(page.getByText('The model could not be loaded')).toBeVisible();
  fail = false;
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.locator('.explorer-model canvas')).toBeVisible();
});
});
