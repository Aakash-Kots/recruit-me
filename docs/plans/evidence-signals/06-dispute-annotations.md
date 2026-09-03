# 06 — Dispute annotations

## Goal

Let a candidate attach a short note to a verdict — "that work is private, under NDA at Acme"; "this was under a different GitHub account"; "the resume parser misread this" — that both they and recruiters see, without the note ever changing the verdict or the score.

This resolves the open question carried in both `04-claim-extraction.md` ("How do we handle a claim the candidate disputes?") and `06-claim-verification.md` ("Can a candidate contest a verdict?").

## Depends on

Nothing beyond the existing verification pipeline. This can land before or after any other doc in the series.

---

> **An annotation is Stated provenance. It informs a human; it never moves a verdict.**

The fairness invariant already says the pipeline must not punish silence. Its mirror is that the pipeline must not reward assertion. A candidate's explanation is context a recruiter can weigh with their own judgement, in the same place they see the verdict, the rationale, and the cited evidence. That is all it is.

---

## Scope

- **In:** one annotation per claim, with a reason and a body; write actions for the candidate; read path into both verdict surfaces; visible to recruiters beside the verdict.
- **Out:** any effect on adjudication, retrieval, ranking or scoring; withdrawing a claim (see "Rejected alternatives"); annotations on claims that have no verdict yet.

---

## Schema changes

### Enums

```ts
export const claimAnnotationReasonEnum = pgEnum("claim_annotation_reason", [
  "private_work",
  "different_account",
  "misparsed",
  "other",
]);
```

with the matching TS enum `ClaimAnnotationReason` in `src/lib/enums/claims.ts`, identical string values, edited in the same change.

### Tables

```ts
export const claimAnnotation = pgTable(
  "claim_annotation",
  {
    id: text("id").primaryKey().$defaultFn(() => crypto.randomUUID()),
    profileClaimId: text("profile_claim_id")
      .notNull()
      .unique()
      .references(() => profileClaim.id, { onDelete: "cascade" }),
    candidateProfileId: text("candidate_profile_id")
      .notNull()
      .references(() => candidateProfile.id, { onDelete: "cascade" }),
    reason: claimAnnotationReasonEnum("reason").notNull(),
    body: text("body").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
  },
);
```

`profileClaimId` is unique: one note per claim, edited in place. `candidateProfileId` is denormalized so the ownership check in the service is a single-row read and so a recruiter-side query can filter by profile without joining through the claim.

Cascading off `profile_claim` means a resume re-upload discards annotations along with the claims, for the same reason it discards verdicts: the claim the note was about no longer exists. That is recorded as the cost; see the open questions for a possible carry-over.

---

## Rules

- **Allowed on any claim that has a `claim_evidence` row at the current version.** A claim with no verdict has nothing to annotate; the write action rejects it with `ClaimNotVerifiedError`.
- **Body is plain text**, at most `CLAIM_ANNOTATION_BODY_LIMIT = 500` characters, rendered escaped, no links, no markdown. A note is a sentence or two, not a rebuttal essay.
- **Rendered as "Candidate's note"** with the reason label from `CLAIM_ANNOTATION_REASON_LABELS`, beside the verdict on the candidate's own `claim-verdicts-card.tsx` and on the recruiter's `candidate-detail-verdicts.tsx`. It is never shown on `candidate-card-verdicts.tsx` (the compact card): the compact view shows verdicts, the detail view shows context.
- **Not read by scoring, retrieval or reranking.** `compute-composite-score.ts`, `retrieve-candidates.ts`, `rerank-candidates.ts` do not change. Not rendered into the evidence bundle either: the model never sees it, so a note cannot steer a re-adjudication.

---

## Write path

- `claimAnnotationSchema` in `src/lib/schemas.ts`: `{ profileClaimId: z.string().min(1), reason: z.enum(ClaimAnnotationReason), body: z.string().trim().min(1).max(CLAIM_ANNOTATION_BODY_LIMIT) }`, with `ClaimAnnotationInput` derived by `z.infer`. A second schema, `removeClaimAnnotationSchema`, takes only `profileClaimId`.
- Actions `setClaimAnnotation` and `removeClaimAnnotation` in `src/app/dashboard/actions.ts`, both via `createAuthenticatedAction({ schema, handler })`.
- Service `setClaimAnnotation` in `src/server/services/verification/set-claim-annotation.ts`: resolves the caller's `candidate_profile`, loads the claim, throws `ClaimNotFoundError` when the claim does not exist **or belongs to another profile** (one error, so the response does not reveal which), throws `ClaimNotVerifiedError` when no current-version verdict exists, then upserts on `profileClaimId`. `removeClaimAnnotation` in the same folder deletes with the same ownership check.
- Both errors live in `src/lib/errors/claims.ts` alongside the existing claim errors.

## Read path

- `find-claim-verdicts.ts` (candidate view) and `load-claim-verdicts.ts` (search/recruiter view) each left-join `claim_annotation` on `profileClaimId` and select `reason`, `body`, `updatedAt`.
- `ClaimVerdictItem` and `SearchClaimVerdict` gain `annotation: ClaimAnnotationView | null`, where `ClaimAnnotationView` is `{ reason, body, updatedAtIso }` in `src/lib/types/claims.ts`.

---

## UI

- On `claim-verdicts-card.tsx`, each verdict row gains an *Add note* control (or *Edit note* when one exists) that opens a small inline form: a `Select` for the reason, a `Textarea` with the remaining-character count, save and remove buttons. Optimistic: the note renders immediately on save and rolls back on failure. All controls `cursor-pointer`.
- On `candidate-detail-verdicts.tsx`, an existing note renders read-only beneath the rationale as a labelled block: reason label, then body.
- Reason labels in `CLAIM_ANNOTATION_REASON_LABELS` in `src/lib/constants/claims.ts`, beside `CLAIM_VERDICT_LABELS`.

---

## Files added / changed

| Path | Change |
|---|---|
| `src/server/db/schema.ts` | Add `claim_annotation_reason` enum and `claim_annotation` table. |
| `src/lib/enums/claims.ts` | Add `ClaimAnnotationReason`. |
| `src/lib/constants/claims.ts` | Add `CLAIM_ANNOTATION_BODY_LIMIT`, `CLAIM_ANNOTATION_REASON_LABELS`. |
| `src/lib/types/claims.ts` | Add `ClaimAnnotationView`; `ClaimVerdictItem` gains `annotation`. |
| `src/lib/types/search.ts` | `SearchClaimVerdict` gains `annotation`. |
| `src/lib/schemas.ts` | Add `claimAnnotationSchema`, `removeClaimAnnotationSchema`. |
| `src/lib/errors/claims.ts` | Add `ClaimNotFoundError`, `ClaimNotVerifiedError`. |
| `src/server/services/verification/set-claim-annotation.ts` | **new** |
| `src/server/services/verification/remove-claim-annotation.ts` | **new** |
| `src/server/services/verification/find-claim-verdicts.ts` | Left join. |
| `src/server/services/search/load-claim-verdicts.ts` | Left join. |
| `src/app/dashboard/actions.ts` | Add the two actions. |
| `src/app/dashboard/resume/components/claim-verdicts-card.tsx` | Note form and display. |
| `src/app/dashboard/resume/components/claim-annotation-form.tsx` | **new** — the inline form, extracted so the card stays readable. |
| `src/app/dashboard/search/components/candidate-detail-verdicts.tsx` | Read-only note. |
| `tests/unit/verification/set-claim-annotation.test.ts` | **new** — if the ownership/verified checks are extracted into a pure guard; otherwise covered by the manual checks below. |

---

## Key decisions

- **One note per claim, upserted.** A thread is a support ticket. A single editable note keeps the surface honest: the latest thing the candidate said, with a timestamp.
- **Reason is an enum, body is free text.** The enum gives recruiters a scannable label and gives the platform labelled data (see open questions). The body carries whatever the enum cannot.
- **Cascade with the claim.** Keeping orphaned notes alive across a re-parse would attach yesterday's explanation to a claim that may no longer say the same thing.
- **The model never sees it.** Rendering the note into the bundle would let a candidate argue with the adjudicator, and a model that can be argued with can be gamed. Notes are for people.
- **Requires a verdict.** Annotating an `unverified` claim invites pre-emptive explanation of things nobody has questioned. The note exists to respond to a verdict.

---

## Rejected alternatives

- **Withdrawing a claim ("I never said that").** Removes a `contradicted` verdict on the candidate's say-so — exactly the laundering path the open question in `04-claim-extraction.md` warned about. `sourceQuote` already shows the recruiter what the resume said. A `misparsed` annotation beside that quote lets the recruiter judge for themselves, which is the honest version of a withdrawal.
- **Letting a `private_work` annotation upgrade `unsupported` to `partially_corroborated`.** Never. The whole series exists to widen what can be checked without widening what is taken on trust.
- **Recruiter-side replies or "resolved" flags.** A workflow, not a note. Belongs to `docs/ideas/02-hiring-pipeline.md` if anywhere.
- **Annotations on `profile_chunk` or on the resume itself.** Chunks are retrieval artifacts; the resume is the source. The verdict is the only thing a candidate has reason to respond to.

---

## Verification

1. Setting a note on a claim owned by another profile throws `ClaimNotFoundError`; the response does not distinguish "not yours" from "does not exist".
2. Setting a note on a claim with no current-version verdict throws `ClaimNotVerifiedError`.
3. Setting a note twice on the same claim updates the row (one row, new `updatedAt`); removing it deletes the row; removing a missing note is a no-op that still passes the ownership check.
4. A body over `CLAIM_ANNOTATION_BODY_LIMIT` is rejected by the schema before the service runs; a body containing HTML renders escaped on both surfaces.
5. Re-uploading a resume removes the notes with the claims.
6. With a note present, a search against the candidate returns the same composite score as without it (the leak test, run by hand against a seeded profile).
7. `bun run check` passes.

---

## Open questions

- **Should `misparsed` annotations feed back into extraction eval as labelled data?** Each one is a candidate saying "the extractor got this wrong" with the `sourceQuote` attached — the exact fixture `eval-claim-extraction.ts` would want. Export is a one-off script; the question is whether candidates should be told their note may be used that way.
- **Should a note survive a resume re-parse when the replacement claim has the same `normalizedSubject` and window?** The replacement is usually the same claim. Carrying the note over would be a small matching step in the extraction workflow, after claims are stored and before the old ones are deleted. Left out here to keep the cascade simple.
- **Do candidates see verdicts before recruiters do?** Still open from `06-claim-verification.md`. Annotations make the answer matter less: whichever order, the candidate can respond in place.
