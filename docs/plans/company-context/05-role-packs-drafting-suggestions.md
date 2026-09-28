# 05: Role context packs, brief drafting and role suggestions

**PR:** `feat(company-context): role context packs, brief drafting and role suggestions`. Series: [README](README.md).

## Context

Once 01–04 have merged, a workspace has company documents, chunks that can be searched (`searchCompanyContext`), reviewed facts (`company_fact` with `company_fact_citation`), and a `company_brief` in every copilot system turn. None of that is attached to a role yet. When the copilot drafts an assessment brief, it knows the company in general but not the team, stack and initiatives behind this particular role. When a recruiter asks "what roles are we missing?", it has nothing structured to reason from.

This PR adds layer 1 of the README pipeline, `role-context/pack.build`. A **role context pack** is a small, cited, fingerprinted digest of the company knowledge relevant to one role, or to one of that role's assessments. The PR wires the pack into two copilot flows:

1. **Brief drafting.** Before `add_role_assessment` or `update_role_assessment`, the copilot reads the pack through a new `get_role_context` tool. The proposal card shows which `K:` sources shaped the draft. No company-internal citation ever reaches the saved, candidate-facing brief.
2. **Role suggestions.** A new `find_role_gaps` tool lines up accepted initiative, team, tech and open-role facts against the workspace's existing roles. `create_role` proposals gain a rationale and `K:` citations, which are shown on the card.

06 derives its eval snapshot from the assessment pack, so the pack's shape, fingerprint and citation keys are a contract for 06.

## Depends on

- **01–04 merged** (assumed; see the README for shared names). In particular:
  - `searchCompanyContext({ organizationId, query, documentTypes?, limit })` returns reranked chunks (02).
  - `company_fact` has kinds `team | product | tech | initiative | value | hiring_bar | comp_band | open_role | person | engineering_practice | ai_policy` and statuses `proposed | accepted | rejected | pinned`. `company_fact_citation` links a fact to its chunks (04).
  - `search_company_context` and `get_company_facts` are registered from `src/server/services/copilot/build-company-context-tools.ts` (02/04).
  - The `company_brief` is injected into the copilot system turn (04), and 04 marks it stale.
  - **Only `accepted` and `pinned` facts feed packs.**
- `src/server/db/schema.ts:917` defines the `role` table: `name`, nullable `description`, cascade on the organization. `src/server/db/schema.ts:988` defines `roleAssessment`: `title`, `body` (notNull), `stackTags`, `status`, `version`, cascade on `roleId`. `roleAssessmentStatusEnum` is at `:260`.
- **Role writes**, which are the build triggers:
  - `createRole`, `src/server/services/roles/create-role.ts:26`
  - `updateRole`, `src/server/services/roles/update-role.ts:29`
  - `addRoleAssessment`, `src/server/services/roles/add-role-assessment.ts:32`. It inserts an **empty draft** (`body: ""`) via `appendRoleAssessment` (`src/server/services/roles/helpers.ts:270`).
  - `updateRoleAssessmentContent`, `src/server/services/roles/update-role-assessment-content.ts:42`. It is called by autosave and by `publishRoleAssessment` (`src/server/services/roles/publish-role-assessment.ts:34`).
  - `updateRoleAssessment`, `src/server/services/roles/update-role-assessment.ts:39`. It changes settings only, so it is not a trigger.
- **Web callers** in `src/app/org/[orgSlug]/actions.ts`:
  - `createWorkspaceRole` `:227`
  - `updateWorkspaceRole` `:241`
  - `addWorkspaceRoleAssessment` `:270`
  - `saveWorkspaceRoleAssessmentContent` `:424` (autosave)
  - `publishWorkspaceRoleAssessment` `:439`
- **Copilot callers** in `src/server/services/copilot/decide-copilot-action.ts`:
  - `executeCopilotAction` (`:294`) has the cases `CreateRole` `:329`, `UpdateRole` `:378`, `AddRoleAssessment` `:433` and `UpdateRoleAssessment` `:484`.
  - `decideCopilotAction` (`:564`) runs the executor **inside `database.transaction`** (`:589`–`:630`).
- **Inngest send-after-commit precedent**: `sendWorkbenchMetricsRollup` (`src/server/services/workbench/send-metrics-rollup.ts:29`) swallows and logs send errors. `inngest.send` with a dedup `id` is at `src/server/services/resume/start-resume-parse.ts:45`.
- **Debounce precedent**: `workers/workflows/workbench/rollup-metrics.ts` uses the constants `WORKBENCH_METRICS_ROLLUP_DEBOUNCE` / `_MAX_WAIT` (`src/lib/constants/workbench.ts:563`, `:568`).
- **Per-key concurrency precedent**: `workers/workflows/chunks/embed-profile.ts`.
- **Event schema precedent**: `workbenchMetricsRollupEventSchema` at `src/lib/schemas.ts:4453`, registered in `workers/workflows/inngest-client.ts`. Event names live in `src/lib/constants/inngest-events.ts`.
- **Fingerprint precedent**: `src/lib/helpers/chunks/build-commit-cluster-fingerprint.ts`, which uses `toSha256Hex` (`src/lib/helpers/common/to-sha256-hex.ts`).
- **Untrusted text helpers**: `escapeTagDelimiters` (`src/lib/helpers/common/escape-tag-delimiters.ts:6`) and `quoteUntrustedText` (`src/lib/helpers/common/quote-untrusted-text.ts:10`).
- **Copilot**:
  - System rules: `SYSTEM_PROMPT_RULES` at `src/lib/helpers/copilot/build-copilot-messages.ts:61`. Rule 8 "Cite" is at `:68`, rule 10 (untrusted tool results) at `:70`, and rule 15 (role assessments) at `:75`. `describeOutcome` is at `:141`.
  - Tools: `buildCopilotTools` at `src/server/services/copilot/build-copilot-tools.ts:31`. `buildActionTools` at `src/server/services/copilot/build-action-tools.ts:374`, with the `CreateRole` tool at `:465`, `AddRoleAssessment` at `:795` and `UpdateRoleAssessment` at `:832`. `resolveContentEdit` is at `:261`.
  - Enums and constants: `CopilotToolName` at `src/lib/enums/copilot.ts:9`, and `CopilotEntityKind.Role` / `.RoleAssessment` at `:128`/`:130`. In `src/lib/constants/copilot.ts`: `COPILOT_TOOL_RESULT_MAX_CHARS` (`:28`), `COPILOT_FOCUS_STARTERS` (`:276`), `COPILOT_TOOL_LABELS` (`:307`), `COPILOT_TOOL_EFFECT` (`:347`) and `COPILOT_TOOL_ENTITY_ARG` (`:386`).
  - Schemas in `src/lib/schemas.ts`: `createRoleInputSchema` `:4727`, `addRoleAssessmentInputSchema` `:4840`, `updateRoleAssessmentInputSchema` `:4914`, `copilotActionInputSchema` `:5036`, `copilotActionPreviewSchema` `:5127` (`CreateRole` at `:5142`, `AddRoleAssessment` `:5206`, `UpdateRoleAssessment` `:5223`) and `copilotActionOutcomeSchema` `:5258`.
  - `copilot_action.input` / `.preview` are typed with `$type` at `src/server/db/schema.ts:2170`–`:2171`, so they are **not parsed on read**. `toCopilotActionView` (`src/server/services/copilot/helpers.ts:442`) passes `preview` through as-is.
  - Card: `src/app/org/[orgSlug]/copilot/components/copilot-action-card.tsx`, with `DraftedBody` at `:388` and `ActionFields` at `:536` (`CreateRole` case `:558`, `AddRoleAssessment` `:711`).
  - Starters: `src/app/org/[orgSlug]/copilot/components/copilot-empty-state.tsx` only shows `COPILOT_FOCUS_STARTERS` when an entity is pinned (`:113`–`:114`).
- **Candidate-facing brief surfaces**, which must never carry `K:` keys:
  - the candidate assessment page;
  - the repo README written by `workers/activities/assessments/write-brief-readme.ts`.
- **Role settings page**: `src/app/org/[orgSlug]/roles/[roleId]/settings/components/role-settings-panel.tsx`.

## 1. Schema (user runs `db:generate` + `db:migrate`)

### Per role or per assessment? Both, as two scopes of one table

- **Role scope** (`roleAssessmentId IS NULL`). One per role. It is queried from the role name and description. The copilot uses it to **draft a new assessment** (no assessment row exists yet) and to explain role suggestions.
- **Assessment scope** (`roleAssessmentId` set). One per non-archived role assessment with a non-empty body. It is queried from the role name plus the assessment title, body and stack tags. The copilot uses it to **edit** that brief, and 06 reads it for eval standards: the Go-backend take-home and the React take-home of the same role need different standards.

Adding a separate table per scope would duplicate the citation table and the build path. One table with a nullable scope column keeps both on one path.

### Enum `RoleContextPackStatus`

Add `src/lib/enums/company-context.ts` if 01–04 have not already created it; otherwise append to it. Add a matching `roleContextPackStatusEnum` pgEnum in `schema.ts` with the same values:

| Value | Meaning |
|---|---|
| `building` | A build is running. `content` may still hold the previous build. |
| `current` | `content` matches the inputs at `sourceFingerprint`. |
| `stale` | An input may have changed. The next read or build rechecks the fingerprint. |
| `failed` | The last build threw after retries. `content` holds the previous build, if there was one. |

### `role_context_pack`

| Column | Type | Notes |
|---|---|---|
| `id` | uuid pk | |
| `organizationId` | uuid notNull | FK `organization`, cascade. Denormalized for org-wide stale marking. |
| `roleId` | uuid notNull | FK `role`, cascade. |
| `roleAssessmentId` | uuid nullable | FK `role_assessment`, cascade. Null means role scope. |
| `content` | text notNull default `""` | Rendered markdown (§2), including `K:` keys. **Recruiter- and model-facing only.** |
| `sourceFingerprint` | text nullable | §3. Null until the first successful build. |
| `status` | `roleContextPackStatusEnum` notNull default `stale` | |
| `builtAt` | timestamptz nullable | Time of the last successful build. |
| `createdAt` / `updatedAt` | timestamptz | |

Indexes:
- `role_context_pack_role_scope_uq`: unique on `(roleId)` where `roleAssessmentId IS NULL`.
- `role_context_pack_assessment_scope_uq`: unique on `(roleAssessmentId)` where `roleAssessmentId IS NOT NULL`.
- `role_context_pack_org_status_idx` on `(organizationId, status)`.

Two partial indexes are clearer than `nullsNotDistinct`, and both can serve as `onConflictDoUpdate` targets through `targetWhere`.

### `role_context_pack_citation`

| Column | Type | Notes |
|---|---|---|
| `id` | uuid pk | |
| `packId` | uuid notNull | FK `role_context_pack`, cascade. |
| `factId` | uuid nullable | FK `company_fact`, cascade. |
| `chunkId` | uuid nullable | FK `company_chunk`, cascade. |
| `createdAt` | timestamptz | |

- A check constraint requires **exactly one** of `factId` / `chunkId` to be set.
- A fact row means "this fact was rendered". Its `K:` keys resolve through `company_fact_citation`.
- The cascades mean that deleting a document or fact prunes citation rows. Stale marking (§4) is still what triggers a rebuild, because a pack whose citation rows were pruned still holds the old `content` text.
- Index `(packId)`. Citations are replaced wholesale on every build (delete, then insert, in one transaction with the pack update).

## 2. Recipe (deterministic, no LLM)

`buildRoleContextPack({ organizationId, roleId, roleAssessmentId, database })` lives in `src/server/services/company-context/build-role-context-pack.ts`. It is deterministic: selection plus rendering, with no model call. That keeps it cheap enough to run synchronously inside `get_role_context` (§5), makes it reproducible for the 06 snapshot, and removes a source of hallucinated context. The copilot does the synthesis at drafting time, with the citations in front of it.

1. **Query text.** Role scope uses `role.name` + `role.description`. Assessment scope adds `roleAssessment.title`, `stackTags.join(", ")` and the first `ROLE_CONTEXT_PACK_QUERY_MAX_CHARS` of `body`. The query is trimmed; it never goes to a model as instructions.
2. **Facts.**
   - Select accepted and pinned facts of the kinds `ROLE_CONTEXT_PACK_FACT_KINDS` = `team, tech, initiative, product, hiring_bar, value`.
   - `comp_band`, `person` and `open_role` are excluded from packs. `open_role` is read by `find_role_gaps` instead. `engineering_practice` and `ai_policy` belong to 06's eval recipes.
   - **Pinned facts come first**, then the rest are ranked with `rerankDocuments` (`src/server/ai/voyage.ts:197`) against the query.
   - Stop at `ROLE_CONTEXT_PACK_MAX_FACTS` or at the facts sub-budget, whichever comes first.
   - A fact renders with up to `ROLE_CONTEXT_PACK_KEYS_PER_FACT` of its `company_fact_citation` chunk keys.
   - **A fact with no chunk citation is skipped**, because every line of a pack must be citable.
3. **Excerpts.**
   - Call `searchCompanyContext({ organizationId, query, limit: ROLE_CONTEXT_PACK_MAX_CHUNKS })`.
   - Drop results below `ROLE_CONTEXT_PACK_MIN_RERANK_SCORE`, and drop chunks already cited by a selected fact.
   - Each excerpt is capped at `ROLE_CONTEXT_PACK_EXCERPT_MAX_CHARS` and passed through `escapeTagDelimiters`.
4. **Render.**

   ```markdown
   ## Facts
   - [team] Payments platform owns checkout and refunds. [K:<chunkId>] [K:<chunkId>]
   - [tech] Services are Go on Postgres; the web app is Next.js. [K:<chunkId>]
   ## Excerpts
   ### <document title> — <heading path> [K:<chunkId>]
   <escaped excerpt>
   ```

   - Facts cite their **chunk** keys; there is no `F:` key. That keeps the README's single `K:<chunkId>` convention and gives 06 one resolver.
   - The whole string is capped at `ROLE_CONTEXT_PACK_MAX_CHARS`, which stays well under `COPILOT_TOOL_RESULT_MAX_CHARS` (12,000) so the tool result is never truncated mid-key.
   - When nothing is selected, `content` is `""`. The pack is still `current`, so reads don't keep rebuilding it.
5. **Persist.** One transaction:
   - upsert the pack with `content`, `sourceFingerprint`, `status = current` and `builtAt = now`;
   - replace its citation rows.

   It returns `{ packId, status, factCount, chunkCount }` (ids and counts only).

**Scope rules**:
- The role pack is always built.
- An assessment pack is built only for `status != archived` with `body.trim() !== ""`. Because `addRoleAssessment` inserts an empty body, its pack first appears on the first content save.
- An archived assessment's pack is deleted on the next build of its role.

## 3. Fingerprint

`buildRoleContextPackFingerprint(material)` lives in `src/lib/helpers/company-context/build-role-context-pack-fingerprint.ts`. It is pure and follows `build-commit-cluster-fingerprint.ts`: `toSha256Hex(JSON.stringify(material))` over:

- `ROLE_CONTEXT_PACK_RECIPE_VERSION` and every budget constant from §8. Changing the recipe invalidates every pack.
- The query text from §2.1.
- The selected facts as `[factId, updatedAt, status, sorted citedChunkIds]`, in render order.
- The selected chunks as `[chunkId, company_chunk content hash / version column from 02]`, in render order.

The build computes the fingerprint **before** rendering. If it matches the stored `sourceFingerprint` and the row is `stale`/`failed`, the build just flips the status to `current`: no content write and no citation churn. This is what makes the eager, coarse stale marking in §4 cheap.

06 copies `sourceFingerprint` onto `assessment_eval_run` as its snapshot key.

## 4. Invalidation and Inngest

### Stale marking (eager, coarse)

`markRoleContextPacksStale({ organizationId, database })` lives in `src/server/services/company-context/mark-role-context-packs-stale.ts`. It runs `UPDATE … SET status = 'stale' WHERE organizationId = $1 AND status IN ('current','failed')`.

It is org-wide on purpose. A pack's inputs can change without any row it cites changing: a newly accepted fact, or a new document whose chunk now outranks the old one. Fingerprint rechecks make the extra rechecks cheap. It is called **in the same places 04 marks the `company_brief` stale**:
- fact review (accept, reject, pin, edit);
- 04's extract-facts workflow;
- 02's `document.index` completion;
- 01/03 document and source deletion.

Where 04 already has a "mark derived context stale" function, add this call inside it rather than at each call site.

Company-side changes only mark packs stale; they never fan out a rebuild to every role. Stale packs rebuild lazily, on the next `get_role_context` read (§5) or the next role edit. 06 rebuilds before it snapshots.

### Rebuild on role edits

- Event name: `INNGEST_EVENT_ROLE_CONTEXT_PACK_BUILD = "role-context/pack.build"` in `src/lib/constants/inngest-events.ts`.
- Payload: `roleContextPackBuildEventSchema` = `{ organizationId, roleId }` in `src/lib/schemas.ts`, registered in `workers/workflows/inngest-client.ts`.
- Function: `role-context-build-pack` in `workers/workflows/role-context/build-pack.ts`. Activities live in `workers/activities/role-context/`; the workflow only orchestrates.
  - `debounce: { key: "event.data.roleId", period: ROLE_CONTEXT_PACK_BUILD_DEBOUNCE, timeout: ROLE_CONTEXT_PACK_BUILD_MAX_WAIT }`. Autosave calls `updateRoleAssessmentContent` on every pause, so a burst of saves should cause one build of the **latest** text.
  - `concurrency: { key: "event.data.roleId", limit: 1 }`. Two builds of the same role never race their citation replaces.
  - This is deliberately **not** `singleton: { mode: "skip" }`, which would drop the edit that arrives while a build runs. (The same reasoning is commented in `embed-profile.ts`.)
  - `retries: ROLE_CONTEXT_PACK_BUILD_RETRIES`, set explicitly.
- Steps:
  1. `load-pack-scopes` returns the role pack id plus the ids of assessments with non-empty bodies, and deletes packs for archived assessments.
  2. If the org has no accepted or pinned facts and no chunks, it returns early with `{ skipped: true }`.
  3. One `build-pack-${roleAssessmentId ?? "role"}` step per scope (keyed on identity, never on a loop index). Each step sets `building`, then calls `buildRoleContextPack`.
- `onFailure` is guarded. It sets `failed` only where `status = building` for that role, and never overwrites a newer `current`.

### Where the send belongs

The send must happen **after commit**, and **not inside the role services**:
- `decideCopilotAction` runs `executeCopilotAction`, and so `createRole`, `addRoleAssessment` and the rest, inside `database.transaction` (`decide-copilot-action.ts:589`). An `inngest.send` from inside a service could fire before commit, or for a write that then rolls back.
- It also keeps the services free of Inngest.

`requestRoleContextPackBuild({ organizationId, roleId })` lives in `src/server/services/company-context/request-role-context-pack-build.ts`. It is a send-only service modeled on `sendWorkbenchMetricsRollup`: it logs and swallows send errors, because a missed build self-heals on the next read. It is called from:

- `createWorkspaceRole`, `updateWorkspaceRole`, `addWorkspaceRoleAssessment`, `saveWorkspaceRoleAssessmentContent` and `publishWorkspaceRoleAssessment` in `src/app/org/[orgSlug]/actions.ts`, after the service returns.
- `decideCopilotAction`, after `database.transaction` resolves, when the settled outcome is `CreateRole`, `UpdateRole`, `AddRoleAssessment`, `UpdateRoleAssessment` or `RemoveRoleAssessment`. The last one lets the build delete the removed assessment's pack. Every one of these outcomes carries `roleId` in `copilotActionOutcomeSchema`: `CreateRole` `:5270`, `UpdateRole` `:5285`, `AddRoleAssessment` `:5299`, `RemoveRoleAssessment` `:5305` and `UpdateRoleAssessment` `:5311`.

`updateWorkspaceRoleAssessment` (settings only) does not send. `updateRole` sends even for a status-only change; the fingerprint recheck makes that a no-op.

## 5. Brief drafting

### `get_role_context` over injection

The copilot reads packs through a read tool: `get_role_context({ roleId, roleAssessmentId? })`, added to `build-company-context-tools.ts`. Packs are not injected into the system turn or into tool descriptions. The reasons:
- A pack is per role, and a thread touches many roles.
- Injecting one would bloat every turn and go stale mid-thread.
- The `company_brief` (04) already covers org-wide context in the system turn.

- **Input** (`getRoleContextInputSchema` in `src/lib/schemas.ts`):
  - `roleId`;
  - `roleAssessmentId`, nullable. Null reads the role pack. A role assessment id reads that assessment's pack; if the assessment has no pack yet (empty body), the role pack is returned instead.
- **Read path** (`readRoleContextPack` in `src/server/services/company-context/read-role-context-pack.ts`):
  1. Org-scope the role and the assessment. Unknown ids throw `RoleNotFoundError` / `RoleAssessmentNotFoundError`.
  2. If the pack is missing or `stale`, run `buildRoleContextPack` synchronously, bounded by `ROLE_CONTEXT_PACK_SYNC_BUILD_TIMEOUT_MS`.
  3. If the build times out or throws, return whatever `content` exists with its real status and call `requestRoleContextPackBuild`.
- **Result**: `{ status, builtAt, content, keys }`. `content` is wrapped with `quoteUntrustedText` (rule 10 already treats tool results as data). `keys` lists the `K:` keys in the pack, so the model can only cite ids that exist.
- **Registry entries**:
  - `CopilotToolName.GetRoleContext = "get_role_context"`
  - `COPILOT_TOOL_EFFECT`: `Read`
  - `COPILOT_TOOL_LABELS`: "Read a role's company context"
  - `COPILOT_TOOL_ENTITY_ARG`: `CopilotEntityKind.Role`

### Prompt changes (`build-copilot-messages.ts`)

- **Rule 15** (`:75`) gains:
  - "Before drafting or rewriting a brief, call get_role_context for the role (with the roleAssessmentId when editing) and ground the scenario, stack and constraints in it."
  - "Pass the K: keys you drew on as contextKeys; never write a K: key, internal team or person name, unannounced initiative, headcount or compensation into the brief itself: it is shown to candidates."
- **Rule 8** (`:68`) gains `K:` in its list of citable keys, if 02 has not already added it.

### Citations in previews, never in the brief

1. **Input.** `addRoleAssessmentInputSchema` (`:4840`) and `updateRoleAssessmentInputSchema` (`:4914`) gain `contextKeys: z.array(z.string()).max(ROLE_CONTEXT_MAX_CITED_KEYS).nullable()`. The stored `copilotActionInputSchema` is **unchanged**: keys never reach `copilot_action.input`, which is what `executeCopilotAction` saves (`decide-copilot-action.ts:618`).
2. **Strip.** `stripCompanyEvidenceKeys(text)` lives in `src/lib/helpers/company-context/strip-company-evidence-keys.ts`. It is pure. It removes bracketed `[K:…]` groups and bare `K:<uuid>` tokens, then collapses the leftover double spaces and space-before-punctuation. It runs on `title` and `body`:
   - in the `AddRoleAssessment` tool (`build-action-tools.ts:807`, before `content` is assembled);
   - in `resolveContentEdit` (`:273`), on `nextBody` **after** `applyBriefBodyEdits`, so that keys arriving through a `bodyEdits` replacement are stripped too.

   The stored input, the preview body and the saved `roleAssessment.body` are therefore all key-free. That covers both candidate surfaces: the assessment page, and the repo README written by `write-brief-readme.ts`.
3. **Resolve.** `resolveCompanyEvidenceKeys({ organizationId, keys, database })` is new in `src/server/services/company-context/helpers.ts`. 02 resolves `K:` keys only client-side, for links. It org-scopes each key to a `company_chunk` and returns `{ key, documentTitle, headingPath, uri }`. An unknown or foreign key throws a tool error, so the model can drop it and retry. Keys are deduplicated in input order.
4. **Preview.** `copilotActionPreviewSchema` `AddRoleAssessment` (`:5206`) and `UpdateRoleAssessment` (`:5223`) gain `citations: z.array(companyEvidenceCitationSchema).optional()`. It is **`.optional()`, not `.default([])`**, because stored previews are never parsed on read (`schema.ts:2171`, `helpers.ts:442`). The optional field keeps old rows type-safe at the card.
5. **Card.** In `copilot-action-card.tsx`, the `AddRoleAssessment` (`:711`) and `UpdateRoleAssessment` cases render a "Sources" row under `DraftedBody`: document title and heading, linked to `uri` when present. The row also carries the plain-text note "Drafted with company context; sources are not shown to candidates."

Paraphrased leaks (confidential facts written as prose, with no key) cannot be stripped by machine. They are handled by the rule-15 instruction plus the recruiter's confirmation of a card that shows the full body verbatim.

## 6. Role suggestions

### `find_role_gaps`

`find_role_gaps()` is a read tool with no arguments, added to `build-company-context-tools.ts`. It is backed by `findRoleGaps({ organizationId, database })` in `src/server/services/company-context/find-role-gaps.ts`.

- **Evidence**: accepted and pinned facts of the kinds `initiative`, `team`, `tech` and `open_role`, each with up to `ROLE_CONTEXT_PACK_KEYS_PER_FACT` `K:` keys, capped at `ROLE_GAPS_MAX_FACTS` (pinned first, then newest `updatedAt`).
- **Existing roles**: from `listRoles` (`src/server/services/roles/list-roles.ts:24`) as `{ roleId, name, status, category, assessmentTitles }`. The shape is the same as `list_roles` uses (`build-workspace-tools.ts:267`).
- **No matching is done server-side.** The tool returns structured evidence and the model judges the gaps. Deterministic name matching would be wrong more often than it helps.
- **Result**: wrapped with `quoteUntrustedText`, under `COPILOT_TOOL_RESULT_MAX_CHARS`.
- **Registry entries**:
  - `CopilotToolName.FindRoleGaps = "find_role_gaps"`
  - `COPILOT_TOOL_EFFECT`: `Read`
  - `COPILOT_TOOL_LABELS`: "Compare company plans with open roles"
  - `COPILOT_TOOL_ENTITY_ARG`: `null`
- **Rule 16 (new)**: "When asked which roles are missing or what to hire for, call find_role_gaps, then propose each suggestion with create_role, giving a one-to-two sentence rationale and the K: keys it rests on. Suggest only what the facts support."

### Cited `create_role`: every touch point

| Touch point | Change |
|---|---|
| `createRoleInputSchema` (`schemas.ts:4727`) | Add `rationale: z.string().trim().max(ROLE_SUGGESTION_RATIONALE_MAX_CHARS).nullable()` and `contextKeys` (as in §5). |
| `copilotActionInputSchema` `CreateRole` (`:5048`) | **Unchanged.** The rationale is advice to the recruiter, not role data, and `createRole` has nowhere to store it. |
| `copilotActionPreviewSchema` `CreateRole` (`:5142`) | Add `rationale: z.string().nullable().optional()` and `citations: z.array(companyEvidenceCitationSchema).optional()`. |
| `CreateRole` tool (`build-action-tools.ts:465`) | Resolve `contextKeys` (§5.3), strip keys from `rationale`, and put both on the preview. Update the description to mention rationale/contextKeys for suggestions. |
| `copilot-action-card.tsx` `CreateRole` case (`:558`) | Render `rationale` as plain text (never Markdown) and the Sources row. |
| `describeOutcome` (`build-copilot-messages.ts:141`, `CreateRole` at `:151`) | Unchanged. The outcome still carries only `roleId`. |
| `executeCopilotAction` `CreateRole` (`decide-copilot-action.ts:329`) | Unchanged, apart from the post-commit `requestRoleContextPackBuild` in `decideCopilotAction` (§4). |

### Optional: workspace starter

Today `copilot-empty-state.tsx` has no workspace-level starters; it only shows `COPILOT_FOCUS_STARTERS` for a pinned entity (`:113`–`:114`). This option adds:
- `COPILOT_WORKSPACE_STARTERS` in `src/lib/constants/copilot.ts`, with one entry, "Suggest roles from our roadmap";
- a `hasCompanyContext: boolean` prop, true when the org has at least one accepted or pinned fact, read on the copilot page's server component.

The starter shows only when there is no pinned entity and `hasCompanyContext` is true. It can be dropped without affecting the rest of this PR.

## 7. Optional: role page panel

Add a "Company context" card to `role-settings-panel.tsx`, below `RoleDetailsForm`. It shows:
- the role pack's status and `builtAt`;
- its fact lines as plain text;
- its sources (document titles, linked).

A "Rebuild" button calls a new `rebuildWorkspaceRoleContext` action, which calls `requestRoleContextPackBuild` with `refreshRouter: true` and an optimistic `building` status via `useOptimisticAction`. The card is read-only; facts are edited in 04's review UI. `loading.tsx` for the settings route gains a matching card skeleton. This card can be dropped without affecting the rest of this PR.

## 8. Constants (`src/lib/constants/company-context.ts`)

| Constant | Value | Why |
|---|---|---|
| `ROLE_CONTEXT_PACK_RECIPE_VERSION` | `1` | Bump to invalidate every fingerprint. |
| `ROLE_CONTEXT_PACK_FACT_KINDS` | team, tech, initiative, product, hiring_bar, value | Role-relevant, non-sensitive kinds. |
| `ROLE_CONTEXT_PACK_MAX_CHARS` | `6_000` | Half of `COPILOT_TOOL_RESULT_MAX_CHARS`. |
| `ROLE_CONTEXT_PACK_FACTS_MAX_CHARS` | `2_500` | Facts sub-budget. |
| `ROLE_CONTEXT_PACK_MAX_FACTS` | `20` | |
| `ROLE_CONTEXT_PACK_KEYS_PER_FACT` | `2` | |
| `ROLE_CONTEXT_PACK_MAX_CHUNKS` | `6` | |
| `ROLE_CONTEXT_PACK_EXCERPT_MAX_CHARS` | `800` | |
| `ROLE_CONTEXT_PACK_MIN_RERANK_SCORE` | from 02's relevance floor | Reuse 02's floor if one exists. |
| `ROLE_CONTEXT_PACK_QUERY_MAX_CHARS` | `2_000` | |
| `ROLE_CONTEXT_PACK_SYNC_BUILD_TIMEOUT_MS` | `8_000` | Well inside `COPILOT_TIMEOUT_MS` (60 s). |
| `ROLE_CONTEXT_PACK_BUILD_DEBOUNCE` / `_MAX_WAIT` | `"30s"` / `"3m"` | Mirrors the workbench rollup. |
| `ROLE_CONTEXT_PACK_BUILD_RETRIES` | `3` | |
| `ROLE_CONTEXT_MAX_CITED_KEYS` | `12` | |
| `ROLE_SUGGESTION_RATIONALE_MAX_CHARS` | `600` | |
| `ROLE_GAPS_MAX_FACTS` | `40` | |

## 9. Tests (`tests/unit/company-context/`)

- `strip-company-evidence-keys.test.ts`:
  - strips bracketed and bare `K:<uuid>`, including several keys in one bracket;
  - leaves `E:`/`M:`/`C:` and ordinary colons ("Note: …") alone;
  - cleans up spacing and punctuation;
  - is idempotent.
- `build-role-context-pack-fingerprint.test.ts`:
  - is stable under identical material;
  - changes on recipe version, query text, fact `updatedAt`, fact status and chunk version;
  - is order-sensitive in the way the render is.
- `render-role-context-pack.test.ts` (the pure render split out of the service):
  - pinned facts come first;
  - facts without a chunk citation are dropped;
  - chunks already cited by facts are not repeated;
  - the budget cuts at a line boundary, never mid-key;
  - excerpts are escaped (`</` cannot close a tag);
  - an empty selection gives `""`.
- `copilot-action-preview-schema.test.ts` (extend it if it exists): a stored `CreateRole` / `AddRoleAssessment` preview **without** `citations`/`rationale` still parses.
- `build-copilot-messages.test.ts` (extend): rule 15 names `get_role_context` and forbids `K:` in briefs, and rule 16 is present.
- Registry exhaustiveness is compile-time (the `Record<CopilotToolName, …>` maps). `bun run typecheck` fails if a new tool is missing a label, effect or entity arg.

## 10. Out of scope

- **Evals** (06): per-eval recipes, the `<company_standards>` block, the snapshot fingerprint on `assessment_eval_run`, and `engineering_practice`/`ai_policy` in the eval context.
- LLM-written pack summaries. The pack stays deterministic, and synthesis happens in the drafting turn.
- Showing any company context to candidates.
- Automatic role creation. Suggestions are always confirm-before-run `create_role` cards.
- Rebuilding every role's pack on company-side changes. Packs are marked stale and rebuilt lazily.
- Pack-aware editing in the human brief editor (the assessment setup wizard).

## Verification

1. `bun run check` passes. The user runs `bun run db:generate` then `bun run db:migrate`: two tables, one enum, and partial unique indexes present in the generated SQL.
2. With 01–04 data in place (at least one accepted `team` and one `tech` fact with citations), create a role in the UI. Inngest shows one `role-context-build-pack` run, and `role_context_pack` has a `current` role-scope row with citation rows.
3. Type into an assessment brief for 10 seconds. Autosave fires repeatedly, but Inngest shows **one** debounced build, and an assessment-scope pack appears with the latest body reflected in its fingerprint.
4. Accept a new fact in 04's review UI. Every pack in the org turns `stale`. Call `get_role_context` from the copilot: a synchronous rebuild returns `current`. When the new fact is not selected, the fingerprint is unchanged and `updatedAt` on the content does not move.
5. Ask the copilot for an assessment on the role:
   - the steps line shows "Read a role's company context";
   - the card shows the brief, a Sources row and the note;
   - after confirming, `role_assessment.body` in the DB contains no `K:`;
   - once the assessment is issued, the candidate page and the provisioned repo README contain no `K:`.
6. Induce a key in the body (ask the copilot to "cite your sources inline"). The saved body is still key-free. Pass a `K:` key from another org: the tool errors and the model retries without it.
7. Ask "what roles are we missing?". The steps show "Compare company plans with open roles", and each `create_role` card shows a rationale and sources. Confirming creates the role and fires a pack build.
8. Open an old `CreateRole` card from before this PR in copilot history. It renders with no rationale or sources and no error.
