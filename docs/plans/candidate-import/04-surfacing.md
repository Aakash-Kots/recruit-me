# 04 — Surfacing

## Goal

Decide what it means to publish an imported profile: who turns searchability on and how it is turned off again, what a recruiter sees when a candidate has no resume, and what to do about the ranking ceiling that follows.

`01` already made imported profiles *visible*. This file is about whether and how they are *published*.

## Depends on

`01-imported-profiles.md`, `02-public-ingestion.md`, `03-admin-import.md`. Ships in PR 2, conditional on the gate in the README.

---

## Searchability

`candidate_profile.is_searchable` defaults to `false` and is the only hard filter on the search index (`src/server/services/search/helpers.ts:173`). It is opt-in by design: today a candidate ticks a box to be discoverable.

Imported profiles have nobody to tick it.

`03` puts the decision on the batch — an explicit, unchecked-by-default checkbox recorded as `is_searchable_on_import`, attributable to an admin and a moment. That is deliberate. Defaulting imported profiles to searchable would invert a consent gate silently, and the column would not record who decided.

This is where the consent question becomes concrete rather than abstract. Turning that checkbox on publishes a set of people who never agreed to be published, to paying recruiters. The engineering here is small; the decision is not, and this series does not resolve it — see the README's assumption 6. What this file guarantees is only that the decision is explicit, recorded, and reversible in bulk.

**A takedown path is the minimum companion to that checkbox.** Setting `is_searchable = false` for every profile in a batch should be one admin action, not a query someone writes under pressure. `03`'s batch detail screen is where it belongs.

---

## The 25% ceiling

`profile_claim.resume_id` is `NOT NULL` (`src/server/db/schema.ts:1123`), so a candidate with no resume can hold no claims, and therefore no verdicts. The composite score is a weighted sum:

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
| `src/app/org/[orgSlug]/search/components/*` | imported badge, claims empty state |
| `src/app/admin/imports/*` | the bulk searchability control on batch detail |
| `src/server/services/imports/set-batch-searchability.ts` | new — bulk on/off, the takedown path |

The four join rewrites and the display-identity columns that used to live here moved to `01`, because a profile that cannot be seen cannot be measured, and the measurement gates this file.

---

## Test plan

- Unit: `computeCompositeScore` with no verdicts returns a score capped at 0.75 and a breakdown whose evidence term is exactly 0.
- Unit: `setBatchSearchability` flips every profile in a batch and nothing outside it.
- Manual: a batch imported with the searchability checkbox off appears nowhere in search; turning it on for the batch makes every profile appear; turning it off removes them all.

Recall and join coverage are tested in `01`, where those changes now live.

---

## Open questions

1. **Should imported candidates be filterable in search?** A recruiter may want "registered candidates only" (people who can actually be contacted through a claimed account) or "sourced only". Neither exists, and the second is arguably the more valuable product.
2. **Does the 25% ceiling need addressing before the pool grows?** Option (1) is a bet that relevance dominates in practice. If imported profiles cluster below the fold in real queries, the bet failed and option (3) becomes the real work.
3. **What is the takedown SLA?** If a person asks to be removed, the answer today would be an admin toggling searchability and someone deleting rows by hand. That is a process question with a legal deadline attached, and it belongs to whoever owns assumption 6.
