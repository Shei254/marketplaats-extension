import { afterEach, describe, expect, it } from "vitest";

import { words } from "../i18n/words";

import { adIsDownText, adUnchangedText, labelFor, refusalNote, refusedTone, rowStateFor, tooltipFor } from "./relisting";

/**
 * The two plans a refusal can land on, named rather than passed as a bare `true`
 * — `refusalNote(locked, true)` at a call site says nothing about what is true.
 */
const GRANTS_NOTHING = true;
const CAPPED = false;

const WIRE_ERROR = { code: "NO_MARKTPLAATS_TAB", message: "No marktplaats.nl tab is open" } as const;

const QUOTA = { quotaRemaining: 1, resetAt: "2026-09-14T08:31:22.101Z" };

/**
 * One busy word for both surfaces (ADR-0040): the long sentence pushed the popup's
 * title down to a few letters and spilled out of the Page button's cell, so it is
 * the hover text and the button says the short one.
 */
describe("a repost that is running", () => {
  it("says Herplaatsen… on the button, and the whole sentence on hover", () => {
    expect(labelFor({ kind: "busy" })).toBe("Herplaatsen…");
    expect(tooltipFor({ kind: "busy" }, "Fiets")).toBe("Bezig met herplaatsen…");
  });
});

describe("what an outcome does to the row", () => {
  it("is done when the ad was reposted", () => {
    expect(rowStateFor({ status: "relisted", newListingId: "copy-1", quota: QUOTA })).toEqual({ kind: "done" });
  });

  it("offers to start over when nothing was removed", () => {
    // The ad is still there, so the button starts a fresh relist.
    const state = rowStateFor({ status: "failed-before-delete", error: WIRE_ERROR, quota: QUOTA });

    expect(state).toMatchObject({ kind: "failed", tone: "error", action: "relist" });
    expect(state).toHaveProperty("message", expect.stringContaining("je advertentie is ongewijzigd"));
  });

  it("offers to resume when the ad is already gone, and says where it is", () => {
    // The worst thing this product can do to somebody is make their ad vanish
    // with no explanation. The snapshot (ADR-0003) is why it has not, and this
    // sentence is the only place the user is told so.
    const state = rowStateFor({
      status: "failed-recoverable",
      listingId: "m1",
      error: WIRE_ERROR,
      quota: QUOTA,
    });

    expect(state).toMatchObject({ kind: "failed", tone: "warn", action: "retry" });
    expect(state).toHaveProperty("message", expect.stringContaining("opgeslagen in de extensie"));
  });

  it("and calls the act herplaatsen, which is the word the button says (T74, #161)", () => {
    // "Opnieuw plaatsen" is Marktplaats's own name for it, and this sentence sat
    // one clause away from "klik op Opnieuw" — two words for the act and a third
    // reading of the first one, in the message a user only ever meets after
    // their ad has already been deleted. ADR-0029's split applies to the Dutch
    // copy the same way: one word for the thing users press.
    //
    // Asserted here and nowhere else, because this module owns both sentences.
    expect(adIsDownText()).toContain("herplaatsen is mislukt");
    expect(adIsDownText()).not.toContain("opnieuw plaatsen");
    expect(adUnchangedText()).toContain("Er is niets herplaatst");
  });

  it("keeps a refusal apart from a failure", () => {
    // Nothing ran. Rendering it as a failure would tell the user something broke
    // when in fact they were turned away, which is a different next move.
    expect(rowStateFor({ status: "refused", locked: { state: "upgrade", resetAt: null } })).toEqual({
      kind: "refused",
      locked: { state: "upgrade", resetAt: null },
    });
  });

  it("carries the reason each failure came with, whatever it was", () => {
    const state = rowStateFor({ status: "failed-before-delete", error: WIRE_ERROR, quota: QUOTA });

    expect(state).toHaveProperty("message", expect.stringContaining("Open marktplaats.nl in een tabblad"));
  });
});

describe("what a refusal says", () => {
  it("has something for every locked state the gate can produce", () => {
    // One sentence per reason the gate can produce, because a button that
    // silently does nothing is not a state this screen may be in.
    expect(refusalNote({ state: "upgrade", resetAt: null }, CAPPED)).toContain(
      "je limiet voor herplaatsingen",
    );
    expect(refusalNote({ state: "update-card" }, CAPPED)).toContain("betaling");
    // Not the quota sentence: the two end at the same screen and say different
    // things about why you are looking at it.
    expect(refusalNote({ state: "not-in-plan" }, CAPPED)).toContain("bij je abonnement");
    expect(refusalNote({ state: "not-in-plan" }, CAPPED)).not.toContain("je limiet voor herplaatsingen");
    expect(refusalNote({ state: "retry" }, CAPPED)).toContain("Probeer het opnieuw");
  });

  it("counts the seconds when it was given them, and does not invent them when it was not", () => {
    expect(refusalNote({ state: "cooldown", retryAfter: 24 }, CAPPED)).toContain("24s");
    expect(refusalNote({ state: "cooldown", retryAfter: null }, CAPPED)).not.toMatch(/\d/);
  });

  it("tells a plan that grants nothing from one that has been spent (T32, #41)", () => {
    // `upgrade` cannot tell the two apart and is not asked to: a zero-grant tier
    // has a real `resetAt` — the period still rolls, it just rolls to 0 — so the
    // discriminator is display state rather than the denial, and the row reads the
    // grant off `/api/me` the way the strip above it already does.
    const spent = refusalNote({ state: "upgrade", resetAt: "2026-09-14T08:31:22.101Z" }, CAPPED);
    const nothing = refusalNote({ state: "upgrade", resetAt: "2026-09-14T08:31:22.101Z" }, GRANTS_NOTHING);

    expect(spent).toContain("je limiet voor herplaatsingen");
    // The sentence this ticket exists to delete: a limit that was never reached,
    // on a plan where nothing comes back next period either.
    expect(nothing).not.toContain("limiet");
    expect(nothing).toContain("abonnement");
  });

  it("and says the same thing about every other refusal, whatever the grant is", () => {
    // Splitting `upgrade` is a statement about that one reason. A cooldown is the
    // rails, a failing card is Stripe, and neither becomes a different event
    // because the tier grants nothing.
    for (const state of [
      { state: "cooldown", retryAfter: 24 },
      { state: "update-card" },
      { state: "not-in-plan" },
      { state: "retry" },
    ] as const) {
      expect(refusalNote(state, GRANTS_NOTHING)).toBe(refusalNote(state, CAPPED));
    }
  });

  it("shows a clock for a cooldown and a lock for everything else", () => {
    expect(refusedTone({ state: "cooldown", retryAfter: 24 })).toBe("cooldown");
    expect(refusedTone({ state: "upgrade", resetAt: null })).toBe("locked");
    expect(refusedTone({ state: "update-card" })).toBe("locked");
    expect(refusedTone({ state: "not-in-plan" })).toBe("locked");
  });
});

/**
 * A row is worded when it is drawn, in the Language on screen — never when its
 * module loaded, which is before the Language is read and so always Dutch.
 */
describe("a row after the Language changed", () => {
  afterEach(() => void words.changeLanguage("nl"));

  it("is one Language from end to end", async () => {
    await words.changeLanguage("en");
    const row = rowStateFor({
      status: "failed-before-delete",
      error: { code: "API_ERROR", message: "400", status: 400, body: "" },
      quota: QUOTA,
    });
    expect(row).toMatchObject({
      message: "Nothing was reposted — your ad is unchanged. Marktplaats did not accept it. Try again later; if it keeps happening, let us know.",
    });
  });
});
