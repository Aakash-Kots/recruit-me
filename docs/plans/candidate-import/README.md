# Candidate Import

Design docs for loading public GitHub profiles onto `recruit-me` as candidates who have never signed up, so the pool a recruiter searches is larger than the pool that happened to register.

These are design documents. No application code ships with them. Each numbered file describes one future PR and follows the shape of `docs/plans/search-pipeline/`. **The series was written against the measurements and assumptions at the bottom of this file. Each is cheap to change before its PR starts and expensive after.**

---

## The core idea

> **The ingestion pipeline already reads nothing but public data. The only thing the candidate's OAuth token ever provided was permission to point it at them.**

This was measured, not assumed. The GitHub OAuth flow requests no `repo` scope (`src/server/auth-config.ts:53`), so the authed pipeline was always reading public repositories. Polling the one synced account in the database as an unrelated third party — and again with no token at all — returned exactly the stored set: 15 of 15 repositories, 250 of 250 commits, identical field values, and the `history(author:)` attribution filter intact.

So an import loses no data. What it lacks is an *identity* to hang the data on, because every table in the candidate graph is rooted in a Better Auth `user` row.

### Two PRs and a gate

**PR 1 — `01` + `02`.** Imported profiles can exist, can be ingested from a login, and are visible to search. `01` makes `candidate_profile.user_id` nullable, moves display identity onto the profile, replaces the four `innerJoin(user)` sites that would otherwise hide every imported row, makes a GitHub identity unique, and handles claiming when the real person eventually signs up. `02` teaches the pipeline to resolve a credential that is not the candidate's and to ask `user(login:)` instead of `viewer`.

**Then measure.** See *The gate* below.

**PR 2 — `03` + `04`.** The admin role and import screen, the searchability decision and its takedown path, and whatever the ranking asymmetry turns out to need. **Conditional on the gate.**

The split is not arbitrary. `01` and `02` are needed by any version of this feature — without the nullable column nothing can be stored, without the join rewrites nothing can be seen, and without `02` nothing can be fetched. `03` and `04` are production scaffolding — a platform-admin role, a batch UI, a consent gate — built on a premise nobody has tested: *that a profile with no resume produces useful search results.* If it does not, the next work is fixing chunking, not building an admin screen on top of a search experience that does not work.

An earlier draft put a throwaway spike in front of PR 1, seeding a corpus behind synthetic users. It was cut: the shortcut bought skipping the nullable column and the join rewrites, which are needed regardless, and paid for it by running the same profiles through ingestion twice. PR 1 is the smallest thing that produces a real measurement, so it is also the right thing to measure on.

---

## The gate

PR 1 loads a real corpus once. What it measures decides whether PR 2 is the right next work.

### Corpus

20–30 logins in a checked-in fixture, chosen to stress what a happy-path list would hide:

- **Organization-heavy accounts** — `ORGANIZATION_MEMBER` is the one affiliation still unverified, and a profile whose real work sits in organization repositories is the case most likely to degrade.
- **A range of sizes** — a 3-repository account and a 200-repository account cost differently and truncate differently.
- **A renamed login and a deleted account** — to confirm failure is a recorded per-item outcome, not a workflow crash.
- **Languages overlapping the existing candidates**, so rank comparisons are like-for-like rather than measuring vocabulary mismatch.

### What to measure

**Ingestion** — repositories per profile and how many are organization-owned; failure rate and reasons; GraphQL points per profile at p50 and max; wall-clock at `concurrency.limit = 5`. `scratchpad/probe-public-github.ts` already reports most of this and takes logins as arguments, so running it over the fixture first makes the ingest a confirmation rather than the first measurement.

**Search** — this is the part that decides PR 2:

| Metric | Why |
|---|---|
| Recall: do imported profiles appear at all for queries they should match? | The central question. Zero recall means the chunk mix is inadequate and chunking is the real work |
| Rank against registered candidates for the same query | Whether the 0.75 ceiling buries them or is a rounding error behind a 0.55 relevance term |
| Score breakdown on retrieved imported profiles | Confirms evidence is exactly 0 and shows what relevance, recency and depth contribute |
| Qualitative read of the retrieved chunks | Whether a `CommitCluster` summary reads as something a recruiter would act on |

`src/server/services/eval/` already holds the shape for this — `run-instrumented-vector-scan.ts`, `read-corpus-snapshot.ts` — and a sweep belongs there rather than in a new harness. The last row is not automatable and not optional: a profile can retrieve well on cosine similarity and still be useless to read.

### Go / no-go

Written down before the numbers arrive, so the result is read honestly.

| Outcome | Next |
|---|---|
| Imported profiles recall and rank plausibly | PR 2 as written |
| They recall but rank far below registered candidates | The 25% ceiling is urgent, not a v2 note — settle `04`'s open question 2 before `03` |
| They barely recall | Chunking is the real work. `03` and `04` are premature; the next design doc is what a resume-less profile should embed |
| Organization repositories are largely invisible | Revisit `02`. The value of the feature depends on which population is being imported |

Two open questions on the measurement itself: **which database** (development is safe but has almost no registered candidates to rank against, which is the comparison that matters), and **who writes the query set** (recall against queries invented by someone hoping the feature works is not evidence — real recruiter searches from the logs would be).

---

## Data flow

```text
LOADING  (PR 1: an ops script. PR 2: the admin screen below)

  scripts/ops/import-profiles.ts <fixture.json>
        └─► candidate_profile (user_id NULL, origin=imported) + github/account.ingest

ADMIN IMPORT  (PR 2)

  admin pastes logins ──► github_import_batch ──< github_import_item (one per login)
        │                                              │
        │                                              ▼
        │                                    resolve login ──► candidate_profile
        │                                    (user_id NULL,     + github_account
        │                                     origin=imported)
        │                                              │
        └──────────────────────────────────────────────┘
                                                       ▼
                              inngest: github/account.ingest { candidateProfileId, login }
                                                       │
                        ┌──────────────────────────────┴──────────────────────────────┐
                        ▼                                                             ▼
             user(login:) queries                                       existing activities, unchanged
             (start-sync, sync-repositories)                            (sync-commits, apply-exclusions)
                        │
                        ▼
             chunks/embed-profile ──► searchable, if the batch said so

CLAIMING (the imported person eventually signs up)

  GitHub OAuth ──► account.create.after ──► github_account exists for this
                                            github_user_database_id?
                                                │              │
                                              yes             no
                                                │              │
                                                ▼              ▼
                                    attach user_id to     today's path:
                                    the imported profile   new profile
                                    (origin stays
                                     "imported")
```

---

## What each file covers

| File | PR | Scope |
|---|---|---|
| [`01-imported-profiles.md`](./01-imported-profiles.md) | 1 | Nullable `user_id`, the `origin` enum, display identity and the four join rewrites, GitHub-identity uniqueness, and the claiming flow |
| [`02-public-ingestion.md`](./02-public-ingestion.md) | 1 | The import credential, `user(login:)` query shapes, and the discriminated ingest payload |
| [`03-admin-import.md`](./03-admin-import.md) | 2 | Platform-admin role, batch and item tables, the admin screen, and the fan-out workflow |
| [`04-surfacing.md`](./04-surfacing.md) | 2 | `isSearchable` as a recorded decision, the takedown path, and the 25% scoring ceiling |

Each file is one PR, and no file straddles the gate. The four `innerJoin(user)` rewrites live in `01` rather than `04` because they are a consequence of the nullable column — a profile that cannot be seen cannot be measured — not a question of surfacing policy.

---

## Why not a sentinel value

The obvious shortcut is to mark imported rows with a magic value — a placeholder email, `years_experience = -1`, a null in a column that is otherwise always set. This series does not do that, for three reasons.

**It cannot be expressed.** `user.email` is `NOT NULL` and `UNIQUE` (`src/server/db/schema.ts:194`). Marking an import by its email means *synthesizing a user row with a fabricated address*, which is the thing the import is trying to avoid — and it collides the moment the real person signs up with that address.

**It conflates two questions.** "Is this profile claimed by a real user?" and "how did this profile get here?" are different, and both need to be queryable independently. A profile can be imported *and* later claimed; after claiming, a sentinel has to be un-set, and the fact that the platform sourced this person rather than the person arriving on their own is lost. `user_id IS NULL` answers the first question and stays accurate for free. An `origin` enum answers the second and survives claiming.

**It poisons arithmetic.** `years_experience = -1` is read by ranking and filtering code that has no reason to know about the convention. The repo bans magic strings for domain values for exactly this reason (`CLAUDE.md` → Non-Negotiable Rules), and a magic *integer* is worse, because a filter silently accepts it where a filter on an unknown enum value would fail loudly.

The cost of the explicit version is one pgEnum, one TS enum, and one nullable column. That is cheaper than the first bug caused by a sentinel.

---

## Measurements this series rests on

Taken 2026-09-05 against the single synced account in the development database (`Aakash-Kots`, 15 repositories, 250 commits, last synced 2026-09-06):

| Measurement | Value |
|---|---|
| Stored repositories visible to an unrelated authenticated token | 15 / 15 |
| Stored repositories visible with **no token at all** (REST `type=owner` + `type=member`) | 15 / 15 |
| Stored vs live author-filtered commits | 250 vs 250 |
| Field drift on shared repositories | none |
| `history(author:)` attribution under a foreign token | held |
| GraphQL cost for this profile | 5 points |

The one collaborator-owned repository in the set (`parip2/Fitness-App`) is visible anonymously, so the `COLLABORATOR` affiliation survives for public repositories. Three repositories visible to the operator's token but absent from the database were confirmed private (HTTP 404 anonymously) and were invisible to the candidate's own OAuth token too — they are a relationship artifact, not sync drift.

**This is one profile.** It exercises `OWNER` and `COLLABORATOR` but not `ORGANIZATION_MEMBER`, because the account has no organization-owned repositories. Private organization membership is the one affiliation that could still degrade, and a sweep over 20–30 target logins should run before `03` starts. The probe used is `scratchpad/probe-public-github.ts` and takes logins as arguments.

The 5-point cost is a **floor, not a mean** — it covered 15 repositories and three commit batches. A profile at the production caps (100 repositories, 1,000 commits each) costs far more, and the binding constraint is likely the existing `throttle.limit` of 30 runs/minute (`workers/workflows/github/ingest-account.ts:26-35`) rather than the 5,000 points/hour budget.

---

## Assumptions

Each is cheap to change now and expensive later.

1. **The immediate goal is to learn how ingestion and search behave on public-profile data, not to ship a sourcing product.** PR 1 exists to produce that measurement; PR 2 is conditional on it. The rows PR 1 creates are nonetheless real and durable — they are claimable, they cascade correctly, and they are not fixtures. That is deliberate: a corpus built to be thrown away would have to be built twice.
2. **A profile is imported once and claimed at most once.** GitHub's numeric user id is the identity key, not the login, because logins can be renamed.
3. **Imported candidates carry no resume, and therefore no claims.** `profile_claim.resume_id` is `NOT NULL`; making it nullable is out of scope here and tracked as an open question in `04`.
4. **The import credential is a single platform-owned token,** not a per-candidate one. Rate limit becomes a shared resource for the first time.
5. **Imports are admin-initiated and never automatic.** No crawler, no discovery source in this series — an admin supplies the list.
6. **Consent is an unresolved product and legal question, not an engineering one.** Loading public data about people who never signed up and surfacing it to paying recruiters engages GDPR/CCPA lawful-basis and GitHub's terms on derived datasets. `04` makes searchability an explicit, recorded decision rather than a default, but the series does not resolve the question.
