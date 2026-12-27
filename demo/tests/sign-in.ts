import { expect, type Page } from '@playwright/test';

export async function signIn(page: Page, password = 'demo'): Promise<void> {
  await page.goto('/login');
  await page.getByLabel('Email').fill('demo@example.com');
  await page.getByLabel('Password').fill(password); // audit-ignore: the public password of the demo shop
  await page.getByRole('button', { name: 'Sign in' }).click();
  if (password === 'demo') await expect(page.getByRole('heading', { name: 'Shop' })).toBeVisible();
}
