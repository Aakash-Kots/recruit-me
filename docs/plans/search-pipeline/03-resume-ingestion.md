# 03 — Resume Ingestion

## Goal

Let a candidate upload a resume, store it, extract its text, and parse it into structured experience, skill, and education rows.

This is the *claim* side of the pipeline. PR 02 built the evidence side; PR 06 reconciles them.

## Depends on

`01-foundations.md` (profiles, typed Inngest).

Independent of PR 02 — these can be built in parallel.

---

## Storage

`src/server/storage.ts` already exports working `uploadObject` and `createSignedUrl` helpers against a service-role Supabase client. They have **zero call sites today** — this is their first consumer, so expect to find rough edges nobody has hit yet.

Two gaps to close here:

**The bucket does not exist.** There is no provisioning code and no bucket config in the repo. `SUPABASE_STORAGE_BUCKET` defaults to `"recruit-me"`, but nothing creates it. Create it manually in the Supabase dashboard and document that as a prerequisite alongside pgvector in PR 01.

**There are no RLS policies.** The bucket is reached with the service-role key, which bypasses RLS entirely. That is acceptable *only* while every access path is server-side and authorization is enforced in our code before calling the helper. Write that constraint down: resumes are personal documents, and the moment a signed URL leaks into a client-side path without an ownership check, we have an enumeration vulnerability.

Storage key convention — never trust the client-supplied filename:

```text
resumes/{candidateProfileId}/{resumeId}.{ext}
```

`uploadObject` passes `upsert: true`, so a re-upload under the same key overwrites. Generate a fresh `resumeId` per upload instead, so history is preserved and a bad parse can be compared against its predecessor.

---

## Schema changes

### Enums

`schema.ts`:

```ts
export const resumeParseStatusEnum = pgEnum("resume_parse_status", [
  "pending",
  "extracting",
  "parsing",
  "parsed",
  "failed",
]);
```

`src/lib/enums/resume.ts`:

```ts
/** Lifecycle of a resume from upload through structured parse. */
export enum ResumeParseStatus {
  Pending = "pending",
  Extracting = "extracting",
  Parsing = "parsing",
  Parsed = "parsed",
  Failed = "failed",
}
```

### Tables

```ts
export const resume = pgTable("resume", {
  id: text("id").primaryKey(),
  candidateProfileId: text("candidate_profile_id")
    .notNull()
    .references(() => candidateProfile.id, { onDelete: "cascade" }),
  storageKey: text("storage_key").notNull(),
  originalFilename: text("original_filename").notNull(),
  contentType: text("content_type").notNull(),
  byteSize: integer("byte_size").notNull(),
  extractedText: text("extracted_text"),
  parseStatus: resumeParseStatusEnum("parse_status").notNull().default("pending"),
  parseError: text("parse_error"),
  isActive: boolean("is_active").notNull().default(true),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export const resumeExperience = pgTable("resume_experience", {
  id: text("id").primaryKey(),
  resumeId: text("resume_id")
    .notNull()
    .references(() => resume.id, { onDelete: "cascade" }),
  companyName: text("company_name").notNull(),
  title: text("title").notNull(),
  startedOn: timestamp("started_on"),
  endedOn: timestamp("ended_on"),
  isCurrent: boolean("is_current").notNull().default(false),
  description: text("description"),
  displayOrder: integer("display_order").notNull().default(0),
});

export const resumeSkill = pgTable("resume_skill", {
  id: text("id").primaryKey(),
  resumeId: text("resume_id")
    .notNull()
    .references(() => resume.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  normalizedName: text("normalized_name").notNull(),
});

export const resumeEducation = pgTable("resume_education", {
  id: text("id").primaryKey(),
  resumeId: text("resume_id")
    .notNull()
    .references(() => resume.id, { onDelete: "cascade" }),
  institution: text("institution").notNull(),
  credential: text("credential"),
  fieldOfStudy: text("field_of_study"),
  startedOn: timestamp("started_on"),
  endedOn: timestamp("ended_on"),
});
```

Notes on shape:

**Dates are nullable.** Resumes say "2022 – Present", "Summer 2021", or nothing at all. A `notNull` date column would force the parser to invent values, and PR 06 would then verify claims against fabricated ranges. Nullable dates propagate honest uncertainty; PR 04 decides what an absent range means for verifiability.

**`extractedText` is kept on the resume row.** Re-parsing after a prompt improvement should not require re-downloading and re-extracting the PDF.

**`normalizedName` on skills** (lowercased, punctuation-stripped, alias-mapped) so `Golang`, `Go`, and `go` collapse. PR 06 joins on this against GitHub language names, which use GitHub's own spellings — the alias map is where `Golang → Go` and `C#` vs `CSharp` get reconciled.

---

## Files added / changed

| Path | Change |
|---|---|
| `src/server/db/schema.ts` | Four tables, one enum |
| `src/lib/enums/resume.ts` | **new** — `ResumeParseStatus` |
| `src/lib/schemas.ts` | `resumeUploadSchema`, `parsedResumeSchema` |
| `src/app/(dashboard)/profile/actions.ts` | **new** — upload action |
| `src/server/services/resume/` | **new** — `create-resume.ts`, `store-parsed-resume.ts`, `helpers.ts` |
| `workers/workflows/resume/parse-document.ts` | **new** |
| `workers/activities/resume/*.ts` | **new** — extract text, parse structure |
| `src/lib/constants/resume.ts` | **new** — size limit, accepted MIME types, skill alias map |

---

## Text extraction

Two paths, and the fallback matters more than it looks.

**Primary — programmatic extraction.** `unpdf` is the better default over `pdf-parse`: pure JS with no native bindings, actively maintained, and serverless-friendly. `pdf-parse` is effectively unmaintained and drags in a heavier dependency tree. For `.docx`, `mammoth`.

**Fallback — multimodal visual reading.** Programmatic extraction fails badly on a meaningful fraction of real resumes: scanned documents, multi-column layouts that interleave into nonsense, heavy tables, designer resumes that are effectively images. `z-ai/glm-5.3-flash` is natively multimodal, so it can read the rendered page directly rather than relying on the text layer.

This is why the resume-parse stage uses GLM-5.3-Flash rather than a text-only model: the same model handles both the clean path and the fallback, so there is no second integration and no second failure mode. Render the PDF pages to images and pass them as image content parts.

Trigger the fallback when the primary path returns text below a length threshold, or when the extracted text fails a coherence check (very low ratio of dictionary words to total tokens is a good signal for column-interleaving garbage). Record which path was used — parse quality differs, and PR 10 will want to segment metrics by it.

> Confirm before adding `unpdf` and `mammoth` — `CLAUDE.md` forbids installing packages without asking.

Enforce a file size limit and a MIME allowlist in the upload action, before the bytes reach storage.

---

## Structured parse

Extraction produces prose. This step turns prose into rows.

Use structured outputs so the shape is guaranteed rather than parsed out of free text:

```ts
const parsed = await createStructuredCompletion({
  model: MODEL_RESUME_PARSE,
  schema: parsedResumeSchema,
  schemaName: "parsed_resume",
  reasoning: { effort: "medium" },
  messages: [{ role: "user", content: buildResumeParsePrompt(extractedText) }],
});
```

`parsedResumeSchema` lives in `src/lib/schemas.ts` per the repo rule; the TS type is derived with `z.infer`, never hand-written.

Three instructions the prompt must carry, each corresponding to a failure that will otherwise show up downstream:

1. **Never infer a date that is not present.** Emit null. A hallucinated "2019–2022" becomes a verified-against-nothing claim in PR 06.
2. **Preserve the candidate's own wording in `description`.** PR 04 extracts claims from this text; paraphrasing loses the specific technical nouns that make claims checkable.
3. **Do not normalize job titles.** "Member of Technical Staff" should not become "Software Engineer." Seniority inference belongs in PR 04 where it is explicit and auditable, not silently in the parser.

The workflow mirrors PR 02's shape:

```text
workers/workflows/resume/parse-document.ts     id: "resume-parse-document"
  step.run("download-object")
  step.run("extract-text")            → primary, then fallback
  step.run("parse-structure")         → structured completion, schema-validated
  step.run("persist-parsed-resume")   → single transaction
  step.sendEvent("trigger-claims")    → INNGEST_EVENT_CLAIMS_VERIFY
  step.sendEvent("trigger-embed")     → INNGEST_EVENT_CHUNKS_EMBED
```

`persist-parsed-resume` writes experiences, skills, and education in **one transaction** via `db.transaction`, per `.claude/rules/database.md`. A half-written resume would produce a candidate whose claims reference experiences that do not exist.

---

## Key decisions

**Store raw text alongside structured rows.** Cheap, and it makes prompt iteration a re-parse instead of a re-ingest.

**Nullable dates rather than invented ones.** See above. This is the single most important honesty constraint in this PR.

**One resume row per upload, with `isActive`.** Resumes get updated. Keeping history lets us show a candidate why a verdict changed and lets us re-run an old parse against a new prompt for evaluation.

**Multimodal fallback rather than an OCR service.** Adding Tesseract or a cloud OCR dependency for the minority path is a lot of surface area for a path that also produces worse output — OCR returns characters, not structure, so a multi-column resume still interleaves. A multimodal model reads the page as a human would, and it is already the configured model for this stage.

---

## Rejected alternatives

- **Client-side text extraction.** Rejected: unverifiable input, and it would mean trusting the client for the text we later verify claims against.
- **A dedicated resume-parsing API (Affinda, Sovren, etc.).** Genuinely good at this and worth reconsidering at scale. Rejected for v1 because we need parse output shaped specifically for claim extraction, not a generic HR schema, and per-document pricing on a core loop adds up.
- **Regex/heuristic section splitting before the LLM.** Rejected: resume layouts defeat heuristics, and it adds a brittle preprocessing stage whose failures are hard to attribute.

---

## Verification

1. Upload a clean text-based PDF; confirm experiences, skills, and education match the document.
2. Upload a scanned image-only PDF; confirm the primary path fails the coherence check and the multimodal fallback produces sane rows. **This path is the least proven part of the migration — GLM-5.3-Flash shipped days before these docs were written, and its PDF reading has not been compared against a frontier model on real scanned resumes. Benchmark it explicitly (see `10`) rather than assuming parity.**
3. Upload a two-column designer resume; confirm columns are not interleaved into nonsense.
4. Upload a resume with "2022 – Present"; confirm `isCurrent = true` and `endedOn` is null.
5. Upload a resume with no dates anywhere; confirm nulls, not invented ranges.
6. Upload a 50 MB file and a `.exe` renamed to `.pdf`; confirm both are rejected before storage.
7. Kill the worker mid-parse; confirm no partial rows and a clean retry.
8. Confirm a candidate cannot fetch another candidate's resume via a guessed storage key.

---

## Open questions

- **Multiple active resumes?** Candidates tailor resumes per role. Supporting several means claims need a resume scope and verdicts multiply. Simplest v1: one active resume, history retained.
- **Does the candidate review the parse before it goes live?** Strong argument for yes — parse errors otherwise become verification errors and the candidate never knows why they rank poorly. Costs an onboarding step.
- **Do we ingest LinkedIn as a second claim source?** It fits Seam 2 with no search changes, but ToS and scraping constraints are real.
- **PII and retention.** Resumes contain addresses, phone numbers, sometimes dates of birth. What is retained, for how long, and what does deletion actually delete — storage object, extracted text, derived claims, verdicts, chunks? Needs an answer before launch, not after.
