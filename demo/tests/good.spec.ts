import { expect, test } from '@playwright/test';
import { signIn } from './sign-in';

test.describe('Shop (good tests)', () => {
  test('rejects a wrong password', async ({ page }) => {
    await signIn(page, 'wrong');
    await expect(page.getByRole('status')).toHaveText('Wrong email or password');
  });

  test('lists every product with its price', async ({ page }) => {
    await signIn(page);
    await expect(page.getByRole('list', { name: 'Products' }).getByRole('listitem')).toHaveText([
      'Desk lamp $25',
      'Notebook $4',
      'Coffee mug $9',
    ]);
  });

  test('saves an order with the right total', async ({ page }) => {
    await signIn(page);
    await page.getByLabel('Product name').fill('Coffee mug');
    await page.getByLabel('Quantity').fill('7');
    await page.getByRole('button', { name: 'Place order' }).click();
    await expect(page.getByRole('status')).toHaveText('Thank you for your order');
    await page.getByRole('button', { name: 'Refresh orders' }).click();
    await expect(page.getByRole('list', { name: 'Orders' })).toContainText('7 x Coffee mug: $63');
  });
});
