-- When the Stripe subscription this row holds was created, as Stripe stamps it (T98, ADR-0044).
--
-- A customer can hold two live subscriptions for a while: an operator moving somebody in the Stripe dashboard
-- creates the new one before cancelling the old. Every event about either finds this one row by the customer,
-- so the row has to know which of the two is the newer one, and only Stripe's `created` says so. An event
-- about a subscription created before the one held here is ignored: following it would put the subscriber back
-- on the old plan, and that plan's ending would then drop them to the default tier while the new one charges
-- them.
--
-- Null where it was never written: every row mirrored before this column existed, until its next event, and
-- every row with no subscription. Null counts as older than anything, which is what the mirror did before.
alter table subscription
    add column stripe_subscription_started timestamptz;
