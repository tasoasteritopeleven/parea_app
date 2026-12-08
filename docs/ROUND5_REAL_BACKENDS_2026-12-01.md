# Round 5: from demo to real (2026-12-01)

Branch `ccr-92dfba55-iwthnx`. It was first fast-forwarded to `origin/ccr-4a44ddef-fgcwnr`, the newest superset, with 168 commits. That branch already contains `main`, `devin/…-unified-audit` and every `cursor/*` branch, and nothing of ours was missing from it.

This round closes the gaps listed at the end of round 4: things that worked on one device, or only in the demo. Every feature below works for real when the app's own server (`server.ts`) runs. On static hosting (Cloudflare Pages) each feature falls back to what still works and says so in one plain line. No existing feature was removed.

## 1. «Ξανά μαζί»: matching on the server

**Storage.** `server/seeAgainStore.ts` uses `node:sqlite`. A mark ("I'd like to see X again after event E") is never returned by any endpoint, not even to its author. A *match* is one row per pair and event, and only the two people concerned are shown it.

**Endpoints.** Both endpoints apply a rate limit per person.

| Endpoint | What it does |
|---|---|
| `POST /api/see-again/:eventId` | Accepts `{ to: [...] }` and returns `{ mutual }` |
| `GET /api/see-again/matches` | Returns the caller's matches |

**Identity.**
- A verified, non-guest Firebase user.
- Without Firebase, local development accepts the demo id the app sends.
- Production refuses the demo id unless `ALLOW_DEMO_IDENTITY=true`. Otherwise anyone could pose as two people and create a match between them.

**Probing.**
- Marks are capped at 12 per event, and the endpoint is rate-limited.
- Marking someone who never marked you reveals nothing.
- The app offers only people from your own group for that event.

**App.**
- `pickSeeAgain` asks the server. If there is no server, it matches on this device (the demo) and says so.
- A match made later on the other person's phone arrives when the app comes back to the front, and is announced once.

**Firebase contract.**

The Firestore rules for the two collections:

| Collection | Who can read | Who can write |
|---|---|---|
| `seeAgainPicks/{eventId}_{uid}` | The author only | The author, under the limits below |
| `seeAgainMatches` | The two members | Nobody (Cloud Function only) |

Limits on writing to `seeAgainPicks`:
- At most 12 people, never yourself.
- Only members of your own group for that event.
- Server time.
- Not as a guest.

`functions/src/seeAgain.ts` is the Cloud Function rule that writes the matches.

## 2. Invites that open everywhere, even with no server

**Card in the link.** The invite link now carries the public card in its `#fragment`:
- event, date, area, host's first name, counts;
- a 64-bit reply token.

Browsers never send a fragment to a server. The guest's page therefore picks its source in this order:
1. this device's invite (the host's own device);
2. the server's card;
3. the card the link carries.

**Answers without a server.** The guest's answer becomes a short reply link, `/i/:id/r#a=…`, which the guest sends back where the invite came from.
- On the inviting device, the link counts at once.
- Anywhere else, it says where to open it.
- A link without the invite's token is rejected.

**One definition.** The card definition and its limits are now one module, `src/lib/inviteCard.ts`, shared by the app, the link and the server.

## 3. Real group calls

**Connection.**
- WebRTC, one connection per pair of people, for up to 8 people.
- The «perfect negotiation» pattern, so either side may start.
- One ICE restart before giving up on a person.

**Server.** The server only relays signaling, over the Socket.IO it already had:
- only between sockets in the same chat and the same call;
- the sender's identity is the server's, never the client's.

**ICE servers.** `GET /api/calls/ice` returns them.
- STUN by default.
- TURN with short-lived credentials when `TURN_URLS` and `TURN_SECRET` are set (coturn `use-auth-secret`).

**Call screen.**
- Live tiles, with a ring when someone is speaking.
- «N μέσα».
- Plain notes: waiting for the others, call full, members only, no call server here.
- A voice call has no dead camera button.
- People without camera or mic permission still see and hear.

**In the chat.** While a call is on, the chat shows «Ο/Η X ξεκίνησε κλήση · Μπες».

## 4. Selfie check: a real liveness check, on the device

**The check.** «Look at the camera», then two of «turn left / turn right / come closer» in a random order.
- One face only.
- It starts over if the face is lost.
- 45 seconds at most.

**What it proves.**
- A still photo or screen cannot turn or come closer on cue.
- A recording cannot know the random order.
- It is **not** a match against the profile photos. That needs a face-recognition provider. The stored record (result, method, date) would stay the same.

**Detector.**
- The browser's own `FaceDetector` where it exists.
- Otherwise MediaPipe BlazeFace (Apache-2.0), hosted by us:
  - the model is in `public/models`;
  - the WebAssembly runtime is bundled and loads only when the check starts (4.2 MB gzipped);
  - it is never precached.
- The CSP gains `'wasm-unsafe-eval'`. It lets WebAssembly compile; JavaScript `eval` stays blocked.

**Privacy.** Frames never leave the phone.

**Checked.**
- With a synthetic camera, there is no face and the check never passes.
- By hand with a still face photo (scikit-image's sample portrait), the face is found and «look at the camera» passes, then the check stops at «turn your head».

## 5. Group tickets: the venue confirms through a link

**The request.** The host's «Κράτησε N θέσεις μαζί» now creates a request on the server and gives a link for the venue's box office.

**The venue's page.** `/venue/:holdId#k=…` needs no account. It shows:
- event, seats, price, total, and the host's first name;
- «Επιβεβαίωση» or «Δεν γίνεται», with an optional note (e.g. «κωδικός 4821»).

**Keys.** Two keys, both stored as SHA-256:
- the host key, made on the host's phone, reads the status and cancels;
- the venue key, made by the server and kept in the link's fragment, decides.

**Afterwards.**
- The host's panel picks up the answer.
- Members mark «Πλήρωσα»: payment is at the door or to the host.
- A declined request offers «Ζήτα ξανά».
- Cancelling tells the venue.

**Without a server.** The demo hold stays, labelled «δεν γίνεται πραγματική χρέωση».

## 6. «Do people come back?» Anonymous return statistics

**What a device sends.** No identifier of any kind. Only:
- «active today»;
- the week it first opened the app (its cohort);
- one-time milestones: next day, first week, weeks 2–4;
- how many times nine key actions happened that day: group joined, invite made or answered, «Ξανά μαζί» sent or matched, feedback, door check-in, connected call, venue hold.

**What is never sent.** No account, page, name, event or location.

**Turning it off.**
- Settings → «Ανώνυμα στατιστικά επιστροφής» turns it off and erases what the device kept.
- It is off automatically when the browser sends Global Privacy Control or Do Not Track.
- The server also drops pings that carry those signals.

**Admin view.** Admin → «Επιστροφές» shows:
- return rates by cohort;
- active devices per day;
- key actions.

A cohort with fewer than 5 new devices shows no percentage.

## 7. Still not possible from here, and why

- **Gov.gr Wallet.** Verifying a credential requires registering Nakamas as a relying party with the wallet's operator and its trust list. It stays «Υπό διερεύνηση», with the opt-in to hear when it is ready.
- **Face match with the profile photos.** This needs a face-recognition provider and a DPIA. The liveness check above proves a real person, not which one.
- **Card payments.** These need Stripe keys and a webhook. Shares are tracked, not charged.
- **Hosting the server.** Cloudflare Pages is static. Every feature in this round needs `server.ts` on a Node host (≥ 22.5, for `node:sqlite`) for the real behaviour. Without it, each feature falls back and says so.
- **Firebase.** No project is attached. The rules (tested on the emulator) and the Cloud Function contracts are ready.
- **«Εικόνα κάρτας» on Discover.** This is still the owner's temporary comparison control (291836b). It is left until a default is chosen.

## 8. Validation

| Check | Result |
|---|---|
| tsc / eslint | 0 errors, 0 warnings |
| Token contrast | 100/100 AA across 10 themes |
| Vitest | 559 passed, 30 skipped (emulator only) |
| Firestore rules (emulator) | 30/30 |
| Playwright, app (`npm run test:e2e`) | 251 tests: 249 passed in a parallel local run; the other 2 passed on rerun (load timing). CI (one worker) green |
| a11y matrix with colour contrast | 30/30 for the new and touched pages × 5 themes (reply link, venue, tickets, event, verification, admin) |
| Playwright on the real server (`npm run test:e2e:server`, new in CI) | 7/7, three runs in a row: invites, «Ξανά μαζί», calls (video frames both ways), selfie, venue holds, metrics (2) |
| Build | main chunk 499 kB; the face detector and its runtime are separate lazy chunks |
