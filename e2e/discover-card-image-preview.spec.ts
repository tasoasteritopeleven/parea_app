import { test, expect, type Page } from '@playwright/test';
import { enterDemoGuest } from './a11y-helpers';
import { openNearbyOutingsSheet, revealNearbyMiniOutings } from './mini-outings';

const ALL_DEPTHS = ['photo', 'title', 'facts', 'organizer', 'roomy', 'divider', 'full'] as const;

type Depth = (typeof ALL_DEPTHS)[number];

/** The one place to choose: Settings → «Εικόνα κάρτας εκδήλωσης», with a live preview card. */
async function chooseDepth(page: Page, depth: Depth) {
  await page.goto('/settings');
  const picker = page.locator('#main-content [data-card-image-picker]');
  if (!(await picker.isVisible())) {
    await page.getByRole('button', { name: /Εικόνα κάρτας εκδήλωσης|Event card photo/ }).click();
  }
  await expect(picker.getByRole('radio')).toHaveCount(ALL_DEPTHS.length);
  await picker.locator(`[data-card-image-option="${depth}"]`).click();
  await expect(page.locator('[data-card-image-preview] [data-image-depth]')).toHaveAttribute('data-image-depth', depth);
}

test.describe('Card photo: one choice in Settings, every card follows', () => {
  test('Settings offers every depth with a preview, and Discover cards follow on phone and web', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await enterDemoGuest(page);
    // No picker on the feed itself any more.
    await expect(page.locator('#main-content .nakamas-card [data-image-depth]').first()).toHaveAttribute('data-image-depth', 'full', {
      timeout: 15_000,
    });
    await expect(page.locator('#main-content [data-card-image-picker]')).toHaveCount(0);

    await page.goto('/settings');
    await page.getByRole('button', { name: /Εικόνα κάρτας εκδήλωσης|Event card photo/ }).click();
    const picker = page.locator('#main-content [data-card-image-picker]');
    for (const option of ALL_DEPTHS) {
      await expect(picker.locator(`[data-card-image-option="${option}"]`)).toBeVisible();
    }
    await chooseDepth(page, 'divider');
    await page.goto('/');
    const depths = page.locator('#main-content .nakamas-card [data-image-depth]');
    await expect(depths.first()).toBeVisible({ timeout: 15_000 });
    const count = await depths.count();
    expect(count).toBeGreaterThan(1);
    for (let i = 0; i < count; i++) await expect(depths.nth(i)).toHaveAttribute('data-image-depth', 'divider');
    await expect(depths.first().getByRole('progressbar')).toBeVisible();

    await page.setViewportSize({ width: 1280, height: 800 });
    await chooseDepth(page, 'organizer');
    await page.goto('/');
    await expect(depths.first()).toHaveAttribute('data-image-depth', 'organizer', { timeout: 15_000 });
    const organizerH = await depths.first().evaluate((el) => el.getBoundingClientRect().height);
    await chooseDepth(page, 'roomy');
    await page.goto('/');
    await expect(depths.first()).toHaveAttribute('data-image-depth', 'roomy', { timeout: 15_000 });
    const roomyH = await depths.first().evaluate((el) => el.getBoundingClientRect().height);
    expect(roomyH).toBeGreaterThan(organizerH + 24);
  });

  test('full photo fills the card; progress photo stops before the CTA', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await enterDemoGuest(page);
    const card = page.locator('#main-content .nakamas-card').first();
    await expect(card.locator('[data-image-depth]')).toHaveAttribute('data-image-depth', 'full', { timeout: 15_000 });
    const fullGap = await card.evaluate((el) => {
      const photo = el.querySelector('[data-image-depth]');
      if (!photo) return 99;
      return el.getBoundingClientRect().bottom - photo.getBoundingClientRect().bottom;
    });
    expect(fullGap).toBeLessThan(2);

    await chooseDepth(page, 'divider');
    await page.goto('/');
    const photo = card.locator('[data-image-depth]');
    await expect(photo).toHaveAttribute('data-image-depth', 'divider', { timeout: 15_000 });
    await expect(photo.getByRole('progressbar')).toBeVisible();
    const cta = card.getByRole('button', { name: /Βρες παρέα|Find company|Προβολή|View/ }).last();
    await expect(cta).toBeVisible();
    const ctaTop = await cta.evaluate((el) => el.getBoundingClientRect().top);
    const photoBottom = await photo.evaluate((el) => el.getBoundingClientRect().bottom);
    expect(ctaTop).toBeGreaterThan(photoBottom - 1);
  });

  test('Plans, Find Nakamas and the nearby sheet follow the same choice, with no picker of their own', async ({ page }) => {
    await enterDemoGuest(page);

    await page.goto('/plans');
    const plansCard = page.locator('#main-content .nakamas-card').first();
    await expect(plansCard.locator('[data-image-depth]')).toHaveAttribute('data-image-depth', 'full', { timeout: 15_000 });
    await expect(page.locator('#main-content [data-card-image-picker]')).toHaveCount(0);
    // The photo itself opens the event (no separate Details button).
    await expect(plansCard.locator('[data-image-depth] > button')).toHaveCount(1);
    await expect(plansCard.locator('h3 a').first()).toBeVisible();
    await expect(plansCard.getByRole('button', { name: /Αποχώρηση|Leave/ })).toBeVisible();

    await chooseDepth(page, 'title');
    await page.goto('/plans');
    await expect(plansCard.locator('[data-image-depth]')).toHaveAttribute('data-image-depth', 'title', { timeout: 15_000 });
    await expect(plansCard.getByText(/· \d{1,2}:\d{2}/).first()).toBeVisible();

    await page.goto('/buddy-seek');
    await expect(page.locator('#main-content').getByText('Καφές στο Κουκάκι')).toHaveCount(0);
    await expect(page.locator('#main-content [data-image-depth]').first()).toHaveAttribute('data-image-depth', 'title', { timeout: 15_000 });
    await expect(page.locator('#main-content [data-card-image-picker]')).toHaveCount(0);

    await chooseDepth(page, 'photo');
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/');
    const sheet = await openNearbyOutingsSheet(page);
    await expect(sheet).toBeVisible();
    await revealNearbyMiniOutings(sheet);
    await expect(sheet.locator('[data-image-depth]').first()).toHaveAttribute('data-image-depth', 'photo');
    await expect(sheet.locator('[data-card-image-picker]')).toHaveCount(0);
  });

  test('web right rail cards follow the choice from Settings', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await enterDemoGuest(page);
    const rail = page.getByRole('complementary', { name: /^Βρες Nakamas$|^Find Nakamas$/ });
    await expect(rail).toBeVisible({ timeout: 15_000 });
    await expect(rail.locator('[data-card-image-picker]')).toHaveCount(0);
    const railPhoto = rail.locator('.nakamas-card [data-image-depth]').first();
    await expect(railPhoto).toHaveAttribute('data-image-depth', 'full');

    await chooseDepth(page, 'facts');
    await page.goto('/');
    await expect(railPhoto).toHaveAttribute('data-image-depth', 'facts', { timeout: 15_000 });
    await expect(page.locator('#main-content .nakamas-card [data-image-depth]').first()).toHaveAttribute('data-image-depth', 'facts');
  });

  test('Full cards keep hosting and Find Nakamas notes', async ({ page }) => {
    // Demo company requests sit on fixed dates; read the page before they pass.
    await page.clock.setFixedTime(new Date('2026-11-20T10:00:00+02:00'));
    await enterDemoGuest(page);
    const hostChip = page.getByRole('button', { name: /Χωρίς διοργανωτή|Seeking organizer/ });
    if (await hostChip.count()) {
      await hostChip.click();
      await expect(page.getByRole('button', { name: /Ανάλαβε τη διοργάνωση|Take on hosting/ }).first()).toBeVisible();
    }
    await page.goto('/buddy-seek');
    await expect(page.locator('#main-content [data-image-depth]').first()).toHaveAttribute('data-image-depth', 'full');
    await expect(page.getByText(/Φαγητό δρόμου με μικρή ομάδα|Street food with a small group/)).toBeVisible();
  });
});
