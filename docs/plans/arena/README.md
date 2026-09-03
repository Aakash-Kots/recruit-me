# Arena

Design docs for the candidate-growth side of `recruit-me`: per-university arenas where school-verified students vote on pairs of classmates' evidence cards — real GitHub work plus resume claims verified against it — and an Elo rating per school emerges from the votes.

This series graduates [`docs/ideas/04-campus-arena.md`](../../ideas/04-campus-arena.md). The *why* lives there; the *how* lives here.

These are design documents. No application code ships with them. Each numbered file describes one future PR, follows the shape of `docs/plans/business-platform/`, and ends with the questions still open.

---

## The core idea

> **Playing the game costs exactly what the platform needs: a signup, a verified school email, and a linked GitHub account. The leaderboard is the marketing; the verification pipeline already built for recruiters is the anti-gaming layer.**

Four surfaces, in the order they ship:

1. **School identity.** Microsoft (Entra ID) sign-in and account linking, so a student can prove an `@illinois.edu` address. A `school` table seeded with UIUC, a verified-school stamp on the candidate profile, and an `isArenaVisible` opt-in boolean.
2. **The arena card.** A profile card assembled from data the platform already ingests and verifies: top repositories, language depth, authored-commit activity, and resume claims that survived adjudication against GitHub evidence. This is what voters judge.
3. **Matchups and voting.** A page that serves a voter two random arena-visible classmates as anonymized cards; the voter picks who's more cracked; both Elo ratings move; identities are revealed with the result.
4. **The leaderboard.** The per-school ranking at a shareable URL — the artifact that gets posted in the class group chat and pulls the next signup in.

---

## Data flow

```text
IDENTITY (per user, once)

  sign up / link Microsoft ──► account row (providerId "microsoft")
        │                              │
        ▼                              ▼
  candidate_profile            account.create hook ──► verify email domain
  (existing signup hook)              against school table ──► schoolId +
                                      schoolEmail + schoolVerifiedAt stamped
        │
        ▼
  link GitHub ──► existing ingestion pipeline (untouched)
        │
        ▼
  opt in: isArenaVisible = true ──► eligible for matchups + leaderboard

MATCHUP (per vote)

  /arena/vote ──► pairing service draws 2 eligible classmates ──► arena_matchup (pending)
        │
        ▼
  voter sees two BLIND arena cards (repos, languages, commits, verified claims)
        │
        ▼
  vote ──► one transaction: matchup decided + both arena_rating rows moved (Elo)
        │
        ▼
  reveal: names, avatars, rating deltas ──► next matchup

LEADERBOARD

  /arena/[schoolSlug] ──► arena_rating ranked desc, min matchup count to appear
  (public URL; signed-out visitors see the top of the table and a signup gate)
```

---

## Product-defining constraints

### 1. Arena ratings never feed the recruiter product

> **No search query, claim verdict, composite score, or recruiter-facing surface ever reads an `arena_*` table.**

`docs/plans/evidence-signals/` rules that stated evidence can never move a verdict, and a crowd vote is the most stated signal there is. The arena reads the evidence tables; nothing reads the arena back. This is also what lets the arena be loud and meme-adjacent without spending the recruiter product's credibility.

### 2. Visibility is a second, independent opt-in

`isArenaVisible` sits beside `isSearchable` and neither implies the other. A student can compete without being recruitable, be recruitable without competing, or both. Both default off; the arena onboarding screen asks once, in plain words, what appearing means: your card and rating are visible to signed-in students at your school, and your rank (name and rating) appears on a public leaderboard page.

### 3. Votes are cast on evidence, identity is revealed after

The matchup shows two cards with names, avatars, and GitHub logins withheld until the vote lands. Repository names can still deanonymize a well-known classmate — full anonymity is not the goal; biasing the median vote toward the work is.

### 4. Only corroborated material appears on a card

The card shows what the pipeline positively verified. `unsupported` and `contradicted` claims are simply absent — the same "absence is neutral" asymmetry the search pipeline holds. The arena ranks people socially; it must not shame them evidentially.

### 5. Eligibility is a three-part invariant

A profile is served in matchups and listed on the leaderboard only when **all** hold: school-verified (`schoolVerifiedAt` set), GitHub linked and synced, and `isArenaVisible` true. Voting requires the first two (a voter need not be visible themselves).

---

## Decision log

| Decision | Chosen | Rejected | Why |
|---|---|---|---|
| School proof | Microsoft (Entra ID) OAuth, email domain matched against the `school` table | .edu magic-link email verification as the *only* path | No email provider exists in the stack (see `business-platform/README.md`), and UIUC runs on Microsoft 365, so the OAuth round trip proves mailbox control without sending anything. Tenant is `common`; the domain check is ours. An emailed-code path for personal-account users is designed as follow-on `05`, gated on an email provider. |
| Where verification lives | Columns on `candidate_profile` (`schoolId`, `schoolEmail`, `schoolVerifiedAt`) | A `school_membership` join table | One school per candidate is the product (your current campus), and the profile row is already the per-user anchor. Reversal to multi-school is a join table extraction, not a redesign. |
| Visibility default | `isArenaVisible` defaults `false`; arena onboarding asks once | Default `true` for school-verified users | Consistency with `isSearchable`'s opt-in posture, and consent for a public leaderboard should be explicit. The growth cost is real and flagged as the assumption most likely to be revised. |
| Rating model | Elo, K = 32, floor 100, both sides moved in the vote transaction | Bradley–Terry batch fitting; upvote counts | Elo is incremental, explainable in one sentence to its subjects, and battle-tested for exactly this (pairwise, sparse, ongoing). Vote rows are kept forever, so refitting under a better model later is a batch job, not a data problem. |
| Matchup authorship | The server draws the pair; one pending matchup per voter | Voter browses and challenges | Self-selected pairs are how a friend group farms ratings. A served pair plus a pair-repeat cooldown makes collusion expensive. |
| Vote weighting | Unweighted in v1; every vote logged with voter id | Weight by voter's own rating | Weighting is the right long-term dampener but needs rating mass to exist first. The log makes it a later batch recompute. |
| Card assembly | Computed on read from existing tables, Redis-cached | A persisted `arena_card` snapshot table | The sources (GitHub summary, claim verdicts) already have owners and update via ingestion; a snapshot is a second copy that drifts. |
| Launch scope | One school (UIUC, `illinois.edu`), seeded by script | Self-serve school creation | A campus needs density to be a scene, and moderating arbitrary school rows is a job. Adding a school is one seed row. |

---

## Schema overview

New tables and columns, by PR. Ids follow the `candidate_profile` precedent (`text` + `$defaultFn(crypto.randomUUID)`), `updatedAt` gets `$onUpdate`, and every DB enum is declared twice (`pgEnum` in `schema.ts`, TS enum in `src/lib/enums/arena.ts`).

| PR | Schema | Enums |
|---|---|---|
| 01 | `school`; `candidate_profile` gains `schoolId`, `schoolEmail`, `schoolVerifiedAt`, `isArenaVisible` | `AuthProviderId` gains `Microsoft` (TS only — Better Auth writes the column) |
| 02 | — (reads existing tables) | — |
| 03 | `arena_rating`, `arena_matchup` | `arena_matchup_status` |
| 04 | — (reads `arena_rating`) | — |
| 05 | `school_email_verification` | — |

Cascade rules: `arena_rating` and `arena_matchup` cascade from `candidate_profile` — a deleted account takes its rating and its matchup history with it, which also removes it from every leaderboard. `school` rows are never deleted.

---

## PR index

| # | Doc | Goal | Depends on |
|---|---|---|---|
| 01 | [`01-school-identity.md`](./01-school-identity.md) | Microsoft sign-in and linking, the `school` table, domain verification, the visibility opt-in | — |
| 02 | [`02-arena-card.md`](./02-arena-card.md) | The evidence card: assembly service, blind and revealed variants, Redis cache | 01 |
| 03 | [`03-matchups-and-voting.md`](./03-matchups-and-voting.md) | Pairing, the vote page, Elo updates, abuse limits | 02 |
| 04 | [`04-leaderboard.md`](./04-leaderboard.md) | The public per-school ranking page and its signup gate | 03 |
| 05 | [`05-email-code-verification.md`](./05-email-code-verification.md) | Follow-on: verify a school from a personal account via an emailed code | 01, an email provider |

01 → 02 → 03 → 04 is strictly sequential: each PR is the substrate of the next. 05 is a follow-on off 01, independent of 02–04, and gated on the stack gaining an email provider.

---

## Glossary

| Term | Meaning |
|---|---|
| **School** | A university the arena supports, identified by its email domain. UIUC at launch. |
| **School-verified** | The candidate proved a school-domain mailbox via Microsoft sign-in or linking. |
| **Arena-visible** | The candidate opted in to appearing in matchups and on the leaderboard. |
| **Card** | The evidence summary voters judge: repos, languages, commit depth, corroborated claims. |
| **Matchup** | One pair of arena-visible classmates served to one voter. At most one pending per voter. |
| **Rating** | A per-candidate, per-school Elo number. Starts at 1000, floors at 100. |
| **Ranked** | Appearing on the leaderboard proper: at least `ARENA_RANKED_MIN_MATCHUPS` decided matchups. |

---

## Assumptions this series was written under

- **Microsoft proves the mailbox** (`01`): the ID token's email claim for an `@illinois.edu` account is trusted as domain proof. Reversal (a school whose tenant emits UPNs that are not mailboxes) means a Graph API call or per-school domain aliases — a service change, not a schema change.
- **Visibility defaults off** (`01`): the assumption most likely to be revised once real signup data exists. Reversal is a default flip plus a migration backfill decision, and the consent copy must change with it.
- **One school per candidate** (`01`): current campus only. Reversal extracts a join table.
- **Votes are unweighted** (`03`): reversal is a batch recompute over the kept vote log.
- **Cards have no public URL** (`02`): cards render only inside the arena for signed-in users; the public surface is the leaderboard row (name, rating, rank). Reversal is a new route and an explicit consent question, deliberately deferred.
- **No notifications** (`03`, `04`): rating changes are discovered by visiting. Consistent with the no-email-provider posture everywhere else — a posture `05` is the first PR to break, deliberately and only for verification codes.

---

## Open questions

Questions that reach across the series. Per-PR questions live in each doc.

- **Does the arena live on when a campus goes quiet?** Ratings decay nowhere in this series; a student who stops being voted on keeps their number. Seasonal resets (a "Fall 2026" board) are the obvious retention lever and the obvious follow-up series.

- **What does a business see?** Nothing, per constraint 1. But a recruiter who is *also* a student at the school can see the leaderboard like anyone else. The series accepts this: the leaderboard is public by design, and constraint 1 is about data flow into the product, not about who has eyes.

- **When does school two launch?** The mechanics are school-agnostic after PR 01 (one seed row). The real question is operational — does UIUC need to feel finished first — and it is a launch decision, not a design one.
