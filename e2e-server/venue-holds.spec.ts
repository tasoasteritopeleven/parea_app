import { test, expect } from '@playwright/test';
import { enterDemoGuest } from './helpers';

test('the venue confirms the group’s seats through a link, without an account; the host sees it and members mark payment', async ({ page, browser, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await enterDemoGuest(page);
  await page.goto('/night/g2');
  const panel = page.getByRole('region', { name: /Εισιτήρια ομάδας|Group tickets/ });
  await panel.getByRole('button', { name: /Κράτησε \d+ θέσ(?:η|εις) μαζί|Hold \d+ seats? together/ }).click();
  await expect(panel.getByRole('status')).toContainText(/Περιμένουμε τον χώρο|Waiting for the venue/);
  await panel.getByRole('button', { name: /^Αντιγραφή$|^Copy$/ }).click();
  const link = await page.evaluate(() => navigator.clipboard.readText());
  expect(link).toMatch(/\/venue\/hold_[a-f0-9]{24}#k=[A-Za-z0-9_-]+$/);

  // The box office: another browser, no account.
  const venue = await browser.newContext();
  const vp = await venue.newPage();
  // A cut link (wrong key) shows nothing of the request.
  await vp.goto(link.replace(/#k=.*/, '#k=wrongwrongwrongwrong'));
  await expect(vp.getByRole('status').filter({ hasText: /δεν ισχύει|not valid/ })).toBeVisible();
  await vp.goto(link);
  await expect(vp.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(vp.getByText(/Αίτημα κράτησης θέσεων|Seat hold request/)).toBeVisible();
  await vp.getByLabel(/Σημείωση για την ομάδα|Note for the group/).fill('Στο όνομα Alex · κωδικός 4821');
  await vp.getByRole('button', { name: /Επιβεβαίωση θέσεων|Confirm seats/ }).click();
  await expect(vp.getByRole('status').filter({ hasText: /Επιβεβαιώθηκε|Confirmed/ })).toBeVisible();
  await venue.close();

  // The host's phone learns it when it comes back to the app.
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await expect(panel.getByText(/Ο χώρος επιβεβαίωσε τις θέσεις|The venue confirmed the seats/)).toContainText('κωδικός 4821', { timeout: 20_000 });
  await panel.getByRole('button', { name: /Πλήρωσα το μερίδιό μου|I paid my share/ }).click();
  await expect(panel.getByRole('status')).toContainText(/Πλήρωσαν 1 από|1 of .* have paid/);
});
