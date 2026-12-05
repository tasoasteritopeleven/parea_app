import { test, expect } from '@playwright/test';
import { enterDemoAdmin, enterDemoGuest } from './a11y-helpers';

/**
 * Φ27 — group outings: «Η βραδιά μας», door check-in, invites answered
 * without an account, women & non-binary groups, small outings, collections,
 * the vibe quiz, seat hand-over, appeals and the organizer widget.
 */
test.describe('Group outings', () => {
  test('host checks people in at the door and closes check-in', async ({ page }) => {
    await enterDemoGuest(page);
    await page.goto('/night/g-nn1');
    await expect(page.getByRole('heading', { name: /^Η βραδιά μας$|^Our night$/ })).toBeVisible();
    await expect(page.getByTestId('group-code')).toHaveText(/^PAREA-[A-Z2-9]{4}$/);
    await page.getByRole('list', { name: /Χρονοδιάγραμμα βραδιάς|Night timeline/ }).locator('summary').filter({ hasText: /Check-in στην πόρτα|Door check-in/ }).click();
    const door = page.getByRole('region', { name: /Check-in στην πόρτα|Door check-in/ });
    await door.getByRole('button', { name: /Check-in για Maria|Check in Maria/ }).click();
    await door.getByRole('button', { name: /Check-in για Nikos|Check in Nikos/ }).click();
    await expect(door.getByText(/^3\/4/)).toBeVisible();
    await door.getByRole('button', { name: /Κλείσιμο check-in|Close check-in/ }).click();
    await door.getByRole('alertdialog').getByRole('button', { name: /Κλείσιμο check-in|Close check-in/ }).click();
    await expect(page.getByRole('status').filter({ hasText: /Ήρθαν 3|3 arrived/ })).toBeVisible();
    // Feedback waits until ~45 minutes after the night ends — not at the door.
    await expect(page.getByRole('region', { name: /Πώς πέρασες;|How was it\?/ })).toHaveCount(0);
  });

  test('a member sees a rotating 6-digit door code', async ({ page }) => {
    await enterDemoGuest(page);
    await page.goto('/night/g-nn3');
    await page.getByRole('list', { name: /Χρονοδιάγραμμα βραδιάς|Night timeline/ }).locator('summary').filter({ hasText: /Check-in στην πόρτα|Door check-in/ }).click();
    await expect(page.getByTestId('checkin-code')).toHaveText(/\d{3} \d{3}/);
    await expect(page.getByRole('img', { name: /QR εισόδου|Entry QR/ })).toBeVisible();
  });

  test('friends answer an invite without an account; only the host sees names', async ({ page, browser }) => {
    const guest = await browser.newContext();
    const gp = await guest.newPage();
    await gp.goto('/i/inv-nn1');
    await expect(gp).toHaveURL(/\/i\/inv-nn1$/);
    await expect(gp.getByRole('heading', { name: 'Nakamas Nights: Ιστορίες στο τραπέζι', exact: true })).toBeVisible();
    await expect(gp.getByText('Σοφία')).toHaveCount(0);
    await guest.close();

    await enterDemoGuest(page);
    await page.goto('/i/inv-nn1');
    await page.getByRole('button', { name: /^Ίσως$|^Maybe$/ }).click();
    await page.getByLabel(/Το όνομά σου|Your name/).fill('Δήμητρα');
    await page.getByRole('button', { name: /Στείλε απάντηση|Send answer/ }).click();
    await expect(page.getByRole('status').filter({ hasText: /στάλθηκε|was sent/ })).toBeVisible();
    await page.goto('/night/g-nn1');
    await expect(page.getByText(/Δήμητρα · ίσως|Δήμητρα · maybe/)).toBeVisible();
  });

  test('without a server an invite still opens on any device, and the answer comes back by link (Φ29)', async ({ page, browser, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await enterDemoGuest(page);
    await page.goto('/night/g2');
    await page.getByRole('button', { name: /Φτιάξε σύνδεσμο πρόσκλησης|Create invite link/ }).click();
    await page.getByRole('button', { name: /Αντιγραφή συνδέσμου|Copy link/ }).click();
    const link = await page.evaluate(() => navigator.clipboard.readText());
    // The card travels in the #fragment, which no server ever sees.
    expect(link).toMatch(/\/i\/inv_[a-f0-9]{24}#c=[A-Za-z0-9_-]+$/);
    await expect(page.getByText(/την απάντηση ως σύνδεσμο|answer back as a link/)).toBeVisible();

    // A friend's phone: no account, no copy of the invite, no server.
    const guest = await browser.newContext();
    const gp = await guest.newPage();
    await gp.goto(link);
    await expect(gp.getByRole('heading', { level: 1 })).toContainText(/Πρόσκληση|Invitation/);
    await gp.getByLabel(/Το όνομά σου|Your name/).fill('Μαρίνα');
    await gp.getByRole('button', { name: /Στείλε απάντηση|Send answer/ }).click();
    await expect(gp.getByText(/Ένα βήμα ακόμα|One more step/)).toBeVisible();
    const reply = await gp.getByLabel(/Σύνδεσμος απάντησης|Reply link/).inputValue();
    expect(reply).toMatch(/\/i\/inv_[a-f0-9]{24}\/r#a=[A-Za-z0-9_-]+$/);
    // Opened anywhere but the inviting device, it says where it belongs.
    await gp.goto(reply);
    await expect(gp.getByRole('status').filter({ hasText: /για όποιον έστειλε την πρόσκληση|for whoever sent the invite/ })).toBeVisible();
    await guest.close();

    // The host opens it: the answer counts, once.
    await page.goto(reply);
    await expect(page.getByRole('status').filter({ hasText: /καταχωρήθηκε|answer is in/ })).toContainText(/Μαρίνα/);
    await page.getByRole('link', { name: /Δες όλες τις απαντήσεις|See all answers/ }).click();
    await expect(page.getByText(/Μαρίνα · έρχεται|Μαρίνα · going/)).toBeVisible();
  });

  test('without a call server the call screen says so plainly and still checks camera and mic (Φ29)', async ({ page }) => {
    await enterDemoGuest(page);
    await page.goto('/chat/g-nn1');
    await page.getByRole('button', { name: /Περισσότερες επιλογές|More options/ }).click();
    await page.getByRole('menuitem', { name: /Φωνητική κλήση|Voice call/ }).click();
    const call = page.getByRole('dialog', { name: /Φωνητική κλήση|Voice call/ });
    await expect(call.getByTestId('call-note')).toContainText(/δεν υπάρχει σύνδεση με server κλήσεων|No call server here/, { timeout: 15_000 });
    // A voice call has no camera button; the mic toggles.
    await expect(call.getByRole('button', { name: /κάμερας|camera/i })).toHaveCount(0);
    await call.getByRole('button', { name: /Σίγαση μικροφώνου|Mute mic/ }).click();
    await expect(call.getByRole('button', { name: /Άνοιγμα μικροφώνου|Unmute mic/ })).toHaveAttribute('aria-pressed', 'true');
    await call.getByRole('button', { name: /Τερματισμός κλήσης|End call/ }).click();
    await expect(call).toHaveCount(0);
  });

  test('without a server, group tickets keep the demo hold and say nobody is charged (Φ29)', async ({ page }) => {
    await enterDemoGuest(page);
    await page.goto('/night/g2');
    const panel = page.getByRole('region', { name: /Εισιτήρια ομάδας|Group tickets/ });
    await panel.getByRole('button', { name: /Κράτησε \d+ θέσ(?:η|εις) μαζί|Hold \d+ seats? together/ }).click();
    await expect(panel.getByRole('status')).toContainText(/Πλήρωσαν 0 από|0 of .* have paid/);
    await expect(panel.getByText(/δεν γίνεται πραγματική χρέωση|nobody is charged/)).toBeVisible();
  });

  test('women & non-binary groups open after the profile says so', async ({ page }) => {
    await enterDemoGuest(page);
    await page.goto('/events/nn2/join?groupId=g-nn2');
    await expect(page.getByText(/μόνο για γυναίκες και μη δυαδικά|women and non-binary people only/)).toBeVisible();
    await expect(page.getByRole('button', { name: /^Συνέχεια$|^Continue$/ })).toBeDisabled();
    await page.goto('/profile');
    const gender = page.getByLabel(/Ταυτότητα φύλου|Gender identity/);
    await gender.click();
    await page.getByRole('option', { name: /Μη δυαδικό άτομο|Non-binary/ }).click();
    await page.goto('/events/nn2/join?groupId=g-nn2');
    await expect(page.getByRole('button', { name: /^Συνέχεια$|^Continue$/ })).toBeEnabled();
  });

  test('creates a small outing from the nearby overlay', async ({ page }) => {
    await enterDemoGuest(page);
    await page.getByRole('button', { name: /Βρες παρέα τώρα — μικρές έξοδοι δίπλα σου|Find company now — small outings next to you/ }).click();
    const sheet = page.getByRole('dialog', { name: /Βρες παρέα τώρα|Find company now/ });
    await sheet.getByRole('button', { name: /Νέα μικρή έξοδος|New small outing/ }).first().click();
    const dialog = page.getByRole('dialog', { name: /Νέα μικρή έξοδος|New small outing/ });
    await dialog.getByRole('button', { name: /^Βόλτα$|^Walk$/ }).click();
    await dialog.getByLabel(/Περιοχή|Area/).fill('Παγκράτι');
    await dialog.getByRole('button', { name: /^Δημοσίευση$|^Publish$/ }).click();
    await expect(page).toHaveURL(/\/night\/g-mo/);
    await expect(page.getByText(/Βόλτα · Παγκράτι|Walk · Παγκράτι/).first()).toBeVisible();
  });

  test('collections show events and forming groups', async ({ page }) => {
    await enterDemoGuest(page);
    await page.goto('/collections/nakamas-nights');
    await expect(page.getByRole('heading', { name: 'Nakamas Nights', exact: true })).toBeVisible();
    await expect(page.getByText(/3 εκδηλώσεις · \d+ παρέες σχηματίζονται|3 events · \d+ groups forming/)).toBeVisible();
  });

  test('the vibe quiz saves five answers', async ({ page }) => {
    await enterDemoGuest(page);
    await page.goto('/profile');
    await page.getByRole('button', { name: /Κάνε το κουίζ|Take the quiz/ }).click();
    const dialog = page.getByRole('dialog');
    for (let i = 0; i < 4; i++) {
      await dialog.locator('fieldset button').first().click();
      await dialog.getByRole('button', { name: /^Επόμενη$|^Next$/ }).click();
    }
    await dialog.locator('fieldset button').last().click();
    await dialog.getByRole('button', { name: /^Αποθήκευση$|^Save$/ }).click();
    await expect(page.getByRole('button', { name: /Αλλαγή απαντήσεων|Change answers/ })).toBeVisible();
  });

  test('leaving a full group hands the seat to the waitlist', async ({ page }) => {
    await enterDemoGuest(page);
    await page.goto('/night/g-nn3');
    await expect(page.getByText(/θέση σου θα περάσει στο πρώτο άτομο|seat will pass to the first person/)).toBeVisible();
    await page.getByRole('button', { name: /Αποχώρηση από την ομάδα|Leave the group/ }).click();
    await page.getByRole('button', { name: /Ναι, αποχώρηση|Yes, leave/ }).click();
    await expect(page).toHaveURL(/\/plans$/);
    await page.goto('/night/g-nn3');
    await expect(page.getByText(/για τα μέλη της ομάδας|for group members/)).toBeVisible();
    await page.goto('/trust');
    await expect(page.getByTestId('standing-level')).toHaveText(/Όλα καλά|All good/);
  });

  test('a moderator upholds an appeal', async ({ page }) => {
    await enterDemoAdmin(page);
    await page.goto('/admin');
    await page.getByRole('tab', { name: /Μετριασμός|Moderation/ }).click();
    const appeals = page.getByRole('region', { name: /Ενστάσεις για απουσίες|Appeals for absences/ });
    await expect(appeals.getByText(/Είχα πυρετό/)).toBeVisible();
    await appeals.getByRole('button', { name: /^Αποδοχή$|^Uphold$/ }).click();
    await expect(appeals.getByText(/Καμία ένσταση σε αναμονή|No pending appeals/)).toBeVisible();
  });

  test('the organizer widget works signed out', async ({ browser }) => {
    const ctx = await browser.newContext();
    const page = await ctx.newPage();
    await page.goto('/embed/organizer/platform');
    await expect(page).toHaveURL(/\/embed\/organizer\/platform$/);
    await expect(page.getByText(/Nakamas Nights: Ιστορίες στο τραπέζι/)).toBeVisible();
    await expect(page.getByText(/Παρέα σχηματίζεται|Group forming/).first()).toBeVisible();
    await ctx.close();
  });

  test('selfie check keeps only the result', async ({ page }) => {
    // No camera in CI: make getUserMedia fail fast so the demo path is deterministic.
    await page.addInitScript(() => {
      if (navigator.mediaDevices) {
        navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException('No camera', 'NotFoundError'));
      }
    });
    await enterDemoGuest(page);
    await page.goto('/verification');
    const card = page.getByRole('region', { name: /Selfie επαλήθευση|Selfie check/ });
    await card.getByRole('button', { name: /Ξεκίνα|Start/ }).click();
    await card.getByRole('button', { name: /Ολοκλήρωση \(demo\)|Finish \(demo\)/ }).click();
    await expect(card.getByText(/Επαληθεύτηκε στις|Verified on/)).toBeVisible();
  });

  test('My Plans shows a cover on mini outing cards', async ({ page }) => {
    // The demo coffee is on a fixed date; read the page the day before, not «now».
    await page.clock.setFixedTime(new Date('2026-11-20T10:00:00+02:00'));
    await page.goto('/login');
    await page.evaluate((key) => {
      const raw = localStorage.getItem(key);
      const data = raw ? JSON.parse(raw) : { state: {}, version: 0 };
      data.state = { ...(data.state ?? {}), onboardingCompleted: true };
      localStorage.setItem(key, JSON.stringify(data));
    }, 'nakamas-store-v1');
    await page.reload();
    await page.getByRole('button', { name: /Maria/ }).first().click();
    await expect(page.locator('#main-content')).toBeVisible();
    await page.goto('/plans');
    const card = page.locator('#main-content .nakamas-card').filter({ hasText: 'Καφές στο Κουκάκι' }).first();
    await expect(card).toBeVisible();
    // Full photo depth puts the title on a covering button, so the cover img is decorative.
    const img = card.locator('img[src*="/covers/coffee.jpg"]');
    await expect(img).toBeVisible();
    await expect(img).toHaveJSProperty('naturalWidth', 1200);
    await expect(card.getByRole('button', { name: 'Καφές στο Κουκάκι' })).toBeVisible();
  });

  test('members keep Our night and cannot fake a second group', async ({ page }) => {
    await enterDemoGuest(page);
    await page.goto('/events/nn1');
    await expect(page.getByRole('button', { name: /Η βραδιά μας|Our night/ }).first()).toBeVisible();
    await expect(page.getByText(/Ή δημιούργησε άλλη ομάδα|Or create another group/)).toHaveCount(0);
    await page.goto('/events/nn1/join');
    await expect(page.getByText(/Είσαι ήδη σε ομάδα|You are already in a group/)).toBeVisible();
    await expect(page.getByRole('button', { name: /Νέα ομάδα|Start New Group/ })).toHaveCount(0);
  });

  test('«Ξανά μαζί»: a mutual mark is revealed and the stranger becomes a Nakama', async ({ page }) => {
    await enterDemoGuest(page);
    await page.goto('/history/feedback/e4');
    await page.getByRole('button', { name: /Ωραία|Good/ }).first().click();
    const again = page.getByRole('button', { name: /^EL Elena$|Elena/ }).filter({ hasText: 'Elena' }).first();
    await again.click();
    await expect(again).toHaveAttribute('aria-pressed', 'true');
    await page.getByRole('button', { name: /^Αποστολή$|^Send$/ }).click();
    await expect(page.getByRole('status').filter({ hasText: /Elena/ })).toContainText(/είστε πλέον Nakamas|you are now Nakamas/);
    await page.goto('/connections');
    await expect(page.getByText('Elena').first()).toBeVisible();
  });

  test('the night page keeps working fully offline', async ({ page, context }) => {
    await enterDemoGuest(page);
    await page.goto('/night/g-nn1');
    await expect(page.getByRole('heading', { name: /^Η βραδιά μας$|^Our night$/ })).toBeVisible();
    await context.setOffline(true);
    // Live offline: the saved-version banner appears and every interactive
    // element stays usable — the group code, the timeline steps, check-in.
    // (A cold-load-while-offline path is covered by the prod service worker,
    // which only registers in production builds.)
    await expect(page.getByRole('status').filter({ hasText: /Εκτός σύνδεσης|Offline/ })).toBeVisible();
    await expect(page.getByTestId('group-code')).toBeVisible();
    await page.getByRole('list', { name: /Χρονοδιάγραμμα βραδιάς|Night timeline/ }).locator('summary').filter({ hasText: /Check-in στην πόρτα|Door check-in/ }).click();
    const door = page.getByRole('region', { name: /Check-in στην πόρτα|Door check-in/ });
    await door.getByRole('button', { name: /Check-in για Maria|Check in Maria/ }).click();
    await expect(door.getByText(/^2\/4/)).toBeVisible();
  });
});
