/**
 * Core domain types for relisting (see docs/glossary.md, docs/domain-model.md).
 * The POC has no server-side domain; these describe the client-side relist only.
 */
import type {FailureKind} from "./failure";

export type Landed =
    | { state: "landed"; id: string } | { state: "none" }
    | { state: "unknown" } | { state: "ambiguous" };

/**
 * A row shown in the popup's "my ads" list.
 *
 * **Deliberately not `minimumBidPriceCents`** (T67). The list payload carries one,
 * and it is the minimum bid *placed* on the ad rather than the floor its seller
 * set — bid activity, like the `highestBid` sitting beside it. A row that read it
 * would be drawing a bidder's number as the seller's own, so the row does not read
 * it and this type does not offer it. See
 * `docs/internal-api-findings.md` § `listMyAds`.
 */
export interface ListingSummary {
  id: string;
  title: string;
  priceCents: number;
  priceType: string;
  biddingEnabled: boolean;
  /**
   * Gereserveerd — the seller has promised this item to a buyer (T71, #157).
   *
   * The list payload has carried it all along and this type dropped it, which is
   * how a repost came to put an ad the seller had promised back on the open
   * market with nothing on the screen saying so. The row draws it, and
   * `createFromSnapshot` puts it back — see `docs/adr/0028-a-repost-puts-back-what-it-can.md`.
   */
  reserved: boolean;
  /** The ad's first photo, for the row's **Thumbnail**. Absent when it has none. */
  thumbnailUrl?: string;
}

export type AdPresence = "exists" | "gone" | "unknown"

/** One page of the user's own ads, as the popup receives it. */
export interface AdsPage {
  ads: ListingSummary[];
  /** Everything Marktplaats holds for the user, not just this page. */
  totalNumberOfResults: number;
}

/** A single photo, captured so it can be re-uploaded onto the new ad. */
export interface Photo {
  filename: string;
  mimeType: string;
  data: Uint8Array;
}

export type CreateFormAttributes = { signature: string; timestamp: number; tmsid: string };

export interface DraftPage {
  ads: ListingDraft[];
  totalNumberOfResults: number;
}

/** Everything needed to re-create an identical ad. */
export interface ListingDraft {
  itemId: string;
  categoryId: string;
  categoryName: string;
  title: string;
  vipUrl: string;
  sVipUrl: string;
  highestBid: string;
  verticals: string[];
  primaryImageUrl: string;
  viewCount: number;
  closeDate: string;
  editableByUser: boolean;
  reserved: boolean;
  fotoknallerImages?: string[];
  priceCents: number;
  priceType: string;
  biddingEnabled: boolean;
  /**
   * The minimum bid that has been **placed** on this ad — bid activity, and the
   * pair of `highestBid` above. It is *not* the floor the seller set, and nothing
   * reads it; it is described here because this type describes Marktplaats's own
   * payload, and deleting a field from a description of somebody else's JSON does
   * not stop it arriving.
   */
  minimumBidPriceCents: number;
  upCallPhoneCode: string;
  hasAnyUpsellFeatureCampaignDiscount: boolean;
  urgencyOriginalFee: number;
  urgencyHasDiscount: boolean;
  etalageOriginalFee: number;
  etalageHasDiscount: boolean;
  dagTopper7DaysOriginalFee: number;
  dagTopper7DaysHasDiscount: boolean;
  dagTopperOriginalFee: number;
  dagTopperHasDiscount: boolean;
  phoneUpCallOriginalFee: number;
  phoneUpCallHasDiscount: boolean;
  upCallOriginalFee: number;
  upCallHasDiscount: boolean;
  urlOriginalFee: number;
  urlHasDiscount: boolean;
  dagTopper3DaysOriginalFee: number;
  dagTopper3DaysHasDiscount: boolean;
  extraImagesSnippetOriginalFee: number;
  extraImagesSnippetHasDiscount: boolean;
  urgencyFee: number;
  etalageFee: number;
  dagTopper7DaysFee: number;
  dagTopperFee: number;
  phoneUpCallFee: number;
  upCallFee: number;
  urlFee: number;
  dagTopper3DaysFee: number;
  extraImagesSnippetFee: number;
  urgencyAvailable: boolean;
  etalageAvailable: boolean;
  dagTopper7DaysAvailable: boolean;
  dagTopperAvailable: boolean;
  phoneUpCallAvailable: boolean;
  upCallAvailable: boolean;
  urlAvailable: boolean;
  dagTopper3DaysAvailable: boolean;
  extraImagesSnippetAvailable: boolean;
  packageFreeActive: boolean;
  expiring: boolean;
  durationInDays: number;
  status: string;
  showExtensionLink: boolean;
  extensionFeeForFreeCategory: number;
  extensionPending: boolean;
  nextExtensionPaidNotificationNeeded: boolean;
  microTipText: string | null;
  description: string;
  attributes: Record<string, string>;
  location: string;
}

/** The full capture of an existing ad, ready to be re-created. */
export interface CapturedAd {
  adFeatures: {
    active: boolean;
    discountPercentage: number;
    duration: number;
    effectivePrice: number;
    featureType: string;
    forSale: boolean;
    includedInSubscription: boolean;
    maxReplications: number;
    originalPrice: number;
    productType: string;
    reapplyAfter: number;
  }[],
  adViews: number;
  attributes: {
    attributeType: string;
    key: string;
    label: string;
    value: string;
    values: { key: string, value: string }[]
  }[],
  buyItNowEnabled: boolean;
  categoryInformation: {
    categoryId: number;
    categoryName: string;
    parentCategoryId: number;
    parentCategoryName: string;
    verticals: string[]
  },
  closeDate: number;
  deliveryMethod: string;
  description: string;
  editable: boolean;
  escrowAllowed: boolean;
  gallery: {
    imageUrls: string[];
  },
  isBuyerProtectionActiveOnListing: boolean;
  isCarAd: boolean;
  isMultiLingual: boolean;
  itemId: string;
  phoneUpcallAllowed: boolean;
  price: {
    biddingEnabled: boolean;
    priceCent: string;
    priceType: string;
    minimumBidPriceCent: string
  },
  reserved: boolean;
  shippingInformation: {
    augmentedLabels: {
      /**
       * Null for a seller's own drop-off — `createAd`'s fallback branch keys on
       * exactly that, so this cannot narrow to `string` without making the
       * branch unreachable.
       */
      carrierId: string | null;
      labels: {
        carrierName: string;
        deliveryMethod: string;
        label: string;
        price: string;
      }[],
    }[],
    selectedShippingOptions?: {
      id: string;
      carrierId: string;
      carrierName: string;
      code: string;
      cost: string;
      deliveryMethod: string;
      description: string;
      discountDetails: { discountType: string; originalCost: number };
      label: string;
      mostUsed: boolean;
      serviceType: string;
      termsAndConditionsUrl: string;
      weightInfo: { max: number; min: number; }
    }[]
  },
  shippingServices: {
    code: string;
    priceCent: number;
  }[],
  showTAMSurvey: boolean;
  startDate: number;
  suspended: boolean;
  title: string;
  bucketId: number;
  contactInformation: {
    name: string;
    postcode: string;
    /**
     * The seller's number as Marktplaats holds it. Only ever sent when the ad
     * says `phoneUpcallAllowed`, and the form carries the switch either way.
     */
    phone: string;
  }
}

/**
 * The result of capturing an ad: the ad itself plus its downloaded photos.
 *
 * `CapturedAd` is Marktplaats's own ad representation and carries no photo bytes
 * — the gallery holds URLs, which we fetch separately — so the pair travels
 * together as its own type rather than being pushed into `CapturedAd`.
 */
export interface CapturedListing {
  draft: CapturedAd;
  photos: Photo[];
}

/**
 * How far a repost has progressed.
 *
 * Create-first (ADR-0041), and in neither state is the ad missing:
 *  - "creating": a create was sent and nothing confirmed it — **create unconfirmed**.
 *  - "replaced": the create was confirmed, the original is still to delete —
 *    **old ad still to delete**.
 *
 * Delete-first, written only by the Delete-first fallback (ADR-0045) and
 * otherwise carried over from ADR-0003:
 *  - "captured": snapshot saved, the original may or may not be deleted yet.
 *  - "deleted": the original is confirmed gone; only re-create remains.
 */
export type SnapshotPhase = "creating" | "replaced" | "captured" | "deleted";

/**
 * What a **Pending repost** holds, by state. Create-first records hold ids only
 * — the original is live until a Confirmed create, so it is its own backup
 * (ADR-0041). A `LegacySnapshot` is ADR-0003's, carried by an update from a build
 * that deleted first, and is the only copy of an ad that is gone.
 */
export type RepostRecord = CreateUnconfirmed | OldAdToDelete | AdSnapshot;

interface RecordBase {
  /** id of the original listing being reposted — the only id ever deleted. */
  listingId: string;
  createdAt: number;
  /**
   * The reservation the backend took when it authorized this repost, which its
   * outcome is reported against — a repost can outlive the worker that started it.
   */
  grantJti?: string | null;
  /** Only the user's Opnieuw retries it; the background leaves it alone (ADR-0039). */
  needsUser?: boolean;
  failure?: FailureKind;
  /** The ad's first photo as captured, for the pending row's **Thumbnail**. */
  thumbnailUrl?: string;
}

/** A create was sent and nothing confirmed it (ADR-0041). */
export interface CreateUnconfirmed extends RecordBase {
  phase: "creating";
  /** As captured: a lost create is found by it, and the popup shows it. */
  title: string;
  /** The original was Gereserveerd, so the new ad is flagged too (ADR-0028). */
  reserved: boolean;
  /** The ids of the user's ads just before the last create was sent. */
  idsBeforeCreate: string[];
  createSentAt: number;
  attempts: number;
}

/** The create was confirmed and the original is still live (ADR-0041). */
export interface OldAdToDelete extends RecordBase {
  phase: "replaced";
  title: string;
  /** The ad the confirmed create placed. While it answers, the original may go. */
  newListingId: string;
}

/**
 * ADR-0003's durable pre-delete snapshot. Written again only by the
 * **Delete-first fallback** (ADR-0045); an older one is drained (ADR-0041).
 */
export interface AdSnapshot {
  /**
   * Written by the Delete-first fallback rather than carried over from ADR-0003.
   * Its outcome is reported only once the ad is back or let go (ADR-0045).
   */
  fallback?: boolean;
  /** id of the original listing being relisted. */
  listingId: string;
  /** The captured ad, re-submitted verbatim to createAd on restore. */
  draft: CapturedAd;
  photos: Photo[];
  phase: "captured" | "deleted";
  createdAt: number;
  /**
   * The reservation the backend took when it authorized this relist (T26, #35) —
   * the `jti` its outcome is reported against.
   *
   * It rides in the snapshot because a relist can outlive the worker that started
   * it: an MV3 worker is evicted mid-flight, and the resume hours later is still
   * the same relist and still owes the same reservation an answer. Optional
   * because a snapshot written before this existed has none, and because a resume
   * that needs no fresh grant may have nothing to report against.
   */
  grantJti?: string | null;
  /**
   * The ids of the user's ads just before the last create was sent (ADR-0039).
   * Absent until a create has been tried; `null` when the list could not be
   * fetched. A retry diffs against it to find a create that landed and only lost
   * its reply, so the ad is not posted twice.
   */
  idsBeforeCreate?: string[] | null;
  /**
   * The last create failed in a way that sending it again cannot fix — a `4xx`
   * from Marktplaats, or an endpoint that is not configured (ADR-0039). Only the
   * user's Opnieuw retries it; the automatic resume leaves it alone.
   */
  needsUser?: boolean;
  failure?: FailureKind
  deleteSentAt?: number;
  createSentAt?: number;
  nextCheckAt?: number;
  checks?: number;
  attempts?: number;
  totalBefore?: number;
}

/**
 * A **Pending repost** as the popup draws it: a repost that did not finish
 * (ADR-0039, ADR-0041).
 */
export interface PendingRepost {
  listingId: string;
  title: string;
  /** Only Opnieuw retries it (see `AdSnapshot.needsUser`). */
  needsUser: boolean;
  /** Being put back right now, so it cannot be let go. */
  running: boolean;
  /** The ad is gone and not yet back — only a delete-first snapshot can be this. */
  deleted: boolean;
  /** The new ad is live and the original is still to delete (ADR-0041). */
  replaced: boolean;
  failure?: FailureKind
  /**
   * The ad's first photo, for the row's **Thumbnail** — as captured, so the URL is
   * the original's and may stop answering once it is deleted.
   */
  thumbnailUrl?: string;
}

export interface UploadPhoto {
  id: string;
  extraLargeImageUrl: string;
  imageUrl: string;
  largeImageUrl: string;
  valid: boolean;
}

export interface Bucket {
  id: number;
  name: string;
}

export interface Category {
  id: number;
  name: string;
  parentId: number;
  readOnly: boolean;
  shortName: string;
}

export interface RequestOptions {
  init?: RequestInit;
  listingId?: string; // Kept for backward compatibility
  pathParams?: Record<string, string | number>; // New generic parameter dictionary
  notFoundIsMissing?: boolean;
  queryParams?: Record<string, string | number>
}

export interface CreateAdPageOptions {
  reactData: {
    form: {
      signature: string;
      timestamp: number;
      tmsid: string;
    }

  }
}