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
    providerSlug: text("provider_slug").notNull(),
    quantization: text("quantization"),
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

---

## Files added / changed

| Path | Change |
|---|---|
| `src/server/db/schema.ts` | `claim_evidence`, `claimVerdictEnum` |
| `src/lib/enums/claims.ts` | `ClaimVerdict` |
| `src/lib/schemas.ts` | `claimAdjudicationSchema` |
| `src/lib/types/claims.ts` | `ClaimEvidenceBundle` and per-source evidence types |
| `src/server/services/verification/gather-github-evidence.ts` | **new** |
| `src/server/services/verification/adjudicate-claim.ts` | **new** |
| `src/server/services/verification/helpers.ts` | **new** |
| `workers/workflows/verification/verify-profile-claims.ts` | **new** |
| `workers/activities/verification/*.ts` | **new** |
| `src/lib/constants/verification.ts` | **new** — thresholds, rubric version |

---

## Phase 1 — evidence gathering

One gatherer per evidence source. Adding a source (demo captures, Stack Overflow) means adding a gatherer, not touching adjudication. This is **Seam 2** of the extensibility contract.

Gatherers are plain Drizzle queries in a framework-agnostic service — no Zod, no `getUser()`, no `server-only`, so Inngest workers can import them.

Dispatch on `claimType`:

| Claim type | Evidence gathered |
|---|---|
| `technology` | Language bytes for the subject; commits in repos using it, in and out of range; first and most recent use; repos where it is primary |
| `ownership` | Repos owned vs contributed to; whether a named library exists publicly; stars; sustained solo commit patterns |
| `domain` | Repo names, descriptions, and topics matched against domain terms; commit-message term frequency |
| `role_seniority` | Commit volume and consistency over the range; repo ownership; breadth across repos; activity in others' repos |
| `scale` / `outcome` | **Nothing — never adjudicated.** Marked `NotVerifiable` in PR 04. |

Every gatherer must return **both supporting and undercutting facts**. This is easy to get wrong and it matters enormously.

For a claim of Go use in 2022–2024, `goCommitsOutOfRange` and `firstGoCommit` are not decoration. If all 1,617 Go commits fall in 2019–2021 and there are zero in the claimed window, that is the difference between `Corroborated` and `Contradicted`. A gatherer that returned only confirming evidence would make `Contradicted` unreachable, and the system could then only ever agree with the resume — an expensive way to build a rubber stamp.

**Absence must be explicit.** `goCommitsInRange: 0` is a fact. A missing key is ambiguous. Always emit the field.

Apply PR 02's exclusions: `exclusionReason IS NULL`, no forks. Candidate authorship needs no predicate — PR 02 filters on author server-side and asserts it at ingest, so every row in `github_commit` is already candidate-authored. Report the excluded count alongside the included one — a claim backed by 400 commits of which 380 were excluded is a meaningfully different picture.

Report truncation too. PR 02 caps commit sync at 100 repositories and 1,000 commits each, and capped data is indistinguishable from absent data unless the bundle says so. A gatherer that silently omits this hands the model an absence where there was really a limit, which is exactly what rule 3 exists to prevent.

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

**5. Cite what you used.** Every verdict returns the repository and commit IDs it rested on. An uncited verdict is unusable in the UI and gets rejected at validation.

### Worked examples

| Claim | Evidence | Verdict | Why |
|---|---|---|---|
| Go, 2022–2024 | 1.8 MB Go, 412 commits in range across 7 repos | `Corroborated` | Direct, substantial, in-window |
| Go, 2022–2024 | 0 commits in range; 1,205 Go commits all before 2020 | `Contradicted` | Positive conflict — activity exists but not when claimed |
| Go, 2022–2024 | No Go anywhere; 11 public repos, all TypeScript | `Unsupported` | Absence only. Their Go work is plausibly private. **Not a penalty.** |
| Kubernetes, 2022–2024 | No K8s repos; 3 repos with `Dockerfile` and `helm/` | `PartiallyCorroborated` | Adjacent infrastructure signal, short of the claim |
| "Reduced p99 latency 40%" | — | `NotVerifiable` | Skipped entirely; no call made |
| Open-sourced a rate-limiting library | Public repo `acme/ratelimit`, 340 stars, candidate is primary author | `Corroborated` | Directly checkable and checked |

Row three is the one to hold onto. It is the most common case in practice, and reading it as doubt rather than as silence would break the product.

---

## Workflow

```text
workers/workflows/verification/verify-profile-claims.ts   id: "verification-verify-profile-claims"
  step.run("load-verifiable-claims")     → skip not_verifiable
  step.run("gather-evidence")            → SQL, all claims at once
  for each claim:
    step.run("adjudicate-<n>")           → LLM, schema-validated
  step.run("persist-verdicts")           → one transaction
```

Triggered by `INNGEST_EVENT_CLAIMS_VERIFY` after either a resume parse (new claims) or a GitHub sync (new evidence). A GitHub resync must re-adjudicate existing claims — evidence changes, so verdicts must be allowed to change.

Deduplicate with a stable `inngest.send({ id })` keyed on candidate + evidence version, so a resync and a resume update landing together do not adjudicate everything twice.

**Backfill runs as concurrency-controlled Inngest fan-out, not a batch API.** OpenRouter exposes `:batch` model variants, but they are priced *higher* than the standard endpoints — there is no batch discount to plan around. Backfill is therefore the same call path as the live path, bounded by an Inngest concurrency limit so a large backfill cannot starve live ingestion of provider quota.

Set that limit explicitly. Adjudication is the pipeline's highest-volume LLM stage (~20 calls per candidate), and an unbounded backfill across a few thousand candidates will hit provider rate limits and start failing steps.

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
5. Confirm every non-`NotVerifiable` verdict cites at least one row, and that every cited ID exists. **This is machine-checkable and becomes a hard model-promotion gate in `10` — published benchmarks flag citation rigor as where open-weight models most often trail, and this measures it directly with no human review.**
6. Confirm `modelId`, `providerSlug`, and `quantization` are populated on every verdict, and that they match what the provider preferences should have permitted. A verdict recorded at `int4` means the quantization filter is not being applied.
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
