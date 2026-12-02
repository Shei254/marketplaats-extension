package com.mprelist.billing.internal;

import java.util.Optional;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;

import com.mprelist.subscription.Mirroring;
import com.mprelist.subscription.PendingSwitch;
import com.mprelist.subscription.QuotaPeriod;
import com.mprelist.subscription.SubscriberOnStripe;
import com.mprelist.subscription.SubscriptionMirror;
import com.mprelist.subscription.SubscriptionStatus;

/**
 * Where a Stripe subscription event becomes the plan somebody is on (#30, T20) — the half of slice C that
 * turns a payment into an entitlement. Nothing else in this application does: a {@code 200} from
 * {@code POST /api/checkout} is an offer to pay, and this is what happens when Stripe says the money moved.
 *
 * <p><strong>What is read here and what is decided elsewhere.</strong> This class reads an event and nothing
 * more — which subscription, whose, what status, which Price, which window — and hands all of it to
 * {@link SubscriptionMirror}. Which tier that Price sells, whose row it is, whether the event has already been
 * overtaken and what a cancellation does to a subscriber are all statements about our own table, and they are
 * made on that side of the boundary. What is left here is the reading, and the log lines an operator needs
 * when a reading comes to nothing.
 *
 * <p><strong>Everything it cannot act on is a {@code 200} and a log line</strong>, never a refusal. Stripe
 * retries a non-2xx for three days, so answering one over a subscription that belongs to another deployment,
 * a Price nobody tagged, or a status this application has never heard of would bury the events that matter
 * under an endless redelivery of the ones no retry can fix. That is the same posture {@code ReceiveStripeEvents}
 * takes for an operator's mistake on a Price, and for the same reason.
 */
@Service
class MirrorSubscriptions {

	MirrorSubscriptions(SubscriptionMirror mirror, InvoicesBeingPaid invoices) {
		this.mirror = mirror;
		this.invoices = invoices;
	}

	/**
	 * @param event one of the three {@code customer.subscription.*} events, already verified as Stripe's
	 */
	void apply(StripeEvent event) {
		Optional<SubscriberOnStripe> who = event.subscriber();
		if (who.isEmpty()) {
			LOG.error("A {} event named no subscription or no customer, which no event Stripe sends does, so "
					+ "nothing was mirrored ({}).", event.type(), event.id());
			return;
		}
		Optional<SubscriptionStatus> status = event.subscriptionStatus();
		if (status.isEmpty()) {
			// Loud, because the subscriber is left on whatever they were on: if `paused` — or whatever Stripe
			// adds next — ever becomes something this product offers, this line is the only thing that says the
			// mirror stopped following them.
			LOG.error("Stripe reports the subscription {} as `{}`, which is not one of the seven statuses this "
					+ "application stores, so its plan was left exactly as it was. Widening "
					+ "subscription_status_check and SubscriptionStatus together is what teaches it that word.",
					who.get().subscriptionId(), event.statusAsStripeSpellsIt());
			return;
		}
		if (status.get().endsTheSubscription()) {
			// No Price and no period are read on this path, deliberately: ending something needs neither, and
			// a cancellation that could fail to be read is the one event that must never fail to land.
			report(this.mirror.ended(who.get(), event.created()), who.get(), event);
			return;
		}
		Optional<String> price = event.subscribedPriceId();
		Optional<QuotaPeriod> period = event.billingPeriod();
		if (price.isEmpty() || period.isEmpty()) {
			LOG.error("Stripe reports the subscription {} as `{}` but the event carries {}, so there is nothing "
					+ "to put anybody on and the plan was left as it was. This is the shape of a Stripe API "
					+ "version whose subscriptions this build cannot read.", who.get().subscriptionId(),
					status.get(), price.isEmpty() ? "no Price on its first item" : "no billing period");
			return;
		}
		SubscriptionStatus mirrored = status.get();
		if (mirrored == SubscriptionStatus.PAST_DUE
				&& event.latestInvoiceId().map(this.invoices::beingPaid).orElse(false)) {
			// A bank debit on its way, most often a switch made minutes ago: not Dunning, so not refused every
			// relist for the days it takes to clear. A debit that bounces is `past_due` with nothing being paid,
			// and the next event says so (ADR-0036, amended 2026-11-12).
			LOG.info("Subscription {} is past due while its invoice is being paid, so it is mirrored as active.",
					who.get().subscriptionId());
			mirrored = SubscriptionStatus.ACTIVE;
		}
		report(this.mirror.mirror(who.get(), mirrored, price.get(), period.get(), event.created()), who.get(),
				event);
		if (event.cancelsAtPeriodEnd()) {
			// A cancellation always wins over a pending switch (T90, ADR-0042). Stripe refuses to set this while
			// a schedule holds the subscription, so this is belt and braces for a schedule ended out of order.
			this.mirror.pendingSwitchDropped(who.get(), event.created());
		}
	}

	/**
	 * @param event one of the five {@code subscription_schedule.*} events, already verified as Stripe's
	 */
	void applySchedule(StripeEvent event) {
		Optional<SubscriberOnStripe> who = event.scheduledSubscriber();
		String schedule = event.scheduleId();
		if (who.isEmpty() || schedule == null) {
			LOG.info("A {} event named no schedule, subscription or customer, so no switch was mirrored ({}).",
					event.type(), event.id());
			return;
		}
		Optional<PendingSwitch> pending = event.pendingSwitch();
		Mirroring mirrored;
		if (event.endsTheSchedule()) {
			mirrored = this.mirror.scheduleEnded(who.get(), schedule, event.created());
		}
		else if (pending.isPresent()) {
			mirrored = this.mirror.switchPending(who.get(), schedule, pending.get(), event.created());
		}
		else {
			// Running with nothing after the current phase: made from the subscription and not yet given its
			// second phase, or its last phase has begun. Neither changes what is pending.
			LOG.debug("A {} event about schedule {} holds no switch, so nothing was mirrored.", event.type(),
					schedule);
			return;
		}
		switch (mirrored) {
			case MIRRORED -> LOG.info("The pending switch on subscription {} is mirrored as of {} ({}).",
					who.get().subscriptionId(), event.created(), event.type());
			case SAID_BEFORE_WHAT_IS_ALREADY_MIRRORED -> LOG.debug("A {} event from {} about subscription {} is "
					+ "older than the switch already mirrored there.", event.type(), event.created(),
					who.get().subscriptionId());
			default -> LOG.info("No subscription here is {}, so the schedule's switch was not mirrored ({}).",
					who.get().subscriptionId(), event.type());
		}
	}

	/**
	 * The five things that can have happened, each said once — three of them at {@code info} because they are
	 * the product working, and two at {@code warn} because somebody has to look.
	 */
	private void report(Mirroring mirrored, SubscriberOnStripe who, StripeEvent event) {
		switch (mirrored) {
			case MIRRORED -> LOG.info("Subscription {} is mirrored as of {} ({}).", who.subscriptionId(),
					event.created(), event.type());
			case FELL_BACK_TO_THE_DEFAULT_TIER -> LOG.info("Stripe reports subscription {} as over, so its "
					+ "subscriber is back on the default tier and keeps their customer id (ADR-0018).",
					who.subscriptionId());
			// Not an error: one Stripe account can serve more than one deployment, and a subscription created
			// in the dashboard for somebody who never signed in here is nobody's mistake. Worth a line all the
			// same, because it is also what a mis-pointed `stripe listen` looks like.
			case NOBODY_HERE_IS_BILLED_AS_THAT -> LOG.warn("No subscription here is billed as customer {}, holds "
					+ "{}, or carries the tag that event named, so nothing was mirrored.", who.customerId(),
					who.subscriptionId());
			// The expected state for everybody already on a plan that has been repriced: Stripe Prices are
			// immutable, so a new amount is a new Price and the tier moves onto it, leaving their Price
			// matching no tier. Their status and window are still mirrored — which is what keeps a failing
			// card visible — and they keep the tier they bought. `info` rather than `warn` because it is
			// somebody's ordinary billing rather than anybody's mistake; an untagged Price sold to somebody
			// arrives here too, and the sentence covers both.
			case MIRRORED_ONTO_THE_TIER_THEY_WERE_ALREADY_ON -> LOG.info("The Stripe Price on subscription {} "
					+ "belongs to no tier in this catalog, so its status and period were mirrored and the "
					+ "subscriber kept the tier they were already on. Expected after a reprice; otherwise tag "
					+ "that Price with `metadata.tier_code` and save it, which is what adopts it (ADR-0019).",
					who.subscriptionId());
			// Ordinary, and the reason the mirror keeps a timestamp at all: Stripe delivers at least once and
			// retries for three days, so an event that has been overtaken is a thing that happens rather than a
			// thing that went wrong.
			case SAID_BEFORE_WHAT_IS_ALREADY_MIRRORED -> LOG.debug("A {} event from {} about subscription {} is "
					+ "older than what is already mirrored there, so it was not applied.", event.type(),
					event.created(), who.subscriptionId());
			case NOT_THE_SUBSCRIPTION_IT_HOLDS -> LOG.info("A {} event about subscription {} of customer {} was "
					+ "not applied: its subscriber is billed through a newer subscription, which the plan follows "
					+ "(ADR-0044).", event.type(), who.subscriptionId(), who.customerId());
			// Two live subscriptions billing one customer, which only an operator ends. The plan now follows the
			// newer one, and the older one's events change nothing from here on.
			case MIRRORED_A_SECOND_SUBSCRIPTION -> LOG.warn("Customer {} now has a second live subscription, {}, "
					+ "and the plan follows it. Their earlier one is still billing them: cancel it in the Stripe "
					+ "dashboard (ADR-0044).", who.customerId(), who.subscriptionId());
		}
	}

	private final SubscriptionMirror mirror;

	private final InvoicesBeingPaid invoices;

	private static final Logger LOG = LoggerFactory.getLogger(MirrorSubscriptions.class);

}
