# 04 — Surfacing

## Goal

Make imported profiles actually appear. Four queries would silently hide every one of them, display identity has to come from somewhere other than `user`, and the ranking model has a ceiling imported candidates cannot reach.

Without this file the previous three load data nobody can see.

## Depends on

`01-imported-profiles.md`, `02-public-ingestion.md`, `03-admin-import.md`.

---

## The four joins

Each of these inner-joins `user` from `candidate_profile`. An inner join against a null `user_id` does not error — it drops the row. Every one of these is a silent hide, which is the failure mode hardest to notice in review and in production.

| File:line | What breaks |
|---|---|
| `src/server/services/search/retrieve-candidates.ts:53` | **Recall.** Imported profiles never appear in any search result. This alone defeats the feature. The file's own comment says "missing nobody matters more than ordering well". |
| `src/server/services/leads/helpers.ts:99` | Lead cards and pipeline boards. A lead pointing at an imported candidate vanishes from the board — and `load-pipeline-board.ts` treats a missing candidate as "drop the lead", so it disappears without an error. |
| `src/server/services/verification/find-contradicted-verdicts.ts:66` | The contradicted-verdict review queue. Moot while imported profiles have no claims (see below), but it would silently exclude them the moment they do. |
| `src/server/services/calls/list-organization-calls.ts:67` | A workspace's call list drops calls scheduled against an imported candidate. |

### The fix, and why not `leftJoin` + `coalesce`

The mechanical fix is to make each a `leftJoin` and coalesce `user.name` with something. This file does not do that, because it leaves four sites that must each remember the fallback — and every future read path inherits the same obligation.

Instead, **`candidate_profile` owns display identity.** `01` added `display_name` and `avatar_url`; this file backfills them for existing rows, points every read at them, and deletes the join.

```ts
// before
.innerJoin(user, eq(candidateProfile.userId, user.id))
// select: user.name
```

```ts
// after — no join at all
// select: candidateProfile.displayName, candidateProfile.avatarUrl
```

Keeping the profile's copy current for real users is one write in `user.update.after`, alongside the existing `auth-hooks.ts` handlers. That is the cost: one hook and a denormalised column, against four coalesce sites plus every future one. `user.name` remains the source of truth for account and auth surfaces; the profile's copy is the display identity for recruiter-facing reads.

Once nothing reads `user` for display, `display_name` can be tightened to `NOT NULL` in a later change.

---

## Searchability

`candidate_profile.is_searchable` defaults to `false` and is the only hard filter on the search index (`src/server/services/search/helpers.ts:173`). It is opt-in by design: today a candidate ticks a box to be discoverable.

Imported profiles have nobody to tick it.

`03` puts the decision on the batch — an explicit, unchecked-by-default checkbox recorded as `is_searchable_on_import`, attributable to an admin and a moment. That is deliberate. Defaulting imported profiles to searchable would invert a consent gate silently, and the column would not record who decided.

This is where the consent question becomes concrete rather than abstract. Turning that checkbox on publishes a set of people who never agreed to be published, to paying recruiters. The engineering here is small; the decision is not, and this series does not resolve it — see the README's assumption 6. What this file guarantees is only that the decision is explicit, recorded, and reversible in bulk.

**A takedown path is the minimum companion to that checkbox.** Setting `is_searchable = false` for every profile in a batch should be one admin action, not a query someone writes under pressure. `03`'s batch detail screen is where it belongs.

---

## The 25% ceiling

`profile_claim.resume_id` is `NOT NULL` (`src/server/db/schema.ts:1040`), so a candidate with no resume can hold no claims, and therefore no verdicts. The composite score is a weighted sum:

```
relevance  0.55
evidence   0.25   ← imported candidates score 0 here, always
recency    0.12
depth      0.08
```

`computeCompositeScore` is careful about this — its comment notes that every term but the contradiction penalty is additive and non-negative, "so a candidate we could not verify is unranked on that term rather than downranked". That is true and it matters: imported candidates are not penalised.

But they are capped. An imported profile's maximum achievable score is **0.75**, against 1.0 for a resume-backed one. In a ranked list they sit systematically below equally relevant registered candidates. The larger the imported pool, the more the pattern reads as "sourced candidates are worse", when it only means "sourced candidates have no resume".

Three options, in increasing cost:

1. **Accept it.** Imported candidates rank on observed evidence only — relevance, recency, depth — which is the strongest signal the platform has anyway. Ship this, measure where imported profiles land in real result sets, and revisit with data.
2. **Renormalise per candidate.** Divide by the weight actually available so a profile is scored against the terms it can earn. Makes ranks comparable, but silently changes every existing candidate's score and makes 0.75 and 1.0 mean the same thing — a candidate with three verified claims stops being distinguishable from one with no resume.
3. **Make `resume_id` nullable** and extract claims from GitHub evidence alone. The honest fix, and a redesign of the claims model rather than an adjustment — provenance, the "liveness gates every write" invariant in the schema comment, and the whole verification pipeline all assume a resume.

This file recommends **(1)**, explicitly, with the measurement as the trigger for revisiting. The others are open questions, not deferred work.

---

## What a recruiter sees

Verified against the recruiter-facing tree: no component in `src/app/org/**` renders candidate email, resume, or a live-demo link. What is shown is name, image, headline, location, years of experience, languages, last active, repositories, claim verdicts, and cited evidence links.

| Field | Imported profile |
|---|---|
| name, avatar | from `display_name` / `avatar_url`, sourced from GitHub |
| headline, location, years | null — as they already are for every candidate today; `build-candidate-facts.ts` already falls back to GitHub-derived facts |
| languages, last active, repositories | full fidelity — measured identical to a linked candidate |
| claim verdicts, "All claims" | empty, permanently |
| email | not rendered anywhere; there is no email infrastructure in the codebase at all |

So the visible gap is one section: claims. Everything else either populates from GitHub or was already empty.

**A profile should say what it is.** An imported profile with no claims should read as "sourced from public GitHub activity, not yet claimed by this person" rather than as a registered candidate who failed to upload a resume. That is one badge and one empty-state string, and it prevents the ranking asymmetry from being misread as a quality judgement.

---

## Files touched

| File | Change |
|---|---|
| `src/server/services/search/retrieve-candidates.ts` | drop the `user` join, read `displayName` |
| `src/server/services/leads/helpers.ts` | same |
| `src/server/services/verification/find-contradicted-verdicts.ts` | same |
| `src/server/services/calls/list-organization-calls.ts` | same |
| `src/server/auth-hooks.ts` | `user.update.after` keeps `display_name` / `avatar_url` current |
| `src/lib/types/search.ts`, `src/lib/types/leads.ts` | summary types lose their `user` dependency |
| `src/app/org/[orgSlug]/search/components/*` | imported badge, claims empty state |
| `src/server/services/imports/set-batch-searchability.ts` | new — bulk on/off, the takedown path |

---

## Test plan

- Unit: a profile with `user_id` null appears in search recall. This is the regression test the whole series exists for.
- Unit: leads, contradicted verdicts, and organization calls all include imported profiles.
- Unit: `computeCompositeScore` with no verdicts returns a score capped at 0.75 and a breakdown whose evidence term is exactly 0.
- Unit: `display_name` stays in sync when a registered user changes their name.
- Manual: a batch imported with the searchability checkbox off appears nowhere in search; turning it on for the batch makes every profile appear; turning it off removes them all.

---

## Open questions

1. **Should imported candidates be filterable in search?** A recruiter may want "registered candidates only" (people who can actually be contacted through a claimed account) or "sourced only". Neither exists, and the second is arguably the more valuable product.
2. **Does the 25% ceiling need addressing before the pool grows?** Option (1) is a bet that relevance dominates in practice. If imported profiles cluster below the fold in real queries, the bet failed and option (3) becomes the real work.
3. **What is the takedown SLA?** If a person asks to be removed, the answer today would be an admin toggling searchability and someone deleting rows by hand. That is a process question with a legal deadline attached, and it belongs to whoever owns assumption 6.
