# 05 — Consent and Candidate Transparency

## Goal

Answer the question that gates `02-read-api.md` — does agent access need its own candidate opt-in — and build the candidate's side of the surface: a view of which workspaces have read them, a retention policy for that record, and a defensible answer to what deletion means.

## Depends on

`02-read-api.md` for `api_access_log`. The **consent decision below has to be made before `02` starts**, because it is a `where` clause and possibly a migration; the UI in this doc can follow.

---

## The question

`candidate_profile.isSearchable` defaults to `false`. A candidate turns it on to be found by recruiters inside the product. Does an agent reading that same profile through `/api/v1` need a second, independent opt-in?

The `arena` series is the precedent pulling toward yes. It introduced `isArenaVisible`, default false, rather than widening `isSearchable`, on the principle that a genuinely different kind of exposure earns its own decision.

And constraint 4 in [`README.md`](./README.md) says the exposure *is* different: a result rendered in a browser is seen by one person and forgotten; the same result handed to an agent is copied into a model provider's request logs and whatever the recruiter's tooling persists.

## The answer, and why

**No second flag. One flag, honest copy at the point of consent, and transparency shipped in the same release as the API.**

Three arguments, in order of how much they should count.

**The arena precedent points the other way once you look at what it actually distinguishes.** Arena is *public display* — a different audience, anyone with the URL. Agent access is the *same audience* — recruiters in workspaces, already authenticated, already scoped — reaching the same data through a different client. `isArenaVisible` exists because "recruiters can find me" and "strangers can see me ranked on a public page" are different sentences. "A recruiter searched for me" and "a recruiter's assistant searched for me" is one sentence about one relationship. A flag should track who can see you, not what software they used.

**A second flag defaults false, and a corpus nobody opted into is worse than no feature.** Not just commercially. The candidates who would find and enable an obscure second toggle are the engaged, technically fluent, publicly-visible ones — the same population the fairness constraint in the search series exists to stop over-rewarding. An opt-in agent corpus would be systematically biased toward people with busy public GitHubs, and every downstream ranking would inherit it. The privacy control would produce a fairness problem.

**Transparency is the stronger protection anyway.** A checkbox at signup is a decision made once with no information. "These three workspaces read your profile this month" is a decision a candidate can make repeatedly with real information, and it is the thing that makes withdrawing consent an informed act rather than a guess.

**This is a judgement call and it deserves to be re-examined**, particularly if agent traffic ever comes to dominate reads or if a workspace's agent behaves in a way a human recruiter would not. The counter-argument — that logs at a model provider are a materially different retention story than a browser session, and a candidate has no visibility into that — is real and is not fully answered by anything here.

### What follows from it

**The consent copy changes.** Wherever a candidate turns `isSearchable` on, the copy says that businesses may search through the product or through connected tools their team uses. One sentence, and it is the difference between a decision and a technicality. This is the same discipline `06-assessment-lifecycle.md` applies with `ASSESSMENT_VISIBILITY_DISCLOSURE`.

**The activity view ships with the API, not after it.** The trade being made is "no second gate, but you can see everything" — and half of that trade arriving two quarters later is not the trade. This is the single most important sequencing constraint in the series.

**Blocking a specific workspace is the escalation, and it is deferred.** Once a candidate can see who read them, the next question is whether they can say no to one of them. Deferred, not rejected — see the open questions.

---

## The activity view

A new candidate dashboard tab, `/dashboard/activity`, reading `api_access_log` joined to `organization`.

Two facts, kept apart, because `02` writes a row per candidate per endpoint precisely so they can be:

- **"You appeared in 14 searches from 5 workspaces."** Aggregate, unnamed, low-signal. Appearing in a search result is not an act of interest — it is a query matching, and a candidate who sees five named companies for what was a keyword hit will read intent that was not there.
- **"Acme opened your profile — 3 times, most recently Tuesday."** Named, because someone deliberately expanded a specific person. That is a real signal and it is the one a candidate wants.

The split is the whole design of the view, and it is why the `endpoint` enum exists.

### What is deliberately not shown

**Not the query.** A recruiter's search string is their hiring strategy and often describes a role that is not public. It is also, read by the candidate it matched, an invitation to a wrong conclusion in both directions.

**Not which claims were read.** True, and it turns a transparency feature into an anxiety generator about which parts of a resume drew attention.

**Not whether the reader was an agent or a human.** Tempting, and it undercuts the argument above: if the two are the same relationship, the view should not treat them as different. It also invites a distinction nobody can act on.

**Not the score.** It is a per-query ranking signal, it is not a rating of a person, and it is the field most certain to be misread as one — which is the same reason `02` and `03` wrap it in framing for the recruiter's model.

### The tension this widens

`business-platform/README.md` already flags silent shortlisting as an open surveillance question: a workspace can add someone to a pipeline, move them through stages and write notes about them without the candidate knowing, and the first candidate-visible artefact is a call or an assessment.

The agent surface widens that — the same invisible activity, at higher volume, initiated by software. **This series should not quietly inherit an unanswered question and treat it as settled by inheritance.** The activity view is a partial answer for reads and does nothing for writes: `04-write-verbs.md` shortlists remain invisible, deliberately, because that is `business-platform`'s decision to revisit and not this series'. Naming it here so the omission is a choice rather than an oversight.

---

## Retention and deletion

**Ninety days, then aggregate.** The detail is what makes the view useful and it is also a per-person record of commercial interest that grows forever. After ninety days a nightly Inngest job collapses rows into monthly per-workspace counts and drops the originals, so "Acme opened your profile 3 times in March" survives and the timestamps do not.

Ninety days is a guess with a rationale: it covers a hiring cycle, which is the window in which the detail is actionable to a candidate. It is worth revisiting with real data rather than defending.

**Deletion is already correct by construction.** `api_access_log.candidateProfileId` cascades from `candidate_profile`, so a candidate deleting their account takes the record of who read them with it. The same answer `business-platform/README.md` gives for leads and calls, and it needs no code here.

**Turning `isSearchable` off does not delete history.** The record of a past read is a fact about something that happened, and erasing it would make the transparency view lie in the exact moment a candidate is most likely to be looking at it. The flag governs future reads.

Note the asymmetry `02` sets up deliberately: `api_access_log` cascades away on deletion, `llm_usage` does not. A record about a person follows the person; a financial ledger survives.

## Files added / changed

| File | Change |
|---|---|
| `src/lib/enums/routes.ts` | `AppRoute.Activity = "/dashboard/activity"` |
| `src/app/dashboard/activity/page.tsx` | **new** — thin routing shell |
| `src/app/dashboard/activity/components/profile-activity-panel.tsx` | **new** — the two-fact split |
| `src/app/dashboard/activity/components/workspace-read-list.tsx` | **new** |
| `src/server/services/agent-access/list-candidate-activity.ts` | **new** — aggregate searches, name profile reads, never the query |
| `src/server/db/schema.ts` | `api_access_log_monthly` (aggregate rollup) |
| `workers/workflows/compact-access-log.ts` | **new** — nightly rollup past the retention window |
| `src/lib/constants/inngest-events.ts` | the rollup event |
| `src/lib/constants/agent-access.ts` | `ACCESS_LOG_RETENTION_DAYS` |
| `src/app/dashboard/components/*` | consent copy where `isSearchable` is set |
| `tests/unit/agent-access/list-candidate-activity.test.ts` | **new** — asserts no query text and no score in the payload |

## Key decisions

**One flag, not two.** Same audience, different client. A second flag would default false, bias the corpus toward publicly-visible candidates, and trade a real fairness problem for a notional privacy gain.

**Transparency ships with the API.** It is the other half of the trade; delivered late it is not the trade that was made.

**Searches are aggregated, profile reads are named.** Matching a query is not interest. Opening a profile is.

**The query is never shown.** Recruiter strategy, and an invitation to misread in both directions.

**Agent and human reads are not distinguished in the view.** Consistent with the argument for one flag; distinguishing them would concede the point while offering no action.

**Ninety days of detail, then monthly counts forever.** The useful window is a hiring cycle; the record should not be.

## Rejected alternatives

- **A second `isAgentAccessible` flag.** The main argument of this doc.
- **Showing the search query.** Exposes a workspace's hiring plans and produces confident wrong readings.
- **Per-workspace blocking in this PR.** A real feature with a real failure mode — a candidate blocking a company they later want to work for, with no path back — and it needs the activity view to exist first so blocking is an informed act.
- **Real-time notification on every read.** Alarming at agent volumes, and it converts a transparency feature into a stress feature. A pull view is the right register.
- **Retaining detail indefinitely.** A per-person record of commercial interest with no expiry, kept because deleting it was never scheduled.
- **Deleting history when `isSearchable` goes off.** Makes the view lie at the exact moment it matters most.

## Verification

1. `bun run check` passes.
2. The activity payload contains no query text, no score, no claim ids and no agent/human distinction — asserted on the payload in a test, not on the render.
3. Appearing in ten searches from one workspace shows as an aggregate; one profile read shows the workspace by name.
4. Deleting a candidate profile removes every `api_access_log` row referring to it.
5. Turning `isSearchable` off leaves history intact and stops new rows appearing.
6. The rollup job collapses rows past `ACCESS_LOG_RETENTION_DAYS` and leaves monthly counts that still name the workspace.
7. The consent copy mentions connected tools, and a reviewer who has not read this doc can find it.

## Open questions

- **Can a candidate block a specific workspace?** Deferred here. It is the natural next question once the view exists, and its hard part is not the schema — it is that blocking is invisible to the blocked workspace (which feels dishonest) or visible to it (which is worse for the candidate).
- **Is ninety days right?** Chosen as a hiring cycle. Worth revisiting once there is data on whether anyone looks at month-old entries.
- **Should the workspace see its own agent's read volume?** `06-operations-and-packaging.md` builds a usage view for quota reasons. Whether "your agent read 400 profiles this week" should sit in front of an admin as a *judgement* rather than a *meter* is a different question, and probably yes.
- **Does `04-write-verbs.md` become candidate-visible?** Not in this series. `business-platform` owns the silent-shortlisting question and should answer it knowing that agents now make the silence cheaper to produce at volume.
- **What is shown for a read that happened before this view shipped?** Rows only exist from `02` onward, so the first candidates to open the tab see an empty history that is not the same as no reads. Either say so in the empty state or accept a misleading blank — the empty state is nearly free.
