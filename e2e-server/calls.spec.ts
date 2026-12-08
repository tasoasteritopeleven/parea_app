import { test, expect, type Page } from '@playwright/test';
import { enterDemoGuest } from './helpers';

/** Open «Βιντεοκλήση» from the group chat's tools menu. */
async function startVideoCall(page: Page) {
  await page.getByRole('button', { name: /Περισσότερες επιλογές|More options/ }).click();
  await page.getByRole('menuitem', { name: /Βιντεοκλήση|Video call/ }).click();
  await expect(page.getByRole('dialog', { name: /Βιντεοκλήση|Video call/ })).toBeVisible();
}

/** Bytes of media received over WebRTC on this page (proof media really flows). */
async function receivedVideoFrames(page: Page): Promise<number> {
  return page.evaluate(() => {
    const videos = [...document.querySelectorAll<HTMLVideoElement>('[data-testid="call-peer"] video')];
    return videos.reduce((n, v) => n + ((v as HTMLVideoElement & { getVideoPlaybackQuality?: () => { totalVideoFrames: number } }).getVideoPlaybackQuality?.().totalVideoFrames ?? 0), 0);
  });
}

test('a group video call connects two devices: the second sees «call in progress», joins, and media flows both ways', async ({ browser }) => {
  const a = await browser.newContext({ permissions: ['camera', 'microphone'] });
  const b = await browser.newContext({ permissions: ['camera', 'microphone'] });
  const pa = await a.newPage();
  const pb = await b.newPage();
  await enterDemoGuest(pa);
  await enterDemoGuest(pb);
  await pa.goto('/chat/g-nn1');
  await pb.goto('/chat/g-nn1');

  // A starts the call: live, waiting for the others.
  await startVideoCall(pa);
  await expect(pa.getByTestId('call-note')).toContainText(/Περιμένουμε τους άλλους|Waiting for the others/, { timeout: 20_000 });

  // B's chat shows the call and joins with one tap.
  const bar = pb.getByRole('status').filter({ hasText: /ξεκίνησε κλήση|Κλήση σε εξέλιξη|started a call|Call in progress/ });
  await expect(bar).toBeVisible({ timeout: 20_000 });
  await bar.getByRole('button', { name: /^Μπες$|^Join$/ }).click();

  // Both see one connected peer, and video frames arrive on both sides.
  for (const p of [pa, pb]) {
    await expect(p.locator('[data-testid="call-peer"][data-state="connected"]')).toHaveCount(1, { timeout: 30_000 });
    await expect.poll(() => receivedVideoFrames(p), { timeout: 20_000 }).toBeGreaterThan(5);
    await expect(p.getByRole('dialog')).toContainText(/2 μέσα|2 in/);
  }

  // B hangs up: A is alone again and the chat bar disappears once nobody is in.
  await pb.getByRole('button', { name: /Τερματισμός κλήσης|End call/ }).click();
  await expect(pa.locator('[data-testid="call-peer"]')).toHaveCount(0, { timeout: 15_000 });
  await pa.getByRole('button', { name: /Τερματισμός κλήσης|End call/ }).click();
  await expect(bar).toHaveCount(0, { timeout: 15_000 });
  await a.close();
  await b.close();
});
