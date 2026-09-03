# 05 — Assessment Briefs

## Goal

A workspace defines the coding projects it wants candidates to take on: the brief, the rubric it will be scored against, how long it should take, and optionally a template repository to start from. A brief is authored once and issued many times.

Nothing is sent to a candidate in this PR. It is the content half of the assessment track, and it is where the company's judgement lives.

## Depends on

`01-organizations.md`, `04-github-app-and-webhooks.md` (only for validating a template repository against the installation).

---

## What a brief contains

```text
assessment_brief
  ├── the prose             what to build, constraints, what "done" means
  ├── expectations          expected hours, days to deadline, stack tags
  ├── the rubric            assessment_rubric_criterion rows: title, description, weight
  └── the starting point    a template repository in the installation, or blank
```

### The prose

Markdown, stored as text, authored in a plain textarea with a monospace font and no in-app preview. The candidate reads it in two places: on the acceptance screen as preformatted text, and in the repository's `README.md` where GitHub renders it. Rendering Markdown in-app is a package (`react-markdown` or `marked` plus sanitisation) and is recorded as a question rather than assumed.

The editor carries two fixed notes above the textarea, both from `docs/ideas/01`:

- *Assume the candidate will use AI tools. Ask for things that survive that: how ambiguity was handled, why a design was chosen, what the tests prove.*
- *Keep it to what a strong candidate finishes in the hours you state. Longer take-homes are finished by people with free weekends, not by better engineers.*

### The rubric

Criteria are rows, not a JSON blob, because `07` (human scoring) and `08` (model scoring) both join on `criterionId`, and a criterion the company edits mid-assessment must not silently change what a stored score meant. Editing a brief that has been issued creates a new **version** (`assessment_brief.version`, and criteria carry `briefVersion`); issued assessments pin the version they were sent with.

```ts
export const assessmentRubricCriterion = pgTable(
  "assessment_rubric_criterion",
  {
    id: text("id").primaryKey().$defaultFn(() => crypto.randomUUID()),
    briefId: text("brief_id")
      .notNull()
      .references(() => assessmentBrief.id, { onDelete: "cascade" }),
    briefVersion: integer("brief_version").notNull(),
    title: text("title").notNull(),
    description: text("description").notNull(),
    weight: integer("weight").notNull(),
    position: integer("position").notNull(),
  },
  (table) => [
    uniqueIndex("assessment_rubric_criterion_brief_version_position_idx").on(
      table.briefId,
      table.briefVersion,
      table.position,
    ),
  ],
);
```

Weights are integers summing to whatever the company likes; scores are normalised by the sum at read time. A default rubric is seeded on creation and is deliberately about judgement rather than output:

| Criterion | Description |
|---|---|
| Correctness | Does it do what the brief asked, including the edge cases the brief implied? |
| Handling ambiguity | Where the brief was unclear, was a reasonable choice made and stated? |
| Tests | Do the tests exercise the behaviour that matters, not just the happy path? |
| Code clarity | Could a teammate pick this up? Naming, structure, and size of changes. |
| Communication | Do the PR description and commit messages explain the *why*? |

### The starting point

`templateRepositoryFullName` is nullable. When set, it must be a repository the installation can see and one GitHub has marked as a template (`is_template: true`); `validate-template-repository.ts` checks both through the installation token when the brief is saved, so a typo fails at authoring rather than at provisioning. A template is where a company puts its CI workflow, its scaffold, and its `README.md` if it does not want `Contents: write` on the App.

When null, provisioning creates an empty private repository and writes the brief as `README.md`.

---

## Schema changes

```ts
export const assessmentBrief = pgTable(
  "assessment_brief",
  {
    id: text("id").primaryKey().$defaultFn(() => crypto.randomUUID()),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    body: text("body").notNull(),
    expectedHours: integer("expected_hours").notNull(),
    deadlineDays: integer("deadline_days").notNull(),
    stackTags: text("stack_tags").array().notNull().default([]),
    templateRepositoryFullName: text("template_repository_full_name"),
    status: assessmentBriefStatusEnum("status").notNull().default("draft"),
    // Bumped on any edit after the first issue; criteria and assessments pin it.
    version: integer("version").notNull().default(1),
    createdByUserId: text("created_by_user_id").references(() => user.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow().$onUpdate(() => new Date()),
  },
  (table) => [index("assessment_brief_org_status_idx").on(table.organizationId, table.status)],
);
```

`assessment_brief_status`: `draft`, `active`, `archived`. Only `active` briefs can be issued; archiving hides a brief from the picker without touching assessments that used it.

> After editing `schema.ts`, tell the user to run `bun run db:generate` and then `bun run db:migrate`.

---

## Services

`src/server/services/assessment-briefs/`:

| Service | Notes |
|---|---|
| `create-brief.ts` | Brief plus seeded criteria in one transaction. |
| `update-brief.ts` | If the brief has ever been issued (`06` records this), bump `version` and copy-forward the criteria under the new version; otherwise edit in place. |
| `update-rubric.ts` | Same versioning rule. Rejects an empty rubric and non-positive weights. |
| `validate-template-repository.ts` | Installation token → `GET /repos/{o}/{r}`; requires `is_template` and that the repository belongs to the installation's account. |
| `set-brief-status.ts` | Draft → active requires a non-empty body and rubric. |
| `list-briefs.ts`, `load-brief.ts` | With criteria for the current version. |

Versioning is the only subtle piece. The rule is: **an assessment always reads the brief and criteria at the version it was issued with**, and `07`/`08` join scores to criteria by id, so a criterion id is stable within a version and new ids appear with a new version.

---

## UI

```text
src/app/org/[orgSlug]/briefs/
├── page.tsx                                list by status, create
├── [briefId]/
│   ├── page.tsx                            edit
│   └── components/
│       ├── brief-editor.tsx                title, body, hours, days, tags, template
│       ├── rubric-editor.tsx               criteria rows with weights and positions
│       ├── template-repository-field.tsx   validates on blur via action
│       └── brief-preview.tsx               what the candidate will see, as preformatted text
└── components/create-brief-form.tsx
```

The preview is exactly the acceptance screen from `06` rendered with placeholder assessment data, so the company sees the visibility disclosure the candidate will see. That is deliberate: a company that reads the disclosure while writing the brief is a company that does not ask later why the dashboard hides commit times.

---

## Files added / changed

| Path | Change |
|---|---|
| `src/server/db/schema.ts` | two tables, one enum |
| `src/server/db/types.ts` | two row types |
| `src/lib/enums/assessments.ts` | **new** — `AssessmentBriefStatus` (grows in 06) |
| `src/lib/errors/assessments.ts` | **new** — `BriefNotFoundError`, `BriefNotActiveError`, `TemplateRepositoryInvalidError`, `RubricInvalidError` |
| `src/lib/constants/assessments.ts` | **new** — `DEFAULT_RUBRIC_CRITERIA`, limits on body length and criteria count, the editor notes |
| `src/lib/types/assessments.ts` | **new** — brief view models |
| `src/lib/schemas.ts` | brief and rubric schemas |
| `src/lib/helpers/assessments/normalize-rubric-weights.ts` | **new** — pure, tested |
| `src/server/services/assessment-briefs/*.ts` | **new** |
| `src/app/org/[orgSlug]/briefs/**` | **new** |
| `src/app/org/[orgSlug]/actions.ts` | brief, rubric, template validation, status actions |

---

## Key decisions

**Company-authored briefs, not a platform library.** `docs/ideas/01` argued standard briefs scale better. The user's requirement is that startups define their own projects, so the builder ships first and a platform library — a brief with `organizationId = null` — is a nullable-column change later.

**Criteria as rows with a version.** Scores must mean what they meant when written.

**Template repositories must be GitHub templates.** `POST /repos/{o}/{r}/generate` only works on those, and it gives a clean history with no shared commits — which matters in `07`, where every commit in the assessment repository is otherwise assumed to be the candidate's.

**Judgement-shaped default rubric.** Constraint 5.

---

## Rejected alternatives

- **Rubric as JSON on the brief.** Unjoinable and unversionable.
- **In-app Markdown rendering.** Package decision; deferred to a question.
- **Deterministic checks configured on the brief** (test command, lint command). The platform does not run code; the template's CI does. A `requiredCheckNames` array on the brief is the cheap later addition if companies want to say which checks count.

---

## Verification

1. `bun run check` passes; `db:generate` emits two tables and one enum.
2. Create a brief; confirm five seeded criteria at version 1 and `draft` status.
3. Activate with an empty body; confirm `BriefNotActiveError` style refusal with a message that says why.
4. Enter a template repository the installation cannot see, then one that is not a template; confirm each fails on blur with a distinct message. Enter a valid one; confirm it saves.
5. Edit the rubric on a never-issued brief; confirm the version stays at 1 and criteria ids are stable.
6. After `06` lands: issue the brief, then edit a criterion; confirm version 2 with new criterion ids and that the issued assessment still reads version 1.
7. Archive; confirm the brief disappears from the picker in `06` and the edit page still opens.

---

## Open questions

- **In-app Markdown rendering.** Needs a package. Until then the platform shows preformatted text and GitHub renders the README.
- **Should a brief carry `requiredCheckNames`?** See rejected alternatives; cheap to add when a company asks.
- **Do briefs ever become shareable across workspaces?** The platform-library reversal is a nullable `organizationId`. Not now.
- **Compensation.** A `compensation` text column is the entire cost of recording "this take-home is paid". Whether it is *required* is the product question from `docs/ideas/01`.
