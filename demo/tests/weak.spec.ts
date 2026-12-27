import { expect, test } from '@playwright/test';
import { signIn } from './sign-in';

// Weak on purpose. These tests are green, but they stay green when the shop is broken.
test.describe('Shop (weak tests)', () => {
  test('shows the products', async ({ page }) => {
    await signIn(page);
    await expect(page.getByRole('heading', { name: 'Products' })).toBeVisible();
  });

  test('places an order', async ({ page }) => {
    await signIn(page);
    await page.getByLabel('Product name').fill('Notebook');
    await page.getByRole('button', { name: 'Place order' }).click();
    await expect(page.getByRole('status')).toBeAttached();
  });

  test('refreshes the orders', async ({ page }) => {
    await signIn(page);
    await page.getByRole('button', { name: 'Refresh orders' }).click();
    await expect(page.getByRole('heading', { name: 'Orders' })).toBeVisible();
  });
});
