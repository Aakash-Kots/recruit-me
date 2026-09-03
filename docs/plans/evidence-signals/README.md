# Evidence Signals

Design docs for widening what claim verification can see, so that a candidate whose work is mostly private can still have more of their resume checked — without adding a channel that is trivial to fake.

These are design documents. No application code ships with them. Each numbered file describes one future PR, and every one of them builds on `docs/plans/search-pipeline/` rather than beside it.

---

## The thesis

> **The verification layer is capped by what a candidate did in public. These PRs widen what "public" reaches without changing who we trust.**

`docs/plans/search-pipeline/README.md` is candid that `unsupported` — *we could not check this* — is the overwhelmingly common verdict, because most professional software work sits in private repositories that will never be visible. The fairness constraint handles that correctly: absence is neutral, never a penalty. But handling it correctly is not the same as solving it. For a large fraction of candidates the verification layer contributes nothing, and that caps the quality of every lead a business sees.

The obvious fix — let candidates upload evidence — is the wrong one. A link proves that something exists, not that the candidate built it. A screenshot proves nothing at all. Every candidate-supplied artifact has the same weakness: the person with the strongest incentive to misrepresent is the person holding the upload button.

So the question this series answers is not *what can a candidate show us* but *who is the source of truth for each fact*. Every signal here is one of two things:

- **Observed directly from GitHub with the token we already hold**, where a candidate can make more of their history visible but cannot invent it.
- **A public fact a recruiter could check by hand** — a registry record, a merged pull request, an organization's member list — where the platform's job is to do the checking, not to take the candidate's word.

Nothing here needs a new OAuth scope, a business entity, or a new trust model.

---

## The provenance ladder

Every fact in an evidence bundle has a provenance, and the ladder below is the vocabulary these docs use for it. Higher rungs are harder to fake.

| Rung | Meaning | Who controls it | Examples |
|---|---|---|---|
| **Witnessed** | The platform saw it happen. | Nobody after the fact. | *(none yet — see `docs/ideas/01-platform-assessments.md`)* |
| **Attested** | A third party the candidate does not control asserted it. | That third party. | A maintainer merged the PR (`03`); an org admin added the member (`02`); a registry published the package under a linked repository (`07`) |
| **Checked** | The platform read it from a system of record. | GitHub's own accounting. | Commits, repositories, languages (existing); contribution counts (`01`) |
| **Stated** | The candidate said so. | The candidate. | The resume; a dispute annotation (`06`) |

Two rules follow, and every doc in this series is written under them:

> **Provenance is a fact in the bundle, never a branch in scoring.**

The adjudicating model sees where a fact came from and weighs it, exactly as it already weighs a capped history or a discounted commit. The scoring layer reads verdicts only. `compute-composite-score.ts` does not change in any PR here, and `docs/plans/search-pipeline/README.md` → "The extensibility contract" still holds: a new evidence source is a gatherer plus citable rows, and if retrieval or ranking ever needs to know which source a verdict came from, the abstraction has leaked.

> **Stated evidence can never move a verdict.**

A dispute annotation informs a human reading beside the verdict. It does not upgrade `unsupported`, it does not soften `contradicted`, and it does not touch the score. This is the same asymmetry the fairness constraint already enforces, seen from the other side: the pipeline must not punish silence, and it must not reward assertion.

---

## What is deliberately out

The deeper ideas that came out of the same discussion are recorded in `docs/ideas/03-candidate-supplied-evidence.md` so they are not lost, and are deliberately not designed here:

- **Employer email verification** (DKIM-signed mail from a corporate domain) — reads a candidate's mailbox or asks them to forward mail; needs a privacy posture that does not exist yet.
- **Colleague vouches** with overlap checks — needs an identity for the voucher and a story for what happens when the voucher is wrong.
- **A local git-stats CLI** for private repositories — the most promising private-work signal, and a separate product surface with its own trust model.
- **Defend-your-work Q&A** — belongs to assessments, which are blocked on a business entity.
- **Demo links bound to repositories** by a control token — the one candidate-supplied link that could be made to mean something; not a quick win.

The boundary is the same one `docs/ideas/README.md` draws: this series is what a handful of PRs can deliver against code that exists today.

---

## Reconciling with an earlier decision

`02-github-ingestion.md` → "Rejected alternatives" rejects *"ingesting the contribution calendar instead of individual commits"* because the calendar is a rendered aggregate with no repository, language, or message attached, and is therefore useless for verifying a technology claim.

That decision stands. `01-contribution-activity.md` does not replace commits with the calendar; it adds GitHub's contribution counts **beside** the commit history as *presence* evidence — was this person active in this period at all — and confines them, by rubric rule, to the one claim type that presence bears on. The distinction is worth stating here so a reader does not take `01` as a reversal.

---

## Data flow

```text
INGESTION  (unchanged shape; three new steps inside the existing run)

  connect GitHub ──► repos, languages, commits         (existing)
                 ──► contribution months               (01)  ─┐
                 ──► organization memberships          (02)  ─┼──► gather ──► adjudicate ──► claim_evidence
                 ──► merged pull requests              (03)  ─┤    (SQL)       (LLM)
                 ──► package registry lookups          (07)  ─┘
  upload resume  ──► experiences ──► claims                                       ▲
                                                                                  │
  candidate      ──► dispute annotation (06) ──► claim_annotation ──► shown beside the verdict, never inside it
                 ──► "strengthen your evidence" tips + manual resync (05)

QUERY  (unchanged)

  verdicts ──► composite score ──► explanation with cited rows (now five citable kinds, then six)
```

---

## Cost model

- **Ingestion.** Every new GitHub read is a GraphQL query costing single-digit rate-limit points per candidate — contribution months are the largest at one point per month of history, capped by a lookback constant. Registry lookups in `07` are unauthenticated public HTTP against three registries, one request per discovered package.
- **Adjudication.** `CLAIM_EVIDENCE_VERSION` is half the unique key on `claim_evidence`, so any change to what the model is shown is a new generation and a backfill of roughly twenty high-reasoning completions per candidate. This series bumps it **twice**: once in `04` for everything `01`–`03` produce, and once in `07`. The ingestion PRs deliberately do not bump it, so three of them landing first cost nothing to re-adjudicate.
- **Model gate.** Both bumps change the rubric. `10c-model-bakeoff.md`'s hard gates — ordinal validity, no uncited required verdict, false-`contradicted` at or under `BAKEOFF_FALSE_CONTRADICTED_MAX_RATE` — must be re-run on fixtures that exercise the new facts before either bump ships.

---

## PR index

| # | Doc | Goal | Rung | Depends on |
|---|---|---|---|---|
| 01 | [`01-contribution-activity.md`](./01-contribution-activity.md) | Monthly contribution counts, including private work, ingested beside commits | Checked | — |
| 02 | [`02-organization-membership.md`](./02-organization-membership.md) | Public organization memberships ingested and matched to resume employers | Attested | — |
| 03 | [`03-merged-pull-requests.md`](./03-merged-pull-requests.md) | Pull requests merged by others into repositories the candidate does not own | Attested | — |
| 04 | [`04-verification-integration.md`](./04-verification-integration.md) | `01`–`03` become facts and citable rows; rubric extended; one version bump | — | 01, 02, 03 |
| 05 | [`05-candidate-evidence-guidance.md`](./05-candidate-evidence-guidance.md) | A "strengthen your evidence" card and a manual resync | — | 01, 02 |
| 06 | [`06-dispute-annotations.md`](./06-dispute-annotations.md) | A candidate's note beside a verdict, visible to recruiters, never inside the verdict | Stated | — |
| 07 | [`07-package-ownership.md`](./07-package-ownership.md) | npm, PyPI and crates.io packages linked both ways to a repository the candidate authored | Attested | 04 |

`01`, `02`, `03` and `06` are independent of each other and of everything else, and can run in parallel. `05` needs the coverage columns `01` and `02` add but does not need `04`. `07` needs `04` only because it adds a citable kind on the pattern `04` establishes for three of them.

---

## Glossary additions

Terms these docs add to the vocabulary in `docs/plans/search-pipeline/README.md`:

| Term | Meaning |
|---|---|
| **Provenance** | Which rung of the ladder a fact sits on. Rendered into the bundle; never read by scoring. |
| **Citable kind** | A numbered row type the model may cite by ordinal. Today: repository, commit. After `04`: organization, pull request, activity month. After `07`: package. |
| **Restricted contributions** | GitHub's own term for contributions in private repositories, exposed as a count only, and only when the candidate has opted in to sharing them. |
| **Bidirectional link** | A registry record whose repository URL resolves to an ingested repository the candidate authored, *and* whose name appears in that repository's manifest. The only package link `07` treats as evidence. |
| **Annotation** | A candidate's note attached to one claim. Stated provenance; informs a reader, never a verdict. |

---

## Repo conventions these docs assume

Everything in `docs/plans/search-pipeline/README.md` → "Repo conventions these docs assume", plus the ones that shape this series most:

- **Workflows orchestrate; activities fetch and persist in one step, returning counts only.** Inngest caps the sum of a run's step outputs at 4 MiB, and no activity ever returns the access token.
- **Truncation is persisted as a boolean, never inferred.** A cap that cannot be told from an absence invites a verdict of `contradicted`.
- **New citable kinds follow the existing pattern exactly**: ordinals on tags, resolved server-side by `resolveAdjudicationCitations`, stored as a per-kind id array on `claim_evidence`, with private rows counted in coverage and never cited.
- **The rubric is one byte-identical system turn.** New rules append to `ADJUDICATION_RULES` in `build-claim-adjudication-messages.ts`; nothing source-specific goes in the per-claim user turn.
- **The landing page already owns the word "contributions".** `src/lib/types/contributions.ts` and `src/lib/enums/contributions.ts` describe its seeded fake graph. GitHub contribution data lives under the `github` domain.
