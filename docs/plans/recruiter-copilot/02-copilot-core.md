# 02 — Copilot core: tables, transport, page, sidebar entry

## Context

The spine of the [recruiter-copilot series](README.md). After this PR the assessment pill no longer opens a dialog chat. It becomes a **context pill**: a link that opens the copilot with that assessment pinned. Elsewhere, a recruiter presses ⌘J or clicks the "✦ Ask Copilot" card at the top of the workspace sidebar. That opens `/org/[slug]/copilot`, a full-height page where they can ask about **any** assessment in the workspace by name. Answers come from doc 11's evidence tools, now taking ids and guarded per call. The same tools now work on Local assessments too.

What it ships:
- Owner and Admin read access to the `copilot_thread` / `copilot_message` tables that [01](01-tool-loop-hardening.md) landed author-only;
- doc 11's WebSocket stack renamed to copilot, with an audience-bound token and an author-or-reader access check;
- the 11 assessment tools taking an `assessmentId`;
- one workspace tool, `search_workspace`, so the model can turn "Priya's take-home" into an id;
- the copilot page with a basic Draft A empty state;
- the sidebar card and the ⌘J shortcut;
- **focus refs**: pinned entities sent with a message, resolved on the server and fenced into the prompt, plus the `/copilot?focus=` deep link;
- the context pill on assessment pages. Lead and candidate pages get it in [04](04-workspace-tools-and-citations.md), once `get_lead` / `get_candidate` exist to answer about them.

What it does **not** ship:
- History, the greeting, starter cards and the steps summary → [03](03-focused-canvas-polish.md)
- pipeline, people, compare and citations → [04](04-workspace-tools-and-citations.md)
- picking focus from the composer (`@` and "Add context") → [05](05-mentions-and-focus.md)

## Depends on

- [01](01-tool-loop-hardening.md): generic `ToolDefinition<TName>`, recoverable tool errors, persisted args, and the `copilot_*` tables, enums and payload.
- Doc 11 as shipped (see the file list in the README of this series).
- `findAssessmentForOrganization` (`src/server/services/assessments/helpers.ts` L82) and `hasBehavioralDisclosure` (`src/lib/helpers/assessments/has-behavioral-disclosure.ts`).
- `requireWorkspace` (`src/server/organizations.ts`), `assertOrganizationMember` (`src/server/services/organizations/assert-organization-member.ts`).
- `buildOrgRoute` / `OrgSection` (`src/lib/helpers/routes/build-org-route.ts`, `src/lib/enums/organizations.ts`).
- `AppShell` (`src/shared-components/app-shell.tsx`), `AppSidebar` (`src/shared-components/app-sidebar.tsx`), `BreadcrumbTrailSetter`.
- shadcn `sidebar`, `tooltip`, `button`, `textarea`, `scroll-area` (flat under `src/shadcn-components/`), and the Magic UI `border-beam.tsx` already installed there.

## Reconciliation with what shipped

- **Local assessments.** Every doc 11 service goes through `findWorkbenchAssessmentForOrganization` (`src/server/services/workbench/helpers.ts` L342), which throws unless the environment is Workbench or OwnHarness. On Local assessments the pill mints, fails, and `use-assessment-chat-socket.ts` L208 reconnects forever. The copilot's base tools use `findAssessmentForOrganization`, which has no environment filter, and only the behavioral tools require a behavioral disclosure.
- **Id-only helpers with no org check.** These are safe today only because of the closure, so each gains a required `scope: CopilotAssessmentScope` input:
  - `listAgentSessions` (`workbench/list-agent-sessions.ts`)
  - `loadLatestReasoningSnapshot` (`workbench/load-latest-reasoning-snapshot.ts`)
  - `listAssessmentCommitPage`, `loadAssessmentTranscriptWindow`, `resolveAssessmentEvidence`, `searchAssessmentActivity` (`recruiter-chat/helpers.ts`)
  - Where a helper has other callers, only the copilot call site wraps it; its signature is left alone.
- **Token audience.** `assessment-chat-access-token.ts` signs `v1.<payload>.<sig>` with `BETTER_AUTH_SECRET` and has no audience, so a token minted for one socket could be presented to another that shares the secret. The copilot token gets its own prefix and `aud`.
- **Phantom threads.** Mint with `threadId: null` inserts a "New chat" row every time the pill opens. The copilot creates a thread lazily, on the first send only.
- **History via effect.** The hook loads history in a `useEffect` through a server action. The copilot page loads it on the server and passes it as props. The hook fetches only on `replay_gap`.
- **AppShell padding.** Content sits in `px-4 py-6 sm:px-6` and `max-w-[120rem]` (`app-shell.tsx` ~L77–79), with a sticky `h-13` header (`app-shell-header.tsx`). A chat page needs full width, full height and no page scroll.
- **The pill.** `assessments/[assessmentId]/layout.tsx` mounts `AssessmentChatPill` (a fixed, bottom-center, rounded-full button), which opens a `Dialog` holding the whole chat and its socket. The user wants to keep the pill (2026-09-24). Its look and position stay; its behavior becomes a plain link, so the dialog, overlay, thread switcher and in-page socket all go.
- **`llm_call_stage`.** `recruiter_assessment_chat` has persisted `llm_usage` rows and cannot be removed from the pgEnum. It stays; `copilot` is added.
- **Sidebar shortcut.** `SIDEBAR_KEYBOARD_SHORTCUT = "b"` in `src/shadcn-components/sidebar.tsx`, so ⌘J does not collide inside the app.

## Schema

The tables, their enums and the base payload **landed in [01](01-tool-loop-hardening.md#1-storage-fundamentals)**:
- `copilot_thread` (author-owned, nullable `last_message_at`) and `copilot_message` (with `completed_at`);
- `copilot_message_role` / `copilot_message_status` and their twins in `src/lib/enums/copilot.ts`;
- `copilotMessagePayloadSchema` as `user { text } | text { text, reasoning } | tool { callId, name, args, result, truncated, isError }`;
- `assessment_chat_*` dropped.

02 adds, in `src/server/db/schema.ts` and `src/lib/schemas.ts`:
- `llm_call_stage` + `copilot`, twinned as `LlmCallStage.Copilot`. **The user runs `bun run db:generate` then `bun run db:migrate`.**
- `focus: CopilotFocusEntity[]` on the `user` payload: the server-resolved pins, see below. Rows 01 wrote have no `focus`, and the jsonb is never parsed on read, so readers treat a missing `focus` as `[]`.
- `CopilotToolName` switches from the closure-scoped tools to the id-taking set below.

The Owner/Admin reader access and lazy thread creation below change services, not columns. 01's `(organization_id, last_message_at)` index already serves the "All members" History in 03.

- `OrgSection.Copilot = "copilot"` is added to `src/lib/enums/organizations.ts`. `buildCopilotThreadRoute({ slug, threadId })` is added to `build-org-route.ts`.

**⌘J.** `src/hooks/use-copilot-shortcut.ts` is called from `CopilotSidebarCard`, so it exists only in workspace context. It adds a `keydown` listener on `window`, which is an external system, so an effect is correct:
- On `(metaKey || ctrlKey) && key === "j"` it calls `preventDefault()` and `router.push(copilotHref)`.
- Pressed while already on the copilot page, it focuses the composer instead. The page registers a focus callback in `copilot-store`.

## Removal

Delete:
- `assessment-chat-pill.tsx` (replaced by the shared `CopilotContextPill`), `assessment-chat-overlay.tsx`, `assessment-chat-thread-switcher.tsx`. The assessment `layout.tsx` stays and mounts the new pill.
- `src/server/services/recruiter-chat/list-assessment-chat-threads.ts` (History returns as a new service in 03), `load-assessment-chat-thread.ts`, `mint-assessment-chat-access.ts`.
- `src/lib/errors/recruiter-chat.ts`, replaced by `src/lib/errors/copilot.ts` (`CopilotThreadNotFoundError`, `CopilotToolUnavailableError`, `CopilotEntityNotFoundError`).
- The `recruiter-chat` enum, constant and type files, whose contents move to `copilot.ts` in the same folders. `RecruiterChatToolName` becomes `CopilotToolName`, and `MODEL_RECRUITER_ASSESSMENT_CHAT*` becomes `MODEL_COPILOT*` in `src/lib/constants/models.ts`. The chain values are unchanged, by the user's decision.
- `tests/unit/recruiter-chat/`, which moves to `tests/unit/copilot/`.

Docs: rewrite the status note of `docs/plans/workbench/11-recruiter-assessment-chat.md` to "superseded by `recruiter-copilot/`". Also update the `build-assessment-tools.ts` path references in `docs/plans/own-harness/01-push-substrate.md`, `06-recruiter-provenance.md` and `08a-committed-settings-provisioning.md`.

## Files added / changed

| Path | Change |
|---|---|
| `src/server/db/schema.ts` | `llm_call_stage` + `copilot` (the tables landed in 01) |
| `src/lib/enums/copilot.ts` | **extended** (01 added `CopilotToolName`, `CopilotMessageRole`, `CopilotMessageStatus`, `CopilotMessagePayloadKind`): `CopilotToolName` gets the id-taking tools; **new** `CopilotEntityKind`, `CopilotThreadAccess`, frame kinds (incl. `UserAccepted`), `CopilotDispatchKind`, `CopilotConnectionStatus`, `CopilotCloseCode`, `CopilotAccessFailure`, `CopilotRankingPolicy` |
| `src/lib/enums/ai.ts` | `LlmCallStage.Copilot` |
| `src/lib/enums/organizations.ts` | `OrgSection.Copilot` |
| `src/lib/constants/copilot.ts`, `src/lib/types/copilot.ts`, `src/lib/errors/copilot.ts` | **new** (moved and renamed contents) |
| `src/lib/constants/models.ts` | `MODEL_COPILOT`, `MODEL_COPILOT_FALLBACKS` |
| `src/lib/schemas.ts` | copilot payload, frames (incl. `user_message.focus`, `user_accepted`), focus ref and entity schemas, token claims, tool inputs, action schemas; the assessment-chat ones are removed |
| `src/lib/helpers/copilot/{build-copilot-messages,reduce-copilot,copilot-access-token,classify-copilot-access-failure,parse-copilot-focus-param}.ts` | moved or **new** |
| `src/lib/helpers/routes/build-org-route.ts` | `buildCopilotThreadRoute`, `buildCopilotRoute` |
| `src/server/services/copilot/{build-copilot-tools,build-assessment-tools,helpers,run-copilot-turn,mint-copilot-access,load-copilot-thread,search-copilot-entities,resolve-copilot-focus}.ts` | moved or **new** |
| `server/routes/copilot-ws.ts`, `server/services/copilot/copilot-hub.ts`, `server/lib/helpers/copilot/authenticate-copilot-upgrade.ts`, `server/lib/types/copilot.ts`, `server/index.ts` | moved; route registration |
| `src/hooks/use-copilot-socket.ts`, `src/hooks/use-copilot-shortcut.ts`, `src/stores/copilot-store.ts` | moved or **new**; the store holds `focusDraft` (seed, add, remove, reset) and the socket sends it |
| `src/app/org/[orgSlug]/actions.ts` | copilot actions replace assessment-chat actions |
| `src/app/org/[orgSlug]/copilot/**` | **new** page and components |
| `src/shared-components/app-shell.tsx` | full-bleed `has-data-*` variants |
| `src/shared-components/app-sidebar.tsx` | `CopilotSidebarCard` |
| `src/shared-components/copilot-context-pill.tsx` | **new** |
| `src/app/org/[orgSlug]/assessments/[assessmentId]/layout.tsx` | mounts `CopilotContextPill` instead of the chat pill |
| old pill, overlay, switcher, old services, old tests | **deleted** |
| `tests/unit/copilot/*` | see Verification |

## Key decisions

- **One big PR.** Splitting the backend from the page would leave either a backend with no caller or a page with no backend, and the repo forbids dead code. Turning the pill into a link in the same PR as its replacement keeps exactly one chat in the product at every commit.
- **All tools always registered.** Hiding behavioral tools per assessment would make the tool list depend on the question. Registering them all and failing per call with a reason keeps the model's plan stable and gives the recruiter a truthful answer ("no transcript for this one, it was a Local assessment").
- **Access checked at upgrade, not only at mint.** It is cheap, and it is what makes "author sends, Owners/Admins read" true for the life of a socket. A thread URL shared with a plain Member 404s.
- **Focus plumbing in 02, picker in 05.** The context pill needs focus refs the day the dialog is removed. Only the interactive picking waits.

## Rejected alternatives

- **Keep `assessment_chat_*` and add `scope`.** Rejected in the README decision log.
- **Put Copilot in `buildWorkspaceNavGroups`.** A nav row can't be the visually distinct card the user asked for, and it would add a rule inside the shared nav renderer.
- **Global mount-anywhere panel.** The user asked for a page.

## Verification

- `bun run check` passes. The user runs `bun run db:generate` and `bun run db:migrate`.
- Unit (`tests/unit/copilot/`):
  - `copilot-access-token.test.ts`: round-trips; rejects the `v1.` prefix, a wrong `aud`, an expired token and a tampered signature.
  - `classify-copilot-access-failure.test.ts`
  - `reduce-copilot.test.ts`: doc 11's cases, `ConnectionClosed`, and `isError` tool rows.
  - `build-copilot-messages.test.ts`: doc 11's cases, and a system prompt that names the organization.
  - `build-assessment-tools.test.ts`, with a stubbed database:
    - an `assessmentId` from another org gives an `isError` result, not a throw;
    - a V1-disclosure assessment makes `list_prompts` return `CopilotToolUnavailableError`;
    - `list_commits` works on a Local assessment.
  - `search-copilot-entities.test.ts`: `%`/`_` escaping, and no candidates without an org lead.
  - `resolve-copilot-focus.test.ts` (stubbed database): drops a foreign id, keeps input order, relabels.
  - `parse-copilot-focus-param.test.ts`: valid, malformed, over-limit and duplicate entries.
  - `build-copilot-messages.test.ts` also: the pinned-context block, including a label containing `</pinned_context>`.
  - `resolveCopilotThreadAccess`: Author, Owner/Admin reader, and a Member's 404.
- By hand (the user starts `bun run all`):
  - From any workspace page, ⌘J opens `/copilot`; the card shows its active style there and the beam elsewhere; the collapsed rail shows the glowing icon.
  - "Summarise Jane Doe's take-home" runs `search_workspace`, then `get_assessment_overview`, then an answer. The URL becomes `/copilot/<id>` without a flash.
  - Reload replays history. Stop cancels mid-stream. A second tab on the same URL attaches to the live turn.
  - Ask about a Local assessment: overview and commits work, and prompts return a clear "not available".
  - The assessment page shows "Ask Copilot about {name}". Clicking it opens `/copilot?focus=A:<id>` with the chip pinned and nothing sent; asking "what did they build first?" calls no `search_workspace`; back returns to the assessment.
  - A plain Member opening another member's `/copilot/<id>` gets a 404. An Admin sees the thread read-only with the banner, and a crafted `user_message` from their socket gets `COPILOT_READ_ONLY`.
  - Craft a `user_message` with another org's id in `focus` through devtools: the chip disappears on `user_accepted`, and the model never sees it.
  - Kill Hono mid-turn: the client reconnects, and after 8 failed attempts shows "Reconnect" instead of looping.

## Open questions

- README open questions "Old thread data", "Rate limits", "⌘J vs Ctrl+J", "Single-instance hub" and "Empty threads" are decided or observed here.
- **Reader access audit.** Should an Owner or Admin opening someone else's thread be recorded, or be visible to the author? The user chose "for now" (2026-09-24); revisit before launch.
