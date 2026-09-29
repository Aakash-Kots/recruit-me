# Ideas

Product surfaces `recruit-me` might grow, written down before anyone designs them.

This folder exists because there is nowhere else for unbuilt thinking to live. `.claude/rules/code-style.md` forbids TODO comments outright — *"implement it or don't commit it"* — and design docs under `docs/plans/` describe systems that someone has already committed to building. An idea that has not earned a plan yet has no home in either place, and the alternative to writing it here is losing it.

An entry here is **not** a commitment to build. It is a record of a thesis, the constraints that would shape it, and the questions that must be answered before it could become a plan.

---

## The boundary

The repo already has a de-facto backlog: every doc in `docs/plans/` ends with an `## Open questions` section, and there are dozens of them. Those are not ideas, and mixing the two would gut both.

> An **open question** is an unresolved decision inside a system that has already been designed. An **idea** is a product surface that has not been designed at all.

The test:

- If answering it **changes a doc** in `docs/plans/`, it is an open question. It belongs in that doc.
- If answering it would **create a new folder** under `docs/plans/`, it is an idea. It belongs here.

"Is `k = 60` right for RRF?" is an open question — it changes one paragraph of `07-search-retrieval.md`. "Should companies run assessments on the platform?" is an idea — answering it yes creates a design series that does not exist.

---

## Status

Four values. An idea's status lives in the index table below, not in the entry itself, so the table stays the single place to look.

| Status | Meaning |
|---|---|
| `exploring` | The thesis is written. The constraints and open questions are not settled. |
| `shaping` | The hard questions have answers and the scope is bounded. One step from a plan. |
| `graduated` | A design series exists under `docs/plans/<name>/`. The entry stays as the origin record and links forward. |
| `dropped` | Decided against. The entry stays, with the reason. |

Dropped ideas are never deleted. `05-embedding-pipeline.md` resolves its open questions in place with strikethrough and a bold verdict rather than removing them, and the same instinct applies here: the reasoning that killed an idea is the most useful thing about it, and it is what stops the same idea being re-proposed in six months.

---

## Index

| # | Idea | Thesis | Status | Blocked on |
|---|---|---|---|---|
| 01 | [`01-platform-assessments.md`](./01-platform-assessments.md) | Companies run project assessments on the platform, producing evidence we witness from the first commit | `graduated` → [`../plans/business-platform/`](../plans/business-platform/README.md) | — |
| 02 | [`02-hiring-pipeline.md`](./02-hiring-pipeline.md) | One place for a startup's candidate leads, which today arrive through five unreconciled channels | `graduated` → [`../plans/business-platform/`](../plans/business-platform/README.md) | — |
| 03 | [`03-candidate-supplied-evidence.md`](./03-candidate-supplied-evidence.md) | Candidates strengthen the evidence behind their claims, judged by who controls each fact rather than by what they upload | `shaping` → [`../plans/evidence-signals/`](../plans/evidence-signals/README.md) for the quick wins | Privacy posture; business entity |
| 04 | [`04-campus-arena.md`](./04-campus-arena.md) | Verified students judge pairs of classmates' GitHub-and-resume evidence; per-school Elo leaderboards drive candidate signups | `graduated` → [`../plans/arena/`](../plans/arena/README.md) | — |
| 05 | [`05-assessment-invitations.md`](./05-assessment-invitations.md) | Companies send assessments to anyone by email; a guest account and a sign-in link take the candidate straight to the work | `graduated` → [`../plans/assessment-invitations/`](../plans/assessment-invitations/README.md) | — |
| 06 | [`06-agentic-profile.md`](./06-agentic-profile.md) | Candidates opt in once, and every Claude Code session on their machine, backfilled from existing transcripts, feeds a searchable profile of how they work with agents | `graduated` → [`../plans/agentic-profile/`](../plans/agentic-profile/README.md) for v1 collection (connect, backfill, live capture); digests and search still ahead | — |

Both were blocked on the same thing — the business entity `01-foundations.md` deferred — and both graduated together into [`docs/plans/business-platform/`](../plans/business-platform/README.md), which answers that deferral with a workspace and membership rather than a `role` column. The series ships `02`'s pipeline first and `01`'s assessments as a stage within it, as these entries predicted.

`03` is split. The part reachable with the GitHub token the platform already holds graduated into [`docs/plans/evidence-signals/`](../plans/evidence-signals/README.md); the entry stays `shaping` for the deeper signals — employer email, vouches, a local git-stats tool — that need a privacy posture before they can be designed.

---

## How an idea graduates

1. The open questions get answered — particularly any marked as not cheaply reversible.
2. The scope shrinks to something a handful of PRs could deliver.
3. A folder appears at `docs/plans/<name>/` with a `README.md` charter and numbered PR docs, following the shape of `docs/plans/search-pipeline/`.
4. The idea entry's status becomes `graduated` and gains a link forward. The entry itself is not deleted or moved — it records why the work started, which the plan does not.

An idea that keeps growing schema sketches and file tables has already graduated and should be moved. Entries here describe *what and why*; plans describe *how*.

---

## Repo conventions these entries assume

- Formatting follows `docs/plans/search-pipeline/` — `---` between top-level sections, blockquote callouts for load-bearing principles, bolded questions under `## Open questions`.
- Entries do **not** contain `pgTable` blocks, `Files added / changed` tables, or step-by-step implementation. Those are plan artifacts, and their presence here is the signal that an entry is in the wrong folder.
- Cross-references into `docs/plans/` are backticked bare filenames (`` `01-foundations.md` ``). Links between files in this folder are real relative links.
