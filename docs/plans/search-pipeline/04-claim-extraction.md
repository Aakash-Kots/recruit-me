# 04 — Claim Extraction

## Goal

Decompose resume prose into **atomic, individually checkable claims**, and honestly label which of them our data could ever verify.

## Depends on

`03-resume-ingestion.md`.

---

## Why this PR carries more weight than its size suggests

PR 06 adjudicates claims. It can only be as good as the claims it is handed.

A vague claim produces a meaningless verdict. "Experienced full-stack developer" cannot be corroborated or contradicted by anything — any verdict attached to it is noise dressed as signal. A compound claim produces a *wrong* verdict: "built a Go payments service handling 5,000 rps" is two claims, and the evidence strongly supports one while saying nothing at all about the other. Adjudicated as a unit, it comes back `Unsupported`, and a true statement about the candidate's Go experience has been buried.

**Atomicity is what makes verification meaningful.** Get it wrong here and every downstream stage inherits the error.

---

## Schema changes

### Enums

`schema.ts`:

```ts
export const claimTypeEnum = pgEnum("claim_type", [
  "technology",
  "role_seniority",
  "ownership",
  "scale",
  "outcome",
  "domain",
]);

export const claimVerifiabilityEnum = pgEnum("claim_verifiability", [
  "verifiable",
  "partially_verifiable",
  "not_verifiable",
]);
```

`src/lib/enums/claims.ts`:

```ts
/** What kind of assertion a claim makes. */
export enum ClaimType {
  Technology = "technology",
  RoleSeniority = "role_seniority",
  Ownership = "ownership",
  Scale = "scale",
  Outcome = "outcome",
  Domain = "domain",
}

/** Whether available evidence sources could ever settle this claim. */
export enum ClaimVerifiability {
  Verifiable = "verifiable",
  PartiallyVerifiable = "partially_verifiable",
  NotVerifiable = "not_verifiable",
}
```

### Table

```ts
export const profileClaim = pgTable(
  "profile_claim",
  {
    id: text("id").primaryKey(),
    candidateProfileId: text("candidate_profile_id")
      .notNull()
      .references(() => candidateProfile.id, { onDelete: "cascade" }),
    resumeExperienceId: text("resume_experience_id").references(
      () => resumeExperience.id,
      { onDelete: "cascade" },
    ),
    claimType: claimTypeEnum("claim_type").notNull(),
    verifiability: claimVerifiabilityEnum("verifiability").notNull(),
    statement: text("statement").notNull(),
    subject: text("subject").notNull(),
    normalizedSubject: text("normalized_subject").notNull(),
    assertedFrom: timestamp("asserted_from"),
    assertedUntil: timestamp("asserted_until"),
    sourceQuote: text("source_quote").notNull(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (table) => [
    index("profile_claim_candidate_idx").on(table.candidateProfileId),
    index("profile_claim_normalized_subject_idx").on(table.normalizedSubject),
  ],
);
```

Field notes:

- **`subject` / `normalizedSubject`** — the thing the claim is about (`Go`, `Kubernetes`, `Staff Engineer`). Normalized via the same alias map as `resumeSkill.normalizedName` so it joins against GitHub language names.
- **`sourceQuote`** — the verbatim resume span the claim came from. Non-negotiable: it is what lets a candidate see *why* the system thinks they claimed something, and it is the first thing to check when a verdict looks wrong.
- **`assertedFrom` / `assertedUntil`** — nullable, inherited from the experience. Null means "no stated period," which changes what evidence is relevant.
- **`resumeExperienceId` is nullable** — some claims come from a summary or skills section rather than a specific role.

---

## Files added / changed

| Path | Change |
|---|---|
| `src/server/db/schema.ts` | `profile_claim`, two enums |
| `src/lib/enums/claims.ts` | **new** |
| `src/lib/schemas.ts` | `extractedClaimsSchema` |
| `src/server/services/claims/extract-claims.ts` | **new** |
| `src/server/services/claims/helpers.ts` | **new** — subject normalization |
| `workers/workflows/claims/extract-profile-claims.ts` | **new** |
| `workers/activities/claims/*.ts` | **new** |
| `src/lib/constants/claims.ts` | **new** — subject alias map, extraction limits |

---

## The extraction rubric

This is the substance of the PR. The prompt is the deliverable; treat it as code and version it.

### Rule 1 — one assertion per claim

Split anything compound.

> "Led a team of 6 building Go microservices on Kubernetes handling 5k rps"

becomes:

| Type | Subject | Statement |
|---|---|---|
| `ownership` | team leadership | Led a team of 6 engineers |
| `technology` | Go | Built services in Go |
| `technology` | Kubernetes | Deployed and operated on Kubernetes |
| `scale` | throughput | Systems handled ~5,000 requests per second |

Four claims, four independent verdicts. The Go claim can be strongly corroborated while the throughput claim stays `NotVerifiable`, and the recruiter sees both honestly.

### Rule 2 — label verifiability at extraction time, not adjudication time

This is the rule that prevents PR 06 from manufacturing false verdicts.

| Verifiability | Meaning | Examples |
|---|---|---|
| `verifiable` | Available evidence could plausibly settle it | Language use, repo ownership, activity in a date range, open-source contribution |
| `partially_verifiable` | Evidence can support but not confirm | Seniority (commit patterns hint at it, cannot prove a title), domain expertise |
| `not_verifiable` | No available source could ever speak to it | Team size, revenue impact, latency numbers, promotions, internal tooling, anything private |

`not_verifiable` claims are **stored but never adjudicated**. They still matter — they carry real semantic content for retrieval — but PR 06 skips them entirely, and PR 08 never scores them.

Without this label, the adjudicator is handed "reduced p99 latency by 40%", finds no evidence, and returns `Unsupported`. That verdict is *false*: the claim was never checkable. Repeated across a resume, it manufactures a pattern of doubt out of nothing but our own blind spots. This is the fairness constraint from the README, enforced at its source.

### Rule 3 — extract only what was actually claimed

No inference beyond the text. If the resume says "worked with the data team," that is not a claim to Python. If it lists Kafka under skills, that is a weaker claim than "built Kafka consumers processing X" — the prompt should preserve that difference in `statement` rather than flattening both to "knows Kafka."

### Rule 4 — inherit the time range, and mark when there isn't one

Claims from an experience row inherit its dates. A skills-section claim with no associated role has null dates, which tells PR 06 to search the candidate's whole history rather than a window.

### Worked example

Input:

> **Senior Backend Engineer, Acme Corp** — Jan 2022 to Mar 2024
> Rebuilt the payments pipeline in Go, cutting settlement time from 4 hours to 12 minutes. Mentored 3 junior engineers. Open-sourced our rate-limiting library.

Output:

| Type | Subject | Verifiability | Range | Reasoning |
|---|---|---|---|---|
| `role_seniority` | Senior Backend Engineer | `partially_verifiable` | 2022-01 → 2024-03 | Commit patterns and repo ownership hint at seniority; the title itself is unprovable |
| `technology` | Go | `verifiable` | 2022-01 → 2024-03 | Directly checkable against language bytes and commits in range |
| `domain` | payments | `partially_verifiable` | 2022-01 → 2024-03 | Repo names, topics, and commit messages may indicate it |
| `outcome` | settlement latency | `not_verifiable` | 2022-01 → 2024-03 | Internal metric; nothing public could show this |
| `ownership` | mentorship | `not_verifiable` | 2022-01 → 2024-03 | Not visible in any available source |
| `ownership` | open-source library | `verifiable` | 2022-01 → 2024-03 | A public repo either exists or does not |

Six claims from three sentences. Two are strongly checkable, two are hints, two are unknowable — and the system says so rather than guessing.

---

## Extraction call

```ts
const claims = await createStructuredCompletion({
  model: MODEL_CLAIM_EXTRACTION,
  schema: extractedClaimsSchema,
  schemaName: "extracted_claims",
  reasoning: { effort: "high" },
  messages: [
    { role: "system", content: CLAIM_EXTRACTION_RUBRIC },
    { role: "user", content: buildClaimExtractionPrompt(resume) },
  ],
});
```

`effort: "high"` because this is offline and decomposition quality determines everything downstream. This is the wrong place to save tokens.

The rubric goes first, in the system message, because it is byte-identical across every candidate. Moonshot, Z.AI, and DeepSeek all cache automatically on OpenRouter — no `cache_control` breakpoints and no minimum-prefix rule — so a stable prefix is all that is required. Confirm it is working by checking `usage.prompt_tokens_details.cached_tokens` on the second call rather than assuming; a rubric edit between calls silently invalidates the prefix.

Re-extraction is idempotent: delete and rewrite this candidate's claims in one transaction rather than appending, or repeated runs will accumulate near-duplicates.

---

## Key decisions

**Verifiability is assigned at extraction, not adjudication.** The extractor sees the claim in its resume context and can judge checkability; the adjudicator sees only a claim and a pile of evidence, and absence of evidence is indistinguishable from absence of checkability. See Rule 2.

**`sourceQuote` is mandatory.** Auditability, and the fastest debugging tool when a verdict looks wrong.

**Claims are stored even when not verifiable.** They are still good retrieval signal. Only scoring excludes them.

---

## Rejected alternatives

- **Skipping claims; embedding resume text and letting similarity carry verification.** Rejected: this is the entire differentiator. Similarity cannot distinguish "shipped Go in production" from "interested in learning Go" — they embed close together.
- **A fixed taxonomy of skills instead of free-text subjects.** Rejected: taxonomies go stale, and the long tail of technologies is where a specific search gets interesting. Normalization via alias map gets the join benefit without the ceiling.
- **Extracting claims from GitHub too.** Considered and deferred. GitHub is *evidence*, not assertion. Muddling the two would mean verifying GitHub against itself, which is circular.

---

## Verification

1. Run against 10 hand-labeled real resumes; compare extracted claims to a human decomposition. Track missed claims and invented claims separately — they have different causes and different fixes.
2. Confirm every compound sentence produces multiple claims.
3. Confirm no claim's `sourceQuote` is absent from the resume text (a cheap, exact check that catches hallucination).
4. Confirm outcome-style claims ("reduced latency by 40%") land as `not_verifiable`.
5. Confirm `Golang` and `Go` normalize identically.
6. Re-run extraction twice; confirm no duplicate accumulation.

---

## Open questions

- **How do we handle a claim the candidate disputes?** They may reasonably say "I did build that, it's just private." An override or annotation mechanism needs design — including how to prevent it becoming a way to launder unverified claims as verified.
- **Confidence on extraction itself, separate from adjudication confidence?** A claim extracted from ambiguous prose is shakier than one from an explicit statement, and that uncertainty is currently lost.
- **Does `not_verifiable` become verifiable when Phase 2 demo captures land?** "Built a real-time dashboard" is unverifiable from commits but very verifiable from an agent driving the live app. The enum may need to be per-claim-per-source rather than global.
