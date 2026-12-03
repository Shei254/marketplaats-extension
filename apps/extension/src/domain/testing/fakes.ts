import { vi } from "vitest";
import type { RelistOutcomeCode, RemainingQuota } from "@mprelist/contracts";

import type { GateDecision, LockedState } from "../../gate/authorization-gate";
import type { RelistPermission } from "../../gate/relist-permission";
import {
  AdNotFoundError,
  ApiRequestError,
  CreateNotConfirmedError,
  type MarktplaatsClient,
} from "../marktplaats-client";
import type { RelistPacing } from "../relist-pace";
import type { SnapshotStore } from "../snapshot-store";
import type {
  AdPresence,
  AdsPage,
  CapturedAd,
  CapturedListing,
  ListingSummary,
  Photo,
  RepostRecord,
  SnapshotPhase,
} from "../types";

/**
 * The gate, faked (T26, #35). Answers `proceed` with a fresh reservation each time
 * unless a test says otherwise, and records every outcome reported back — which is
 * where the assertions about settling and refunding live.
 */
export class FakeRelistPermission implements RelistPermission {
  readonly authorized: string[] = [];

  readonly reports: Array<{ jti: string; outcome: RelistOutcomeCode }> = [];

  constructor(
    private readonly answer: (adId: string, nth: number) => GateDecision = (_adId, nth) => ({
      decision: "proceed",
      grant: { authToken: `token-${nth}`, expiresAt: "2026-08-20T10:00:45.000Z", jti: `grant-${nth}` },
    }),
    private readonly events: FakeEvent[] = [],
  ) {}

  async authorize(adId: string): Promise<GateDecision> {
    this.authorized.push(adId);
    this.events.push({ type: "authorize", listingId: adId });
    return this.answer(adId, this.authorized.length);
  }

  /** Answers with the quota `/complete` would, which the popup renders without asking again (#41). */
  quotaAfterReporting: RemainingQuota | null = { quotaRemaining: 2, resetAt: "2026-09-14T08:31:22.101Z" };

  async report(jti: string, outcome: RelistOutcomeCode): Promise<RemainingQuota | null> {
    this.reports.push({ jti, outcome });
    return this.quotaAfterReporting;
  }
}

/** A gate that refuses everything, with the state the row would show. */
export function refusing(
  locked: LockedState = { state: "upgrade", resetAt: null },
  events: FakeEvent[] = [],
): FakeRelistPermission {
  return new FakeRelistPermission(() => ({ decision: "refuse", locked }), events);
}

/**
 * The pace, faked (T46, #54): it records rather than sleeps, so a suite about
 * ordering does not take a minute and a half per relist.
 *
 * `waitMs` is what the real one would have slept for, and is 0 by default —
 * every test that is not about pacing gets a pacer that waits for nothing, which
 * is the same shape the real one has when enough time has already passed.
 */
export class FakePace implements RelistPacing {
  constructor(
    private readonly events: FakeEvent[] = [],
    public waitMs = 0,
  ) {}

  async pause(): Promise<void> {
    this.events.push({ type: "pace", waited: this.waitMs });
  }

  async startedRelisting(): Promise<void> {
    this.events.push({ type: "paced" });
  }

  async msBeforeNextRelist(): Promise<number> {
    return this.waitMs;
  }
}

/** An ordered log of boundary interactions, so tests can assert delete-first ordering. */
export type FakeEvent =
  | { type: "save"; phase: SnapshotPhase; listingId: string }
  | { type: "clear"; listingId: string }
  | { type: "delete"; listingId: string }
  | { type: "create"; newId: string }
  /** The Gereserveerd flag was put back, and on which ad (T71, #157). */
  | { type: "reserve"; listingId: string }
  /** The gap was waited out, and how long it would have been (T46, #54). */
  | { type: "pace"; waited: number }
  /** A relist took its turn, which is what the next gap is measured from. */
  | { type: "paced" }
  /**
   * Permission was asked for. Here rather than only in
   * {@link FakeRelistPermission#authorized} so that the pace and the
   * authorization can be put in one order — which is the whole of what T46
   * changed about this flow.
   */
  | { type: "authorize"; listingId: string };

export class InMemorySnapshotStore implements SnapshotStore {
  private readonly map = new Map<string, RepostRecord>();

  constructor(private readonly events: FakeEvent[] = []) {}

  async save(snapshot: RepostRecord): Promise<void> {
    this.events.push({ type: "save", phase: snapshot.phase, listingId: snapshot.listingId });
    this.map.set(snapshot.listingId, structuredClone(snapshot));
  }

  async get(listingId: string): Promise<RepostRecord | null> {
    const found = this.map.get(listingId);
    return found ? structuredClone(found) : null;
  }

  async list(): Promise<RepostRecord[]> {
    return [...this.map.values()].map((s) => structuredClone(s));
  }

  async clear(listingId: string): Promise<void> {
    this.events.push({ type: "clear", listingId });
    this.map.delete(listingId);
  }

  /** Test helper: seed a snapshot without emitting a save event. */
  seed(snapshot: RepostRecord): void {
    this.map.set(snapshot.listingId, structuredClone(snapshot));
  }
}

export interface FakeClientOptions {
  ads?: Record<string, CapturedListing>;
  /** If set, deleteAd throws this instead of deleting. */
  deleteError?: Error;
  /** Number of deletes that throw a network-shaped error before one works. */
  deleteFailures?: number;
  /**
   * Where the next creates' redirect chains end instead of on the new ad, placing
   * nothing (ADR-0041): a payment page, or somewhere unrecognised.
   */
  createEndsOn?: "payment" | "elsewhere";
  /**
   * A **Free-placement limit** (ADR-0045): how many ads may be live at once.
   * A create past it ends on the cap's payment page and places nothing; deleting
   * an ad frees a slot at once, as observed.
   */
  freePlacementLimit?: number;
  /**
   * The cap still counts the ads deleted since the fake was made — Marktplaats
   * not yet having caught up with a delete — so freeing a slot frees nothing.
   */
  capCountsDeleted?: boolean;
  /** Number of times createAd throws before it succeeds. */
  createFailures?: number;
  /** What those failed creates throw; a network-shaped error if unset. */
  createError?: Error;
  /** If set, reserveAd throws this instead of flagging the ad. */
  reserveError?: Error;
  /**
   * Extra ads to appear in `listMyAds` **after** the next create, as though
   * somebody had posted them by hand in another tab (T71, #157). One is the
   * ambiguity the reserve diff must refuse to guess through.
   */
  strayAdsOnCreate?: number;
  /** If set, listMyAds throws this. Drives the "the diff could not be taken" path. */
  listError?: Error;
  /** If set, captureAd throws this — a capture that says nothing about the ad. */
  captureError?: Error;
  /**
   * Number of creates that land on Marktplaats and then throw anyway — the reply
   * lost on the way back, which is what the duplicate check exists for.
   */
  lostReplies?: number;
}

/**
 * A create that stopped on a full **Free-placement limit**'s own payment page.
 *
 * **A stand-in for a signature nobody has recorded yet** (ADR-0045): the real
 * check recognises no chain as a full cap, so the fake says so itself. When the
 * chain is captured live, this becomes a `CreateNotConfirmedError` on that URL.
 */
export class FullCapChain extends CreateNotConfirmedError {
  constructor() {
    super("https://www.marktplaats.nl/payments/orderOverview/index.html?orderId=cap");
  }

  override get freePlacementLimitFull(): boolean {
    return true;
  }
}

export class FakeMarktplaatsClient implements MarktplaatsClient {
  private readonly ads: Map<string, CapturedListing>;
  private createFailuresLeft: number;
  private lostRepliesLeft: number;
  private deleteFailuresLeft: number;
  private held: Promise<void> | null = null;
  private creating: Array<() => void> = [];
  private nextId = 1;

  constructor(
    private readonly events: FakeEvent[] = [],
    private readonly opts: FakeClientOptions = {},
  ) {
    this.ads = new Map(Object.entries(opts.ads ?? {}));
    this.createFailuresLeft = opts.createFailures ?? 0;
    this.lostRepliesLeft = opts.lostReplies ?? 0;
    this.deleteFailuresLeft = opts.deleteFailures ?? 0;
  }

  async listMyAds(): Promise<ListingSummary[]> {
    if (this.opts.listError) throw this.opts.listError;
    return [...this.ads.entries()].map(([id, ad]) => ({
      id,
      title: ad.draft.title,
      // The two ends of this disagree on the wire: the capture payload's
      // `priceCent` is a string and the list payload's `priceCents` is a number.
      // Production never crosses them — `content-script.ts` builds the summary
      // from `ListingDraft` — so the conversion lives here, in the fake.
      //
      // `minimumBidPriceCent` deliberately does not come across (T67): the real
      // summary has no such field, and a fake that offered one would be the only
      // place in the suite where a bid floor exists to be read.
      priceCents: Number(ad.draft.price.priceCent),
      priceType: ad.draft.price.priceType,
      biddingEnabled: ad.draft.price.biddingEnabled,
      // The one field the orchestrator reads off a row rather than off a
      // capture (T71, #157): the reserve diff is taken over these ids, and the
      // badge is drawn from this flag.
      reserved: ad.draft.reserved,
    }));
  }

  /** One page holding every ad: the fake never has enough to need a second. */
  async listMyAdsPage(): Promise<AdsPage> {
    const ads = await this.listMyAds();
    return { ads, totalNumberOfResults: ads.length };
  }

  /**
   * Whether Marktplaats still serves the ad. The real probe reads the capture
   * page, so a capture that fails (`captureError`) is a probe that cannot tell.
   */
  async probeAd(listingId: string): Promise<AdPresence> {
    if (this.opts.captureError) return "unknown";
    return this.ads.has(listingId) ? "exists" : "gone";
  }

  /**
   * Substring match on title — enough to stand in for Marktplaats's own
   * filtering, and it answers with the rows `listMyAds` does, since a search
   * result is relisted by the same button (T31, #40).
   */
  async searchAd(query: string): Promise<ListingSummary[]> {
    const needle = query.toLowerCase();
    return (await this.listMyAds()).filter((ad) => ad.title.toLowerCase().includes(needle));
  }

  async captureAd(listingId: string): Promise<CapturedListing> {
    if (this.opts.captureError) throw this.opts.captureError;
    const ad = this.ads.get(listingId);
    // What the live site answers for a deleted ad (observed 2026-09-27): `410
    // Gone`, which the real client raises as an `ApiRequestError` rather than an
    // `AdNotFoundError` — that one is a 200 whose page carried no ad.
    if (!ad) throw new ApiRequestError("captureAd", 410, "");
    return structuredClone(ad);
  }

  async deleteAd(listingId: string): Promise<void> {
    if (this.opts.deleteError) throw this.opts.deleteError;
    if (this.deleteFailuresLeft > 0) {
      this.deleteFailuresLeft -= 1;
      throw new Error("delete failed");
    }
    if (!this.ads.has(listingId)) throw new AdNotFoundError(listingId);
    this.ads.delete(listingId);
    this.events.push({ type: "delete", listingId });
  }

  async createAd(draft: CapturedAd, photos: Photo[]): Promise<string> {
    this.creating.splice(0).forEach((resolve) => resolve());
    if (this.held) await this.held;
    if (this.opts.createEndsOn === "payment") {
      throw new CreateNotConfirmedError("https://www.marktplaats.nl/payments/orderOverview/index.html?orderId=1");
    }
    const counted = this.ads.size + (this.opts.capCountsDeleted ? this.deletedCount() : 0);
    if (this.opts.freePlacementLimit !== undefined && counted >= this.opts.freePlacementLimit) {
      throw new FullCapChain();
    }
    if (this.opts.createEndsOn === "elsewhere") {
      throw new CreateNotConfirmedError("https://www.marktplaats.nl/plaats/ads");
    }
    if (this.createFailuresLeft > 0) {
      this.createFailuresLeft -= 1;
      throw this.opts.createError ?? new Error("create failed");
    }
    // The real client reads this off where the redirects ended (ADR-0041).
    const id = `new-${this.nextId++}`;
    // **The new ad is never reserved**, whatever the captured draft said. That is
    // the fact T71 (#157) exists for: a repost is delete-and-recreate (ADR-0002)
    // and the ad that comes back has lost its Gereserveerd flag. A fake that
    // carried the flag over would make the orchestrator's reserve call untestable
    // — every assertion about it would already be true before it ran.
    //
    // **And its title is trimmed**, which is what Marktplaats does (observed
    // 2026-11-11): an ad saved as "Bandrecorder 2 " comes back as
    // "Bandrecorder 2", so a repost that looks for its ad by the captured title
    // must not compare the two as they are.
    this.ads.set(id, { draft: { ...draft, title: draft.title.trim(), reserved: false }, photos });
    this.events.push({ type: "create", newId: id });
    // Ads that appeared during the create's window and are not it — the hazard
    // the reserve diff exists to refuse: another tab, or a second repost.
    for (let n = 0; n < (this.opts.strayAdsOnCreate ?? 0); n++) {
      this.ads.set(`stray-${this.nextId++}`, sampleAd("Somebody else's ad"));
    }
    if (this.lostRepliesLeft > 0) {
      this.lostRepliesLeft -= 1;
      throw new Error("the reply was lost");
    }
    return id;
  }

  /**
   * Flag an ad as Gereserveerd. Sets and never clears, like the real one.
   *
   * Throws `AdNotFoundError` for an id it does not hold, because reserving an ad
   * that is not there is exactly the mistake the caller's diff is guarding
   * against and a fake that shrugged at it would prove the guard unnecessary.
   */
  async reserveAd(listingId: string): Promise<void> {
    if (this.opts.reserveError) throw this.opts.reserveError;
    const ad = this.ads.get(listingId);
    if (!ad) throw new AdNotFoundError(listingId);
    ad.draft.reserved = true;
    this.events.push({ type: "reserve", listingId });
  }

  /** Test helper: is this ad currently flagged Gereserveerd? */
  isReserved(listingId: string): boolean {
    return this.ads.get(listingId)?.draft.reserved ?? false;
  }

  /** Test helper: remove an ad as the seller would by hand, outside any repost. */
  removeByHand(listingId: string): void {
    this.ads.delete(listingId);
  }

  /** Test helper: the seller edits an ad's title on Marktplaats. */
  retitle(listingId: string, title: string): void {
    const ad = this.ads.get(listingId);
    if (ad) ad.draft.title = title;
  }

  /** Test helper: the ids of every ad the fake holds now. */
  ids(): string[] {
    return [...this.ads.keys()];
  }

  /** Test helper: does an ad with this id currently exist? */
  has(listingId: string): boolean {
    return this.ads.has(listingId);
  }

  /**
   * Test helper: creates wait until the returned function is called, so a test
   * can act while a repost is between its delete and its create.
   */
  holdCreates(): () => void {
    let release!: () => void;
    this.held = new Promise((resolve) => (release = resolve));
    return () => {
      this.held = null;
      release();
    };
  }

  /** Test helper: resolves when the next create begins. */
  whenCreating(): Promise<void> {
    return new Promise((resolve) => this.creating.push(resolve));
  }

  /** Test helper: from now on, listMyAds throws this. */
  breakListing(error: Error): void {
    this.opts.listError = error;
  }

  private deletedCount(): number {
    return this.events.filter((e) => e.type === "delete").length;
  }

  /** Test helper: the cap stops counting deleted ads — Marktplaats caught up. */
  catchUpWithDeletes(): void {
    this.opts.capCountsDeleted = false;
  }

  /** Test helper: how many creates reached Marktplaats. */
  creates(): number {
    return this.events.filter((e) => e.type === "create").length;
  }

  /** Test helper: the most recently created ad, or null if none was created. */
  lastCreated(): CapturedListing | null {
    const created = this.events.filter((e) => e.type === "create");
    const newId = created[created.length - 1]?.newId;
    return newId ? (this.ads.get(newId) ?? null) : null;
  }
}

/**
 * Convenience: a captured ad for tests.
 *
 * `CapturedAd` is Marktplaats's own ad representation, so this fixture is
 * necessarily wide. The orchestrator treats the draft as opaque — it captures it,
 * persists it, and hands it back to createAd unchanged — so only `itemId`,
 * `title` and `price.priceCent` are read by anything under test. The rest is
 * filled in so the fixture stays a real `CapturedAd` and future field changes
 * surface here rather than being hidden behind a cast.
 */
export function sampleAd(title = "Vintage bike", reserved = false): CapturedListing {
  return {
    draft: {
      itemId: "ad-1",
      title,
      description: "A nice bike",
      price: {
        biddingEnabled: false,
        priceCent: "12000",
        priceType: "FIXED",
        minimumBidPriceCent: "0",
      },
      categoryInformation: {
        categoryId: 1234,
        categoryName: "Fietsen",
        parentCategoryId: 12,
        parentCategoryName: "Fietsen en Brommers",
        verticals: [],
      },
      contactInformation: { name: "Test Seller", postcode: "1011AB", phone: "0612345678" },
      gallery: { imageUrls: ["https://example.test/bike.jpg"] },
      attributes: [],
      adFeatures: [],
      shippingInformation: { augmentedLabels: [], selectedShippingOptions: [] },
      shippingServices: [],
      bucketId: 9,
      adViews: 0,
      buyItNowEnabled: false,
      closeDate: 0,
      startDate: 0,
      deliveryMethod: "SHIPPING",
      editable: true,
      escrowAllowed: false,
      isBuyerProtectionActiveOnListing: false,
      isCarAd: false,
      isMultiLingual: false,
      phoneUpcallAllowed: false,
      reserved,
      showTAMSurvey: false,
      suspended: false,
    },
    photos: [{ filename: "bike.jpg", mimeType: "image/jpeg", data: new Uint8Array([1, 2, 3]) }],
  };
}

/**
 * Move the clock past the window a sent create is given to land (ADR-0039)
 * before anything is tried again, so the retry looks, finds nothing, and
 * creates. Only `Date` is faked: the waits inside a create still really run.
 * Pair with `vi.useRealTimers()` in an `afterEach`.
 */
export function pastTheCreateWindow(): void {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(Date.now() + 181_000);
}
