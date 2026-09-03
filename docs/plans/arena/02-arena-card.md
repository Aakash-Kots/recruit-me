# 02 — The arena card

## Goal

Build the thing voters judge: a card assembled from data the platform already ingests and verifies — GitHub repositories, language depth, authored-commit activity, and resume claims that survived adjudication. One service produces it, one shared component renders it in two modes (blind for voting, revealed for results and the leaderboard), and Redis keeps it cheap.

No new tables. This PR is composition over the existing pipeline.

## Depends on

`01-school-identity.md` — the card shows the school badge, and only school-verified profiles will ever be asked for one.

---

## What the card shows, and what it deliberately omits

> **Everything on the card is either witnessed by the platform (GitHub ingestion) or checked by it (claim adjudication). Nothing is self-reported prose.**

| Section | Source | Notes |
|---|---|---|
| Headline, years of experience | `candidate_profile` | The two self-authored fields allowed on — short, non-verifiable puffery is survivable; free prose is not. |
| School badge | `school` via `candidate_profile.schoolId` | Same for both cards in a matchup, by construction. |
| Repository highlights | `find-github-summary.ts` (top public non-fork repos: name, description, stars, topics, primary language) | Reused as-is. |
| Language depth | `github_repository_language` byte counts | Top languages, proportional. |
| Commit activity | `github_commit` (exclusions already applied) | Distinct active quarters and recent-quarter volume — the same depth notion `compute-composite-score.ts` uses, extracted into a shared helper so the two never drift. |
| Verified claims | `profile_claim` + `claim_evidence` | Only `corroborated` and `partially_corroborated` verdicts, each with its citation count ("backed by 14 commits across 2 repos"). |

Omitted on principle: `unsupported` and `contradicted` claims (absence is neutral — the card verifies, it does not indict), resume text, employer names from experience rows (an employer is a stated fact; this card is the witnessed-and-checked subset), and anything from `arena_*` tables (the card feeds ratings; ratings never feed the card).

### The blind variant

The same card minus name, avatar, GitHub login, and repo URLs (repo *names* stay — descriptions without names read as nonsense, and the README records that full anonymity is a non-goal). The component takes discriminated-union props on the mode field, per the components rule:

```ts
type ArenaCardProps =
  | { mode: ArenaCardMode.Blind; card: ArenaCard }
  | { mode: ArenaCardMode.Revealed; card: ArenaCard; identity: ArenaCardIdentity };
```

`ArenaCardMode` lives in `src/lib/enums/arena.ts`; `ArenaCard` and `ArenaCardIdentity` in `src/lib/types/arena.ts`. The service always returns both halves; the *page* decides what to pass down, so a blind card is blind because the identity never reached the client, not because CSS hid it.

---

## Assembly service

```ts
// src/server/services/arena/find-arena-card.ts
export async function findArenaCard(
  input: FindArenaCardInput, // { candidateProfileId }
): Promise<ArenaCardBundle>  // { card, identity }
```

Composes reads it does not own: the GitHub summary, the language rows, the commit-depth helper, the corroborated-claim query. Framework-agnostic like every service; throws `ArenaCardUnavailableError` (in `src/lib/errors/arena.ts`) when the profile fails the eligibility invariant, so callers never render a half-empty card.

The commit-depth extraction is the one refactor this PR makes outside `src/server/services/arena/`: the active-quarters calculation moves from the search scorer's file into `src/lib/helpers/candidate-profile/compute-commit-depth.ts`, and `compute-composite-score.ts` imports it. Same numbers, one owner.

### Caching

A card is deterministic over slow-moving tables, and one matchup renders two of them while a leaderboard page may render dozens. Redis-cache the `ArenaCardBundle` per profile with a 1-hour TTL, invalidated eagerly when GitHub ingestion or claim verification completes for that profile (both workflows already know the profile id; each gains one cache-delete call). Cache access lives with the other Redis code in `src/server/`, never in `src/lib/`.

---

## Files added

```text
src/server/services/arena/find-arena-card.ts
src/server/services/arena/helpers.ts              corroborated-claim query, cache keys
src/lib/helpers/candidate-profile/compute-commit-depth.ts
src/lib/types/arena.ts
src/lib/enums/arena.ts                            ArenaCardMode (grows in 03)
src/lib/errors/arena.ts
src/shared-components/arena/arena-card.tsx
```

`arena-card.tsx` decomposes into named sub-components (repo highlight row, language bar, claim line) in its Sub-components section, Phosphor icons, semantic tokens only.

---

## Open questions

- **How many repos and claims fit before the card stops being judgeable?** A vote should take seconds, not a scroll. Starting point: 3 repos, 5 languages, 4 claims — but the right numbers come from watching people vote, and they are constants in one place (`src/lib/constants/arena.ts`).
- **Does the blind card show the headline?** "CS + Math @ UIUC, ex-Stripe intern" is self-written and can deanonymize or halo. Leaning omit-when-blind; costs one line in the page's prop mapping either way.
- **Should a candidate preview their own card?** Almost certainly yes ("this is what voters see" is the best argument for finishing your profile), probably as a dashboard section. Cheap: the service already exists. Deferred to whichever later PR touches the dashboard next.
