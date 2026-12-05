import { test, expect } from '@playwright/test';
import { enterDemoGuest } from './helpers';

test('an invite made on one phone opens on another; the answer reaches the host; names stay private', async ({ page, browser, context, request }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await enterDemoGuest(page);
  await page.goto('/night/g2');
  await page.getByRole('button', { name: /Φτιάξε σύνδεσμο πρόσκλησης|Create invite link/ }).click();
  await page.getByRole('button', { name: /Αντιγραφή συνδέσμου|Copy link/ }).click();
  const link = await page.evaluate(() => navigator.clipboard.readText());
  const id = /\/i\/(inv_[a-f0-9]{24})/.exec(link)?.[1] as string;
  expect(id).toBeTruthy();
  // The server has the card: the «no server here» note never shows.
  await expect.poll(async () => (await request.get(`/api/invites/${id}`)).status(), { timeout: 15_000 }).toBe(200);
  await expect(page.getByText(/την απάντηση ως σύνδεσμο|answer back as a link/)).toHaveCount(0);
  const card = await (await request.get(`/api/invites/${id}`)).json();
  expect(JSON.stringify(card)).not.toMatch(/Σοφία|meetingPoint|lat|lng/);

  // Another phone opens even the plain link (no #fragment): the card comes from the server.
  const guest = await browser.newContext();
  const gp = await guest.newPage();
  await gp.goto(`/i/${id}`);
  await expect(gp.getByRole('heading', { level: 1 })).toContainText(/Πρόσκληση|Invitation/);
  await gp.getByRole('button', { name: /^Ίσως$|^Maybe$/ }).click();
  await gp.getByLabel(/Το όνομά σου|Your name/).fill('Ηλίας');
  await gp.getByRole('button', { name: /Στείλε απάντηση|Send answer/ }).click();
  await expect(gp.getByRole('status').filter({ hasText: /στάλθηκε|was sent/ })).toBeVisible();
  await guest.close();

  // Names: only with the host key.
  expect((await request.get(`/api/invites/${id}/responses`)).status()).toBe(403);
  expect((await request.get(`/api/invites/${id}/responses`, { headers: { 'X-Invite-Key': 'x'.repeat(48) } })).status()).toBe(403);
  // Nobody else can overwrite the card.
  const hijack = await request.put(`/api/invites/${id}`, { data: { card: { ...card.card, eventTitle: 'Αλλού' }, hostKey: 'y'.repeat(48) } });
  expect(hijack.status()).toBe(403);

  // The host's panel pulls the answer in.
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await expect(page.getByText(/Ηλίας · ίσως|Ηλίας · maybe/)).toBeVisible({ timeout: 25_000 });
});
