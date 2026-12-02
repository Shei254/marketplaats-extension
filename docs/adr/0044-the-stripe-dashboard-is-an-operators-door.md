# ADR-0044: The Stripe dashboard is an operator's door

**Status:** Accepted (2026-12-03)
**Scope:** the subscription mirror (`SubscriptionRows.theRowBehind`, `mirror`, `ended`), a new column, the
account tags `StripeEvent` reads, the webhook's log lines, and a runbook section in `docs/click-through.md`.
T98 is the work.
**Refines [ADR-0036](0036-the-site-sells-and-a-subscriber-switches-in-place.md)**: the double billing that its
Context traces to one row mirroring two subscriptions can no longer drop a payer to the default tier, whichever
door opened the second one. **Refines [ADR-0042](0042-a-switch-buys-a-fresh-period-now-or-at-renewal.md)**: its
rule for a switch binds our two doors, not the operator's.

**The decision is that an operator may change any subscriber's plan, or give a plan to somebody who never
checked out, in the Stripe dashboard, and the webhook makes it ours.** Each of these two jobs needs one change.
An ending counts only for the subscription a row holds. A subscription can name its account by the Keycloak
user ID as well as by ours.

## Context

The question was "can we change a user's subscription from the Stripe dashboard and have it reflect?" The
webhook mostly answered it already. It mirrors `customer.subscription.*` and `subscription_schedule.*`
from any source, so a Price changed in the dashboard moves the tier, a cancel moves the subscriber to the
default tier (ADR-0018), and a schedule shows as a Scheduled switch. Two gaps were left.

- **A second subscription.** "Create subscription" sits beside "Update subscription". `theRowBehind` finds a
  row by account tag or customer, never by subscription. So the old subscription's `deleted` ended the row
  that now held the new one, and moved a payer to the default tier while the new one charged them. T83's
  `409` only guards our own Checkout.
- **Nobody to find.** A subscription made in the dashboard for a new Stripe customer carries no
  `app_user_id` and no customer we know, so it was `NOBODY_HERE_IS_BILLED_AS_THAT`. The operator knows an
  email. We hold none, and the only identifiers we hold are our own id and Keycloak's `idp_subject`.

## Decision

- **A dashboard switch is the operator's call.** Prorated or not, with the billing anchor reset or kept.
  ADR-0042's fresh period at full price exists to stop subscribers gaming proration, and an operator
  making an exception is not doing that. The Quota period follows whatever Stripe's period becomes
  (ADR-0037), so both choices already mirror correctly. The runbook says what each leaves the subscriber
  with.
- **The row follows the newest subscription, by when Stripe created it.** An ending changes nothing when the
  row holds a different subscription. Any other event about a subscription created before the one the row
  holds changes nothing either: cancelling the old one at period end is an `updated` on it, and following
  that would put the subscriber back on the old plan for its ending to drop them to the default tier. So the
  row stores `stripe_subscription_started`, Stripe's `created`. A row that holds none, or does not know when
  its subscription started, follows events as before. A second live subscription is mirrored with a `WARN`
  naming the customer and the new subscription: they are billed twice until the operator cancels the old
  one. Create-then-cancel and cancel-then-create, at once or at period end, are all safe.
- **`metadata.idp_subject` names an account too.** It is the Keycloak user ID the operator copies from the
  console, resolved through `app_user.idp_subject`. It ranks **`app_user_id` → `idp_subject` → customer id**,
  so Checkout's own tag stays authoritative. Where they point at different rows, the first wins and a `WARN`
  names the subscription and its customer. The key is spelled as the column it names, like `app_user_id`.
- **Sign in first.** A tag naming somebody with no `app_user` row creates nothing, and "nobody here" is
  logged as the `WARN` it already was. The person signs in once and the operator saves the
  subscription again in the dashboard. Any edit sends `customer.subscription.updated` with the whole current
  state, and the mirror catches up from it.

## Considered options

- **Runbook only, with `app_user_id` looked up in `psql`.** No code, but it needs a production DB shell for
  every comp.
- **An admin-corner "give a plan" action** that searches Keycloak by email and creates the customer and
  subscription itself. It is the only option that can tell the operator at once that the plan did not land,
  and it avoids every hurdle below. Declined because it is the most new code: a screen, a route, and Keycloak
  admin credentials in the API, for something done occasionally.
- **The webhook provisions an unknown `idp_subject`.** It always lands, but a mistyped ID would make a ghost
  account holding a paid plan with no error anywhere, and `UserProvisioned` would stop being the only place
  accounts are created.
- **Park an unmatched subscription until first sign-in.** It always lands and a typo does nothing, but it
  needs a new table and a new step in provisioning.
- **Only a `created` event moves a row to another subscription** (no column). Stripe does not order a new
  subscription's `created` before its `updated`, so the update could be dropped and the row left on the
  creation state, such as `incomplete`, which is Dunning.
- **Enforce ADR-0042 on dashboard switches.** The webhook cannot undo Stripe's billing, so in practice this
  would only be a log line.
- **`idp_subject` outranking `app_user_id`, or refusing when they disagree.** Outranking makes re-tagging a
  Checkout subscription a quiet way to move a plan. Refusing stops mirroring the subscription's status, the
  failure ADR-0019's repricing fix removed.

## Consequences

- **An IdP identifier lives in Stripe metadata**, which the V1 schema avoided for our own keys so that Keycloak
  stays replaceable. It is read only until the first event lands, after which the stored customer id finds the
  row, so replacing Keycloak would leave old tags that nothing needs.
- **A mistake is a log line and nothing else.** A wrong but valid ID gives a stranger the plan. The runbook
  has the operator copy the ID from the user they found by email, not type it.
- **A missed event now fails the other way.** If a row's subscription id is stale and Stripe ends the real
  one, the ending is ignored and the user keeps a paid tier. This needs a missed `created`/`updated` and a later
  `deleted`, and any `updated` repairs it. Before, the failure was a paying user dropped to free.
- **The runbook carries what code does not.** Search for an existing Stripe customer before creating one,
  because a new one replaces the stored customer id and splits the billing history. Make a comp billable with a
  100% coupon, a trial or "email invoice", because charging automatically with no saved payment method is
  `incomplete`, and that is Dunning. Walk the steps once in the live dashboard, whose account is not the
  sandbox's.
- **One nullable column and no Stripe setting.** `V14` adds `stripe_subscription_started` with no backfill:
  existing rows fill it on their next event. `idp_subject` is already unique (V1), metadata is free-form, and
  subscriptions made through Checkout carry `app_user_id` only, so they behave as before.
- **The subscription module logs once.** Two rows claiming one subscription is a statement about our own
  table that the outcome of the write cannot carry, so `SubscriptionRows` says it itself.
