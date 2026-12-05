import { test, expect } from '@playwright/test';
import { asDemoUser, enterDemoGuest, persistedState } from './helpers';

type State = {
  currentUserId?: string;
  users?: { id: string; connections?: string[] }[];
  notifications?: { messageGr?: string; forUserId?: string }[];
};

/** Alex's connections as persisted on this device. */
const myConnections = (s: State) => s.users?.find((u) => u.id === s.currentUserId)?.connections ?? [];

test('«Ξανά μαζί» across devices: marks stay private, a match reaches both, once', async ({ page, request }) => {
  await enterDemoGuest(page); // Alex (u1)
  await page.goto('/history/feedback/e4');
  await page.getByRole('button', { name: /Ωραία|Good/ }).first().click();
  for (const name of ['Elena', 'Nikos']) {
    const chip = page.getByRole('button', { name: new RegExp(name) }).first();
    await chip.click();
    await expect(chip).toHaveAttribute('aria-pressed', 'true');
  }
  await page.getByRole('button', { name: /^Αποστολή$|^Send$/ }).click();
  // Nobody has marked Alex on the server yet: nothing is revealed, and the app says it works across devices.
  await expect(page.getByText(/ακόμα κι αν το πουν αργότερα|even if they say so later/)).toBeVisible();

  // Alex's marks never leave the server: Nikos and Elena see nothing.
  for (const id of ['u3', 'u4']) {
    const r = await request.get('/api/see-again/matches', { headers: asDemoUser(id) });
    expect(r.status()).toBe(200);
    expect((await r.json()).matches).toEqual([]);
  }
  // Without an identity, nothing at all.
  expect((await request.get('/api/see-again/matches')).status()).toBe(401);
  expect((await request.post('/api/see-again/e4', { data: { to: ['u1'] } })).status()).toBe(401);
  expect((await request.post('/api/see-again/e4', { headers: asDemoUser('u4'), data: { to: ['not an id'] } })).status()).toBe(400);

  // Elena marks Alex later, from her own phone: the server says it is mutual.
  const elena = await request.post('/api/see-again/e4', { headers: asDemoUser('u4'), data: { to: ['u1'] } });
  expect((await elena.json()).mutual).toEqual(['u1']);
  // A stranger (u9) marks Alex: Alex never marked them, so nothing is revealed.
  await request.post('/api/see-again/e4', { headers: asDemoUser('u9'), data: { to: ['u1'] } });

  // Alex's app learns the match when it comes back to the front: connected, told once.
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await expect
    .poll(async () => myConnections(await persistedState<State>(page)), { timeout: 15_000 })
    .toContain('u4');
  const told = async () =>
    ((await persistedState<State>(page)).notifications ?? []).filter((n) => /Ξανά μαζί/.test(n.messageGr ?? '') && /Elena/.test(n.messageGr ?? '')).length;
  expect(await told()).toBe(1);
  // Coming back again does not repeat it.
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await page.waitForTimeout(1500);
  expect(await told()).toBe(1);
  // The stranger never surfaces.
  const state = await persistedState<State>(page);
  expect(myConnections(state)).not.toContain('u9');
});
