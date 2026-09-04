# 04 — Write Verbs

## Goal

Let an agent do the bookkeeping a recruiter would otherwise do by hand: shortlist a candidate into a pipeline, move a lead to a stage, leave a note, record a call. Reads make the platform legible to an agent; these make it usable without leaving the conversation.

## Depends on

`02-read-api.md`, and — hard-blocked on — `business-platform/02-pipelines-and-leads.md`.

---

## The blocker, stated plainly

**There is no foreign key anywhere between `organization` or `member` and `candidate_profile` today.** The search half and the business half of the product are disjoint sets of tables that happen to live in one database. A workspace cannot currently record that it is interested in a candidate, because there is no row type that says so.

`lead` is that row. It is the first thing in the schema that names an organization and a candidate profile in the same tuple, and every verb in this document writes to it or to something hanging off it. Nothing here is implementable before `02-pipelines-and-leads.md` lands, and that PR is itself unbuilt.

This doc exists anyway, and early, for one reason: **the credential and scope model in `01-machine-credentials.md` has to be right for writes before it ships, not after.** A scope enum that only ever anticipated reads produces a second credential system when writes arrive. Designing the write surface now costs a page and settles two decisions in `01` — the shape of `ApiKeyScope`, and whether a key carries an identity — that are expensive to revisit once a workspace has keys in production.

---

## The actor problem

This is the real design finding, and it comes straight back at `01`.

Every write target in `02-pipelines-and-leads.md` and `03-calls.md` attributes to a **user**: `lead.ownerUserId`, `lead.createdByUserId`, `lead_stage_transition.movedByUserId`, `lead_note.authorUserId`. All are nullable and `set null` on delete, so an agent write would technically succeed with every one of them null.

It would also be worthless. A lead timeline is an accountability artefact — it is what a hiring manager reads to understand how someone reached the stage they are at — and a row in it with no actor reads as a system glitch. Worse, the null is indistinguishable from the legitimate null the `set null` cascade produces when a teammate leaves.

Three ways to fill it:

**Leave it null.** Free, and it silently degrades the timeline for the tables that need it most.

**Give the key an on-behalf-of user.** `01`'s open question, made concrete. Every agent write attributes to a real person, existing UI needs no change, and it is a lie — Priya did not move that lead, Priya configured a script three months ago that did.

**Add a nullable `createdByApiKeyId` beside every `…ByUserId` on agent-writable tables.** Exactly one of the two is set. The timeline renders "Acme research agent" from `apiKey.name`, which is why `01` makes the name required. This is the honest answer, and it costs a nullable column on four tables plus a render branch.

**Take the third.** It also resolves `01`'s open question in the direction of leaving keys org-scoped: the key's *name* is the actor identity, which is more useful in a timeline than the name of whoever happened to click "create key".

The columns belong in `02-pipelines-and-leads.md`'s schema when it is written, not in a migration bolted on afterwards. That is the concrete reason this doc is worth having before that PR rather than after.

---

## The verbs

| Verb | Writes | Scope | Candidate-visible |
|---|---|---|---|
| `shortlist_candidate` | `lead`, `lead_stage_transition` | `leads:write` | No |
| `move_lead_stage` | `lead.currentStageId`, `lead_stage_transition` | `leads:write` | No |
| `add_lead_note` | `lead_note` | `notes:write` | No |
| `log_call` | `call` | `calls:write` | **Yes** |

Each maps to a route under `/api/v1` and an MCP tool, following `03-mcp-server.md`'s adapter discipline. Scopes are added to `apiKeyScopeEnum` and `ApiKeyScope` in the same change, both copies, identical strings.

Three separate write scopes rather than one `write`, because they differ in blast radius. Notes are workspace-private prose. Stage moves alter a shared artefact several people read. A call reaches a candidate. A credential for a research assistant should be able to hold the first and not the third.

### What agents may not do

**Writes are bookkeeping. Decisions stay human.** In practice: no `lead.status` transitions — no rejecting, no archiving, no closing a lead. An agent may move someone forward through stages and record what it learned; it may not be the thing that ends a candidacy. There is no scope for it, so this is not a policy someone can opt out of by ticking a box.

The line is where reversibility stops. A stage move is undone by another stage move and the timeline shows both. A rejection is a decision about a person, and it is not one an agent should be able to reach even in principle.

### `log_call` is a different risk class

`03-calls.md` records that **a call is the first thing a candidate can see** — creating one makes the lead visible to that candidate as "a conversation with <workspace>". Every other verb here writes into a workspace-private space; this one produces a notification to a real person who did not ask for it.

So `log_call` ships last, and possibly not at all in this PR. If it ships, it is restricted to recording a call that already happened — a past timestamp, an outcome, a summary — not to scheduling one. An agent that can schedule a call with a stranger is a different product with a different consent story, and `03-calls.md`'s own copy requirement ("the call creation form says this in one sentence above the submit button") has no analogue in a tool call nobody reads.

Recommendation: build `shortlist_candidate`, `move_lead_stage` and `add_lead_note`; leave `log_call` designed and unbuilt until there is a reason.

---

## Idempotency

Agents retry. A network timeout on a tool call is indistinguishable, from the caller's side, from a failure — so every verb has to survive being invoked twice with the same arguments.

The answer is different per verb, and mostly cheap.

**`shortlist_candidate` is idempotent by schema.** `lead` carries `uniqueIndex("lead_pipeline_candidate_idx")` on `(pipelineId, candidateProfileId)`. A second call returns the existing lead rather than erroring — the same behaviour `02-pipelines-and-leads.md` already specifies for the UI, where a card whose candidate is already a lead shows the stage instead of the button.

**`move_lead_stage` is idempotent if it is stated, not stepped.** The verb takes a target stage and no-ops when the lead is already there — no transition row, no `updatedAt` bump. "Set the stage to Take-home" is safe to repeat; "advance the lead" is not. Declarative arguments remove the need for an idempotency key entirely, which is worth more than the convenience of a relative verb.

**`add_lead_note` genuinely needs a key.** Two identical notes are a plausible thing to want and also exactly what a retry produces. The verb takes a caller-supplied idempotency key; the pair `(apiKeyId, key)` is held in Redis with a 24-hour TTL against the created note id, and a repeat returns the original. Redis rather than a table because the useful window is a retry window, not forever, and an `idempotency_key` table is a table someone has to prune.

Redis being down means the fallback is at-least-once. That is the right failure direction for a note — a duplicate is visible and deletable; a silently dropped note is not.

## Files added / changed

Assumes `business-platform/02-pipelines-and-leads.md` has landed.

| File | Change |
|---|---|
| `src/server/db/schema.ts` | `createdByApiKeyId` on `lead`, `lead_stage_transition`, `lead_note` (and `call` if `log_call` ships); `apiKeyScopeEnum` gains `leads:write`, `notes:write`, `calls:write` |
| `src/lib/enums/agent-access.ts` | matching `ApiKeyScope` members |
| `src/lib/schemas.ts` | `agentShortlistSchema`, `agentMoveLeadStageSchema`, `agentAddLeadNoteSchema` |
| `src/server/services/leads/*.ts` | accept an actor that is a user **or** a key, rather than a `userId` |
| `src/server/services/agent-access/resolve-note-idempotency.ts` | **new** — Redis-backed `(apiKeyId, key)` → note id |
| `server/routes/v1-leads.ts` | **new** |
| `server/mcp/tools/shortlist-candidate.ts` | **new** |
| `server/mcp/tools/move-lead-stage.ts` | **new** |
| `server/mcp/tools/add-lead-note.ts` | **new** |
| `src/app/org/[orgSlug]/components/lead-timeline.tsx` | render a key actor as its name |
| `src/app/org/[orgSlug]/components/api-keys-manager.tsx` | write scopes, visually separated and never preselected |
| `tests/unit/agent-access/move-lead-stage-idempotency.test.ts` | **new** — same-stage move writes no transition |
| `tests/unit/agent-access/resolve-note-idempotency.test.ts` | **new** |

## Key decisions

**A key is a first-class actor, not a proxy for a user.** `createdByApiKeyId` beside `createdByUserId`, exactly one set. The timeline stays honest and `01`'s keys stay org-scoped.

**Three write scopes, split by blast radius.** Notes, leads, calls are not the same permission.

**No scope grants `lead.status` changes.** Decisions about a person are not delegated, and the absence of a scope is a stronger statement than a setting.

**Declarative arguments over imperative ones**, so idempotency falls out of the verb's shape for two of the three.

**Write scopes are never preselected in the key-creation UI.** The default credential a workspace mints is read-only, and adding write access is a deliberate act.

## Rejected alternatives

- **One `write` scope.** Makes a note-taking assistant capable of moving people through a hiring process.
- **Attributing agent writes to the key's creator.** Convenient, requires no schema change, and puts a person's name on an action they did not take.
- **An `idempotency_key` table.** Correct and heavier than the problem; the useful window is hours.
- **`advance_lead` / `reject_lead` as relative verbs.** Not idempotent, and `reject_lead` is the thing this PR deliberately does not build.
- **Shipping `log_call` with the rest.** It is the only verb here that contacts a human being.
- **Waiting for `02-pipelines-and-leads.md` before designing any of this.** The actor problem changes that PR's schema. Finding it afterwards means a migration and a backfill of null actors that cannot be reconstructed.

## Verification

1. `bun run check` passes.
2. `shortlist_candidate` called twice returns the same lead id and writes one `lead_stage_transition`.
3. `move_lead_stage` to the current stage writes no transition row and does not bump `updatedAt`.
4. `add_lead_note` with a repeated idempotency key returns the original note id and writes one row.
5. Every row an agent writes has exactly one of `createdByUserId` / `createdByApiKeyId` set, and the timeline renders the key's name.
6. No scope, in any combination, permits a `lead.status` change — asserted in a test over the full scope enum, so adding a scope later cannot quietly grant it.
7. A key with `notes:write` alone gets 403 on shortlist and stage moves, and does not see those MCP tools.
8. Every write appears in `api_access_log` with the candidate it concerns.

## Open questions

- **Can an agent create a pipeline or a stage?** Structure feels like a human decision and an agent that cannot create a pipeline cannot shortlist into a workspace that has none. Leaning: no — `shortlist_candidate` requires an existing pipeline and errors usefully when there is none.
- **Does a shortlist notify the workspace?** A lead appearing with no human involved is either the point of the feature or a surprise, depending on whether anyone was told. `business-platform` has no notification substrate — every notification is in-app — so this may be a badge on the pipeline view rather than anything more.
- **Should agent-written notes be visually distinct from human ones?** Attribution says who wrote it, which is not the same as making it obvious at a glance. Leaning yes, and it is a `02-pipelines-and-leads.md` UI question.
- **Does `log_call` ever ship?** Recommended out of this PR. The question is whether it is a scope that exists and is never granted, or a verb that is never built.
- **What happens when a lead's candidate turns `isSearchable` off?** The lead persists — a workspace that has been talking to someone does not lose that because they left the search index. Whether the agent can still *read* that candidate through `02` is the same open question `02` already carries, and the lead makes the "yes" case much stronger.
