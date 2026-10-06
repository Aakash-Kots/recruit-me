# Recruiter Copilot — plan series

This series replaces the per-assessment recruiter chat ([`../workbench/11-recruiter-assessment-chat.md`](../workbench/11-recruiter-assessment-chat.md), shipped in PR #76 and reworked in PR #96) with an **org-wide copilot page**. Today the chat is a floating pill and dialog mounted only by `src/app/org/[orgSlug]/assessments/[assessmentId]/layout.tsx`. A recruiter can only find it on one assessment page, it knows only that assessment, and it works only when the assessment is Workbench or OwnHarness. The copilot is reached from a card at the top of the workspace sidebar ("✦ Ask Copilot ⌘J"), and from an "Ask Copilot about {name}" pill on assessment, lead and candidate pages that opens it with that entity already pinned. It opens on its own page, `/org/[orgSlug]/copilot`, and answers questions across every role, candidate, lead, assessment and brief in the workspace. It can also act, moving a lead, adding a note, opening a role or issuing an assessment, but only as a proposal the recruiter confirms.

These are design documents; no application code ships with them. Each numbered doc is one independently shippable PR, and each one names by path the files it reuses so the implementer starts from existing code.

## The core idea

> Doc 11 answered "what happened in this assessment?". The copilot answers "what is happening in my hiring?", and it still cites every fact it states.

Recruiters' real questions cross boundaries: *"Which Backend leads have stalled for a week?"*, *"Who submitted this week and hasn't been reviewed?"*, *"Put Priya and Marcus's take-homes side by side."*, *"Prep me for Dana's final interview."* The machinery to answer them already exists: a streaming tool loop (`src/server/ai/tool-completion.ts`), a WebSocket hub with replay and cancel (`server/services/recruiter-chat/assessment-chat-hub.ts`), persisted threads, a pure reducer and a Zustand store. What changes is **scope** and **surface**:
- Scope moves from one assessment bound in a closure to one organization. Each tool call checks that the entity it names belongs to the org.
- The surface moves from a 36rem dialog to a full-height page.

## Topology

```text
Browser (/org/[slug]/copilot)                         Hono :4000 (server/)
┌──────────────────────────────────────┐  wss, HMAC   ┌───────────────────────────────────────────┐
│ copilot-panel (server) → props       │  aud=copilot │ /api/copilot/ws                           │
│ copilot-conversation (client)        │ ───────────► │  authenticate upgrade (member + access)   │
│  use-copilot-socket ─ reduce-copilot │ ◄─────────── │  copilot-hub (seq, replay ring, cancel)   │
│  composer: focus chips → focus refs  │   frames     │  run-copilot-turn                          │
│  action card → action_decision (04)  │              │   └ runToolCompletion (OpenRouter chain)  │
└──────────────┬───────────────────────┘              │       └ buildCopilotTools(org, actor)     │
               │ server actions                       │           ├ assessment tools (per-call    │
               ▼                                      │           │  org + disclosure guard)      │
  mintCopilotAccessAction                             │           ├ workspace tools (roles, leads,│
  loadCopilotThreadAction                             │           │  candidates, compare)         │
  listCopilotThreadsAction (03)                       │           └ proposal tools (04) → pending │
  searchCopilotMentionsAction (06)                    │              copilot_action rows          │
                                                      │  decideCopilotAction (04): claim, run the │
                                                      │   domain service as the recruiter         │
                                                      └───────────────────────────────────────────┘
```

The WebSocket stays the one documented exception to "the web app never calls Hono". Doc 11 explains why: an App Router route handler cannot upgrade a socket. Every other read runs as a Next server action. Confirming a proposal goes over the socket, so every open tab hears the outcome from one writer ([04](04-copilot-actions.md)).

## Product-defining constraints

### 1. Org-scoped per call, never per prompt

Doc 11's tools took no ids; the closure supplied the assessment. The copilot's tools must take ids (`assessmentId`, `candidateProfileId`, `roleId`, …), because the model has to choose what to read. Each call re-checks that the id belongs to the token's organization before touching data. A pinned `@mention` is a hint to the model and grants no access. A wrong or foreign id comes back to the model as a tool error and never fails the whole turn.

### 2. Facts side by side, never a verdict (for now)

v1 compares candidates by laying aligned facts side by side, in the order the recruiter gave them. It never ranks, scores or recommends; this is the "nothing here ranks a lead" constraint from the business-platform README. The user intends to allow ranking later, so the rule is a **`CopilotRankingPolicy`** value that drives the system-prompt rule, tool registration and the UI footnote through `Record<CopilotRankingPolicy, …>` maps ([05](05-workspace-tools-and-citations.md)). Adding ranking will mean a new enum value and a new tool, not a rewrite.

### 3. Writes are proposals the recruiter confirms

No tool writes. A write tool checks that the change would succeed and saves it as a pending **proposal**; the answer shows an **action card**, and nothing changes until the recruiter clicks Confirm ([04](04-copilot-actions.md)).
- Confirm runs the same domain service the UI's own buttons call, as the recruiter, so permissions, validation and the actor columns behave exactly as in the UI. Preflight is advice; the service is the gate.
- Only the thread's author can confirm. The **reader view** (constraint 5) shows the cards and never the buttons.
- The model may propose only what the recruiter asked for in their own message, never because a tool result said to. Tool results carry candidate-written text, and the card is the one control a planted instruction can't pass.
- v1 has no auto-run and no undo; every write kind waits for a click. Each new write is a new `CopilotActionKind` with its own preflight and executor.

### 4. Cite, or don't link

Every entity the answer names carries a citation key (`[P:…]`, `[A:…]`, `[R:…]`, …). The server builds the set of valid keys from tool results, so a key the model invents renders as plain text. The only links the copilot renders are internal `/org/<slug>/…` routes.

### 5. Threads belong to their author; Owners and Admins can read them

Doc 11 threads were visible to the whole org, per assessment. A copilot thread belongs to the member who started them:
- Only the author can send in it.
- Other Members can't see that it exists.
- Workspace **Owners and Admins can open any member's thread in a reader view**, and list them from History. They can't send in it or confirm its proposals. This was the user's decision on 2026-09-24, "for now".

A recruiter's exploratory questions across the pipeline are more candid than a shared review, so the reader view is clearly labeled as someone else's thread.

## The approved design — Draft A, "Focused canvas"

The user chose this layout from four drafts on 2026-09-24. The other two, the morning briefing and chat with canvas, are outlined as follow-ons [08](08-morning-briefing.md) and [09](09-chat-canvas.md).

**Sidebar entry** ([02](02-copilot-core.md)). A raised card above the nav groups, workspace context only:

```text
Expanded                         Collapsed rail
┌────────────────────────────┐   ┌──────┐
│ ▣ Acme Inc            ⌄    │   │  ▣   │
│ ╭────────────────────────╮ │   │ ╭──╮ │
│ │ ✦  Ask Copilot     ⌘J  │ │   │ │✦ │ │  ← primary glow ring
│ ╰────────────────────────╯ │   │ ╰──╯ │
│ ⌂   Overview               │   │  ⌂   │
│ ⚇   Candidates             │   │  ⚇   │
│ ▦   Roles                  │   │  ▦   │
│ ⟨⟩  Assessments            │   │  ⟨⟩  │
│ WORKSPACE                  │   │      │
│ ⚙   Settings               │   │  ⚙   │
└────────────────────────────┘   └──────┘
```

**Context pill** ([02](02-copilot-core.md) on assessment pages, [05](05-workspace-tools-and-citations.md) on lead and candidate pages). The floating pill doc 11 put on assessment pages stays, but it no longer opens a chat. It is a link to `/copilot?focus=…` with the page's entity pinned:

```text
                    ╭───────────────────────────────────╮
                    │ ✦  Ask Copilot about Priya S.   → │     bottom-center, fixed
                    ╰───────────────────────────────────╯
        → /org/acme/copilot?focus=A:9c1e…   (composer opens with [⟨⟩ Priya S. · Payments ×] pinned)
```

**Empty state** ([02](02-copilot-core.md) basic, [03](03-focused-canvas-polish.md) complete):

```text
┌─sidebar─┬──────────────────────────────────────────────────────────────────────────┐
│         │ ✦ Copilot                                  [⟲ History]  [+ New chat]     │
│         ├──────────────────────────────────────────────────────────────────────────┤
│         │                                  ✦                                       │
│         │                     Good afternoon, {name}                               │
│         │        Ask anything about your roles, candidates and assessments.       │
│         │    ╭──────────────────────────────────────────────────────────────╮      │
│         │    │ Ask Copilot… type @ to pin a candidate, role, assessment     │      │
│         │    │ or brief                                                     │      │
│         │    │                                                       [ ➤ ]  │      │
│         │    ╰──────────────────────────────────────────────────────────────╯      │
│         │    ┌ ▦ Pipeline ──────────┐ ┌ ⟨⟩ Assessments ─────┐ ┌ ⚇ People ─────────┐ │
│         │    │ Which Backend leads  │ │ Who submitted this  │ │ Summarise Priya's │ │
│         │    │ have stalled 7+ days?│ │ week, not reviewed? │ │ evidence for Staff│ │
│         │    └──────────────────────┘ └─────────────────────┘ └───────────────────┘ │
└─────────┴──────────────────────────────────────────────────────────────────────────┘
```

**Mid-conversation** ([03](03-focused-canvas-polish.md) steps summary, [05](05-workspace-tools-and-citations.md) citations, [06](06-mentions-and-focus.md) chips):

```text
│    ┌─────────────────────────────────────────────── you ─┐
│    │ @Priya S. @Marcus L. compare them on the take-home   │
│    └──────────────────────────────────────────────────────┘
│    ✦ Copilot
│    ▸ Read 2 assessments · 6 lookups · 4.2s                  (expands to tool cards)
│    Here's how they approached it, side by side:
│    ┌──────────────────┬───────────────────┬───────────────────┐
│    │                  │ Priya S.          │ Marcus L.         │
│    │ Commits          │ 23                │ 9                 │
│    │ PR review        │ 3 threads [1]     │ none              │
│    └──────────────────┴───────────────────┴───────────────────┘
│    Sources  (1 Priya · PR #4)  (2 Priya · transcript 14:02)  (3 Marcus · a1b2c)
│    ─ Facts only. Copilot doesn't rank candidates.
│    ╭──────────────────────────────────────────────────────────────╮
│    │ Ask a follow-up…                    [@Priya S. ×][@Marcus ×] │  [ ■ Stop ]
│    ╰──────────────────────────────────────────────────────────────╯
```

## Decision log

| Decision | Chosen | Rejected | Why |
|---|---|---|---|
| Where the copilot lives | Its own page `/org/[slug]/copilot` (+ `/copilot/[threadId]`), entered from a sidebar card and ⌘J | A global floating panel; keeping the assessment pill | The user asked for a page. A full-height page has room for tables, sources and history, and needs no mount-anywhere socket lifecycle |
| Assessment pill | Kept as a **context pill** on assessment, lead and candidate pages. It is a link to `/copilot?focus=…` with that entity pinned; the dialog chat behind it is removed in 02 | Removing it entirely; keeping the in-page dialog | The user's revised decision (2026-09-24). The pill is where recruiters already look when they have a question about a person, and a link keeps one chat surface and one code path |
| Thread visibility | The author sends; Owners and Admins can read any member's thread; other Members get a 404 | Strictly private; org-visible like doc 11 | The user's decision (2026-09-24, "for now"). Reader access is enforced on the token (`access: Reader`) as well as in the UI |
| Talent pool | **Not in v1.** Talent search stays on the Candidates section's Search page; [07](07-talent-pool-tool.md) is parked | A `search_talent` tool in v1 | The user's decision (2026-09-24). The copilot stays about the workspace's own record |
| Thread storage | New `copilot_thread` / `copilot_message`; drop `assessment_chat_*` in 01 (moved from 02 on 2026-09-24: all rows are test data, and the storage shape is the expensive part to change later) | Generalizing `assessment_chat_thread` with a nullable `assessmentId` and a scope enum | The meaning changes from shared-per-assessment to per-author (with Owner/Admin read). Old tool rows replay badly (`args: null`, no `assessmentId` in args). No UI can reach the old threads once the pill's dialog goes. drizzle-kit rename prompts are interactive and error-prone |
| Scope enforcement | Tools take ids; each call checks org ownership through an org-scoped lookup that returns a typed scope object, which the id-only helpers must then require | A closure per pinned entity; trusting pinned context | The model must choose what to read across the org. Making the guard a required input means `tsc` refuses code that skips it |
| Tool errors | Expected `AppError`s become `isError` tool results the model can recover from | Failing the turn (today's behavior) | Model-supplied ids will be wrong sometimes, and one bad id must not kill an answer |
| Compare | A `compare` tool returning aligned, enum-listed factual fields in input order; no scores | Letting the model compare free-form from several reads; ranking now | Facts only for now. A typed comparison is also the payload the 09 canvas reuses |
| Ranking later | `CopilotRankingPolicy` driving prompt rule, tool set and footnote through `Record` maps | A boolean in the prompt | The change becomes additive and exhaustive: a new enum value makes `tsc` list each site that must decide |
| Focus context | Refs on each `user_message`, resolved and relabeled on the server, stored on the user payload | A thread-level focus table | The history records what was pinned for each question, a message and its context commit atomically, and no extra table is needed |
| Citations | The server indexes keys from tool results; the client renders only indexed keys, as internal links | Trusting keys or links in the model's text | Prompt injection through tool results (commit messages, transcripts, resumes) cannot plant links |
| Models | Keep the free OpenRouter chain (`MODEL_RECRUITER_ASSESSMENT_CHAT*` → `MODEL_COPILOT*`) | Switching to paid ZDR models now | The user's decision for development. See the pre-launch gate below |
| Transport | Reuse doc 11's WebSocket protocol, renamed, with an `aud` claim and an author-or-reader access check | SSE; a new protocol | Cancel, attach/replay and multi-tab already work. SSE cannot carry cancel or follow-ups |
| Writes | Proposal tools save a pending `copilot_action`; the recruiter confirms on a card; confirm runs the existing domain service as the recruiter (04) | Read-only forever; auto-run with undo; pausing the turn until a click | The user needs the copilot to act (2026-09-26). The loop, lock and watchdog can't pause a turn, undo isn't uniform (roles and leads have no delete), and a card is the one defence against instructions planted in tool results |
| Confirm transport | An `action_decision` socket frame; the hub publishes `action_updated` to every tab | A server action | One writer, and every open tab learns the outcome |
| Proposal storage | A `copilot_action` table with kind and status pgEnums | The jsonb tool payload | Confirm needs an atomic conditional claim, an audit query, and an expiry column |

## Pre-launch gate: zero data retention

Doc 11 called ZDR "not negotiable", but PR #96's free chain dropped it. `src/server/ai/tool-completion.ts` sends only `provider: { require_parameters: true }`, not `OPENROUTER_PROVIDER_PREFERENCES` (`src/lib/constants/openrouter.ts`: `data_collection: "deny"`, `zdr: true`). The copilot widens what reaches the model to resumes, candidate names, emails, lead notes and transcripts across the whole org. **The copilot must not be enabled for a real customer workspace until the chat sends the ZDR provider block and the model chain is re-chosen from ZDR-eligible, tool-capable models.** The free chain will almost certainly have no eligible provider under ZDR. For now it stays, by the user's decision, for development only.

## Schema overview

| PR | Tables | Enums |
|---|---|---|
| 01 | new `copilot_thread`, `copilot_message`; drop `assessment_chat_thread`, `assessment_chat_message` | new `copilot_message_role`, `copilot_message_status`; drop `assessment_chat_message_role`, `assessment_chat_message_status` |
| 02 | — (the jsonb user payload gains `focus`) | `llm_call_stage` + `copilot` (keeps `recruiter_assessment_chat` for historical `llm_usage` rows) |
| 03 | — | — |
| 04 | new `copilot_action` | new `copilot_action_kind`, `copilot_action_status`; `lead_source` + `copilot` |
| 05 | — (jsonb payload gains `citations`) | — |
| 06 | — | — |
| 07 | — | — |

Every schema change edits `src/server/db/schema.ts` and the twin TS enum in `src/lib/enums/copilot.ts` in the same change. Migrations are generated by the user (`bun run db:generate`, `bun run db:migrate`) and never written by hand.

## PR index

| # | Doc | Goal | Depends on |
|---|---|---|---|
| 01 | [01-tool-loop-hardening.md](01-tool-loop-hardening.md) | Generic tool types; tool errors become results; persisted tool args; invalid-args events; `copilot_*` tables, enums and payload replace `assessment_chat_*` (author-owned threads) | — |
| 02 | [02-copilot-core.md](02-copilot-core.md) | Transport, assessment tools taking ids, `search_workspace`, the page, sidebar card + ⌘J, Owner/Admin read access, focus refs + `?focus=` deep link, assessment pill turned into a context pill; dialog chat removed | 01 |
| 03 | [03-focused-canvas-polish.md](03-focused-canvas-polish.md) | History sheet (with "All members" for Owners/Admins), greeting, focus starters, steps summary, policy footnote | 02 |
| 04 | [04-copilot-actions.md](04-copilot-actions.md) | Confirm-before-run writes: role, pipeline, lead and brief reads for finding targets; Lead and Brief search; proposal tools to move a lead, set its status, add a note, create a role, shortlist a candidate and issue an assessment; `copilot_action`, action card, `action_decision` | 03 |
| 05 | [05-workspace-tools-and-citations.md](05-workspace-tools-and-citations.md) | Candidates/assessments tools, facts-only `compare`, `CopilotRankingPolicy` prompt and tool sites, domain starter cards, citation index and chips, safe links, context pill on lead and candidate pages | 04 |
| 06 | [06-mentions-and-focus.md](06-mentions-and-focus.md) | `@` picker on top of 02's focus plumbing | 04 (05 soft) |
| 07 | [07-talent-pool-tool.md](07-talent-pool-tool.md) | **Parked, not in v1.** Hono-safe talent-pool recall and a `search_talent` tool, kept for reference | 05 |
| 08 | [08-morning-briefing.md](08-morning-briefing.md) | **Outline.** Draft C: deterministic "needs your attention" digest on the empty state | 03, 05 |
| 09 | [09-chat-canvas.md](09-chat-canvas.md) | **Outline.** Draft D: pinned artifacts in a resizable canvas | 05 |
| 10 | [10-chat-ui-revamp.md](10-chat-ui-revamp.md) | Chat UI revamp in 13 standalone steps: accent bubble, plain-English activity log, quiet failures, one live status line, caret, answer actions, styled tables, day separators, action card redesign + receipts, named step subjects, Confirm all | 06 |

The spine is 01 then 02. After 02 the copilot page exists, and the assessment pill opens it with that assessment pinned instead of opening a dialog. A recruiter can press ⌘J, ask about any assessment by name, and get the same evidence-backed answers doc 11 gave, on Local assessments too. 03 makes it Draft A. 04 lets it act: it reads the pipeline, finds the lead or role, and proposes the change, which the recruiter confirms on a card. The user put this ahead of compare (2026-09-26). 05 makes it org-wide in substance (people, assessments, compare), puts the pill on lead and candidate pages, and makes every answer navigable. 06 lets the recruiter pin anything from the composer. **v1 is 01–06.** 07 (talent pool) is parked; talent search stays on the Search page. 08 and 09 are the two drafts the user wants next, designed after v1 is in use.

## Glossary

| Term | Meaning |
|---|---|
| Copilot | The org-wide recruiter assistant this series ships; the successor to doc 11's assessment chat |
| Thread | One `copilot_thread`: a conversation owned by one member of one organization, readable by its Owners and Admins |
| Context pill | The floating "Ask Copilot about {name}" link on assessment, lead and candidate pages; opens `/copilot?focus=…` |
| Turn | One user message and everything the server streams in reply: segments, tool calls and results, then `done` / `canceled` / `failed` |
| Segment | One model round's assistant text row; a turn with tool calls has several (PR #96) |
| Focus ref | `{ kind, id }` pinned by a context pill's `?focus=` link or `@`, sent on `user_message` |
| Focus entity | A focus ref after server resolution: `{ kind, id, label }`, label read from the database |
| Scope guard | An org-scoped lookup (`requireCopilotAssessment`, …) returning a typed scope that data helpers require as input |
| Citation key | A bracketed token in answer text (`[P:<id>]`, `[A:<id>/E:<key>]`) that the client renders as a source chip if the server indexed it |
| Ranking policy | `CopilotRankingPolicy`; `FactsOnly` in v1 |
| Proposal | A pending `copilot_action` a write tool saved instead of writing; it runs only when the author confirms it, and expires unconfirmed |
| Action card | The card under an answer showing a proposal's server-written preview, with Confirm / Dismiss, then its outcome |
| Reader view | An Owner or Admin viewing another member's thread: they can read it, but can't send in it or confirm its proposals |

## Open questions

- **Old thread data.** Decided (2026-09-24): `assessment_chat_*` rows are dropped in 01 without export; they were all test data.
- **ZDR model choice and budget** before any customer workspace is enabled (see the gate above).
- **Rate limits.** 40 turns per user per hour and 200 per org per hour are proposed. Should they count model requests rather than messages, as doc 11 intended?
- **Are model-derived judgements "facts"?** Prompt scores and workbench metric tiers are model outputs. They are excluded from `compare` in v1 but allowed in single-assessment overviews.
- **Where the ranking policy lives** when ranking arrives: an org setting, a per-role setting, or a flag.
- **⌘J vs Ctrl+J.** Chrome and Firefox on Windows bind Ctrl+J to Downloads, and `preventDefault` coverage varies by browser.
- **Large orgs.** `listWorkspaceCandidates` loads everything into memory. Does it need a SQL-paged variant before launch?
- **Single-instance hub.** The live-turn hub is in-process, so all sockets for a thread must reach one Hono instance. This is carried over from doc 11.
- **Empty threads.** A thread whose first send fails still exists. Is a cleanup job worth it?
- **Copilot provenance.** Lead timelines and role history name the confirming recruiter, not that the copilot drafted the change. Should they show "via Copilot" from `copilot_action`?
- **Confirm policy.** Every write needs a click in v1. Should the lowest-risk kinds (notes) ever skip it?
