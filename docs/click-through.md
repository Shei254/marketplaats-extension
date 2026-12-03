# Click-through scripts

One script per vertical slice ([ADR-0016](adr/0016-vertical-slices-and-review-gates.md)). **A slice is done
when its script has been walked against a real build — not when its tickets close.** Written before the slice
is built, so it is a target rather than a report.

Numbered steps, what to click, and what must be on the screen. Where a step can fail in a way worth catching,
the failure is written down too — a script that only records the happy path reviews half the product.

> ⚠️ Relisting is delete + re-create and is destructive (ADR-0002). **Use a throwaway ad on a test
> Marktplaats account**, exactly as [`live-testing.md`](live-testing.md) says.

## Before any of them

```bash
cp .env.example .env                             # once — every credential below is read from it

docker compose --env-file .env -f infra/docker-compose.yml up -d --wait
cd apps/api && ./gradlew bootRun
npm run build -w @mprelist/extension             # dist/ — load unpacked
```

`.env` is gitignored and is the one place this repository takes credentials from: `bootRun` and `./gradlew
test` load it, and the stack gets it through `--env-file`. Anything exported in your shell still wins over
it — which is how to override one value for one command.

The extension id it ships with comes from the `key` T44 pinned in the manifest, and a test fails the build if
the two disagree; recompute it yourself with `npm run -s extension-id -w @mprelist/extension` if you have
replaced the key. The realm imports on **first start only**, so if the id is wrong the fix is `down -v`, not
a restart — and the same is true of forgetting `--env-file`, which is why compose refuses to run when the
file it names is missing rather than starting without it.

`bootRun` does **not** need it: the API's allowed CORS origin defaults to that same pinned id, and a test
derives it from the manifest's key so the default cannot go stale. Setting it anyway overrides both, which is
what a Web Store id will need at publish (#87). Whatever it resolves to, the API logs the origins it will
accept as it starts — the browser's refusal names nothing about the API, so that line is the other end of the
thread.

> **A stack started before 2026-08-21 has the realm from before [#108](https://github.com/Shei254/marketplaats-extension/issues/108)**,
> whose clients mint tokens carrying the signed-in user's name and email address. Nothing reads them and the
> script below passes either way, so the only way to notice is to decode a token — `down -v` first and it
> cannot come up. The same reset is what re-syncs a container whose realm was edited in the admin console,
> and it is what gives you the `sslRequired` compose now sets: without it Keycloak answers **403 "HTTPS
> required"** to the browser on some daemons, and step 3 below never opens a login page.

---

## Slice A · I can sign in

**Proves:** identity works, and everything shipped in #14–#26 is real.

1. `chrome://extensions` → Developer mode → **Load unpacked** → `apps/extension/dist/`.
   *Expect:* the extension is named from `brand.json` — **not** "Marktplaats Relist (POC)".
   *Expect:* **the mark on the card and in the toolbar**, not Chrome's grey jigsaw piece (T48, #78). The
   icons are resized from `brand.json`'s master by the build, so a grey piece here means a `dist/` built
   before that landed — not a missing file to go and add.
   *Expect:* the **ID shown matches `npm run -s extension-id -w @mprelist/extension`**. This is the only
   place our derivation is checked against Chrome's own; if they disagree, stop — the realm was built from
   the wrong redirect URI and sign-in in step 3 will fail with `Invalid parameter: redirect_uri`.
2. Click the toolbar icon **while signed out**.
   *Expect:* a sign-in screen and **nothing else**. No ad list, no quota, no plan.
3. Click sign in.
   *Expect:* a Keycloak window on the realm's login page, offering **Register** and **Forgot password?** as
   well as the form. Sign in as `dev` / `local-dev-password` (infra/README.md — the password is no longer the
   username, since the realm gained a policy).
3b. **Read that page before you type in it** (T80, ADR-0033). This is the step no suite can take: what the
   theme emits is asserted file by file, and whether it *looks like this product* is only ever a human's
   verdict.
   *Expect:* the mark, the product's name from `brand.json`, and its tagline under it — on a card, on the
   stage colour, in the same typeface and the same blue as the popup that opened it. The tab says
   **"Inloggen bij uw account · <name>"**.
   *Expect:* **Dutch**, like every other screen here, and **not** the word "Marktplaats" anywhere near the
   heading — the realm's own `displayName` is "Marktplaats Relist (development)" and this page must not be
   rendering it.
   *Expect:* the eye in the password field shows and hides it. Submit a wrong password: the message is under
   the field it is about, in the error colour, and the field's own border turns with it.
   *Expect:* switch your OS to dark mode and reload — the card goes dark, **the mark does not change
   colour**, and the footer's three links still read.
   If instead you get Keycloak's own blue-grey page, Keycloak could not find the theme — it logs
   `Failed to find LOGIN theme mprelist` and serves its built-in one rather than failing. The directory is
   committed, so the usual cause is an edit that was not rebuilt: `npm run build -w @mprelist/keycloak-theme`
   and reload.
3a. Sign out and click **Register** instead. Make an account with a password under twelve characters.
   *Expect:* refused, on the form, saying why. A real one is accepted and signs you straight in — and the
   popup shows **`Free · 3 of 3`**, because the API provisions a stranger on their first call like anyone
   else. This is the path every customer takes and the only one nobody has walked.
3c. **Forget your password, and read the mail** (T82, [ADR-0035](adr/0035-the-mail-is-ours-and-so-are-the-words.md)).
   The other step no suite can take. What the theme emits is asserted key by key — the copy, the placeholder
   indexes, the markup the sanitizer allows — and whether a mail *reads like this product* in an inbox is a
   human's verdict. **Needs the two Mailtrap variables** in `.env` (infra/README.md § Mail); without them
   Keycloak logs a send failure and nothing arrives, on the server rather than on the screen.
   Click **Wachtwoord vergeten?**, give `dev@example.invalid`, then open your Mailtrap inbox.
   *Expect:* in the inbox list, the sender reads **AdBump** rather than a bare address — that is
   `smtpServer.fromDisplayName`, which no theme can reach — and the subject is
   **"Je wachtwoord opnieuw instellen · AdBump"**.
   *Expect:* the card: the brand ramp as a rule across the top, the name at the head in the display step, the
   tagline under it, and the same three links the sign-in card has in its footer.
   *Expect:* **je and never u**, and the string `mprelist` nowhere — the body names the product, where
   Keycloak's own would say "uw mprelist (development) account". That sentence is the whole ticket.
   *Expect:* the call to action is a filled blue rectangle. If it is a plain blue underlined link instead,
   OWASP's own CSS property list dropped some of the declarations — the mail still works, and
   `src/email/copy.test.ts` is where the allowlist is written down and where to add what you learn.
   *Expect:* Mailtrap's **HTML** and **Text** tabs both say the same thing, and the text one carries the raw
   link. Keycloak sends `multipart/alternative`; a client that shows you the second one must not see a
   different mail.
   Then press the button: it lands on the reset form, on our own login theme.
   **Worth doing once, not every time:** forward that mail to a real Gmail address. Gmail is the client whose
   sanitizer the design is built around — it keeps no `:root` rule and resolves no custom property — and it
   is the only way to see what most recipients will.
4. *Expect:* the window closes on its own and the popup shows the signed-in state.
5. Read the header.
   *Expect:* **`Free · 3 of 3 reposts left`** and a reset date about a month out. That number came from
   `/api/me`, which came from the tier catalog seeded in #18 — this is the first time any of it has been
   seen.
6. Read the list.
   *Expect:* your real Marktplaats ads, with titles and prices. Empty account → "You have no active ads",
   not a spinner and not an error.
6a. Type part of one ad's title into the search box (T31, #40), one letter at a time.
   *Expect:* nothing happens on the first letter, and from the second the list narrows **once you stop
   typing** — not on every keystroke. Watch the **Network** tab of the marktplaats.nl page's DevTools: one
   `…/listings?query=…` per pause, not one per letter. Then type something no ad is called.
   *Expect:* "No ads match “…”", **never** "You have no active ads" — the second would be a lie about the
   account. Clear the box with the ✕.
   *Expect:* the whole list is back **immediately**, with no wait.
6b. Type a query that matches, then **immediately** type a different one that also matches, faster than the
   pause.
   *Expect:* the list ends up showing the second query's matches. The first request may still be in flight;
   it must not be allowed to land on the screen afterwards. This is the failure the suite pins and a real
   account is the only place the timing is real.
6c. With a search on the screen, press **Refresh**.
   *Expect:* the box keeps its query and the search is re-run — not an emptied box and the whole list.
7. Close the popup and reopen it.
   *Expect:* still signed in, no second Keycloak window. Quota still 3 — **`/api/me` spends nothing**, so
   opening the popup five times must not cost a unit.
8. **Stop the API** (`Ctrl-C` on `bootRun`) and reopen the popup.
   *Expect:* "unavailable, retry". **Never "active", never a quota.** Fail-closed applies to display.
9. Restart the API, sign out.
   *Expect:* back to step 2's screen — tokens cleared, list gone.

---

## Slice B · The gate bites

**Proves:** the enforcement stack behaves the way ADR-0007 says, judged from a human's chair.

1. Signed in on Free with 3 left, click **Repost** on a throwaway ad.
   *Expect:* the row goes busy, the other rows lock, and the ad is deleted and recreated on Marktplaats.
2. *Expect:* the header now reads **`2 of 3`**, from `/complete`'s response — **without** a second `/api/me`
   call.
2a. Find that same ad through the search box and repost it from there.
   *Expect:* the list comes back **still filtered**, showing the fresh ad — a repost re-runs whatever is on
   the screen, and the new ad has a new id, so a list that did not re-read would offer a Repost button for an
   ad that no longer exists.
3. Immediately click **Repost** on another ad.
   *Expect:* the row **counts down 10–30 seconds** and says *"…so your reposts look like clicks rather than
   a script"* — the pace (#54), not a refusal. When it reaches zero the relist runs and **succeeds**. That is
   the point of pacing: it keeps you under #25's 5s rail rather than discovering it, so this step no longer
   produces the cooldown it used to.
3a. To see the rail itself, set `MPRELIST_MINIMUM_INTERVAL=5m` in `.env`, restart the API, and repost twice.
   *Expect:* the second is refused with a **cooldown countdown**, and every row locks — the rails are per
   user. Comment the line back out afterwards.
4. Wait it out, then spend the remaining two.
   *Expect:* the header reads **`0 of 3`**.
5. Click **Repost** again.
   *Expect:* the button is **live** before you press it — a spent period locks nothing, because that number
   comes back without you (T32, #41) — and the press is **refused before anything is deleted**. The row then
   goes dark and says which limit it hit, the ads are **still listed**, and the prompt above them is
   upgrade-shaped with the reset date. The list staying visible is deliberate — it is the conversion surface.
6. **Stop the API** and click **Repost**.
   *Expect:* refused, and **no ad is deleted**. Fail-closed means no relist without a fresh `200`.
7. Restart the API. In `psql`, raise the free tier's quota to 5; reopen the popup.
   *Expect:* `2 of 5`, and relisting works again. One subtraction, three readers.
8. Lower it to 1 while 3 units are held; reopen.
   *Expect:* `0 of 1`, **never a negative number**.

---

## Slice C · I can pay, and it unlocks

**Proves:** the money loop, end to end, in test mode.

```bash
stripe listen --forward-to localhost:8080/api/stripe/webhook
# `stripe listen` prints a signing secret, and the API refuses every event without it. Both of these go in
# .env — the same file the stack and `./gradlew test` read — and then (re)start bootRun:
#   MPRELIST_STRIPE_WEBHOOK_SECRET=whsec_…
#   MPRELIST_STRIPE_SECRET_KEY=sk_test_…          # the test-mode key `GET /api/plans` reads amounts with
npm run dev -w @mprelist/web        # http://localhost:5173 — where steps 5 and 6 land
```

The secret is per session, so a new `stripe listen` needs a new line in `.env` and a restart. Unset, the API starts
and says so at WARN — **"No Stripe webhook secret is configured, so every Stripe event will be refused"** —
and every event below comes back `400` in the `stripe listen` output. That log line is the other end of the
thread, since a refused webhook looks like nothing at all from the dashboard.

`stripe listen` forwards **everything**, which is what makes steps 1 to 8 work with no configuration. A
deployed endpoint (T57, #88) is subscribed by hand, and the five it needs are `price.created`,
`price.updated`, `customer.subscription.created`, `customer.subscription.updated` and
`customer.subscription.deleted`. Anything else is answered `200` and ignored.

The Checkout session (T19, #29) has to be created with **`http://localhost:5173/success`** and
`/cancel`; those two paths are `PATHS` in `apps/web/src/routes.ts` and Stripe holds the only other copy of
them. The dev server answers every path with the one `index.html`, which is what makes `/success` a page
rather than a 404 — a host that does not (T55, #86) breaks this step *after* the money has moved.

1. In the Stripe **test** dashboard create a Product and a recurring Price, tagged
   `metadata.tier_code = pro`. Give the Price a **nickname** if you want the tier renamed; without one it
   keeps the name it has.
   *Expect:* the sync webhook fires and the seeded `pro` row gains a `stripe_price_id` and `published`
   — **and its quota is still 50**, not overwritten.
2. Create a Price with **no** `tier_code`.
   *Expect:* nothing is adopted. No tier appears. (It shows up in slice D's unadopted list.)
2a. Create a Price tagged with a code no tier carries — `metadata.tier_code = starter`.
   *Expect:* a **draft**: the tier exists at quota 0, unpublished, and is on no plan card. It is what T53
   publishes.
3. With quota exhausted, open the popup and click **See plans** on the prompt.
   *Expect:* plan cards with **real amounts from Stripe**, and the plan you are on shown as a card of its own
   marked **Current**. Pro and Power carry an amount; **Free does not** — a tier `/api/plans` does not sell is
   one this popup knows no price for, so it shows what is left of it instead. The draft from step 2a is not
   there either. Comment `MPRELIST_STRIPE_SECRET_KEY` out of `.env` and restart to see the other half: `503`,
   and "Prices couldn't be loaded" rather than a guessed amount.
   *Also:* **Plans** in the header reaches the same screen without being out of relists, which is the only way
   in for somebody who is paying and wants to cancel.
3a. Read the line under **Choose a plan**.
   *Expect:* **"Pay with iDEAL, PayPal, card or SEPA Direct Debit."** — the methods ticked in the Stripe
   dashboard (T22 keeps that list: iDEAL, SEPA, PayPal and card) in the popup's own order, rather than a
   string in the popup (T65, #137, [ADR-0022](adr/0022-the-plan-screen-names-the-payment-methods.md)). Untick
   one there and it leaves the sentence — **though not for up to `mprelist.stripe.payment-method-cache`
   (15m)**. Unlike an amount, a configuration is mutable in place, so that TTL is real staleness rather than a
   bound on a mistake; restart the API to see the change at once. A method the popup has no name for is left
   out silently, so enabling Klarna changes nothing on screen — the API logs the whole offered set each time
   it refreshes, and that log is where a missing name shows up.
   *The half that matters more:* the cards never depend on any of this. When Stripe cannot be asked the line
   is simply absent and **every card is still there** — the one place this route is deliberately not
   all-or-nothing, because a missing sentence is not a wrong comparison.
4. Click **Upgrade** on Pro.
   *Expect:* a Stripe Checkout tab opens. The popup closes — that is expected, not a bug. The tab is opened by
   the **service worker**, so if nothing happens the worker console is where to look, not the popup's.
   *Also:* the page offers **iDEAL, SEPA, PayPal and card** (T64) — the same four the sentence in 3a named,
   which is the check that matters: the popup read them from the dashboard rather than holding a copy.
   One thing in `apps/api` does name methods, and only ever to withhold them: iDEAL, Bancontact and Sofort
   bill again through a SEPA mandate, so `CachedPaymentMethods` drops them from 3a when **SEPA Direct Debit**
   is off, logging an `INFO` line each refresh that names the ones it dropped. **iDEAL absent from 3a is
   therefore either the dashboard or that** — read the log before hunting the dashboard. Nothing else in
   `apps/api` names a method, so any other absence is the dashboard. PayPal missing *here* while it works on
   a one-off Checkout is Stripe's per-account **recurring** setting for PayPal, which is the one part of T64
   that is not a checkbox. That is also the gap ADR-0022 records as unclosed: 3a can name a method this page
   then does not offer.
5. Pay with `4242 4242 4242 4242`.
   *Expect:* redirect to `apps/web`'s success page, which asks you to reopen the extension and **does not
   ask you to log in**.
5a. Do 4 and 5 again on a fresh account, paying with **PayPal**.
   *Expect:* the same success page and the same `customer.subscription.created`. **No PayPal business account
   is connected in test mode and none is needed.** If Checkout lists PayPal among the methods, choosing it and
   clicking **Pay** is the whole flow; if it renders PayPal's own *button*, that hand-off wants a personal
   PayPal **Sandbox** account. The mirror (T20, #30) reads the subscription and never the method, so nothing
   downstream of here can tell the two payments apart — which is the whole of why PayPal is a method.
6. Reopen the popup.
   *Expect:* **`Pro · 50 reposts left`** and unlocked buttons, and `resetAt` is **Stripe's** period end rather
   than a month from signing up. Relist once to confirm.
   *If it still says Free:* the webhook is where to look, not the popup — `stripe listen` shows the
   `customer.subscription.created` delivery and its status, and a `400` there is the signing secret.
6a. Still on Pro, open **Abonnementen** (T90, [ADR-0042](adr/0042-a-switch-buys-a-fresh-period-now-or-at-renewal.md)).
   *First time only, in every Stripe account (operator step):* turn **off** *Customers can switch plans*
   (Settings → Billing → Customer portal → Subscriptions). Switching is the cards' now; the Portal keeps payment
   details, invoices and cancelling. A deployed webhook endpoint also needs the five schedule events (see the
   list above step 1).
   *Expect:* every other plan's button reads **Overstappen · € … per maand** — never a bare price, which is
   Checkout — and your own card offers only its other Rhythm, where the plan has one.
   - **Overstappen, Nu.** Press another plan's Overstappen.
     *Expect:* the card opens an inline confirm: **Nu** with *"Je betaalt vandaag € …"* (Stripe's preview,
     the plan's full price) and *"Je nieuwe maand begint vandaag met N herplaatsingen; wat over is van Pro
     vervalt."*, **Op {datum}** with the card's price, neither highlighted, and **Annuleren**. Press **Nu**.
     *Expect:* "Gelukt", and within a few seconds that card says **Huidig**. In Stripe the subscription has a
     **new billing period starting today**, an invoice for the full price, and no proration lines. The popup's
     strip shows the new plan's **full grant**, e.g. *60 van 60* after Pro → Power with 50 used.
   - **Overstappen, Op {datum}.** Press another plan's Overstappen and choose **Op {datum}**.
     *Expect:* nothing charged. `subscription_schedule.created` and `.updated` arrive; your card says **"Gaat
     op {datum} over naar X"** with **Ongedaan maken**, and X's card says **Vanaf {datum}**. In Stripe the
     subscription is controlled by a schedule with two phases.
   - **Ongedaan maken.** *Expect:* `subscription_schedule.released`, and both lines go. In Stripe the
     subscription has no schedule.
   - **A switch now replaces a pending one.** Schedule one, then switch to a third plan with **Nu**.
     *Expect:* the schedule is released before the update, and nothing is left pending.
   - **The switch taking over.** With a switch scheduled, advance a Stripe test clock past the renewal.
     *Expect:* `customer.subscription.updated` at the new Price, the card says **Huidig**, nothing is pending,
     and the API logs that it released the schedule: in Stripe the subscription has no schedule any more.
   - **Dunning.** Put `4000 0000 0000 0341` on the customer and let a renewal fail (or use Stripe's test
     clock). *Expect:* the cards offer no Overstappen and say **"Betaal eerst je openstaande factuur via
     Betaling beheren."**; the API answers any switch with `409 OPEN_INVOICE`. A switch already pending still
     shows **Ongedaan maken**, and it works.
   - **Open check, for a later session — cancelling while a switch is pending.** Stripe's API refuses
     `cancel_at_period_end` on a subscription a schedule controls (checked 2026-11-12). Not yet checked: what
     the **Customer Portal** does then — whether it offers *Opzeggen*, and whether that succeeds or errors.
     Schedule a switch, open **Betaling beheren**, and try to cancel. Today nothing releases the schedule
     first: if the Portal refuses, the subscriber has to press **Ongedaan maken** before cancelling. Record
     what you see in ADR-0042 and decide whether *Betaling beheren* should release a pending switch first.
7. Open the Customer Portal from the popup — **Plans → Manage billing** — and cancel **immediately** (not at
   period end, which is what the Portal offers by default — "cancel now" is in the test dashboard's own
   subscription view).
   *First time only:* the Portal has to be **saved once in the Stripe dashboard** (Settings → Billing →
   Customer portal) before `POST /api/portal` can open a session at all. Until it is, Stripe answers *"No
   configuration provided and your test mode default configuration has not been created"*, the API logs that
   message at WARN and answers `503` — which the popup shows as unavailable, with nothing to say it is a
   dashboard setting rather than an outage. That log line is the only place the two are told apart.
   *Expect:* when Stripe reports the end, the popup shows **`Free · 3`** — not a lockout, and **not** a 402.
   `stripe_customer_id` is still on the row and `stripe_subscription_id` is gone, which is what makes step 7a
   one billing history. That is [ADR-0018](adr/0018-lapse-falls-back-to-the-default-tier.md).
7a. Buy Pro again.
   *Expect:* Checkout is prefilled as the **same customer**, and the popup is back on Pro. The Stripe
   dashboard shows one customer with two subscriptions, not two customers.
8. Force a failed payment (`4000 0000 0000 0341`) on a fresh subscription.
   *Expect:* during dunning the popup keeps the **paid tier**, shows locked buttons, and the copy is
   **"update your card"** with an **Update card** button that opens the Portal — not "resubscribe".
9. Stop the API, then open the plan cards.
   *Expect:* "Prices couldn't be loaded", with **Try again** beside it. Never a guessed amount, never a free
   plan. A user who has never paid clicking **Manage billing** gets "you haven't paid for anything yet" rather
   than an error — that one is a `404` and is the ordinary answer.

---

## Slice D · I can run it

**Proves:** you can operate the product without a database client.

```bash
npm run dev -w @mprelist/web        # http://localhost:5173/admin
```

The realm's `mprelist-dashboard` client registers **`http://localhost:5173/`** and Keycloak matches redirect
URIs exactly, so sign-in lands on `/` and the page rewrites the address bar to `/admin` afterwards. Seeing
`?code=…` in the bar for a moment is that, working.

1. Open `/admin` **signed out**.
   *Expect:* Keycloak's login page immediately — there is no sign-in button, because arriving here *is* the
   request to sign in. Then the tier list.
2. Sign in as a **non-admin** dev user (`dev`).
   *Expect:* **"Not your corner"**, and a **Sign in as somebody else** button. Not a retry: signing in again
   returns the same person. The API enforces the role server-side as well — the screen only decides what to
   say, and without the button this step is a trap with no way out.
3. Sign in as the admin (`dev-admin`).
   *Expect:* a dashboard — a sidebar, the **Tiers** page open on it, and four counts over the table saying how
   many plans there are, how many are on sale and how many are drafts. Under those counts, one warning line
   saying a price in Stripe carries no tier: the Price from slice C step 2 — a missing `tier_code` must be
   visible, not silent. Open the line and it lists them. With every Price tagged there is no line at all,
   because empty is the *good* state; if Stripe is unreachable the line says the list is unknown rather than
   showing nothing.
4. Set the default tier's quota to **0** and save.
5. Sign in to the extension as a **fresh** user.
   *Expect:* they are provisioned, they see their ads, and every button is locked with an upgrade prompt.
   **No error, no failed sign-in.** This is "the admin decided there is no free tier".
   *Check what locks it:* the buttons are dark **before anything is clicked** — nothing is sent and nothing
   is refused (T32, #41). Put the quota back to 3, repost three times until the strip reads 0, and the
   buttons are **live** again: a spent period is not a plan without reposts, and that number goes back up
   without the user. The prompt above the list changes with it.
6. Look for a way to unset `isDefault`.
   *Expect:* there isn't one. Only **Make default**, on the tiers that are not it — a catalog with no default
   provisions nobody, so the API offers no request that could produce one and the screen has no control for
   it. Moving it to another tier and back is the whole of what can be done.
7. Create a draft: add a Price in Stripe with a `tier_code` nobody has published.
   *Expect:* it appears in `/admin` at quota 0, marked **draft** and highlighted, and **not** on the popup's
   plan cards.
8. Give it a quota and tick **On sale**.
   *Expect:* it appears on the plan cards, and it can be bought. Try the same on a tier with **no** Stripe
   Price: the form says so before you save, and the API refuses it anyway.
9. Click **New plan** and create one without leaving the screen.
   *Expect:* the form **shows** the currency your Stripe account settles in rather than offering a choice —
   every tier is priced in it, because a plan screen with two currencies on it is not a comparison — and says
   the amount is written once. On submit, Stripe
   has a new Product and Price tagged `metadata.tier_code`, and `/admin` has the tier, **not on sale**.
   *Check the other side:* `stripe listen` shows a `price.created` arriving a moment later and the tier does
   not change again — the sync is the same path either way, and the second write is a no-op.
9a. Create another with the **same code**.
   *Expect:* refused. Codes are permanent; adopting it would repoint the first tier's Price and leave its
   subscribers paying the old amount for a plan advertising a new one.
9b. Create one for **1 cent**.
   *Expect:* Stripe's own words on the screen — "amount must be at least 50 cents" or similar. That sentence
   is the one thing that says what to change, which is why this route answers a `problem` at all.
9c. Stop `stripe listen` and create a plan.
   *Expect:* it still works. The route adopts the Price itself through the same call the webhook makes, so
   the tier appears whether or not anything is forwarding events.
9d. Click **Prices** on a plan and add the rhythm it does not sell at yet.
   *Expect:* the popup's card for that plan now has **two buttons**, one per rhythm, each saying its own
   amount — one plan, not two. Buy the annual one and check the Stripe dashboard shows a yearly subscription.
9e. Click **Prices** again and pick a rhythm it *already* sells at.
   *Expect:* the form says a replacement is being created and that **everybody already subscribed keeps the
   price they signed up at**. After saving, the plan card shows the new amount and the other rhythm is
   untouched — which the single price column could not do.
9f. **Drag a row by its handle** in the **Order** column and drop it on another (T75, #164,
   [ADR-0030](adr/0030-the-catalog-order-is-the-operators.md)).
   *Expect:* the row moves at once, and stays moved. **Then reopen the popup's plan cards: they are in the
   same order.** That is the whole ticket — the order was `order by relist_quota_per_period, code` until now,
   which nobody chose and which cannot put Pro above Power.
   *This step is not optional and has no substitute.* `apps/web` runs on `happy-dom`, which ships no
   `DragEvent` and answers zeros for `getBoundingClientRect`, so **no automated test anywhere covers the drop**
   — a dnd library's would not have been testable either, which is half of why there is none. If reordering by
   drag breaks, the suite stays green and this step is what notices.
   *Also try the buttons:* **↑** and **↓** on each row do the same thing through the same code and are the
   keyboard path — the first row has no **↑** and the last no **↓**, because there is nowhere to go. Those
   *are* covered by `AdminApp.test.tsx`.
   *And the half that looks like nothing:* drag **Free** to the top. The admin table changes and the plan
   cards do not, because free is on no card. Every tier carries a place on purpose — a position that existed
   only while a tier was published would be lost the first afternoon somebody took a plan off sale and put it
   back.
9g. With `/admin` open, add a Price in Stripe tagged with a **new** code, then — **without reloading** — drag
   a row.
   *Expect:* the row snaps back and a line says the catalog changed while the page was open and has been
   reloaded. The new draft is now in the table, at the **bottom**. One refusal for "a tier you did not list",
   "a code that is not there" and "a code twice", because all three mean the same thing to this screen: what
   it is holding is stale.
9h. **Rename the free tier** (T76, [ADR-0031](adr/0031-the-free-tier-is-the-one-without-a-price.md)). Click
   **Edit** on the row with no price and type *Gratis* into Name.
   *Expect:* the hint under the field reads **Filed under `gratis`** while you type, and a warning says
   saving moves the code and that nobody on the tier moves with it. Save, and the **Code** column on the row
   says `gratis`. Then **reopen the popup**: the plan strip says Gratis, and the account is still on the same
   tier with the same quota — a subscription points at the row, not at the code.
   *Then try three names that cannot work:* **Pro** (a code the catalog already holds), **Order** (the one
   code `PUT /api/admin/tiers/order` has taken, so a tier filed under it could never be opened again) and
   **!!!** (nothing to make a code from). Each is refused on the form with no request sent — watch the
   network tab and see nothing leave.
   *And on any other row:* open **Edit** on Pro and rename it. The code does not move and the notes say why
   — Stripe holds the same code on its price and that copy is how the sync finds the tier again.
9i. Click **Prices** on the free tier.
   *Expect:* before any amount is typed, the form says this is the one tier nobody can buy, that it is the
   tier every new account is provisioned onto, and that its code becomes permanent. **It still lets you do
   it** — an operator may genuinely want to start charging for what was free, and refusing would force a
   default-tier swap that hands new accounts a paid tier for nothing while it happens. Add a price, then
   reopen **Edit**: the name field is display text again and the code is fixed.
10. Reprice: in Stripe, create a **new** Price tagged with an existing tier's code.
   *Expect:* the tier repoints, the plan cards show the new amount, and anybody already subscribed keeps
   paying the old one — which is Stripe's immutability, not a bug. Force a failed payment on one of them and
   check the popup still turns to **"update your card"**: their Price no longer matches any tier, and their
   status is mirrored all the same.
9. Leave `/admin` open for longer than the realm's five-minute access token and click **Save**.
   *Expect:* Keycloak takes over and hands you back where you were — the token lives in memory only and there
   is no refresh, so a `401` is one redirect rather than an error.

### The night Marktplaats moves something (T27, #36)

The other half of operating this, and the only one with no screen: the client config is an environment
variable and a restart. Run these from a `build:dev` extension with the service-worker console open.

11. With `MPRELIST_CLIENT_CONFIG` unset, `await __clientConfig()`.
   *Expect:* `{ status: "stored", config: { schemaVersion: 1, endpoints: {}, csrf: null, pacing: null } }`.
   The empty document is the ordinary answer and it means *your defaults are correct* — not a `404`, not a
   `503`. `await __getEndpoints()` shows the built-in paths, unchanged.
11a. Set `MPRELIST_CLIENT_CONFIG={"endpoints":{"deleteAd":"/seller/api/nonsense"}}` and restart the API. Then
   `await __clientConfig()` and `await __getEndpoints()`.
   *Expect:* `deleteAd` is now the nonsense path and **nothing else moved**. Relisting a throwaway ad now
   fails *before* the delete, which is the point: the ad survives. Take the variable back out, restart, and
   `await __clientConfig()` — the empty document supersedes it and the built-in path is back. **This is the
   whole feature**, and both directions of it.
11b. Set it again, then `await __setEndpoints({ deleteAd: "/mine/delete" })`.
   *Expect:* `__getEndpoints()` says `/mine/delete`. Your override outranks the served document — the call
   #36 left open — so a config deploy cannot pull a path out from under you mid-session. Clear it with
   `chrome.storage.local.remove("endpointOverrides")` and the served one is back.
11c. Set `MPRELIST_CLIENT_CONFIG={"csrf":{"mode":"eval","header":"x"}}` and restart the API.
   *Expect:* **it does not start**, and the log names the four modes there are. A mode no client has a branch
   for is where "strictly data" is enforced rather than asserted. Same for `{"endpoint":{…}}` — a misspelt
   field deploys nothing, and this is the only moment anybody can be told.
11d. Set `MPRELIST_PACING_MIN_MS=2000` and `MPRELIST_PACING_MAX_MS=3000`, restart, `await __clientConfig()`,
   then repost two ads in a row from the popup.
   *Expect:* the second waits about two seconds instead of 10–30. The backend's own 5s rail is untouched, so
   it will refuse that second relist — which is correct and is the thing to see: the client's pacing is a
   courtesy the server does not trust, and a window set under the rail buys the cooldown it exists to avoid.
   The window is two settings rather than a line of `MPRELIST_CLIENT_CONFIG` because it is the field anybody
   actually changes; setting it in both places is refused at startup, and so is half of one.
11e. Stop the API entirely and `await __clientConfig()`.
   *Expect:* `unavailable`, and `chrome.storage.local.get("clientConfig")` still holds the last document. A
   backend that blinked must not un-apply the hotfix that is holding relisting together.

---

## Go-Live · The stack is somewhere else (T55, #86)

Not a slice: there is no screen here that slices A–D have not already reviewed, and what is being checked is
that the same screens work when nothing is on your machine. Walked **on the host**, from a clone of this
repository. [ADR-0020](adr/0020-deployment.md) is the shape of it and
[`infra/README.md` § Deploying](../infra/README.md#deploying) is the runbook.

The realm this imports is **not** `infra/keycloak` — that is [T56 (#87)](https://github.com/Shei254/marketplaats-extension/issues/87)'s
export, and it has to exist before step 2. TLS is Caddy's, also T56: `api`, `web` and `keycloak` publish no
ports of their own, so every step below reaches them through it. The four hostnames may be **sslip.io** ones
if the domain has not arrived — the script is identical either way, which is the point of that phase.

1. `cp infra/production.env.example production.env`, fill in everything except
   `MPRELIST_KEYCLOAK_ADMIN_PASSWORD`, and bring the stack up.
   *Expect:* it refuses to start and names that variable and what it is for. Every credential and every
   address here is a variable with no default, so a half-filled deployment is a refusal rather than a stack
   running on somebody's guess. Fill it in.
2. `docker compose --env-file production.env -f infra/docker-compose.prod.yml up -d --wait`.
   *Expect:* both images **pull** from GHCR — the host compiles nothing — and all five containers report
   healthy. The API's own check is a `401` from `/api/me` — the application answering *and* the resource
   server in front of it — so `--wait` returning means more than a listening port.
   ([ADR-0023](adr/0023-ci-builds-the-images-and-the-host-pulls.md); before that amendment this step was
   `--build`, and on a 1 vCPU host it is the step that made it necessary.)
3. Open `https://www.<domain>/success` and `https://www.<domain>/privacy` directly, without going through
   any other page.
   *Expect:* the pages, not a 404. **This is the step this ticket exists for**: one build and one
   `index.html`, so a host left on its default breaks the page a customer lands on after the money has moved
   — and the privacy URL is the one the Web Store listing publishes (T58, #89).
4. Open `https://admin.<domain>/` and watch the address bar.
   *Expect:* it becomes `https://admin.<domain>/admin/`, and the admin corner renders rather than the public
   site's not-found page. **A redirect and not an internal rewrite is the whole of this step**: nginx answers
   every path with the same `index.html`, and the surface is chosen in the browser from `location.pathname`,
   so a proxy rewrite would leave that at `/` and change nothing while looking correct
   ([ADR-0023](adr/0023-ci-builds-the-images-and-the-host-pulls.md), corrected 2026-09-02). Then sign in and
   confirm the `?code=…` survives the redirect.
5. `curl https://www.<domain>/config.js`.
   *Expect:* the two addresses from `production.env`, not `localhost`. This is what the admin corner signs in
   and calls the API with; empty values here would mean it had fallen back to the addresses the bundle was
   built with.
6. Sign in at `https://admin.<domain>/admin` as a realm admin and change a tier's quota.
   *Expect:* the sign-in leaves for the deployed Keycloak and comes back signed in, and the save succeeds.
   A `401` on the save with a successful sign-in is the API trusting a different issuer than the browser
   used — check that step 5's issuer and `SPRING_SECURITY_OAUTH2_RESOURCESERVER_JWT_ISSUER_URI` are the same
   address.
7. From your laptop, `psql postgres://mprelist@<host>:5432/mprelist`.
   *Expect:* it cannot connect. The database publishes no port; the two services that need it are on the
   compose network.
8. Reach Keycloak over plain `http://` from off the host — `curl -H 'Host: auth.<domain>' http://<ip>/`.
   *Expect:* Caddy redirects to `https://`, and reaching the container directly is refused because it
   publishes no port at all. Before Caddy existed this step expected
   `403 {"error_description":"HTTPS required"}` from Keycloak itself, and that answer is still what the realm
   would give: it imports as `sslRequired: external` because this compose file, unlike the local one, never
   relaxes it. Two defences now, and the outer one is the one that should fire.
9. Set `MPRELIST_CLIENT_CONFIG` in `production.env` to a nonsense `deleteAd` path and re-run the `up`
   command; then `curl` `/api/client-config` with a token.
   *Expect:* the patch is served. The night Marktplaats moves something, this is the whole fix and it is a
   restart of one container — the ADR-0013 lever, now on a stack a user's extension can actually reach.
10. `docker compose … exec -T postgres pg_dump -U mprelist mprelist | gzip > mprelist-$(date +%F).sql.gz`.
   *Expect:* a file with a schema in it. Nothing backs this up for you and the volume is the only copy of
   every subscription this application knows about.

11. Build the extension with `deployment.json` naming the deployed addresses, load it unpacked, and sign in.
    *Expect:* the sign-in leaves for the deployed Keycloak and the popup renders a plan. Then edit one
    address to a name that does not resolve and rebuild.
    *Expect:* the popup's "unavailable" state, and **not** a build that silently falls back to `localhost` —
    an unresolved address fails the build ([ADR-0024](adr/0024-the-extension-addresses-are-built-in.md), the
    guard `brand.json` established in T48). This is what the note below used to say could not be checked.
12. Push a tag while one test job is failing.
    *Expect:* no deploy. The deploy job `needs:` all three — one of only two `needs:` in the workflow, the
    other being the release that attaches the extension zip — and ADR-0023 says why an *act* may wait where a
    *verdict* may not. Then re-run it with the
    `workflow_dispatch` override and confirm the override is visible in the run's own log.
13. Kill the API container and watch it come back; then check `docker stats`.
    *Expect:* every container inside its limit, and the API's heap sized from `MaxRAMPercentage=70` rather
    than from the JVM's 25% default. An unexplained restart loop here is the OOM killer, not the application
    — which is the failure mode the budget exists to make legible.

**What this does not check:** that `deployment.json` and `production.env` agree. Nothing can — the second is
never committed — so step 11 is the only place a mismatch surfaces, and it surfaces as a real sign-in against
a real realm. **And what it deliberately does not check yet:** the *published* extension, which is T58
(#89)'s, and which cannot be walked until the Web Store has assigned an id — see
[`infra/README.md` § Before the first `up`](../infra/README.md#before-the-first-up) for why that ordering
comes before the realm's first start rather than after it.


---

## After Go-Live · I can repost several at once (T68, T67)

**Proves:** a batch is the worker's and not the popup's, it is paced wider than a single repost, and every way
it can stop leaves the user's ads accounted for.
[ADR-0025](adr/0025-bulk-repost-is-entitled-queued-and-paced-wider.md).

> ⚠️ Every step here deletes and re-creates real ads. **A test account with several throwaway ads**, and
> enough of them that a selection is a selection — five is the fewest that makes step 6 meaningful.

> 🚫 **Not walkable: the feature is not in the extension.** Bulk was withdrawn from the popup on 2026-09-07
> ([ADR-0027](adr/0027-the-popup-stops-offering-bulk-repost.md)) and its client half — the runner, the
> alarm, the selection and the `__startBatch` hooks — was removed on 2026-09-27
> ([ADR-0038](adr/0038-bulk-repost-leaves-the-extension.md)). **The walk moved with the feature**: it is
> [T70](https://github.com/Shei254/marketplaats-extension/issues/155)'s, performed once bulk is rebuilt. The
> bid row (T67) above is unaffected and needs no run.

**The bid row first (T67), because it is one look and needs no run.** Put a bidding ad on the test account.
*Expect:* the row shows the **`Bieden` chip and no amount at all** — no `vanaf`, no `€ 0,00`, no number
carried over from a bidder. A `FIXED` ad beside it still shows `Vraagprijs € X`, a free one `Gratis` with no
number.

1. Signed in on **Free**, look at the list.
   *Expect:* a checkbox on every row, **disabled**, with one line pointing at Plans — and a **working
   per-row Repost button**. The locked control is the conversion surface (ADR-0007); the working one is the
   proof that bulk sells convenience rather than capability.
2. On **Pro** with 4 reposts left, tick ads until they stop ticking.
   *Expect:* the fifth box will not tick — the cap is `min(quotaRemaining, upTo)` and quota is the smaller
   number here. The action bar reads **`Repost 4 selected · about 3 minutes`**.
3. Press it, and watch the first row.
   *Expect:* ad one starts **immediately**, not after a countdown. Then a gap of **30–60 seconds** before ad
   two — time two consecutive gaps and confirm they are not the same number. A constant 30s means the alarm
   clamp has eaten the window (ADR-0025) and the randomisation is nominal.
4. While it is between ads, **close the popup**, wait past a gap, and reopen it.
   *Expect:* the run continued. The badge counted down while the popup was shut, and reopening shows the run
   in progress rather than starting over. **This is the step the whole design is for** — a popup-owned loop
   passes every earlier step and fails this one.
5. Leave it running and open `chrome://extensions` → *service worker* → and let it go inactive between two
   ads.
   *Expect:* the worker is torn down and the next ad still posts. The alarm is what woke it; an in-memory
   queue would stop here and look exactly like a finished run.
6. Start a batch of five, and after the second ad **quit Chrome entirely**. Reopen it.
   *Expect:* any ad that was deleted and not re-created is **restored** (ADR-0003 recovery still runs), and
   the three unstarted ads are **dropped** with the popup saying so and offering to repost them. Alarms
   persist across restarts, so a batch that resumed here would be delete-first firing at ads nobody is
   thinking about.
7. Force the burst rail: set `burst-limit: 2` in `apps/api/src/main/resources/application.yml`, restart the
   API, and run a batch of four.
   *Expect:* ads one and two post, ad three is refused `RATE_LIMITED`, and **the batch sleeps and resumes**
   rather than stopping — the popup says how long and the badge keeps counting. Put the value back.
8. Force a `failed-recoverable`: with a batch of four running, break `createAd` (a nonsense `createAd` path
   through `__setEndpoints`) after the first ad has posted.
   *Expect:* the ad is deleted, the re-create fails, and **the batch stops there** — the remaining two are
   not started. The row says the ad is saved in the extension and offers **Retry**. Nothing may start a
   second delete while one of the user's ads is down, and this is the step that says so.
9. Force a `failed-before-delete`: close every marktplaats.nl tab mid-batch.
   *Expect:* the current ad is **skipped, untouched**, the next is attempted, and after the **second**
   consecutive failure the run stops. One odd ad should not cost the selection; a logged-out session should
   not produce twenty identical failures over ten minutes.
10. Exhaust the quota mid-batch (a small free-tier quota and a selection of three, with a unit spent
    elsewhere).
    *Expect:* the run **stops** — quota, dunning and an unreachable backend are not waits, they resolve in
    days or need a person — and the unstarted ads are named.
11. Remove `bulk` from Pro's `features` in `/admin`, then start a batch from an already-open popup.
    *Expect:* `403 BULK_NOT_ENTITLED`, refused before any capture and with **nothing deleted**. The popup
    would normally never send it — this is the backstop for a stale screen, and the only way to see it is to
    change the tier under a popup that is already open.
12. On **Power**, select 25.
    *Expect:* the action bar names roughly **two hours** and says the run will pause. The number comes from
    the served `rails` block, so an operator who moves the API's burst limit changes this sentence with a
    restart rather than a release.

**What this does not check:** that `upTo` holds against a caller who ignores it. It cannot — `authorize` sees
one ad at a time and has nothing to count a batch with, which ADR-0025 records as a consequence rather than a
gap to close.


## After Go-Live · I can buy and switch plan on the site (T85, T90)

**Proves:** a visitor can subscribe from `/` without the extension, a subscriber switches plan in place —
priced by Stripe before anything is charged — and nobody is ever sold a second subscription.
[ADR-0036](adr/0036-the-site-sells-and-a-subscriber-switches-in-place.md).

> Needs `MPRELIST_STRIPE_SECRET_KEY`, a running `stripe listen` (see slice C), a plan sold at **both**
> rhythms (create one in `/admin` with monthly and yearly), and a second plan. Test cards: `4242 4242 4242
> 4242` pays; `4000 0027 6000 3184` asks for 3-D Secure.

1. Open `/` in a private window.
   *Expect:* the header says **Inloggen**; the plans band shows the free card first (**Gratis beginnen**,
   linking the Web Store) and a **Maandelijks / Jaarlijks** switcher on *Maandelijks*. Each card leads with its
   number of reposts; the plan granting most is filled with the gradient and says **Meeste herplaatsingen**.
2. Press **Jaarlijks**.
   *Expect:* the two-rhythm plan shows its yearly price, "… per maand · bespaar N%" and **herplaatsingen per
   jaar**; a plan sold monthly only keeps its card, with its monthly price and **Alleen maandelijks**.
3. Still on *Jaarlijks*, press **Kies** on the two-rhythm plan, and register a new account.
   *Expect:* no second click — you land on Stripe Checkout **for the yearly price**. Pay with `4242…`.
   The success page says to open the toolbar icon, and offers **Toevoegen aan Chrome** below.
4. Go back to `/`.
   *Expect:* no login page flashes past — at most a redirect — and the header says **Mijn account**. That plan's
   yearly card says **Huidig abonnement**; its monthly price says **Overstappen naar maandelijks**; every other
   plan says **Overstappen naar …**; the free card says **Opzeggen**.
5. Press **Overstappen naar** the other plan.
   *Expect:* a dialog offers **Nu** — what Stripe will charge today, the plan's full price, and *"Je nieuwe
   maand begint vandaag …; wat over is van … vervalt."* — and **Op {datum}** with the card's price, neither
   preselected, and nothing has changed in Stripe yet. **Annuleren** closes it with nothing charged. Open it
   again and press **Nu**.
   *Expect:* "Gelukt", and within a few seconds that plan's card says **Huidig abonnement**. In Stripe the
   customer still has **one** subscription, now on the new Price, with a new period starting today and no
   proration lines (T90, ADR-0042).
6. Switch back to the cheaper plan with **Op {datum}**.
   *Expect:* nothing charged today; your card says **"Gaat op {datum} over naar …"** with **Ongedaan maken**,
   and the cheaper card says **Vanaf {datum}**. Press **Ongedaan maken** and both lines go.
7. Put `4000 0027 6000 3184` on the customer (*Mijn account → Betaling beheren*), then switch up again with
   **Nu**.
   *Expect:* the browser goes to Stripe's invoice page to confirm. Until you do, the subscription is
   **unchanged** in Stripe and the card on `/` still says what it said.
8. Sign in at `/` as a subscriber, sign out (*Mijn account → Uitloggen*), then press **Kies** on another plan
   and sign in as that subscriber.
   *Expect:* you are **not** taken to Checkout and nothing is charged: the page comes back with that card
   ringed, for a deliberate **Overstappen**.
9. Open `/` in another site's `<iframe>` (a scratch HTML file served from anywhere else).
   *Expect:* the browser refuses to draw it — `frame-ancestors 'none'`. Needs the nginx image, not `vite dev`.

## After Go-Live · I can delete a plan (T77)

**Proves:** a tier deleted here is deleted in Stripe too, that a deleted tier does not come back, that nobody
is left paying for a plan that no longer exists, and that an emptied catalog says something true rather than
"something went wrong".
[ADR-0032](adr/0032-every-tier-is-deletable-and-an-empty-catalog-is-a-state.md).

> ⚠️ Steps 4 and 5 **cancel a real test-mode subscription** and leave an account on a different plan. A
> throwaway test-mode customer, and a tier you are content to lose.

> Needs `MPRELIST_STRIPE_SECRET_KEY` and a running `stripe listen` (see slice C). Without the key the rows
> queue and drain nothing, which is step 7's case rather than a failure.

1. In `/admin`, create a plan — **New plan**, any name, one rhythm — and press **Delete** in its row.
   *Expect:* the panel says **"Nobody is on this tier, so nobody moves"** and asks for nothing — one click on
   *Delete <name>* and it is gone. The warning is never skipped; the *typing* is what the consequence buys,
   and there is none to buy here.
2. Look at the Stripe dashboard, *Products*, with archived shown.
   *Expect:* within a minute the Prices are **archived**, their `metadata.tier_code` is **gone**, and the
   Product is archived too. The tag is the half that matters: archiving alone fires a `price.updated` that
   still names the tier.
3. Now edit one of those archived Prices in the Stripe dashboard — change its nickname and save.
   *Expect:* the tier **does not come back** in `/admin`. Before this ticket it would have: `price.updated`
   reaches the sync exactly like `price.created`, and the tag is what it adopts on. Check the API log for the
   `is not a plan, so nothing was adopted` line.
4. Put a test-mode subscriber on a paid tier (buy it from the extension with card `4242…`), then delete that
   tier in `/admin`.
   *Expect:* the confirmation panel opens and **names the numbers** — how many subscribers move and where,
   and that **1 live Stripe subscription will be cancelled**. The Delete button stays locked until you type
   the tier's name.
5. Confirm it, then look at that customer in Stripe and at the extension popup for that account.
   *Expect:* the subscription is **cancelled** in Stripe within a minute, and the popup shows the **default
   tier** immediately — not at the end of the period they paid for. That loss is by design and is what the
   panel said out loud; a refund is yours to issue in Stripe.
6. Delete every tier, one at a time, ending with the default one. Then open the extension popup.
   *Expect:* `/admin` says **there are no tiers** and that nobody can repost. The popup draws a screen saying
   the plan is gone and that **retrying will not help** — not "unavailable, try again". Sign in as somebody
   new while the catalog is empty: they are provisioned rather than refused, and get the same screen.
7. Create a plan and press **Make default**.
   *Expect:* every account, including the one from step 6 that never signed in again, is on it the moment the
   button answers — the popup shows the new plan on its next open with no other action taken.
8. **The stuck-row case.** Unset `MPRELIST_STRIPE_SECRET_KEY`, restart the API, and delete a tier that has
   Prices.
   *Expect:* the catalog is right at once, the API logs `no Stripe API key is configured, so nothing can be
   torn down`, and `select * from stripe_cleanup where done_at is null` has the rows. Creating a plan under
   that same code is refused by the sync until they drain — put the key back, restart, and watch them clear.

**What this does not check:** that a tier with thousands of subscribers drains in a sensible time. That is
ADR-0032's own "revisit if", and the point at which the confirmation's promise outruns what the job can do.

## English beside Dutch · the whole path in English (T97)

**Proves:** a reader who picks English on either switch reads English from the landing page to a repost —
the sign-in page, the reset mail and Stripe included — **with a browser set to Dutch**, the case where only
the hand-offs can be carrying it. [ADR-0043](adr/0043-the-language-belongs-to-the-device-and-is-carried.md).

> Needs a realm with `en` in its supported locales: **`down -v`** on a local stack started before T96, or, on
> the live realm, *Realm settings → Localization → Supported locales* in the admin console — `mprelist-deploy`
> warns while it is missing. Chrome's language list set to **Nederlands only**
> (`chrome://settings/languages`). Stripe as in slice C, and a throwaway ad as in slice A.

1. Open `/` in a fresh profile.
   *Expect:* Dutch, and **EN** at the end of the navigation bar. `<html lang="nl">`.
2. Press **EN**.
   *Expect:* the page turns English with no reload — **Put your ad back on top**, **Privacy**, **Terms** —
   the switch now offers **NL**, and `<html lang="en">`. Open `/terms` and reload: still English. The brand
   name, the tagline and the prices ("€ 9,99") are as they were.
3. Press **Sign in**, then **Forgot password?**, and ask for a reset for an account **registered from an
   English sign-in page** (register one now if needed).
   *Expect:* the sign-in page, the reset page and the mail (**Reset your password · …**) are English, and the
   sign-in page has **no language dropdown**. An account registered in Dutch receives a **Dutch** mail — that is
   ADR-0043's Consequence, not a failure.
4. Back on `/`, press **Choose …** on a paid plan.
   *Expect:* Stripe Checkout in English. Pay with `4242…`; the success page is English.
5. Open the popup.
   *Expect:* Dutch — the extension keeps its own choice — with **EN** between the header's other controls and
   the theme switch, and **every control visible at the popup's 360px**, in both Languages. Press **EN**:
   the popup turns English at once and offers **NL**.
6. Sign in from the popup.
   *Expect:* the sign-in page is English. Then **Plans → Manage billing** (as a payer): the Portal is English.
7. With a Mijn Advertenties tab open, press **NL** and then **EN** in the popup.
   *Expect:* the **Page button** on every row re-labels — **Herplaats** / **Repost** — with no reload of the tab.
8. Press **Repost** on the throwaway ad.
   *Expect:* the button, its tooltip and the toast are English; the ad is back on top as in slice A.
9. On an account whose plan grants no reposts, press a **Page button** and follow its card's link to the plans,
   with the site's own choice set to Dutch.
   *Expect:* the site opens in English — `?lang=en` set its choice — and the address no longer carries `?lang`.

**What this does not check:** the language of Stripe's receipt mails, which follow the browser the plan was
bought from (ADR-0043), and nothing here can change.

## The Stripe dashboard · an operator changes or gives a plan (T98)

**Proves:** a plan changed, given or cancelled in the Stripe dashboard is the plan the subscriber has, and an
operator moving somebody can create the new subscription and cancel the old one in either order.
[ADR-0044](adr/0044-the-stripe-dashboard-is-an-operators-door.md).

> Needs `stripe listen` (see slice C) and two published plans. Do it once in test mode, then **once in the
> live dashboard**, whose account is not the sandbox's. Watch the API log as you go: it is the only place a
> mistake shows.

**Before giving a plan, every time:**

- **The person signs in first**, at `/` or in the popup. Somebody who never has has no account here, and a
  subscription tagged for them changes nothing (a `WARN`, *No subscription here is billed as …*). If that
  happened, have them sign in, then open the subscription in the dashboard and save it again, for example by
  editing its metadata. Any edit sends the whole subscription again, and it lands.
- **Copy, never type, the Keycloak user ID.** Keycloak admin console → realm → *Users* → search the email →
  open the user → **ID**. A wrong but valid ID gives a stranger the plan.
- **Search Stripe's *Customers* for their email first.** If they have paid before, use that customer: a new one
  replaces the stored customer and splits their billing history.
- **A comp must be billable.** Use a 100% coupon, a trial, or *Email invoice*. *Charge automatically* on a
  customer with no saved payment method comes back `incomplete`, which is Dunning: every relist is refused.

1. Give a plan: in the dashboard, **Create subscription** for the customer, on a published plan's Price, and
   under *Metadata* add `idp_subject` = the copied ID.
   *Expect:* within seconds the popup and `/` show that plan; the API logs *Subscription sub_… is mirrored*.
2. Change their plan: open the subscription → **Update subscription** → another plan's Price. Try it twice:
   once with the default (prorate, keep the billing date), once with **Reset billing cycle** and no proration.
   *Expect:* the new plan both times. Kept billing date: the reset date in the popup does not move and the
   reposts already used this month stay used. Reset billing cycle: a fresh month starting today with the new
   plan's full grant. Which one is the operator's call (ADR-0044); ADR-0042's rule only binds our own switch.
3. Move them the other way: **Create subscription** for the same customer on a third Price (no metadata
   needed: the customer finds them).
   *Expect:* the new plan, and a `WARN` *Customer cus_… now has a second live subscription* — they are billed
   twice from now on.
4. Cancel the old subscription **at period end**, then cancel it **immediately**.
   *Expect:* nothing changes for them either time; the API logs *… was not applied: its subscriber is billed
   through a newer subscription*. They are still on the plan from step 3.
5. Cancel the remaining subscription immediately.
   *Expect:* the default tier, as for any cancellation (ADR-0018).

**What this does not check:** what the Customer Portal shows a subscriber with two live subscriptions. Step 4
is what ends that state, and it should not last longer than it takes.
