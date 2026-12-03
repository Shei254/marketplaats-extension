import {
    ApiRequestError, CreateNotConfirmedError, FreePlacementLimitFullError, NotAuthenticatedError,
} from "./marktplaats-client";

/**
 * Why a pending repost stopped. `payment-required` is a create Marktplaats would
 * only place for money — a full Free-placement limit, whose form offers only paid
 * bundles, or a payment page — after the Delete-first fallback had already
 * deleted the ad (ADR-0045).
 */
export type FailureKind =
    | "offline" | "timeout" | "tab-closed" | "logged-out" | "server" | "payment-required" | "unknown";

export function failureKind(error: unknown): FailureKind {
    if (error instanceof NotAuthenticatedError) return "logged-out";
    if (error instanceof FreePlacementLimitFullError) return "payment-required";
    if (error instanceof CreateNotConfirmedError && error.paymentRequired) return "payment-required";
    if (error instanceof ApiRequestError) return error.status >= 500 ? "server" : "unknown";
    if (!(error instanceof Error)) return "unknown";
    if (error.name === "TimeoutError" || error.name === "AbortError") return "timeout";
    if (error.name === "NetworkError") return "offline";
    if (/message port closed|Receiving end does not exist|Extension context invalidated/.test(error.message)) return "tab-closed";
    return "unknown";
}