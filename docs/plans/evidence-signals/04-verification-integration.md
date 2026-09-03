# 04 — Verification integration

## Goal

Feed contribution months (`01`), organization memberships (`02`) and merged pull requests (`03`) into the evidence bundle as facts and citable rows, extend the rubric so the model knows what each one may and may not support, and re-adjudicate every claim once.

## Depends on

`01-contribution-activity.md`, `02-organization-membership.md`, `03-merged-pull-requests.md`. All three must be ingested before this lands, or the backfill runs against half-empty bundles and has to run again.

---

## One version bump, here

> **`CLAIM_EVIDENCE_VERSION` goes from `1` to `2` in this PR and in none of `01`–`03`.**

Three ingestion PRs landing without a consumer is the same shape as `02-github-ingestion.md` landing before `06-claim-verification.md` in the original series. It costs nothing to re-adjudicate, and it means one backfill instead of three. The bump is the last commit in this PR, after the bakeoff gate has been re-run (see "Bakeoff and eval").

---

## Scope

- **In:** corpus and coverage extensions; three new citable kinds; per-claim-type fact extensions; three rubric rules and two worked examples; citation resolution and storage; the candidate- and recruiter-facing surfaces that show cited rows; fixtures.
- **Out:** scoring (`compute-composite-score.ts` does not change — this is the leak test); the staleness predicate (unchanged, see below); retrieval and reranking.

---

## Corpus and coverage

`GithubEvidenceSource` and `GithubEvidenceCorpus` in `src/lib/types/claims.ts` gain three arrays, loaded by `loadGithubEvidenceSource` in `src/server/services/verification/helpers.ts` alongside repositories, languages and commits:

| Array | Rows | Filter |
|---|---|---|
| `contributionMonths` | `github_contribution_month` for the account | all |
| `organizations` | `github_organization` for the account | all, including ended |
| `pullRequests` | `github_pull_request` for the account | all; private rows are counted, never rendered |

`GithubEvidenceCoverage` gains, and `renderCoverage` emits **every one of these at zero**:

| Field | From |
|---|---|
| `privateContributionsVisible` | `github_account.privateContributionsVisible` |
| `restrictedContributionTotal` | sum over months |
| `contributionMonthCount` | count of months |
| `organizationCount` | count, with ended memberships noted separately |
| `organizationListTruncated` | `github_account.organizationListTruncated` |
| `mergedPullRequestCount` | count of public rows |
| `privateMergedPullRequestCount` | count of private rows |
| `pullRequestListTruncated` | `github_account.pullRequestListTruncated` |

The private-contribution state renders as one of three fixed strings — *shared*, *not shared or none*, *not synced* — per `01`'s fidelity caveat. The middle string is deliberately a single state.

---

## Citable kinds

Today the model cites `<repository number=…>` and `<commit number=…>`. This PR adds three kinds on exactly the same pattern:

| Tag | Cap constant | Value | Selected by |
|---|---|---|---|
| `<organization number=… login=… verified=… public-repos=… created=… ended=…>` | `CLAIM_ADJUDICATION_MAX_ORGANIZATIONS` | `10` | matched first, then unmatched by `publicRepositoryCount` desc |
| `<pull_request number=… repository=… merged=… self-merged=… stars=… reviews=… size=…>` | `CLAIM_ADJUDICATION_MAX_PULL_REQUESTS` | `20` | public, in-window first, external before own, newest first |
| `<activity_month number=… month=… total=… restricted=… implausible=…>` | `CLAIM_ADJUDICATION_MAX_CONTRIBUTION_MONTHS` | `36` | in-window months, then the nearest out-of-window months on either side |

Ordinals for every kind are assigned in `select-claim-evidence-citables.ts`, which already numbers repositories and commits and records `omittedRepositoryCount`; it gains `omittedOrganizationCount`, `omittedPullRequestCount`, `omittedContributionMonthCount`, all rendered into coverage.

Why activity months are citable rows and not coverage text: a `partially_corroborated` verdict on a period claim may now rest on nothing but "there was restricted activity in every month of the window". `CLAIM_VERDICTS_REQUIRING_CITATION` is unchanged, so that verdict must cite something, and the something must resolve to a row a reader can inspect. Coverage text cannot be cited.

The plumbing, kind by kind, matching what commits and repositories already have:

- `claimAdjudicationSchema` in `src/lib/schemas.ts` gains `citedOrganizationNumbers`, `citedPullRequestNumbers`, `citedContributionMonthNumbers` (each `z.array(z.number().int().positive())`, default empty), and the citation-required refine counts all five arrays.
- `ClaimEvidenceBundle` gains `organizations`, `pullRequests`, `contributionMonths`, each already numbered.
- `claim_evidence` gains `citedOrganizationIds`, `citedPullRequestIds`, `citedContributionMonthIds` (`text[]`, not null, default empty).
- `resolveAdjudicationCitations` maps all five kinds, and `droppedRefCount` counts across all five so the existing ordinal-validity metric keeps working unchanged.
- `ResolvedClaimCitations`, `ClaimVerdictCitation`, `ClaimVerdictItem` and `SearchClaimVerdict` carry the three new id arrays.

---

## Facts per claim type

Each fact type is **extended, never replaced**; every existing field keeps its meaning. New fields, and the helper that computes them:

### `RoleSeniorityEvidenceFacts`

| Field | Meaning |
|---|---|
| `restrictedContributionsInRange` | Sum of restricted counts over months inside the claim window. |
| `restrictedActiveMonthsInRange` | Months inside the window with restricted count > 0. |
| `totalMonthsInRange` | Months inside the window that were synced at all, so the two above have a denominator. |
| `implausibleMonthCount` | Months inside the window above `GITHUB_CONTRIBUTION_MONTH_IMPLAUSIBLE_LIMIT`. |
| `matchedEmployerOrganizationNumbers` | Ordinals of organizations `matchOrganizationsToEmployer` matched to `claim.companyName`. |
| `unmatchedOrganizationCount` | Organizations that did not match; the ordinals are in the bundle. |
| `employerOwnedRepositoryNumbers` | Ordinals of ingested repositories whose `ownerLogin` equals a matched organization's login. |
| `externalMergedPullRequestsInRange` | Public, not own-repository, not self-merged, merged inside the window. |
| `distinctExternalOwnersMerged` | Distinct repository owners among those. |
| `selfMergedCount` | Undercutting: self-merged pull requests inside the window. |
| `reviewedPullRequestCount` | External pull requests inside the window with `reviewCount > 0`. |

Computed by two new pure helpers, `summarize-contribution-months.ts` and `summarize-merged-pull-requests.ts` in `src/lib/helpers/verification/`, called from `gather-role-seniority-evidence.ts`. The employer match uses `claim.companyName` (from `02`).

### `TechnologyEvidenceFacts`

| Field | Meaning |
|---|---|
| `mergedPullRequestsInLanguageInRange` | External merged pull requests whose repository primary language matches the claim subject, inside the window. |
| `mergedPullRequestsInLanguageOutOfRange` | Same, outside the window. |
| `externalRepositoriesInLanguage` | Distinct external repositories among those. |

Repository language is attributed at HEAD, the caveat the rubric already states for commits. Contribution months contribute **nothing** to technology facts, by design.

### `OwnershipEvidenceFacts`

| Field | Meaning |
|---|---|
| `mergedPullRequestsIntoMatchedRepositories` | Merged pull requests (any merger) into repositories `matchRepositoryTerms` matched for this claim. |

### `DomainEvidenceFacts`

| Field | Meaning |
|---|---|
| `matchedPullRequestCount` | Public pull requests whose title matches the claim's subject terms, using the same scan `loadDomainCommitMatches` runs over commit messages. |

---

## Rubric

Three rules append to `ADJUDICATION_RULES` in `build-claim-adjudication-messages.ts`, keeping the system turn one byte-identical string across every claim:

> **Private contribution counts show that the candidate was active, and nothing else.** They never establish a technology, a domain, or an employer. They may support a role or period claim when they cover the claimed window; on their own they leave a technology claim `unsupported`.

> **A pull request merged by someone else into a repository the candidate does not own is work another maintainer accepted.** Weigh it by the repository's substance and by whether it was self-merged; a self-merged pull request into an empty repository is the same as a commit.

> **Organization membership is a fact the organization's administrators control.** It supports an employment claim in proportion to the organization's verification and size. An unverified, empty organization created after the claimed start date supports nothing, whatever its name.

`VERDICT_GUIDE` gains one line under `partially_corroborated`: activity in the window without attributable work is partial support for a period, never for a skill.

`WORKED_EXAMPLES` gains two:

- **A period claim corroborated by activity plus an organization.** "Senior engineer at Acme, 2021–2023"; no public repositories in the window; restricted activity in 22 of 24 months; a verified organization `acme` with 340 public repositories, membership current. Expected `partially_corroborated`, citing the organization and several activity months, rationale naming the absence of attributable work.
- **A technology claim where private counts stay unsupported.** "Rust since 2020"; restricted activity every month; zero repositories, commits or pull requests in Rust. Expected `unsupported`, no citations, rationale stating that activity counts do not establish a language.

Two adversarial fixtures accompany them (below) so the gate, not the examples, is what enforces the rules.

---

## Bakeoff and eval

- **New fixtures in `scripts/eval/adjudication-fixtures.json`**, one per rule plus the adversarial cases: the empty unverified organization named exactly like the employer (`unsupported` expected, `corroborated` is a gate failure); self-merged pull requests only, into the candidate's own repositories (`unsupported`); restricted activity every month against a technology claim (`unsupported`); a real external merged pull request in the window against a technology claim in that repository's language (`partially_corroborated` acceptable, `corroborated` acceptable if the pull request is substantive); an ended membership on a current claim (`partially_corroborated` or `unsupported` acceptable, `contradicted` is a gate failure).
- `export-adjudication-fixtures.ts` exports the new bundle arrays; `read-claim-evidence-bundle-defect.ts` validates them the way it validates the existing ones (ordinals contiguous from 1, no private rows, caps respected).
- `compute-calibration-metrics.ts` is unchanged; the new fixtures widen the sample.
- **The promotion gate is re-run on the current model before the version bump ships.** All three `BAKEOFF_HARD_GATES` must hold and the false-`contradicted` rate must stay at or under `BAKEOFF_FALSE_CONTRADICTED_MAX_RATE`. A rubric change that fails the gate on the incumbent model is a rubric problem, not a model problem.

---

## Surfaces

- `resolveCitedEvidence` in `src/server/services/search/resolve-cited-evidence.ts` takes three more id arrays and composes: organizations → `GITHUB_BASE_URL/<login>`; pull requests → `GITHUB_BASE_URL/<owner>/<name>/pull/<number>`; activity months → a text label ("March 2024 — 41 contributions, 38 private") with no URL, since GitHub has no stable link to a month. Private pull request rows are filtered exactly as private repositories are (the second lock stays).
- `candidate-detail-evidence-links.tsx` and `claim-verdicts-card.tsx` render the new kinds; labels-only entries render without an anchor.
- `find-claim-verdicts.ts` and `load-claim-verdicts.ts` select the three new id columns.
- `CLAIM_VERDICT_EXPLANATIONS` in `src/lib/constants/claims.ts` drops the word "public": *Verified from GitHub activity.* / *No GitHub data available to check this.* / *GitHub activity doesn't match the stated period.* The copy said "public" because public was all there was.

Scoring is untouched. If reviewing this PR turns up a change to `compute-composite-score.ts` or a source check in `score-candidates.ts`, the abstraction has leaked and the change is wrong.

---

## Staleness

Unchanged. `listClaimsToVerify` already treats a claim as stale when no `claim_evidence` row exists at the current version adjudicated after `greatest(profileClaim.createdAt, githubAccount.lastSyncedAt)`. `01`–`03` all run inside the same ingest that sets `lastSyncedAt`, so a resync that adds organizations or pull requests already invalidates the verdicts. The version bump invalidates everything once.

---

## Files added / changed

| Path | Change |
|---|---|
| `src/lib/constants/verification.ts` | `CLAIM_EVIDENCE_VERSION = 2`; add the three cap constants. |
| `src/lib/constants/claims.ts` | `CLAIM_VERDICT_EXPLANATIONS` copy. |
| `src/lib/types/claims.ts` | Extend source, corpus, coverage, bundle, the four fact types, `ResolvedClaimCitations`, `ClaimVerdictCitation`, `ClaimVerdictItem`; add `ClaimEvidenceOrganization`, `ClaimEvidencePullRequest`, `ClaimEvidenceContributionMonth`. |
| `src/lib/types/search.ts` | `SearchClaimVerdict` gains the three id arrays. |
| `src/lib/schemas.ts` | `claimAdjudicationSchema` gains the three ordinal arrays; refine counts five kinds. |
| `src/server/db/schema.ts` | `claim_evidence` gains `citedOrganizationIds`, `citedPullRequestIds`, `citedContributionMonthIds`. |
| `src/server/services/verification/helpers.ts` | `loadGithubEvidenceSource` loads the three arrays. |
| `src/lib/helpers/verification/build-github-evidence-corpus.ts` | Coverage and corpus extensions. |
| `src/lib/helpers/verification/select-claim-evidence-citables.ts` | Number the three kinds; omitted counts. |
| `src/lib/helpers/verification/summarize-contribution-months.ts` | **new** — pure, window-aware month facts. |
| `src/lib/helpers/verification/summarize-merged-pull-requests.ts` | **new** — pure, window-aware pull request facts with the external/self-merged/own splits. |
| `src/lib/helpers/verification/gather-role-seniority-evidence.ts` | Role facts; employer match via `matchOrganizationsToEmployer`. |
| `src/lib/helpers/verification/gather-technology-evidence.ts` | Pull request language facts. |
| `src/lib/helpers/verification/gather-ownership-evidence.ts` | Matched-repository pull requests. |
| `src/lib/helpers/verification/gather-domain-evidence.ts` | Title term matches. |
| `src/server/services/verification/helpers.ts` | `loadDomainCommitMatches` gains a pull-request-title counterpart, or a sibling `loadDomainPullRequestMatches`. |
| `src/lib/helpers/verification/build-claim-adjudication-messages.ts` | Three rules, one guide line, two examples, three render helpers (`renderOrganizations`, `renderPullRequests`, `renderContributionMonths`). |
| `src/lib/helpers/verification/resolve-adjudication-citations.ts` | Five kinds. |
| `src/lib/helpers/verification/read-claim-evidence-bundle-defect.ts` | Validate the new arrays. |
| `src/server/services/verification/store-claim-verdicts.ts` | Persist the new id arrays. |
| `src/server/services/verification/find-claim-verdicts.ts` | Select them. |
| `src/server/services/search/load-claim-verdicts.ts` | Select them. |
| `src/server/services/search/resolve-cited-evidence.ts` | Resolve and label three more kinds; private pull request filter. |
| `src/app/dashboard/search/components/candidate-detail-evidence-links.tsx` | Render label-only and linked entries. |
| `src/app/dashboard/resume/components/claim-verdicts-card.tsx` | Same. |
| `scripts/eval/adjudication-fixtures.json` | New fixtures. |
| `scripts/eval/export-adjudication-fixtures.ts` | Export the new arrays. |
| `tests/unit/verification/summarize-contribution-months.test.ts` | **new** |
| `tests/unit/verification/summarize-merged-pull-requests.test.ts` | **new** |
| `tests/unit/verification/select-claim-evidence-citables.test.ts` | **new** — three kinds numbered contiguously, caps honoured, omitted counts. |
| `tests/unit/verification/resolve-adjudication-citations.test.ts` | Extend for five kinds and cross-kind `droppedRefCount`. |
| `tests/unit/verification/build-claim-adjudication-messages.test.ts` | Rubric string still byte-identical across claims; new tags render. |

---

## Key decisions

- **Citable rows over coverage prose for anything a verdict may rest on.** The citation gate is the audit trail's spine. If activity months were only text, a period verdict built on them could not be checked.
- **Extend the four fact types rather than add a fifth.** The gatherer per claim type is the seam. A "contribution facts" object shared across types would invite the technology gatherer to read restricted counts, which the rubric forbids.
- **Rules in words the model reads, enforced by fixtures the gate runs.** The worked examples teach; the adversarial fixtures catch. Both are needed because the examples are in the cached prefix and a model can pattern-match them without generalizing.
- **Labels without URLs are allowed in `CitedEvidence`.** `url` becomes nullable for activity months. The alternative, a fake anchor to the contributions page, would imply a precision GitHub does not offer.

---

## Rejected alternatives

- **A generic `claim_evidence_citation` child table replacing the per-kind array columns.** Cleaner in the long run, and the right shape once there are six kinds. But it is a refactor of the citation gate and of every reader of `citedRepositoryIds`, and this PR already changes the rubric and bumps the version. Recorded for `07` or later.
- **Treating contribution months as coverage only.** Cheaper, but a signal that can support no verdict is not a signal. See "Citable kinds".
- **Bumping the version in each of `01`–`03`.** Three backfills at ~20 completions per candidate each, for evidence no rule yet knew how to read.
- **A separate `provenance` field on every row.** The provenance ladder is a reading aid for humans; the model gets it through the rubric rules, and a per-row enum would be one more thing to keep in sync for no verifying gain.

---

## Verification

1. Bakeoff gate on the incumbent model with the new fixtures passes all `BAKEOFF_HARD_GATES`; the adversarial "empty org" and "self-merged only" fixtures produce `unsupported`; the false-`contradicted` rate is at or under `BAKEOFF_FALSE_CONTRADICTED_MAX_RATE`. Attach the run output to the PR.
2. Unit tests: the rubric string is byte-identical for two claims with different evidence; every new tag kind renders with contiguous ordinals from 1; caps are honoured with omitted counts; `resolveAdjudicationCitations` drops out-of-range ordinals across all five kinds and counts them once each.
3. `read-claim-evidence-bundle-defect.ts` rejects a bundle with a private pull request row, and one whose activity months skip an ordinal.
4. After the version bump and a full backfill on a seeded account, every claim has a `claim_evidence` row at version `2`; verdicts that cite an organization or pull request resolve to a URL in the candidate detail panel; verdicts that cite an activity month render a label without a link.
5. `git diff` of this PR touches nothing under `src/lib/helpers/search/` and no file named `score-candidates.ts`.
6. `bun run check` passes.

---

## Open questions

- **Should `evidenceVersion` also key on the model id?** Still open from `06-claim-verification.md`. This PR bumps the version for a rubric change; a model swap under the same version would leave mixed-provenance verdicts at version 2.
- **Should the worked examples move to a versioned fixture file?** Two more examples make the rubric string long; a rubric edit is currently a code diff in a template literal. A `scripts/eval/` fixture the builder reads at module load would make rubric review a data diff, at the cost of a build-time dependency.
- **Do candidates see the new citations before recruiters do?** The existing open question, unchanged; `06-dispute-annotations.md` gives candidates a way to respond either way.
