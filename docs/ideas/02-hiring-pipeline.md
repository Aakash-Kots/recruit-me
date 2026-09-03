# 02 — Hiring Pipeline

One place for a startup's candidate leads, which today arrive through five channels and are reconciled in a spreadsheet, badly.

> **Graduated.** This entry is the origin record. The design lives in [`../plans/business-platform/`](../plans/business-platform/README.md); the business entity is `01-organizations.md` and the pipeline is `02-pipelines-and-leads.md` there.

---

## The thesis

> **Startups do not lose candidates because they cannot evaluate them. They lose candidates because nobody remembered to reply.**

A small company's inbound arrives through job-board applications, LinkedIn messages, referrals in Slack, cold emails, and whoever a founder met at an event. Nothing joins them up. Candidates go cold in the gap between channels, and the failure is administrative rather than judgemental.

This is a smaller problem than [`01-platform-assessments.md`](./01-platform-assessments.md) and a much cheaper one, and it is the wedge. Assessments are the reason a company stays; a pipeline is the reason one shows up.

---

## Why it is separable, and why it should ship first

It needs the business entity and a company-to-candidate reference table. That is close to all of it — no GitHub App, no rubric, no scoring model, no webhooks, no new evidence source, and nothing that touches either seam of the search pipeline.

More importantly, it is the container the other idea slots into. An assessment is a *stage* in a pipeline. Building the pipeline first means assessments arrive as a new stage type in a structure that already exists; building assessments first means retrofitting a pipeline around a feature that assumed it was standalone, which is the more expensive order.

It is also the first thing that makes the business side of the product real. `01-foundations.md` deferred roles on the grounds that specifying them now would mean designing a product surface that does not exist. This is that surface, and it is a smaller one than a full assessment system.

---

## The thinnest useful version

1. A company account, and the role distinction that finally requires.
2. Shortlist candidates from search into a named pipeline.
3. Move them through stages the company defines.
4. Notes and status against each candidate.

Adding candidates who are not on the platform — the referral in Slack, the cold email — is the obvious next step and the one that makes it a real system of record rather than a filter over search results. It is deliberately not in the first version, because it turns a feature over existing data into an ingestion problem.

---

## What it depends on

The business entity, and therefore the roles decision in `01-foundations.md`. Its stated reversal cost is low — a nullable column with `default 'candidate'` and no backfill, with nothing downstream affected because every table in the search pipeline keys off `candidateProfile.id` and none of them reference a role. That assessment should be re-verified rather than assumed at the point this is built, but if it holds, this is a genuinely cheap unlock.

---

## Open questions

- **Is this an ATS, or explicitly not one?** Replacing Ashby or Greenhouse is a different and much larger company than integrating with them. The honest version of this idea is probably *not* an ATS — it is the pre-ATS layer where leads accumulate before a company has a process at all, which is exactly the stage the target customer is at. Deciding this late means building the wrong half of a product twice.

- **Does a candidate know they have been shortlisted, or that a company is tracking them?** `09-search-ui.md` already has the mirror of this open — *"Are recruiters told which candidates they have already viewed?"* — and notes it is useful for recruiters and a surveillance signal for candidates. Storing a company's private notes about an identifiable person sharpens the same tension considerably.

- **Who is liable for the notes a company stores about a person, and for how long?** `03-resume-ingestion.md` already flags PII and retention as needing an answer *before* launch, asking what deletion actually deletes. Company-authored notes about a named candidate are a harder version: the company considers them their own data, the candidate has a claim to them under most data protection regimes, and the platform holds them. Deletion semantics need to be decided at the same time as the schema, not after.

- **Does this need to be free?** It is the cheap wedge, which is an argument for free. It is also the surface with recurring value, which is the usual thing to charge for. Interacts with whether assessments are the paid tier.
