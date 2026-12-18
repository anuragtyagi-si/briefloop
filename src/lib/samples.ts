export interface Sample {
  id: string;
  label: string;
  kind: string;
  blurb: string;
  source: string;
  /** Scripted follow-up updates that exercise the Loop. */
  followUps: string[];
}

const productSync = `# Checkout v2 launch sync

Attendees: Priya (PM), Marcus (Eng lead), Dana (Design), Leo (Data), Sofia (Support)

Priya: Goal for today is a go/no-go on the Dec 15 launch of Checkout v2. The beta is at 10% of traffic and conversion is up 4.2% vs control (p < 0.05), mostly from the one-page flow.
Marcus: Eng is code complete except Apple Pay on Safari 16. The payment sheet fails for about 3% of sessions and we don't have a root cause yet.
Dana: Design QA found 14 issues and 11 are fixed. The remaining three are cosmetic, with address autocomplete alignment on small Android screens being the ugliest.
Leo: One caveat on the data: average order value is flat, so the lift is all conversion. The beta cohort also skews to returning customers, new customers are only 18% of the sample.
Sofia: Support has not been trained on the new refund flow yet. If we launch on the 15th without macros we will get slow first responses during the holiday peak.

Discussion
- Marcus: I'm worried about launching the week before the holiday code freeze on Dec 19. If the Apple Pay bug slips we have no room to roll back cleanly.
- Priya: Waiting until January costs us the holiday traffic, which is roughly 22% of annual checkout volume.
- Dana: Could we launch without Apple Pay on Safari 16 and fall back to the old payment sheet there?
- Marcus: Yes, a feature-flag fallback is about a day of work.
- Leo: Do we know how many orders come through Apple Pay on Safari 16?

Decisions
- We decided to launch Checkout v2 on Dec 15 as planned, starting at 25% of traffic and ramping to 100% by Dec 17 if error rates stay under 0.5%.
- Agreed to ship with a feature-flag fallback to the old payment sheet for Apple Pay on Safari 16 instead of blocking the launch on the fix.
- We will not ship the new address autocomplete on Android in this release; it moves to the January patch.

Action items
- Marcus will build the Apple Pay feature-flag fallback by Thursday.
- Marcus to write the rollback runbook and share it before the code freeze, high priority.
- Leo will pull the share of orders using Apple Pay on Safari 16 by tomorrow.
- Sofia to draft refund-flow macros and run a support training session by Friday.
- Dana will fix the three remaining cosmetic QA issues by Monday, low priority.
- Priya to send the launch plan to the leadership channel by EOD.

Open questions
- Who is on call during the ramp on Dec 16 and 17?
- Do we need legal review for the updated refund copy?`;

const productFollowUps = [
  `Thursday update from #checkout-v2

Marcus: The Apple Pay feature-flag fallback is done and merged. Tested on Safari 16.2 and 16.4, the payment sheet falls back correctly.
Leo: Pulled the numbers: Apple Pay on Safari 16 is 1.6% of orders, so the fallback affects very few customers.
Sofia: Refund-flow macros are drafted, but the support training session is blocked on getting a staging account from IT.
Priya: The launch plan was sent to the leadership channel yesterday. Legal confirmed no review is needed for the updated refund copy.
Marcus: New issue: the load test showed p95 latency of 1.9s on the order summary step at 3x traffic, which is above our 1.5s budget. I'm worried this becomes a real problem at holiday peak.
Priya: Decision: we keep the Dec 15 date but cap the ramp at 50% of traffic until the latency fix lands.
Marcus will profile the order summary endpoint and ship a caching fix by Monday, high priority.
Jonas will be on call during the ramp on Dec 16 and 17.`,
  `Monday launch-eve update

Marcus: The caching fix for the order summary endpoint is merged and deployed. p95 latency is down to 0.9s at 3x traffic, so the latency risk is resolved.
Marcus: The rollback runbook is finished and shared in the wiki.
Sofia: IT delivered the staging account, so the training session is unblocked. The support training session is scheduled for tomorrow morning.
Dana: Fixed two of the three cosmetic QA issues. The last one is in review.
Priya: Decision: with latency fixed we go back to the original plan and ramp to 100% by Dec 17.
Leo to set up a launch dashboard with conversion, error rate and p95 latency before the ramp, high priority.
Priya: Do we want a public changelog post on launch day or after the ramp completes?`,
];

const incident = `# INC-2291: elevated API error rate (payments-gateway)

Severity: SEV-2
Incident commander: Maya

[14:02] Maya: Declaring an incident. 5xx rate on payments-gateway jumped from 0.2% to 7.8% at 13:54 UTC. Card payments in EU are failing intermittently, US looks healthy.
[14:05] Omar: The spike lines up with deploy 4812 at 13:51, which changed the connection pool settings for the ledger database.
[14:07] Ines: Support is seeing it too, 41 tickets in the last 15 minutes, mostly EU merchants on the Pro plan. Two enterprise accounts have escalated, Norlys and Baltic Rail.
[14:09] Omar: Ledger DB connections are saturated at 500 of 500. Pool size went from 40 to 120 per pod in the deploy and we run 6 pods in eu-west.
[14:11] Maya: Decision: roll back deploy 4812 now instead of trying a forward fix.
[14:12] Omar: Starting the rollback now, it should take about 8 minutes.
[14:14] Ines: Can we post to the status page? Merchants are asking for an ETA.
[14:15] Maya: Yes. Ines will post a status page update by 14:20 and refresh it every 30 minutes.
[14:22] Omar: Rollback is at 4 of 6 pods. Error rate is down to 2.1%.
[14:24] Tariq: Heads up, retries from the mobile SDK are amplifying load. If the retry storm continues we could saturate the pool again even after the rollback.
[14:26] Maya: Tariq, how safe is it to enable the server-side retry budget for eu-west right now?
[14:27] Tariq: The retry budget needs a config push that has not been tested in production, so enabling it mid-incident is risky.
[14:29] Maya: Agreed to hold the retry budget change unless the error rate goes back above 3%.
[14:33] Omar: Rollback complete. Error rate is 0.4% and falling.
[14:35] Ines: We still don't know how many payments failed permanently versus succeeded on retry. Finance will ask.
[14:36] Maya: Leo to pull the count of failed versus retried payments for 13:54 to 14:33 by EOD.
[14:38] Maya: Omar will write the postmortem draft by Friday. Tariq to load-test the retry budget config in staging by Wednesday, high priority.
[14:40] Maya: Open question: do we owe SLA credits to Norlys and Baltic Rail? Who owns that call?
[14:41] Maya: Keeping the incident open in monitoring until the error rate stays under 0.3% for 60 minutes.`;

const incidentFollowUps = [
  `[15:45] Maya: Error rate has been under 0.3% for 60 minutes, so the incident is resolved and closed.
[15:47] Leo: Pulled the payment counts: 1,912 payments failed in the window, 1,604 succeeded on retry and 308 failed permanently, about 61,000 EUR in volume.
[15:50] Ines: The status page update is published and marked resolved. Ticket volume is back to normal.
[15:52] Omar: Root cause confirmed: the pool size change multiplied connections past the ledger DB limit of 500. Mitigation: add a deploy check that fails when pool size times pod count exceeds 80% of the DB limit.
[15:55] Maya: Decision: connection pool changes now require a load test in staging before deploy.
[15:56] Ines: Norlys is asking for a written incident report within 24 hours, and their renewal is next month so this is at risk of becoming a churn conversation.
[15:58] Maya: Ines will send the customer-facing incident summary to Norlys and Baltic Rail by tomorrow, high priority.
[16:00] Maya: Finance agreed to own the SLA credit call. Dmitri will confirm the SLA credit amounts by Thursday.`,
  `[Wed 10:10] Tariq: Load-tested the retry budget config in staging. It held at 5x retry volume with no pool saturation, so the retry storm risk is mitigated.
[Wed 10:14] Tariq: Decision: we enable the server-side retry budget in eu-west on Thursday during the low-traffic window.
[Wed 10:20] Ines: The customer-facing incident summary was sent to Norlys and Baltic Rail. Norlys replied that they are satisfied, so the churn concern is resolved.
[Wed 10:25] Omar: The postmortem draft is in progress, about halfway. The deploy check for pool size is merged.
[Wed 10:30] Dmitri: SLA credits are confirmed at 4,200 EUR for Norlys and 1,150 EUR for Baltic Rail.
[Wed 10:32] Maya: Omar will schedule the postmortem review for Monday.`,
];

const salesCall = `Discovery call: Halden Logistics x Relay (workflow automation)

Attendees: Grace (AE), Victor (Solutions engineer), Elena Roth (VP Operations, Halden), Sam Okafor (IT Director, Halden)

Grace: Thanks for making time. Last week you mentioned dispatch is still coordinated over spreadsheets and email, is that still the biggest pain?
Elena: It is. We run 340 trucks across 9 depots and every schedule change means three people updating the same sheet. We lose about 25 dispatcher hours a week to rework.
Elena: The bigger cost is late deliveries. Our on-time rate dropped from 94% to 89% this year and two retail customers have penalty clauses.
Sam: From the IT side, we are locked into our TMS, Cargowise, until 2027. Anything new has to integrate with it and has to support SSO through Okta.
Victor: We have a native Cargowise connector and Okta SSO is supported on the Business tier and above.
Sam: Data residency matters too. Our customer contracts require data to stay in the EU.
Victor: We host in Frankfurt for EU customers. I can send our data processing agreement and the SOC 2 report.
Elena: What does a rollout usually look like? We cannot disrupt operations in Q1 peak season.
Grace: Typical rollout is a pilot at one or two depots for four weeks, then a staged rollout. We could start a pilot in January so it finishes before your March peak.
Elena: Budget is the hard part. I have 120k approved for this year and your quote was 168k for all nine depots.
Grace: We could start with a five-depot package at 98k and expand next fiscal year.
Elena: That could work, but our CFO, Henrik, signs off on anything over 75k and he has not seen this yet. I'm worried he will ask for an ROI model.
Sam: We are also evaluating Fleetbase. Their price is lower but they do not have a Cargowise connector, we would have to build it.
Elena: Decision on our side: we agreed to run a four-week pilot at the Rotterdam and Antwerp depots in January if security review passes.
Grace: Great. We will go with a five-depot proposal instead of the full nine for now.
Victor will send the data processing agreement and SOC 2 report to Sam by Wednesday.
Grace to build an ROI model using the 25 dispatcher hours and the late-delivery penalties by Friday, high priority.
Sam will schedule the security review with his team by next Tuesday.
Elena: Can you share two reference customers in logistics?
Grace: I'll send two logistics reference customers by Thursday.
Elena: One open question: can the pilot include our subcontractor drivers, or only employees?
Sam: Also, what is the uptime SLA on the Business tier?`;

const salesFollowUps = [
  `Follow-up email thread, Thursday

Victor: The data processing agreement and SOC 2 report were sent to Sam on Tuesday. Sam confirmed the security review is scheduled for Dec 16.
Grace: Sent two logistics reference customers, Nordfrakt and Vellum Freight. Elena has a call with Nordfrakt on Monday.
Grace: The ROI model is in progress. Finance needs the penalty amounts from Halden to finish it, so the ROI model is blocked on Elena sending last year's late-delivery penalties.
Victor: Answer on subcontractors: the pilot can include subcontractor drivers with guest seats at no extra cost.
Victor: The uptime SLA on the Business tier is 99.9% with service credits.
Elena: New concern from Henrik: he wants a 12-month opt-out clause, and legal review of our contract template could delay signature into February.
Grace: Decision: we will offer a 12-month opt-out in exchange for annual prepayment.
Grace will send the revised five-depot proposal with the opt-out clause by Monday, high priority.`,
  `Call notes, following Tuesday

Elena: The security review passed with no findings. The pilot at Rotterdam and Antwerp is confirmed for Jan 12.
Elena: Sent the late-delivery penalties, 212k EUR last year, so the ROI model is unblocked.
Grace: The ROI model is finished and shared: payback in 7 months on the five-depot package.
Grace: The revised five-depot proposal was sent on Monday.
Elena: Henrik, our CFO, signed off on the five-depot package at 98k after seeing the ROI model, so the budget concern is resolved.
Grace: Legal review of the contract template is done, so the signature delay is no longer a risk.
Sam: Fleetbase is ruled out because building the Cargowise connector ourselves would take a quarter.
Elena: Decision: we sign by Dec 22 so onboarding can start the first week of January.
Victor will run the pilot kickoff workshop with both depot managers by Jan 9.
Sam: Who on your side owns the Okta SSO setup during onboarding?`,
];

export const SAMPLES: Sample[] = [
  {
    id: "product-sync",
    label: "Product meeting",
    kind: "Meeting notes",
    blurb: "Go/no-go on a checkout redesign: mixed notes, a debate, decisions and owners.",
    source: productSync,
    followUps: productFollowUps,
  },
  {
    id: "incident",
    label: "Incident update",
    kind: "Chat log",
    blurb: "A SEV-2 payments incident as a timestamped channel log.",
    source: incident,
    followUps: incidentFollowUps,
  },
  {
    id: "sales-call",
    label: "Sales call",
    kind: "Call transcript",
    blurb: "A discovery call with budget pressure, a competitor and next steps.",
    source: salesCall,
    followUps: salesFollowUps,
  },
];

export function getSample(id: string | null | undefined): Sample | undefined {
  return SAMPLES.find((s) => s.id === id);
}
