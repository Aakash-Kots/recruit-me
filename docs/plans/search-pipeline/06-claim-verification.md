# 06 — Claim Verification

## Goal

For each verifiable claim, gather the GitHub evidence that bears on it and adjudicate a verdict — with a citation trail.

This is the product. Everything else is retrieval infrastructure in service of it.

## Depends on

`02-github-ingestion.md` (evidence), `04-claim-extraction.md` (claims).

---

## The two-phase split

The single most important structural decision in the pipeline:

> **Evidence gathering is deterministic SQL. Adjudication is the only LLM step, and it can only judge evidence it was handed.**

```text
Phase 1 — GATHER (SQL, no model)
  claim { subject: "Go", from: 2022-01, until: 2024-03 }
        │
        ▼
  evidence {
    goLanguageBytes:      1_840_221 across 7 repos
    goCommitsInRange:     412   (excluded: 38)
    goCommitsOutOfRange:  1_205
    firstGoCommit:        2019-04-11
    mostRecentGoCommit:   2026-02-03
    reposWithGoPrimary:   [acme/gateway, personal/cli-tool, ...]
  }
        │
        ▼
Phase 2 — ADJUDICATE (LLM, schema-validated)
  verdict { Corroborated, confidence 0.91, evidenceRowIds: [...] }
```

The model never decides *what evidence exists*. It receives a fixed, query-generated bundle of facts and judges the relationship between claim and facts. It cannot invent a repository, and it cannot conclude something is corroborated by evidence that was never retrieved.

That property is what makes verdicts defensible. A recruiter — or a candidate contesting a verdict — can be shown the exact rows the judgement rested on. A design where the model queries freely, or reasons from its own knowledge, offers no such trail.

---

## Schema changes

### Enums

`schema.ts`:

```ts
export const claimVerdictEnum = pgEnum("claim_verdict", [
  "corroborated",
  "partially_corroborated",
  "unsupported",
  "contradicted",
  "not_verifiable",
]);
```

`src/lib/enums/claims.ts` (alongside `ClaimType` and `ClaimVerifiability` from PR 04):

```ts
/** Adjudicated relationship between a claim and its gathered evidence. */
export enum ClaimVerdict {
  /** Evidence directly and substantially supports the claim. */
  Corroborated = "corroborated",
  /** Evidence supports part of the claim, or supports it weakly. */
  PartiallyCorroborated = "partially_corroborated",
  /** No evidence either way. Neutral — never a penalty. */
  Unsupported = "unsupported",
  /** Evidence positively conflicts with the claim. */
  Contradicted = "contradicted",
  /** No available source could settle this claim. Excluded from scoring. */
  NotVerifiable = "not_verifiable",
}
```

### Table

```ts
export const claimEvidence = pgTable(
  "claim_evidence",
  {
    id: text("id").primaryKey(),
    profileClaimId: text("profile_claim_id")
      .notNull()
      .references(() => profileClaim.id, { onDelete: "cascade" }),
    verdict: claimVerdictEnum("verdict").notNull(),
    confidence: real("confidence").notNull(),
    rationale: text("rationale").notNull(),
    evidenceSnapshot: jsonb("evidence_snapshot").notNull(),
    citedRepositoryIds: text("cited_repository_ids").array().notNull().default([]),
    citedCommitIds: text("cited_commit_ids").array().notNull().default([]),
    adjudicatedAt: timestamp("adjudicated_at").notNull().defaultNow(),
    evidenceVersion: integer("evidence_version").notNull(),
    modelId: text("model_id").notNull(),
    // Nullable: OpenRouter's `provider` field is an extension rather than a
    // guarantee, and a placeholder would be a fabricated row in an audit table.
    providerSlug: text("provider_slug"),
  },
  (table) => [
    uniqueIndex("claim_evidence_claim_version_idx").on(
      table.profileClaimId,
      table.evidenceVersion,
    ),
    index("claim_evidence_verdict_idx").on(table.verdict),
  ],
);
```

**`evidenceSnapshot` stores the exact evidence bundle the model saw.** This is not redundant with the cited IDs. When a verdict is later disputed, "what did the model actually have in front of it" is the first question, and the underlying GitHub data will have changed by then. Without a snapshot the judgement is unreproducible.

**`evidenceVersion`** increments when the gathering logic changes. Old verdicts stay readable while a new version backfills, mirroring `embeddingVersion` in PR 05.

**No `quantization` column.** OpenRouter reports quantization on `GET /api/v1/generation`, never on the chat completion itself, so populating it would cost a second HTTP round trip per adjudication for audit metadata. The guarantee already comes from `OPENROUTER_PROVIDER_PREFERENCES.quantizations` being enforced by the router under `require_parameters: true`. A permanently-null column would be a false audit signal, so the column and its verification step are both dropped.

**Verdicts survive a resume re-parse for as long as the claim does.** `profileClaimId` cascades on delete, but a claim is now identified by a `contentHash` over every field an evidence gatherer can read, so a re-parse that restates a claim upserts its existing row and keeps the verdict. Change any of those fields and it is a new row with no verdict, which is correct — it is a different claim. "Re-run with unchanged evidence, confirm verdicts are stable" therefore holds across a re-upload, not just within one.

---

## Files added / changed

| Path | Change |
|---|---|
| `src/server/db/schema.ts` | `claim_evidence`, `claimVerdictEnum` |
| `src/lib/enums/claims.ts` | `ClaimVerdict` |
| `src/lib/schemas.ts` | `claimAdjudicationSchema` |
| `src/lib/types/claims.ts` | `ClaimEvidenceBundle` and per-source evidence types |
| `src/server/services/verification/gather-claim-evidence.ts` | **new** |
| `src/server/services/verification/adjudicate-claim.ts` | **new** |
| `src/server/services/verification/store-claim-verdicts.ts` | **new** |
| `src/server/services/verification/list-claims-to-verify.ts` | **new** |
| `src/server/services/verification/find-claim-verdicts.ts` | **new** — the dashboard read model |
| `src/server/services/verification/helpers.ts` | **new** |
| `src/lib/helpers/verification/*.ts` | **new** — pure corpus, gatherers, rubric, citations |
| `workers/workflows/verification/verify-profile-claims.ts` | **new** |
| `workers/activities/verification/*.ts` | **new** |
| `src/lib/constants/verification.ts` | **new** — thresholds, rubric version |
| `src/app/dashboard/components/claim-verdicts-card.tsx` | **new** — candidate-facing progress and citations |
| `src/lib/types/ai.ts`, `src/server/ai/structured-completion.ts` | surface `cachedPromptTokens` so the rubric cache is measurable |
| `src/server/db/schema.ts` | also `githubRepository.commitHistoryTruncated`, `githubAccount.repositoryListTruncated` |

---

## Phase 1 — evidence gathering

One gatherer per evidence source. Adding a source (demo captures, Stack Overflow) means adding a gatherer, not touching adjudication. This is **Seam 2** of the extensibility contract.

Gatherers are plain Drizzle queries in a framework-agnostic service — no Zod, no `getUser()`, no `server-only`, so Inngest workers can import them.

Dispatch on `claimType`:

| Claim type | Evidence gathered |
|---|---|
| `technology` | Language bytes for the subject; commits in repos using it, in and out of range; first and most recent use; repos where it is primary |
| `ownership` | Repos owned vs contributed to; whether a named library exists **in the candidate's own corpus**; stars; sustained solo commit patterns |
| `domain` | Repo names, descriptions, and topics matched against domain terms; commit-message term frequency |
| `role_seniority` | Commit volume and consistency over the range; repo ownership; breadth across repos; activity in others' repos |
| `scale` / `outcome` | **Nothing — never adjudicated.** Marked `NotVerifiable` in PR 04. |

Every gatherer must return **both supporting and undercutting facts**. This is easy to get wrong and it matters enormously.

For a claim of Go use in 2022–2024, `goCommitsOutOfRange` and `firstGoCommit` are not decoration. If all 1,617 Go commits fall in 2019–2021 and there are zero in the claimed window, that is the difference between `Corroborated` and `Contradicted`. A gatherer that returned only confirming evidence would make `Contradicted` unreachable, and the system could then only ever agree with the resume — an expensive way to build a rubber stamp.

**Absence must be explicit.** `goCommitsInRange: 0` is a fact. A missing key is ambiguous. Always emit the field.

**Two limits the gatherers cannot exceed, and say so rather than paper over.** Ownership can only ask whether a named library exists *in the candidate's own corpus* — PR 02 ingests only repos they are affiliated with, and a global existence check needs a network call, which would break "Phase 1 is deterministic SQL". And commit counts for a technology are attributed by the languages a repository is measured in *at HEAD*, never per commit: no per-file history is ingested, so a repository that changed language mid-period reports all of it under the current one. The rubric states this outright, because a model reading `goCommitsInRange: 412` as per-commit truth is the largest single source of false `Contradicted` — the metric that matters most.

Apply PR 02's exclusions: `exclusionReason IS NULL`, no forks. Candidate authorship needs no predicate — PR 02 filters on author server-side and asserts it at ingest, so every row in `github_commit` is already candidate-authored. Report the excluded count alongside the included one — a claim backed by 400 commits of which 380 were excluded is a meaningfully different picture.

Report truncation too. PR 02 caps commit sync at 100 repositories and 1,000 commits each, and capped data is indistinguishable from absent data unless the bundle says so. A gatherer that silently omits this hands the model an absence where there was really a limit, which is exactly what rule 3 exists to prevent.

PR 02 only `console.warn`s its caps, so this PR persists two booleans — `githubRepository.commitHistoryTruncated` and `githubAccount.repositoryListTruncated` — set where those warnings already fire. Without them three facts would be guesses: whether a repository sitting on exactly 1,000 commits was cut or merely has 1,000, whether the page guard fired, and whether repository *metadata* was truncated past the 500-repository ceiling, which is otherwise entirely invisible.

Private repositories are counted in coverage and excluded from facts and citations. A verdict has to rest on rows a disputing party can be shown, so an unviewable repository can never corroborate anything — but "14 private repositories we cannot read" is exactly the fact that tells the model absence is expected here, which is what keeps rule 3 honest for a candidate whose work is all behind an NDA.

---

## Phase 2 — adjudication

One call per claim, structured output, cached rubric.

```ts
const adjudication = await createStructuredCompletion({
  model: MODEL_CLAIM_ADJUDICATION,
  schema: claimAdjudicationSchema,
  schemaName: "claim_adjudication",
  reasoning: { effort: "high" },
  messages: [
    { role: "system", content: ADJUDICATION_RUBRIC },
    { role: "user", content: buildAdjudicationPrompt({ claim, evidence }) },
  ],
});
```

The rubric is byte-identical across every claim and every candidate, so it caches automatically on Moonshot, Z.AI, and DeepSeek — the rubric-first message order is all that is required. Verify with `usage.prompt_tokens_details.cached_tokens` on the second call rather than assuming; with ~20 adjudications per candidate this is the pipeline's highest-leverage cache, and a silent miss roughly doubles ingestion input cost.

**Record what produced the verdict.** The response's `model` field and OpenRouter's provider metadata go into the provenance columns below. Under dynamic routing, "which model decided this" is no longer inferable from config — two adjudications a minute apart can be served by different providers at different quantizations.

### The rubric

Five rules, and rules 2 and 3 are the ones that carry the product's integrity.

**1. Judge only the evidence provided.** No outside knowledge about companies, technologies, or what is typical. If the bundle does not contain it, it does not exist.

**2. `Unsupported` is the honest default, and it is neutral.** Most professional work is in private repositories we will never see. Absence of evidence is expected, not suspicious. `Unsupported` means *we could not check this*, and the scoring model in PR 08 treats it as exactly zero — no reward, no penalty.

**3. `Contradicted` requires positive conflicting evidence.** Never absence. The bar is evidence that actively conflicts — claiming Go in 2022–2024 when the candidate's only Go activity ended in 2019 and the window shows sustained work in an unrelated stack. "No Go found" is `Unsupported`. This distinction is the entire fairness guarantee, and it lives here.

**4. Confidence reflects evidence strength, not verdict strength.** `Unsupported` with high confidence is coherent and common: we are confident we cannot check this.

**5. Cite what you used** — for the verdicts that rest on positive evidence. `Corroborated`, `PartiallyCorroborated`, and `Contradicted` must each cite at least one row, and an uncited one is rejected at validation. **`Unsupported` is exempt, by design:** it is *by definition* the verdict reached when there was nothing to cite, and demanding a citation there would make the model attach an irrelevant repository to justify silence — corrupting the most common verdict of the five.

The model cites **1-based numbers written on the evidence tags**, never row IDs. This mirrors `experienceNumber` in PR 04 and its stated reason: a model asked to transcribe a UUID eventually flips a nibble, producing a well-formed ID that resolves to nothing. With ordinals the IDs written to `citedRepositoryIds` come from the server's own bundle index, so "every cited ID exists" is true by construction rather than by a check.

### Worked examples

| Claim | Evidence | Verdict | Why |
|---|---|---|---|
| Go, 2022–2024 | 1.8 MB Go, 412 commits in range across 7 repos | `Corroborated` | Direct, substantial, in-window |
| Go, 2022–2024 | 0 commits in range; 1,205 Go commits all before 2020 | `Contradicted` | Positive conflict — activity exists but not when claimed |
| Go, 2022–2024 | No Go anywhere; 11 public repos, all TypeScript | `Unsupported` | Absence only. Their Go work is plausibly private. **Not a penalty.** |
| Kubernetes, 2022–2024 | No repo measured in a K8s-adjacent language; 3 repos naming Docker or Helm in topics and descriptions | `PartiallyCorroborated` | Adjacent infrastructure signal, short of the claim |
| "Reduced p99 latency 40%" | — | `NotVerifiable` | Skipped entirely; no call made |
| Open-sourced a rate-limiting library | Public repo `acme/ratelimit`, 340 stars, candidate is primary author | `Corroborated` | Directly checkable and checked |

Row three is the one to hold onto. It is the most common case in practice, and reading it as doubt rather than as silence would break the product.

---

## Workflow

```text
workers/workflows/verification/verify-profile-claims.ts   id: "verification-verify-profile-claims"
  step.run("load-claims-to-verify")      → stale claims only; skip not_verifiable
  for each claim:
    step.run("adjudicate-<claimId>")     → gather (SQL) → adjudicate (LLM) → persist
```

Triggered by `INNGEST_EVENT_CLAIMS_VERIFY` after either a resume parse (new claims) or a GitHub sync (new evidence). A GitHub resync must re-adjudicate existing claims — evidence changes, so verdicts must be allowed to change.

**Gathering and persistence live inside the per-claim step**, not in global steps either side of the fan-out. Inngest caps the *sum* of a run's step outputs at 4 MiB, and sixty bundles crossing that boundary twice would approach it; a single terminal persist step would also lose every verdict already paid for when one claim fails late. Building the bundle in the same call that makes the completion and writes the row is additionally what makes `evidenceSnapshot` provably the bytes the model saw, rather than a copy that has been through a JSON round trip. The cost is reloading the corpus per claim — a handful of indexed queries against a high-reasoning completion.

**Idempotency is a staleness predicate, not event deduplication.** The load step returns only claims with no `claim_evidence` row at the current `evidenceVersion` whose `adjudicatedAt` is at or after `greatest(profileClaim.createdAt, githubAccount.lastSyncedAt)`. Using columns that already exist this makes a duplicate trigger cost one query, makes a resync re-adjudicate everything so an `Unsupported` can upgrade, and makes a version bump a backfill beside the live verdicts.

A send id keyed on candidate + evidence version would be *wrong*: that key is constant for months while Inngest's dedup window is 24 hours, so a resume uploaded hours after a sync would have its verification silently dropped, permanently leaving the new claims unadjudicated. The send id is keyed on the triggering event instead, which collapses only a retried tail. Concurrency `1` per candidate plus `cancelOn` handles the separate in-flight problem — `cancelOn` is safe only because each verdict is written by its own step, so a cancelled run's finished work survives.

**Nothing is adjudicated without a synced account.** Otherwise every verdict is `Unsupported` meaning "we never looked" rather than "we looked and found nothing" — twenty completions spent recording twenty lies.

**Claims per run are capped.** Extraction emits up to 15 claims per experience, so eight roles reaches 120 high-reasoning completions for one candidate. The cap reports what it deferred.

**Backfill runs as concurrency-controlled Inngest fan-out, not a batch API.** OpenRouter exposes `:batch` model variants, but they are priced *higher* than the standard endpoints — there is no batch discount to plan around. Backfill is therefore the same call path as the live path, bounded by an Inngest concurrency limit so a large backfill cannot starve live ingestion of provider quota.

Set that limit explicitly. Adjudication is the pipeline's highest-volume LLM stage (~20 calls per candidate), and an unbounded backfill across a few thousand candidates will hit provider rate limits and start failing steps.

One shared limit only *partly* solves this: a backfill of a few thousand candidates saturates every slot and live ingestion queues behind it. Fully separating the two needs a distinct function id or Inngest priority for the backfill path, which is out of scope here.

---

## Key decisions

**Deterministic gathering, model adjudication.** The core split. See above.

**Snapshot the evidence, and record the model.** Verdicts must be reproducible after the underlying data moves — and under dynamic routing, after the model that produced them has been swapped. `evidenceSnapshot` captures what the model saw; `modelId`/`providerSlug`/`quantization` capture what did the seeing. Together they make a disputed verdict fully reconstructable, which is the difference between an audit trail and a plausible story.

**`NotVerifiable` claims are never sent to the model.** Saves tokens, and more importantly makes it structurally impossible to produce a false `Unsupported` on something that was never checkable.

**One call per claim rather than one per candidate.** More calls, but each verdict is independently attributable and independently retryable, and a batch failure does not lose a whole profile. Cache hits on the shared rubric make the cost difference smaller than it looks.

---

## Rejected alternatives

- **Give the model tool access to query the database itself.** Rejected: the audit trail is the product. A model that chooses its own queries can select evidence that fits a conclusion, and reproducing a verdict becomes impossible.
- **Pure rules, no LLM.** Genuinely tempting — deterministic, free, fast. Rejected because claims are natural language with enormous variety; the mapping from "rebuilt the payments pipeline" to the right evidence query is precisely the fuzzy step rules are bad at. Rules do the gathering; judgement needs the model.
- **A single call adjudicating all of a candidate's claims at once.** Cheaper, but verdicts become entangled — the model's read on one claim colours its read on the next, and one malformed output loses the whole profile.
- **A numeric truthfulness score instead of a verdict enum.** Rejected: a score invites averaging, and averaging destroys the `Unsupported`/`Contradicted` distinction that the fairness constraint depends on.

---

## Verification

1. Seed a candidate whose resume matches their GitHub; confirm `Corroborated` with cited repos.
2. Seed a candidate claiming a language with zero public trace; confirm `Unsupported`, **not** `Contradicted`. Regression-test this — it is the failure mode with real human cost.
3. Seed a claimed window where activity exists only outside it; confirm `Contradicted`.
4. Confirm no `scale` or `outcome` claim ever reaches the model.
5. Confirm every `Corroborated`, `PartiallyCorroborated`, and `Contradicted` verdict cites at least one row, and that every cited ID exists. **This is machine-checkable and becomes a hard model-promotion gate in `10` — published benchmarks flag citation rigor as where open-weight models most often trail, and this measures it directly with no human review.** `Unsupported` is excluded from the denominator: it has nothing to cite.
6. Confirm `modelId` is populated on every verdict, and `providerSlug` wherever OpenRouter returned one. Quantization is not readable from a chat completion, so it is not recorded and not checked here — the guarantee is enforced by the provider preferences at request time.
7. Re-run with unchanged evidence; confirm verdicts are stable (no unique-index violation, no verdict churn).
8. Add GitHub activity that corroborates a previously-`Unsupported` claim; resync; confirm the verdict upgrades.
9. Confirm `usage.prompt_tokens_details.cached_tokens > 0` on the second adjudication.
10. Feed a malformed-schema response deliberately (point at a model without `json_schema` support) and confirm `structured-completion.ts` retries and then throws, rather than persisting a partial verdict.
11. Hand-review 50 verdicts. Track **false-`Contradicted` rate specifically** — it is the metric that matters most, because that is the one that unfairly harms a real person.

---

## Open questions

- **Can a candidate contest a verdict?** They will, and often correctly — "that work is private" is a complete and valid explanation. Needs a design that admits appeals without becoming a channel for laundering unverified claims into verified ones.
- **Do candidates see their verdicts before recruiters do?** Strong argument for yes: it lets them correct a misparsed resume. It also makes verdicts contestable, which is a product decision as much as an engineering one.
- **How stale may a verdict be when a recruiter sees it?** Verdicts are computed at ingest. Without a resync cadence, a recruiter can see a months-old judgement. Show `adjudicatedAt` in the UI at minimum.
- **Should confidence decay with evidence age?** A verdict from a year-stale sync is weaker than a fresh one, and nothing currently expresses that.
- **Should a model change invalidate existing verdicts?** `evidenceVersion` handles rubric and gathering changes, but a verdict produced by a since-replaced model is arguably as stale as one produced from since-changed evidence. Cheapest honest option: surface `modelId` in the evidence drawer and let a reviewer judge. Most rigorous: treat the model ID as part of the version key and re-adjudicate on change — which is correct but makes every model swap a full backfill.
