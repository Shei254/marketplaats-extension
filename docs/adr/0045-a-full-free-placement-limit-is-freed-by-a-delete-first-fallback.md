# ADR-0045: A full free-placement limit is freed by a delete-first fallback

**Status:** Accepted (2026-12-03)
**Scope:** `apps/extension`'s relist orchestrator, pending-repost store and popup. **Refines
[ADR-0041](0041-a-repost-creates-first-and-deletes-only-what-it-replaced.md)**: create-first stays the order
for every repost, and ADR-0003's durable snapshot comes back for one path only. No API, contract or schema
change: the three outcome codes keep their names, their meaning and their settle/refund effect.

## Context

ADR-0041 wrote this cost down in advance: *"a seller at a free-placement limit cannot repost there.
Create-first needs one more slot, and a create that would cost money is refused by our own rule. Delete-first
would have freed the slot."* One of its revisit triggers was sellers hitting that limit. They have.

In some categories Marktplaats allows a seller only a few ads live for free at once, two in the case that
surfaced this. A seller with two live ads in such a category presses Repost.
The create is the third: Marktplaats answers `400` with the form again, because the FREE bundle a repost sends
is no longer offered, and the repost ends `FAILED_BEFORE_DELETE` as a bare refusal. The seller lost nothing,
but the product cannot do its one job for them.

**The limit counts live ads, not placements**, per category. Deleting a live ad frees its slot at once
(observed; [`internal-api-findings.md`](../internal-api-findings.md#the-free-placement-limit)). That is what
makes a fallback possible at all: under a placements-per-period limit, a delete would free nothing, and a
delete-first retry would leave the seller with no ad.

## Decision

**A repost whose create-first attempt stopped at payment is tried once more, delete-first: Durable snapshot →
delete → create → confirm.** The glossary calls this the **Delete-first fallback**.

### Reactive, never predicted

The fallback runs **only** when the create-first attempt was refused for a full cap, which Marktplaats states
itself: the `400`'s form page carries `isFreemium` and `liveListingsForUser >= maxFreeLiveListingsForCategory`
(observed 2026-12-03 in Banken). `createAd` reads that as `FreePlacementLimitFullError`. We keep no model of
which categories have a cap or what the number is: the page that refuses says both. Every other repost keeps
ADR-0041's promise that no failure leaves a seller with fewer ads.

**And only on that positive signature, never on any refusal or payment page.** An ad that costs money to place
in any case gains nothing from a delete: the re-create meets the same refusal, and the seller's ad, perhaps one
they paid for, is offline. Any `400` without the cap's fields, and every payment page, is refused exactly as
under ADR-0041. A category where every placement costs money has not been observed; it would have to carry
these same freemium fields to be misread.

*Amended the same day:* this ADR first assumed the cap would stop on a payment page, and shipped a check that
recognised none until the chain was recorded. Recorded, it is not a payment page at all.

### The Durable snapshot is written again, by this path only

Between the delete and a Confirmed create the original is gone, so it can't serve as its own backup. Before
the delete, the fallback writes ADR-0003's `AdSnapshot` (draft plus photo blobs) and resumes it on the path
ADR-0041 kept for draining old records. That path, and `unlimitedStorage`, **stay**: *"read and finished,
never written"* becomes *"written only by the fallback"*.

### Payment again after the delete parks, it does not retry

If the create after the delete still meets the cap, or stops at payment, the record is a **Pending repost** *deleted, not yet
back*. It goes to `needsUser` straight away, as `sendingAgainCannotFix` already decides for a payment chain.
The row says the ad has been deleted and not yet put back, that Marktplaats is asking for payment to place
it again and the extension never pays, and offers **Retry** and **Do not put it back**. Every other failure
in the gap — a lost reply, a killed worker, a `5xx` — is the legacy path's ordinary recoverable failure,
looked for and retried as before.

### Nothing is reported while the ad is missing

| What happened | Report | Effect |
|---|---|---|
| Fallback create confirmed | `SUCCESS` | settle |
| Parked, then a Retry is confirmed | `SUCCESS` | settle |
| Parked, then **Do not put it back** | `FAILED_BEFORE_DELETE` | refund — the seller got nothing for the unit |
| Parked and never resolved | — | **Reconciliation** refunds after the grace window; a later `SUCCESS` settles it back |

The legacy path reports `FAILED_AFTER_DELETE` the moment a re-create fails. **The fallback does not.** Since
ADR-0041, that code is the breakage canary for *"the create was confirmed and the original could not be
deleted"*. A seller at their limit would make the canary unreadable, and settling there charges for an ad
that was never placed. A late report is safe: `/complete` stays first-wins per `jti`, and Reconciliation's
refund is the weaker claim, which a report overrides.

### Without asking

Repost is still one click. The seller asked for a repost, and here the delete is the only way to give them
one. A fallback that succeeds looks like any other repost. Only a parked record shows anything.

## Rejected

- **Delete-first everywhere again.** It would bring back ADR-0003's gap for every seller to fix a problem only
  sellers in limited categories have.
- **Falling back on any payment page.** Simpler, and it takes an ad that costs money to place offline for
  nothing — the outcome both this ADR and ADR-0041 exist to prevent.
- **Reading the capture's `packageFreeActive` or fee fields** as the sign of a free original. Their meaning has
  never been observed; `packageFreeActive` has only ever been seen `true`.
- **Predicting the limit** from category and live-ad counts. It saves one wasted create, at the cost of
  modelling rules nobody has observed and that can change without notice. ADR-0041 already rejected the
  `packageFreeActive` pre-check for the same reason.
- **No snapshot, holding the capture in memory.** A worker killed in the gap would mean a deleted ad and no
  copy, the outcome ADR-0041 exists to prevent.
- **Retrying a payment chain after the delete on ADR-0039's schedule.** A timing issue on Marktplaats's side
  would clear up on its own, but a seller whose ad our own fallback took offline should be told now, not after
  a schedule runs out.
- **Reporting `FAILED_AFTER_DELETE` in the gap**, as the legacy path does. It settles a unit that bought
  nothing and makes the canary unreadable.
- **Reporting `FAILED_BEFORE_DELETE` in the gap.** That name would be false, since the delete happened, and a
  later Retry would be free.
- **Asking the seller before the fallback, or a setting for it.** It adds a second click, every time, for the
  sellers this fix is for, or a switch where one sensible default exists.

## Consequences

- **Positive: a seller at a free-placement limit can repost again**, still without the extension ever
  paying.
- **Negative: for those reposts the ad is offline** between the delete and the confirmed create. Usually that
  is a second or two. Indefinitely, if the re-create also hits payment, until the seller acts. The snapshot
  makes it recoverable, and the row makes it visible.
- **Negative: each capped repost spends one wasted create**, the create-first attempt. Whether it leaves an
  unpaid order or draft at Marktplaats is still ADR-0041's unknown.
- **`unlimitedStorage` stays for good**, and so does its line in `store/listing.md`. The legacy re-create path
  is now a live path, so it needs tests as one, not as a drain.
- **The legacy path's failure report splits.** A drained ADR-0003 snapshot still reports
  `FAILED_AFTER_DELETE`. A fallback snapshot defers. The record has to carry which one it is.
- A new failure reason and its wording in `en.ts` / `nl.ts`, beside `paymentRequired`, which today assumes
  the original is still live.

## Revisit if

- **The cap's `400` stops carrying `liveListingsForUser` / `maxFreeLiveListingsForCategory`.** The fallback
  goes quiet rather than wrong — every refusal is then an ordinary one — and the signature must be found again.

- **A delete stops freeing the slot at once**, or the limit turns out to count placements over a period. Then
  the fallback takes ads offline that it cannot put back for free, and must stop.
- **Parked *deleted, not yet back* records show up often.** Then the delete is not freeing the slot reliably,
  and the order is wrong for this case too.
- **Marktplaats starts penalising quick delete-and-recreate cycles.** That was ADR-0003's fear, now confined
  to limited categories.
