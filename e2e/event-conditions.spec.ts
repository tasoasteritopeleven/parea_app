import { expect, test, type Page } from '@playwright/test';
import { enterDemoGuest, expectNoSeriousAxeViolations } from './a11y-helpers';
import { mockOpenMeteo } from './meteo-fixture';

type Rainy = Record<string, { from: number; to: number; chance: number; code: number }>;

async function storeEvent(page: Page, id: string): Promise<{ date: string; time: string }> {
  return page.evaluate((eventId) => {
    const state = JSON.parse(localStorage.getItem('nakamas-store-v1') || '{}').state || {};
    const e = (state.events || []).find((x: { id: string }) => x.id === eventId);
    return { date: e.date, time: e.time };
  }, id);
}

test.describe('Before you go: weather, the trip, who is going', () => {
  test.use({ geolocation: { latitude: 37.9755, longitude: 23.7348 }, permissions: ['geolocation'] });

  test('the Home badge shows a measured temperature and opens the weather sheet', async ({ page }) => {
    await mockOpenMeteo(page);
    await enterDemoGuest(page);
    const badge = page.locator('[data-weather-badge]').first();
    await expect(badge).toContainText('14°');
    await badge.click();
    const sheet = page.getByRole('dialog', { name: 'Καιρός' });
    await expect(sheet).toBeVisible();
    await expect(sheet.getByRole('region', { name: 'Επόμενες ώρες' }).or(sheet.locator('section[aria-label="Επόμενες ώρες"]'))).toBeVisible();
    await expect(sheet).toContainText('Πηγή: Open-Meteo');
    await expectNoSeriousAxeViolations(page);
    // Local weather only after the person allows it.
    await sheet.getByRole('button', { name: 'Χρήση της τοποθεσίας μου' }).click();
    await expect(sheet).toContainText('Κοντά σου');
    await expect(sheet).toContainText('η τοποθεσία σου μένει σε αυτή τη συσκευή');
  });

  test('without a reading the badge shows no made-up temperature', async ({ page }) => {
    await page.route('**/api/forecast?**', (route) => route.fulfill({ status: 502, body: '{}' }));
    await page.route('https://api.open-meteo.com/**', (route) => route.abort());
    await enterDemoGuest(page);
    const badge = page.locator('[data-weather-badge]').first();
    await expect(badge).toBeVisible();
    await expect(badge).not.toContainText('°');
    await badge.click();
    await expect(page.getByRole('dialog', { name: 'Καιρός' })).toContainText('Δεν δείχνουμε εκτίμηση στη θέση του');
  });

  test('an outdoor event on a rainy day warns and offers better dates', async ({ page }) => {
    let rainy: Rainy = {};
    await mockOpenMeteo(page, () => rainy);
    await enterDemoGuest(page);
    const e10 = await storeEvent(page, 'e10'); // hike on Parnitha
    const hour = Number(e10.time.slice(0, 2));
    rainy = { [e10.date]: { from: hour - 2, to: hour + 4, chance: 85, code: 63 } };
    await page.goto('/events/e10#conditions');
    const panel = page.locator('#conditions');
    await expect(panel).toContainText('Υπάρχει κίνδυνος να χαλάσει');
    await expect(panel).toContainText('Βροχή 85%');
    await expect(panel).toContainText('Αν χαλάσει ο καιρός, καλύτερες ημερομηνίες');
    await expect(panel.locator('[data-reschedule] ol > li')).toHaveCount(3);
  });

  test('the trip time needs permission, says how it was worked out, and sends only a rounded spot', async ({ page }) => {
    await mockOpenMeteo(page);
    const travelUrls: string[] = [];
    page.on('request', (r) => {
      if (r.url().includes('/api/travel-time')) travelUrls.push(r.url());
    });
    await enterDemoGuest(page);
    await page.goto('/events/e10#conditions');
    const panel = page.locator('#conditions');
    await panel.getByRole('button', { name: 'Πόσο θα κάνω να πάω;' }).click();
    await expect(panel).toContainText('φύγε');
    await expect(panel).toContainText('το βλέπεις μόνο εσύ');
    // No route provider in tests: the app estimates and says so.
    await expect(panel).toContainText('εκτίμηση από την απόσταση');
    for (const url of travelUrls) expect(url).toContain('from=37.976,23.735');
  });

  test('a cancelled plan offers new dates and puts them to the group as a proposal', async ({ page }) => {
    await mockOpenMeteo(page);
    await enterDemoGuest(page);
    await page.goto('/plans');
    await expect(page.locator('#main-content')).toBeVisible();
    // As the organizer's «Ακύρωση» does: the event and its groups are cancelled.
    await page.evaluate(() => {
      const k = 'nakamas-store-v1';
      const d = JSON.parse(localStorage.getItem(k) || '{}');
      d.state.events = d.state.events.map((e: { id: string }) => (e.id === 'e21' ? { ...e, status: 'cancelled' } : e));
      d.state.groups = d.state.groups.map((g: { eventId: string }) => (g.eventId === 'e21' ? { ...g, status: 'cancelled' } : g));
      localStorage.setItem(k, JSON.stringify(d));
    });
    await page.route('**/api/events', async (route) => {
      const response = await route.fetch();
      const json = await response.json();
      json.events = json.events.map((e: { id: string }) => (e.id === 'e21' ? { ...e, status: 'cancelled' } : e));
      await route.fulfill({ response, json });
    });
    await page.goto('/events/e21#conditions');
    const panel = page.locator('#conditions');
    await expect(panel).toContainText('Η εκδήλωση ακυρώθηκε');
    await expect(panel).toContainText('Καλύτερες νέες ημερομηνίες');
    await expect(panel.locator('[data-reschedule] ol > li')).toHaveCount(3);
    // Each person can say when they could make it; the suggestions follow.
    const weekends = panel.getByRole('button', { name: 'Σαββατοκύριακα' });
    const before = await weekends.getAttribute('aria-pressed');
    await weekends.click();
    await expect(weekends).toHaveAttribute('aria-pressed', before === 'true' ? 'false' : 'true');
    await panel.getByRole('button', { name: 'Πρότεινέ τες στην παρέα' }).click();
    await expect(page.getByText('Η πρόταση μπήκε στη συνομιλία της παρέας')).toBeVisible();
  });

  test('the organizer moves a cancelled event to a suggested date and the groups confirm again', async ({ page }) => {
    await mockOpenMeteo(page);
    await enterDemoGuest(page);
    await page.goto('/plans');
    await expect(page.locator('#main-content')).toBeVisible();
    await page.evaluate(() => {
      const k = 'nakamas-store-v1';
      const d = JSON.parse(localStorage.getItem(k) || '{}');
      d.state.events = d.state.events.map((e: { id: string }) => (e.id === 'e21' ? { ...e, status: 'cancelled', organizerId: 'u1' } : e));
      d.state.groups = d.state.groups.map((g: { eventId: string }) => (g.eventId === 'e21' ? { ...g, status: 'cancelled' } : g));
      localStorage.setItem(k, JSON.stringify(d));
    });
    await page.route('**/api/events', async (route) => {
      const response = await route.fetch();
      const json = await response.json();
      json.events = json.events.map((e: { id: string }) => (e.id === 'e21' ? { ...e, status: 'cancelled', organizerId: 'u1' } : e));
      await route.fulfill({ response, json });
    });
    await page.goto('/events/e21#conditions');
    const panel = page.locator('#conditions');
    await panel.getByRole('button', { name: 'Μετάθεση εδώ' }).first().click();
    await expect(page.getByText('Η εκδήλωση μεταφέρθηκε. Οι παρέες θα επιβεβαιώσουν ξανά.')).toBeVisible();
    await expect(panel).not.toContainText('Η εκδήλωση ακυρώθηκε');
    const groupStatus = await page.evaluate(() => {
      const d = JSON.parse(localStorage.getItem('nakamas-store-v1') || '{}');
      return d.state.groups.filter((g: { eventId: string }) => g.eventId === 'e21').map((g: { status: string }) => g.status);
    });
    expect(groupStatus.every((st: string) => st === 'pending')).toBe(true);
  });

  test('plan cards carry the forecast chip that opens Before you go', async ({ page }) => {
    await mockOpenMeteo(page);
    await enterDemoGuest(page);
    await page.goto('/plans');
    const chip = page.locator('[data-conditions-chip]').first();
    await expect(chip).toBeVisible();
    await chip.click();
    const dialog = page.getByRole('dialog', { name: 'Πριν πας' });
    await expect(dialog).toBeVisible();
    await expect(dialog.locator('[data-event-conditions]')).toBeVisible();
    await expect(dialog.getByRole('button', { name: 'Άνοιγμα εκδήλωσης' })).toBeVisible();
  });

  test('discovery cards show a chip only where a forecast exists, under the date', async ({ page }) => {
    await mockOpenMeteo(page);
    await enterDemoGuest(page);
    const chips = page.locator('#main-content [data-conditions-chip]');
    await expect(chips.first()).toBeVisible();
    // By default a card shows the chip only when there is a forecast for it (up to 16 days ahead).
    const ok = await chips.evaluateAll((els) =>
      els.every((el) => /°/.test(el.textContent || '') && (el.getAttribute('aria-label') || '').startsWith('Πριν πας')),
    );
    expect(ok).toBe(true);
    await chips.first().click();
    await expect(page.getByRole('dialog', { name: 'Πριν πας' })).toBeVisible();
  });

  test('on the event page, «Πριν πας» opens as a popup too and leads to the full card', async ({ page }) => {
    await mockOpenMeteo(page);
    await enterDemoGuest(page);
    await page.goto('/events/e10');
    const chip = page.locator('#main-content [data-conditions-chip]').filter({ hasText: 'Πριν πας' });
    await chip.click();
    const dialog = page.getByRole('dialog', { name: 'Πριν πας' });
    await expect(dialog.locator('[data-event-conditions]')).toBeVisible();
    await dialog.getByRole('button', { name: 'Δες το στη σελίδα' }).click();
    await expect(dialog).toBeHidden();
    await expect(page.locator('#conditions')).toBeInViewport();
  });

  test('Settings switch the card chip between forecast only, every event and hidden', async ({ page }) => {
    await mockOpenMeteo(page);
    await enterDemoGuest(page);
    await page.goto('/settings');
    const row = page.getByRole('button', { name: /«Πριν πας» στις κάρτες/ });
    await expect(row).toContainText('Όταν υπάρχει πρόγνωση');
    await row.click();
    await expect(row).toContainText('Σε κάθε εκδήλωση');
    await page.goto('/');
    await expect(page.locator('#main-content [data-conditions-chip]').first()).toBeVisible();
    const withForecast = await page.locator('#main-content [data-conditions-chip]').count();
    await page.goto('/settings');
    await page.getByRole('button', { name: /«Πριν πας» στις κάρτες/ }).click();
    await expect(page.getByRole('button', { name: /«Πριν πας» στις κάρτες/ })).toContainText('Κρυφό');
    await page.goto('/');
    await expect(page.locator('#main-content h1, #main-content h2').first()).toBeVisible();
    await expect(page.locator('#main-content [data-conditions-chip]')).toHaveCount(0);
    expect(withForecast).toBeGreaterThan(0);
  });

  test('the event page ends with other events that do not clash with it', async ({ page }) => {
    await mockOpenMeteo(page);
    await enterDemoGuest(page);
    await page.goto('/events/e10');
    const rail = page.locator('[data-related-events]').first();
    await rail.scrollIntoViewIfNeeded();
    const links = rail.getByRole('link');
    expect(await links.count()).toBeGreaterThanOrEqual(2);
    for (const href of await links.evaluateAll((els) => els.map((a) => a.getAttribute('href')))) {
      expect(href).not.toBe('/events/e10');
    }
  });

  test('when an event is cancelled, the foot of the page shows same-time events first, then the rest', async ({ page }) => {
    await mockOpenMeteo(page);
    await enterDemoGuest(page);
    await page.goto('/plans');
    await expect(page.locator('#main-content')).toBeVisible();
    // Any upcoming event that has another one on the same day, within two hours, outside the guest's own plans.
    const pick = await page.evaluate(() => {
      const state = JSON.parse(localStorage.getItem('nakamas-store-v1') || '{}').state || {};
      const me = state.currentUserId;
      const mine = new Set(
        (state.groups || [])
          .filter((g: { members: string[]; status: string }) => g.members.includes(me) && g.status !== 'cancelled')
          .map((g: { eventId: string }) => g.eventId),
      );
      type E = { id: string; date: string; time: string; status?: string; isOnline?: boolean };
      const at = (e: E) => new Date(`${e.date}T${e.time}`).getTime();
      const live = (state.events as E[]).filter((e) => e.status !== 'cancelled' && at(e) > Date.now() + 86_400_000);
      // Keep clear of the guest's own plans: the carousel never offers anything that clashes with them.
      const planned = live.filter((e) => mine.has(e.id)).map(at);
      const free = live.filter((e) => !mine.has(e.id) && planned.every((t) => Math.abs(t - at(e)) > 5 * 3_600_000));
      for (const e of free) {
        const peer = free.find((o) => o.id !== e.id && o.date === e.date && Math.abs(at(o) - at(e)) <= 2 * 3_600_000);
        if (peer) return { id: e.id, date: e.date };
      }
      return null;
    });
    expect(pick, 'the demo catalogue has two events at the same day and time').not.toBeNull();
    const { id, date } = pick!;
    await page.evaluate((eventId) => {
      const k = 'nakamas-store-v1';
      const d = JSON.parse(localStorage.getItem(k) || '{}');
      d.state.events = d.state.events.map((e: { id: string }) => (e.id === eventId ? { ...e, status: 'cancelled' } : e));
      localStorage.setItem(k, JSON.stringify(d));
    }, id);
    await page.route('**/api/events', async (route) => {
      const response = await route.fetch();
      const json = await response.json();
      json.events = json.events.map((e: { id: string }) => (e.id === id ? { ...e, status: 'cancelled' } : e));
      await route.fulfill({ response, json });
    });
    await page.goto(`/events/${id}`);
    const rails = page.locator('[data-related-events]');
    await rails.first().scrollIntoViewIfNeeded();
    await expect(rails).toHaveCount(2);
    expect(await rails.evaluateAll((els) => els.map((el) => el.getAttribute('data-related-events')))).toEqual(['related-same-time', 'related-other']);
    await expect(rails.first().getByRole('heading')).toHaveText('Την ίδια μέρα και ώρα, αντί γι’ αυτή');
    const dates = await page.evaluate(() => {
      const state = JSON.parse(localStorage.getItem('nakamas-store-v1') || '{}').state || {};
      return Object.fromEntries((state.events || []).map((e: { id: string; date: string }) => [e.id, e.date]));
    });
    const ids = async (n: number) =>
      (await rails.nth(n).getByRole('link').evaluateAll((els) => els.map((a) => a.getAttribute('href') || ''))).map((h) => h.replace('/events/', ''));
    const same = await ids(0);
    expect(same.length).toBeGreaterThan(0);
    for (const x of same) expect(dates[x]).toBe(date);
    const other = await ids(1);
    expect(other).not.toContain(id);
    for (const x of other) expect(same).not.toContain(x);

  });

  test('a plan tomorrow with rain puts one heads-up in the bell that opens «Πριν πας»', async ({ page }) => {
    let rainy: Rainy = {};
    await mockOpenMeteo(page, () => rainy);
    // Keep this device's plans as set below, with or without an events API.
    await page.route('**/api/events', (route) => route.abort());
    await enterDemoGuest(page);
    const t = new Date(Date.now() + 86_400_000);
    const tomorrow = `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`;
    const planned = await page.evaluate((day) => {
      const k = 'nakamas-store-v1';
      const d = JSON.parse(localStorage.getItem(k) || '{}');
      const me = d.state.currentUserId;
      type G = { eventId: string; members: string[]; status: string };
      type E = { id: string; title: string; lat?: number; status?: string; isOnline?: boolean; tags?: string[] };
      const mine = new Set((d.state.groups as G[]).filter((g) => g.members.includes(me) && (g.status === 'pending' || g.status === 'confirmed')).map((g) => g.eventId));
      const ev = (d.state.events as E[]).find((e) => mine.has(e.id) && typeof e.lat === 'number' && e.status !== 'cancelled' && !e.isOnline);
      if (!ev) return null;
      d.state.events = (d.state.events as E[]).map((e) => (e.id === ev.id ? { ...e, date: day, time: '19:00', scheduleOverride: true, tags: [...(e.tags ?? []), 'outdoor'] } : e));
      localStorage.setItem(k, JSON.stringify(d));
      localStorage.removeItem('nakamas.conditions-alerted.v1');
      return { id: ev.id, title: ev.title };
    }, tomorrow);
    expect(planned, 'the guest has an in-person plan to move to tomorrow').not.toBeNull();
    rainy = { [tomorrow]: { from: 15, to: 23, chance: 85, code: 63 } };
    await page.goto('/notifications');
    await expect(page.getByText(/Δες «Πριν πας»/).first()).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText(new RegExp(`Αύριο 19:00 · ${planned!.title.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`)).first()).toBeVisible();
    // Once per event and date: a reload does not add a second one.
    await page.reload();
    await expect(page.getByText(/Δες «Πριν πας»/)).toHaveCount(1, { timeout: 10_000 });

  });
});
