import { test, expect } from '@playwright/test';
import { enterDemoAdmin, enterDemoGuest } from './helpers';

test('return statistics carry no identifier, honour the privacy signal and the opt-out, and reach the admin view', async ({ page, browser, request }) => {
  const pings: string[] = [];
  page.on('request', (r) => {
    if (r.url().endsWith('/api/metrics/ping')) pings.push(r.postData() ?? '');
  });
  await enterDemoGuest(page);
  await expect.poll(() => pings.length, { timeout: 15_000 }).toBeGreaterThan(0);
  const body = JSON.parse(pings[0]);
  expect(Object.keys(body).sort()).toEqual(['cohort', 'days']);
  expect(body.days[0].events).toEqual(expect.arrayContaining(['active', 'install']));
  // No account, page, name, event or device id anywhere in it.
  expect(pings[0]).not.toMatch(/u1|Alex|\/|@|"id"|userId|path/);

  const report = await (await request.get('/api/metrics/report')).json();
  expect(report.cohorts[0].installs).toBeGreaterThanOrEqual(1);
  // The privacy floor: a cohort smaller than it shows no percentage. Earlier specs in
  // this run open their own devices too, so check the rule, not a device count.
  expect(report.privacyFloor).toBe(5);
  for (const c of report.cohorts as { installs: number; d1: number | null }[]) {
    expect(c.d1 === null).toBe(c.installs < report.privacyFloor);
  }

  // A browser that sends Global Privacy Control is not counted, even if it pings.
  const gpc = await browser.newContext({ extraHTTPHeaders: { 'Sec-GPC': '1' } });
  const before = (await (await request.get('/api/metrics/report')).json()).activeDays30;
  await gpc.request.post('/api/metrics/ping', { data: { cohort: body.cohort, days: [{ day: body.days[0].day, events: ['active'], actions: {} }] } });
  expect((await (await request.get('/api/metrics/report')).json()).activeDays30).toBe(before);
  await gpc.close();

  // Opting out in Settings stops it and erases what this device kept.
  await page.goto('/settings');
  await page.getByRole('button', { name: /Ανώνυμα στατιστικά επιστροφής|Anonymous return statistics/ }).click();
  await expect(page.getByText(/Δεν στέλνεται πια τίποτα|Nothing is sent any more/)).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem('nakamas-loyalty-v1'))).toBeNull();
  const sent = pings.length;
  await page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await page.waitForTimeout(1000);
  expect(pings.length).toBe(sent);
});

test('the admin sees «Coming back» built from the anonymous counters', async ({ page }) => {
  await enterDemoAdmin(page);
  await page.goto('/admin');
  const panel = page.getByRole('region', { name: /^Επιστροφές$|^Coming back$/ });
  await expect(panel).toBeVisible({ timeout: 30_000 });
  await expect(panel.getByRole('table')).toBeVisible();
  await expect(panel.getByText(/Μπήκαν σε ομάδα|Joined a group/)).toBeVisible();
  await expect(panel.getByText(/χωρίς αναγνωριστικό|no identifier/)).toBeVisible();
});
