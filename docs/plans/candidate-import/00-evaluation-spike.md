# 00 — Evaluation Spike

## Goal

Load 20–30 public GitHub profiles as a throwaway corpus and measure how ingestion and search actually behave on them. Answer four questions that the rest of this series currently assumes answers to, then delete the corpus.

This is a decision gate. It ships one reusable thing (`02`) and one disposable thing (a seed script), and its output is a go/no-go on `01`, `03` and `04`.

## Depends on

`02-public-ingestion.md`. Nothing else — that is the point.

---

## Why this comes first

`01`, `03` and `04` are roughly three PRs of production scaffolding: a nullable-FK migration, a claiming flow, a platform-admin role, a consent gate and a bulk takedown path. All of it is built on one untested premise — that a candidate profile with no resume produces useful search results.

That premise is not obviously true. Search recall runs on `profile_chunk`, and the chunk mix differs by kind, not just by volume:

| Chunk type | Registered candidate | Imported candidate |
|---|---|---|
| `ResumeExperience`, `ResumeSummary` | yes | **no** |
| `ClaimStatement` | yes | **no** |
| `RepoSummary`, `CommitCluster` | yes | yes |

The absent chunks are the ones written in natural language about what a person did. The present ones are derived from repository metadata and commit clusters. Whether a recruiter's plain-language query retrieves well against only the second kind is an empirical question, and the answer changes what to build next — not merely when.

---

## The shortcut, and its blast radius

The corpus hangs off **synthetic `user` rows**: a placeholder email, a name from GitHub. That is deliberately the design `01` rejects.

It is acceptable here and nowhere else. The objections in the README's *Why not a sentinel value* are all about rows that persist and can be claimed — a fabricated address colliding when the real person signs up, a sentinel that has to be un-set, read paths branching on a magic value. A corpus that is deleted before `01` lands meets none of those conditions. The placeholder email is not a domain sentinel; it is a purge key, and being able to find and delete every row by it is the whole job.

What it buys is the entire rest of the series, deferred:

| Not needed for the spike | Because |
|---|---|
| Nullable `user_id`, `origin` enum | a `user` row exists |
| GitHub-identity unique index, claiming flow | nobody signs up to collide with |
| Platform-admin role, batch tables, admin screen | a script in `scripts/ops/` |
| The four `innerJoin(user)` rewrites | **they work unchanged** |
| `display_name` / `avatar_url` columns | `user.name` and `user.image` already hold them |

**The one real risk is that the corpus becomes permanent.** A nullable-`user_id` migration landing on a database full of fake users is a worse migration, and fake users leaking into a production search index is worse still. Three mitigations, all cheap:

- The teardown script ships in the same PR as the seed script, not after it.
- Every synthetic row carries an identifiable email domain, so "did we get them all" is one query.
- The spike runs against a development database. If it must touch production data, the corpus is created with `is_searchable = false` and flipped on only for a measurement run.

---

## Corpus selection

20–30 logins, chosen to stress the things a happy-path list would hide:

- **Organization-heavy accounts** — the one affiliation still unverified. A profile whose real work sits in organization repositories is the case most likely to degrade.
- **A range of sizes** — a 3-repository account and a 200-repository account cost very different amounts and truncate differently.
- **At least one renamed login and one deleted account** — to confirm the failure path is a recorded item failure rather than a workflow crash.
- **Languages that overlap the existing candidates**, so search comparisons are like-for-like rather than measuring vocabulary mismatch.

Logins go in a checked-in fixture file, not pasted at a prompt, so a re-run measures the same corpus.

---

## What to measure

### Ingestion

| Metric | Why |
|---|---|
| Repositories per profile, and how many are organization-owned | The `ORGANIZATION_MEMBER` question. If organization repositories are systematically missing, `02`'s affiliation list is misleading and imported profiles lose their most relevant work |
| Item failure rate and reasons | `03`'s error taxonomy should match reality |
| GraphQL points per profile, p50 and max | `03`'s throttle is currently a guess; 5 points was one 15-repository profile and is a floor |
| Wall-clock per profile at `concurrency.limit = 5` | Whether a 10,000-profile load is hours or weeks |

`scratchpad/probe-public-github.ts` already reports the first, third and part of the second, and takes logins as arguments. Run it over the fixture before the ingest, and the ingest becomes a confirmation rather than the first measurement.

### Search

This is the part that decides the series.

| Metric | Why |
|---|---|
| Recall: do imported profiles appear at all for queries they should match? | The central question. Zero recall means the chunk mix is inadequate and chunking is the real work |
| Rank position against registered candidates for the same query | Whether the 0.75 ceiling buries them in practice or is a rounding error behind a 0.55 relevance term |
| Score breakdown on retrieved imported profiles | Confirms evidence is exactly 0 and shows what relevance, recency and depth actually contribute |
| Qualitative read of the retrieved chunks | Whether a `CommitCluster` summary reads as something a recruiter would act on, or as noise |

`src/server/services/eval/` already holds the shape for this — `run-instrumented-vector-scan.ts` and `read-corpus-snapshot.ts` — and a sweep belongs there rather than in a new harness.

The last row is not automatable and is not optional. A profile can retrieve well on cosine similarity and still be useless to read.

---

## Go / no-go

Written down before the numbers arrive, so the result is read honestly.

| Outcome | Next |
|---|---|
| Imported profiles recall for relevant queries and rank plausibly | Proceed to `01` → `03` → `04` as written |
| They recall but rank far below registered candidates | The 25% ceiling is urgent, not a v2 note. Settle `04`'s open question 2 before `03` |
| They barely recall | Chunking is the real work. `01`/`03`/`04` are premature; the next design doc is about what a resume-less profile should embed |
| Organization repositories are largely invisible | Revisit `02`. The value of the whole feature depends on which population is being imported |

---

## Files touched

| File | Change | Fate |
|---|---|---|
| everything in `02-public-ingestion.md` | as written | **ships to production** |
| `tests/fixtures/import-corpus.json` | the login list | kept |
| `scripts/ops/seed-import-corpus.ts` | new — synthetic user + profile per login, then `github/account.ingest` with `mode: "public"` | disposable |
| `scripts/ops/teardown-import-corpus.ts` | new — deletes every synthetic user by email domain, cascading the graph | disposable |
| `scripts/ops/measure-import-search.ts` | new — runs the query set, reports recall, rank and score breakdown | probably keep |

The seed script sets `is_searchable` explicitly rather than defaulting it, so a corpus can be loaded without being indexed and flipped on only for a measurement run.

---

## Test plan

The spike is measurement, not a feature, so the bar is that its instrument is trustworthy:

- Teardown removes every row it created — assert zero synthetic users and zero orphaned `candidate_profile` rows afterwards.
- Seeding is idempotent: a second run over the same fixture creates nothing new.
- A login that does not exist fails that item without aborting the run.
- The search measurement is reproducible: the same corpus and query set produce the same recall and rank numbers on a re-run.

---

## Open questions

1. **Development or production database?** Development is safer and has almost no registered candidates to rank against, which makes the comparison that matters weak. Production has the comparison and the risk. A third option is a production clone.
2. **Who writes the query set?** Recall against queries invented by the person hoping the feature works is not evidence. Ideally these come from real recruiter searches already in the logs.
3. **How many profiles is enough?** 20–30 answers the ingestion questions. It may be too few to say anything about rank distribution, where the existing candidate pool is the limiting factor rather than the corpus.
