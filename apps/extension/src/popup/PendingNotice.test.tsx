// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import type { PendingRepost } from "../domain/types";
import { PendingNotice } from "./PendingNotice";

let container: HTMLElement;
let root: Root;

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

async function draw(pending: PendingRepost[]) {
  await act(async () => root.render(<PendingNotice pending={pending} onRetry={() => {}} />));
}

describe("the pending notice", () => {
  /**
   * The Delete-first fallback's one way to leave an ad offline (ADR-0045): the
   * slot it freed did not free. The seller has to know their ad is gone, why,
   * and that we will not pay to put it back.
   */
  it("says the ad is offline because Marktplaats asks for payment, which the extension never makes", async () => {
    await draw([
      {
        listingId: "m9",
        title: "Bank",
        needsUser: true,
        running: false,
        deleted: true,
        replaced: false,
        failure: "payment-required",
      },
    ]);

    expect(container.textContent).toBe(
      "“Bank” is verwijderd en nog niet teruggeplaatst. Je gegevens zijn bewaard. " +
        "Marktplaats vraagt nu geld om hem opnieuw te plaatsen, en de extensie betaalt nooit voor je.",
    );
  });
});
