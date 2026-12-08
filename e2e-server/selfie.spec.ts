import { test, expect } from '@playwright/test';
import { enterDemoGuest } from './helpers';

test('the selfie check runs on the device: the face detector loads, reads frames, and a frame without a face never passes', async ({ page }) => {
  const external: string[] = [];
  let modelFromUs = false;
  page.on('request', (r) => {
    const url = new URL(r.url());
    if (url.pathname === '/models/blaze_face_short_range.tflite' && url.hostname === 'localhost') modelFromUs = true;
    if (!['localhost', '127.0.0.1'].includes(url.hostname) && !url.protocol.startsWith('data')) external.push(url.host);
  });
  await enterDemoGuest(page);
  await page.goto('/verification');
  const card = page.getByRole('region', { name: /Selfie επαλήθευση|Selfie check/ });
  await card.getByRole('button', { name: /Ξεκίνα|Start/ }).click();
  // The synthetic camera shows a test pattern: the check starts and asks to look at the camera…
  await expect(card.getByTestId('selfie-prompt')).toContainText(/Κοίτα την κάμερα|Look at the camera/, { timeout: 60_000 });
  // …and, finding no face in it, says so instead of passing.
  await expect(card.getByText(/Δεν σε βλέπω|I can’t see you/)).toBeVisible({ timeout: 15_000 });
  await page.waitForTimeout(2000);
  await expect(card.getByTestId('selfie-prompt')).toContainText('(1/3)');
  await expect(card.getByText(/Επαληθεύτηκε στις|Verified on/)).toHaveCount(0);
  // Model and runtime are self-hosted: nothing of the check comes from a third party.
  expect(modelFromUs).toBe(true);
  expect(external.filter((h) => /mediapipe|storage\.googleapis|jsdelivr|unpkg|tfhub|kaggle/.test(h))).toEqual([]);
  await card.getByRole('button', { name: /^Άκυρο$|^Cancel$/ }).click();
  await expect(card.getByRole('button', { name: /Ξεκίνα|Start/ })).toBeVisible();
});
