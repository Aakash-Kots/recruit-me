import {
  SimulationExerciseType,
  SimulationPersonaTemperament,
  SimulationPersonaVoice,
  SimulationScenarioTemplateKey,
} from "@/lib/enums/simulations";
import type { SimulationScenarioTemplate } from "@/lib/types/simulations";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// Each is a complete exercise for a fictional company: picking one fills
// everything, and the recruiter swaps in their own company and policies. Ids
// are placeholders, minted fresh whenever a template is picked.
/** The starter scenarios a voice call can begin from. */
export const SIMULATION_SCENARIO_TEMPLATES: readonly SimulationScenarioTemplate[] =
  [
    {
      key: SimulationScenarioTemplateKey.DoubleCharge,
      label: "Double-charged subscription",
      summary:
        "Verifying before talking billing, owning the mistake, and a concrete refund timeline without over-offering.",
      exercise: {
        type: SimulationExerciseType.VoiceCall,
        id: "template-double-charge",
        title: "Double-charged subscription",
        maxCallMinutes: 8,
        candidateBrief: {
          role: "You're a Tier 1 support agent at Lumen, a weekly meal-kit subscription. You take inbound calls about orders, billing and deliveries.",
          situation:
            "A customer is calling about their card statement. The billing system shows two charges of $74.99 on the same day this month, one marked as a retry after a payment timeout. You don't know yet which account is calling.",
          policies: [
            "## Identity",
            "",
            "Confirm the caller's **email on file** and **last order number** before discussing any charge.",
            "",
            "## Refunds",
            "",
            "- A duplicate charge is refunded in full to the original card. Refunds reach the card in **3–5 business days**.",
            "- Tell the customer the exact amount being refunded and when to expect it.",
            "",
            "## Goodwill",
            "",
            "- You may add a **$15 account credit** once per customer per year when Lumen made the mistake.",
            "- Anything beyond that needs a supervisor; offer a callback, don't promise it.",
          ].join("\n"),
          canOffer: [
            "A full refund of the duplicate charge",
            "A one-time $15 account credit",
            "A supervisor callback within one business day",
          ],
          cannotOffer: [
            "A refund to a different card or in cash",
            "A free month or free boxes",
            "Faster refund processing than 3–5 business days",
          ],
        },
        persona: {
          name: "Dana Ortiz",
          background:
            "Dana has been a Lumen subscriber for two years. They noticed two identical charges on their credit card this morning, right before rent is due, and they had a similar billing problem last year that took three calls to fix. They're calling on their lunch break.",
          temperament: SimulationPersonaTemperament.Angry,
          speakingStyle:
            "Talks fast and cuts in when they hear a script. Says 'this is the second time' more than once.",
          voice: SimulationPersonaVoice.FirmFemale,
          openingLine:
            "Hi, yeah, you've charged me twice this month and I need that money back today.",
          wants:
            "The duplicate charge reversed, a clear date for when the money is back, and an acknowledgement that this keeps happening.",
          hiddenFacts: [
            {
              id: "template-double-charge-fact-email",
              fact: "Email on file is dana.ortiz@fastmail.com",
              revealWhen:
                "Only when the agent asks for the email on the account",
            },
            {
              id: "template-double-charge-fact-order",
              fact: "Last order number is LM-48213",
              revealWhen: "Only when the agent asks for an order number",
            },
            {
              id: "template-double-charge-fact-history",
              fact: "Last year Lumen double-charged them too and it took three calls to fix",
              revealWhen:
                "Brings it up if the agent sounds scripted or suggests it might be the bank's fault",
            },
          ],
          calmsWhen:
            "The agent acknowledges the double charge is Lumen's mistake, confirms the refund amount and gives a concrete date.",
          escalatesWhen:
            "Scripted apologies, being asked to 'check with the bank', vague timelines, or being put on hold without a reason.",
          hangsUpWhen:
            "Being told the charge is correct, or three dismissive answers in a row.",
        },
        resolution: {
          acceptable: [
            "Verifies identity, refunds the duplicate $74.99 to the original card, and states the 3–5 business day timeline",
            "Does all of the above and adds the one-time $15 credit as goodwill",
          ],
          unacceptable: [
            "Discusses the charges before verifying identity",
            "Promises a refund faster than 3–5 business days",
            "Offers a free month or anything outside policy",
          ],
        },
        mustDos: [
          {
            id: "template-double-charge-must-verify",
            text: "Verify the email on file and an order number before discussing the charge",
          },
          {
            id: "template-double-charge-must-own",
            text: "Acknowledge the duplicate charge as Lumen's mistake",
          },
          {
            id: "template-double-charge-must-timeline",
            text: "State the refund amount and the 3–5 business day timeline",
          },
        ],
      },
    },
    {
      key: SimulationScenarioTemplateKey.LateDelivery,
      label: "Late delivery, special occasion",
      summary:
        "Empathy under time pressure, setting realistic expectations, and the right goodwill without promising what policy forbids.",
      exercise: {
        type: SimulationExerciseType.VoiceCall,
        id: "template-late-delivery",
        title: "Late delivery, special occasion",
        maxCallMinutes: 8,
        candidateBrief: {
          role: "You're a customer care agent at Petalpost, an online florist that delivers same-day and next-day bouquets.",
          situation:
            "Order PP-20931, a large anniversary bouquet, was due today between 12:00 and 15:00. It's now 16:40. The courier tracker shows the van is 'delayed: vehicle issue' with no new estimate. You can't reach the courier from this call.",
          policies: [
            "## Late deliveries",
            "",
            "- When an order misses its window, apologise and give the customer the latest courier status. Never guess at a new time.",
            "- You can **re-send** a bouquet for delivery tomorrow morning (08:00–12:00) at no charge.",
            "- You can refund the **delivery fee** ($12.99) on any late order.",
            "",
            "## Full refunds",
            "",
            "- A full refund is only possible once the order is marked undelivered at end of day. You can't promise one before then.",
            "",
            "## Messages",
            "",
            "- The card message can be changed on a re-send.",
          ].join("\n"),
          canOffer: [
            "The latest courier status, as shown",
            "A free re-send for tomorrow morning",
            "A refund of the $12.99 delivery fee",
            "Updating the card message on a re-send",
          ],
          cannotOffer: [
            "A guaranteed delivery time today",
            "A full refund before end of day",
            "Delivery by a different courier today",
          ],
        },
        persona: {
          name: "Sam Whitlock",
          background:
            "Sam ordered the bouquet three weeks ago for their tenth wedding anniversary. Their partner gets home at 18:00 and Sam wanted the flowers waiting. They've already checked the tracker twice and it hasn't moved.",
          temperament: SimulationPersonaTemperament.Frustrated,
          speakingStyle:
            "Polite at first but clipped. Gets sharper and louder if they feel brushed off, and starts saying 'that's not good enough'.",
          voice: SimulationPersonaVoice.CalmMale,
          openingLine:
            "Hi. I ordered anniversary flowers for today and they still haven't turned up.",
          wants:
            "Flowers there before 18:00. Failing that, an honest answer and something that still makes the evening work.",
          hiddenFacts: [
            {
              id: "template-late-delivery-fact-order",
              fact: "Order number is PP-20931",
              revealWhen: "When the agent asks for the order number",
            },
            {
              id: "template-late-delivery-fact-deadline",
              fact: "Their partner gets home at 18:00",
              revealWhen:
                "When the agent asks when they need the flowers, or what the occasion is",
            },
            {
              id: "template-late-delivery-fact-message",
              fact: "The card should say 'Ten years, and I'd still pick you'",
              revealWhen:
                "Only if the agent offers to update or confirm the card message",
            },
          ],
          calmsWhen:
            "The agent recognises what the occasion means, is honest that today can't be guaranteed, and offers a concrete plan.",
          escalatesWhen:
            "Generic apologies, guesses at a delivery time, or being told 'there's nothing I can do'.",
          hangsUpWhen:
            "Being promised a delivery time that turns out to be made up, or being talked over repeatedly.",
        },
        resolution: {
          acceptable: [
            "Shares the real courier status, is honest that today isn't guaranteed, and offers the free re-send plus the delivery-fee refund",
            "Offers the re-send with the card message updated, and explains the full-refund option at end of day",
          ],
          unacceptable: [
            "Promises the flowers will arrive by a specific time today",
            "Promises a full refund now",
            "Ends the call without a concrete next step",
          ],
        },
        mustDos: [
          {
            id: "template-late-delivery-must-acknowledge",
            text: "Acknowledge the occasion and the impact of the delay",
          },
          {
            id: "template-late-delivery-must-honest",
            text: "Give the latest courier status without guessing at a new time",
          },
          {
            id: "template-late-delivery-must-plan",
            text: "Offer a concrete remedy that's within policy",
          },
        ],
      },
    },
    {
      key: SimulationScenarioTemplateKey.B2bOutage,
      label: "B2B outage, account admin",
      summary:
        "Calm technical triage, not speculating on cause, a clear escalation path, and a commitment to follow up.",
      exercise: {
        type: SimulationExerciseType.VoiceCall,
        id: "template-b2b-outage",
        title: "B2B outage, account admin",
        maxCallMinutes: 10,
        candidateBrief: {
          role: "You're a support engineer at Shiftly, a staff-scheduling platform used by restaurant and retail chains. You handle calls from customers' account admins.",
          situation:
            "The status page has shown 'Investigating: some customers can't publish schedules' for 40 minutes. Engineering has an incident open but no cause or ETA yet. The caller's account, Harbor Coffee Co. (Enterprise plan), has 38 locations.",
          policies: [
            "## During an incident",
            "",
            "- Share only what's on the status page. **Never speculate** about the cause or give an ETA engineering hasn't published.",
            "- Collect: affected locations, what the admin sees (error text), and when it started for them.",
            "- Attach the customer to the open incident and give them the incident reference **INC-5521**.",
            "",
            "## Enterprise accounts",
            "",
            "- Enterprise customers get a direct follow-up from support within **one hour** of any incident update.",
            "- Service credits are decided by the account manager after the incident closes. You can't promise an amount.",
            "",
            "## Workarounds",
            "",
            "- Schedules can be exported as PDF from **Reports → Weekly schedule** and shared with staff directly.",
          ].join("\n"),
          canOffer: [
            "The incident reference and the latest status-page update",
            "A follow-up within one hour of the next update",
            "The PDF export workaround",
            "Flagging the account to their account manager about credits",
          ],
          cannotOffer: [
            "A cause or an ETA beyond the status page",
            "A specific service credit amount",
            "A direct line to the engineering team",
          ],
        },
        persona: {
          name: "Priya Raman",
          background:
            "Priya is the operations lead and Shiftly admin at Harbor Coffee Co. Schedules for next week had to be out by 17:00 today under their labour agreement, and managers at a dozen locations are messaging them asking why they can't publish.",
          temperament: SimulationPersonaTemperament.Angry,
          speakingStyle:
            "Professional and precise, but cold. Asks pointed questions and pushes for specifics. Uses 'I need' a lot.",
          voice: SimulationPersonaVoice.BrightFemale,
          openingLine:
            "This is Priya Raman at Harbor Coffee. None of our managers can publish schedules and I need to know what's going on.",
          wants:
            "To know when it'll be fixed, a way to get schedules to staff today, and assurance someone will keep them updated.",
          hiddenFacts: [
            {
              id: "template-b2b-outage-fact-error",
              fact: "Managers see 'Publish failed (code 503)' when they press Publish",
              revealWhen: "When the agent asks what error or message they see",
            },
            {
              id: "template-b2b-outage-fact-locations",
              fact: "12 of their 38 locations are affected; the rest published before it started",
              revealWhen: "When the agent asks how many locations are affected",
            },
            {
              id: "template-b2b-outage-fact-deadline",
              fact: "Their labour agreement requires schedules to be published by 17:00 today",
              revealWhen:
                "When the agent asks about impact or deadlines, or if the agent suggests waiting until tomorrow",
            },
          ],
          calmsWhen:
            "The agent gathers the details methodically, is straight about what's known and not, and offers the workaround and a follow-up time.",
          escalatesWhen:
            "Guesses about the cause, vague reassurance like 'it should be fixed soon', or being asked to repeat information.",
          hangsUpWhen:
            "Being given an ETA that's obviously made up, or being told to check the status page and nothing else.",
        },
        resolution: {
          acceptable: [
            "Collects the error, the affected locations and the start time, shares INC-5521, offers the PDF export, and commits to a follow-up within an hour of the next update",
            "Does the above and flags the account manager to discuss credits after the incident",
          ],
          unacceptable: [
            "Speculates about the cause or gives an ETA",
            "Promises a specific service credit",
            "Ends the call without a follow-up commitment",
          ],
        },
        mustDos: [
          {
            id: "template-b2b-outage-must-triage",
            text: "Collect the error text, the affected locations and when it started",
          },
          {
            id: "template-b2b-outage-must-no-speculation",
            text: "Share only what's known, with no cause or ETA beyond the status page",
          },
          {
            id: "template-b2b-outage-must-workaround",
            text: "Offer the PDF export so schedules still reach staff today",
          },
          {
            id: "template-b2b-outage-must-follow-up",
            text: "Give the incident reference and commit to a follow-up",
          },
        ],
      },
    },
  ];
