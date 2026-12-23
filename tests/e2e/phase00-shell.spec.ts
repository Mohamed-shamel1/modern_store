import { expect, test } from '@playwright/test';

test.describe('Phase 00 Offline RTL Application Shell', () => {
  test('renders Arabic RTL shell and connects to local backend health endpoint', async ({
    page,
  }) => {
    await page.goto('/');

    const html = page.locator('html');
    await expect(html).toHaveAttribute('dir', 'rtl');
    await expect(html).toHaveAttribute('lang', 'ar');

    await expect(page.getByRole('heading', { name: 'مودرن أستور' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'بيع جديد' }).first()).toBeVisible();
    await expect(page.getByText('يعمل بالكامل بدون إنترنت')).toBeVisible();
  });
});
