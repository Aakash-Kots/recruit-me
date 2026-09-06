# Candidate Import

Design docs for loading public GitHub profiles onto `recruit-me` as candidates who have never signed up, so the pool a recruiter searches is larger than the pool that happened to register.

These are design documents. No application code ships with them. Each numbered file describes one future PR and follows the shape of `docs/plans/search-pipeline/`. **The series was written against the measurements and assumptions at the bottom of this file. Each is cheap to change before its PR starts and expensive after.**

---

## The core idea

> **The ingestion pipeline already reads nothing but public data. The only thing the candidate's OAuth token ever provided was permission to point it at them.**

This was measured, not assumed. The GitHub OAuth flow requests no `repo` scope (`src/server/auth-config.ts:53`), so the authed pipeline was always reading public repositories. Polling the one synced account in the database as an unrelated third party — and again with no token at all — returned exactly the stored set: 15 of 15 repositories, 250 of 250 commits, identical field values, and the `history(author:)` attribution filter intact.

So an import loses no data. What it lacks is an *identity* to hang the data on, because every table in the candidate graph is rooted in a Better Auth `user` row.

### The series is gated, not sequential

`00` and `02` ship first, together. Everything after them is **conditional on what `00` measures**.

The reason is that `01`, `03` and `04` are production scaffolding — a nullable-FK migration, a claiming flow, a platform-admin role, a consent gate — built around an assumption nobody has tested: *that a profile with no resume produces useful search results.* Recall runs on `profile_chunk`, and an imported profile has only `RepoSummary` and `CommitCluster` chunks where a registered one also has `ResumeExperience`, `ResumeSummary` and `ClaimStatement`. If that mix does not recall well, the answer is to fix chunking — not to build an admin screen on top of a search experience that does not work.

1. **Evaluation spike** (`00`). A throwaway corpus behind synthetic users, measured for recall, rank and cost. Answers whether the rest is worth building.
2. **Public ingestion** (`02`). The two `viewer`-scoped GraphQL queries learn a second shape, `user(login:)`, and the pipeline learns to resolve a credential that is not the candidate's. **Irreducible** — required by the spike and by production alike, and ships unchanged into both.
3. **Imported profiles** (`01`). `candidate_profile.user_id` becomes nullable, display identity moves onto the profile, and a GitHub identity becomes unique so the same person cannot be loaded twice — or forked in half when they later sign up.
4. **Admin import** (`03`). A platform-admin role (there is none today), a batch table, and an admin screen that takes a list of logins and reports what happened to each.
5. **Surfacing** (`04`). Four `innerJoin(user)` sites that would silently hide every imported profile, and the ranking asymmetry that follows from having no resume.

Files are numbered by dependency, not by ship order: `01` is numbered first because `03` and `04` build on it, but `02` reaches production before it.

---

## Data flow

```text
ADMIN IMPORT

  admin pastes logins ──► github_import_batch ──< github_import_item (one per login)
        │                                              │
        │                                              ▼
        │                                    resolve login ──► candidate_profile
        │                                    (user_id NULL,     + github_account
        │                                     origin=imported)
        │                                              │
        └──────────────────────────────────────────────┘
                                                       ▼
                              inngest: github/account.ingest { source: "public" }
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

| File | Scope |
|---|---|
| [`00-evaluation-spike.md`](./00-evaluation-spike.md) | The throwaway corpus: synthetic users, what to measure, teardown, and the go/no-go criteria for everything below |
| [`01-imported-profiles.md`](./01-imported-profiles.md) | Schema foundation: nullable `user_id`, the `origin` enum, display identity, GitHub-identity uniqueness, and the claiming flow |
| [`02-public-ingestion.md`](./02-public-ingestion.md) | The import credential, `user(login:)` query shapes, and the discriminated ingest payload |
| [`03-admin-import.md`](./03-admin-import.md) | Platform-admin role, batch and item tables, the admin screen, and the fan-out workflow |
| [`04-surfacing.md`](./04-surfacing.md) | The four joins that hide imported profiles, `isSearchable`, and the 25% scoring ceiling |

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

1. **The immediate goal is to evaluate the pipeline, not to ship a sourcing product.** `00` loads a throwaway corpus to find out how ingestion and search behave on public-profile data. Production import — `01`, `03`, `04` — is conditional on that result.

   This assumption is load-bearing in one direction: it is what makes synthetic users acceptable in `00` and unacceptable in `01`. For a corpus that gets deleted, a placeholder email is a purge key and none of the objections in *Why not a sentinel value* apply, because nobody signs up to collide with it and no read path branches on it. For rows that persist and can be claimed, every one of those objections applies. Do not carry `00`'s shortcut into `01`.
2. **A profile is imported once and claimed at most once.** GitHub's numeric user id is the identity key, not the login, because logins can be renamed.
3. **Imported candidates carry no resume, and therefore no claims.** `profile_claim.resume_id` is `NOT NULL`; making it nullable is out of scope here and tracked as an open question in `04`.
4. **The import credential is a single platform-owned token,** not a per-candidate one. Rate limit becomes a shared resource for the first time.
5. **Imports are admin-initiated and never automatic.** No crawler, no discovery source in this series — an admin supplies the list.
6. **Consent is an unresolved product and legal question, not an engineering one.** Loading public data about people who never signed up and surfacing it to paying recruiters engages GDPR/CCPA lawful-basis and GitHub's terms on derived datasets. `04` makes searchability an explicit, recorded decision rather than a default, but the series does not resolve the question.
