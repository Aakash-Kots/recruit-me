# 03 — Focused canvas polish: history, greeting, steps summary, footnote

## Context

[02](02-copilot-core.md) ships a working copilot page, but the page is plain: a centered prompt, a message column and a composer. This PR brings it up to the approved **Draft A** ([README](README.md#the-approved-design--draft-a-focused-canvas)):
- a header with **History** and **+ New chat**;
- a greeting empty state, with focus starters when the page opens with an assessment pinned;
- each assistant turn's tool calls **collapsed into one steps summary line**;
- a **policy footnote** under answers.

It is UI plus one list service. It adds no tools, changes no protocol, and needs no migration.

The **domain starter cards** (Pipeline / Assessments / People) moved to [05](05-workspace-tools-and-citations.md). No org-level starter can be answered by the tools that exist before 04 and 05: `search_workspace` needs a name to search for, and no tool lists assessments.

## Depends on

- [02](02-copilot-core.md): the copilot page, `copilot_thread.lastMessageAt`, `copilot_message.completedAt`, `done.durationMs`, the `reduceCopilot` state behind `use-copilot-socket`, the tool card, the seeded focus chips, and `resolveCopilotThreadAccess` with its org-wide `(organization_id, last_message_at)` index.
- `assertOrganizationRole` (`src/server/services/organizations/assert-organization-role.ts`), `OrganizationRole` and `ORGANIZATION_MANAGER_ROLES`.
- shadcn `sheet`, `collapsible`, `toggle-group`, `button`, `skeleton`, `sonner`, plus `blur-fade` and `animated-shiny-text` (flat under `src/shadcn-components/`).
- `formatTimeDistance` (`src/lib/helpers/common/format-time-distance.ts`).

## Reconciliation with what shipped

- Doc 11's `AssessmentChatThreadSwitcher` was a dropdown of org-visible threads for one assessment. 02 deleted it, together with `list-assessment-chat-threads.ts`. History here is a new, per-user list that spans the whole workspace.
- Doc 11's starter strings didn't survive 02, so there was no `COPILOT_STARTER_QUESTIONS` to replace. This PR adds `COPILOT_FOCUS_STARTERS` only.
- Doc 11's overlay rendered every tool call as its own card inline. On a page where one answer may take six lookups, that buries the prose, so this PR folds the cards.
- 02 already had a header, inline in `copilot-conversation.tsx` (title plus New chat). This PR moves it into its own file and adds History.
- 02's `TOOL_LABELS` was private to the tool card. It moved to `COPILOT_TOOL_LABELS`, because the steps line uses it too.
- 02 sent `done.durationMs` but neither folded nor persisted it. This PR folds it in the reducer and derives it on load.
- No `<Toaster />` was mounted under `/org`. This PR mounts one in the org layout, for the Copy toast.

## Header

```text
✦ Copilot  {thread title}                         [⟲ History]  [+ New chat]
```

`copilot-header.tsx` is rendered by `copilot-conversation.tsx`. It spans the full page width (`h-12`, `border-b`, `px-4`) and does not follow the max-w column. The thread title is muted and is left out before the first message.
- **"+ New chat"** keeps 02's mechanism: a button that bumps a generation key and calls `router.push('/copilot')`.
  - It can't be a plain `Link`. The first send rewrites the URL with `history.replaceState`, so navigating to `/copilot` may land on the same mounted page, and only the generation key forces a clean remount.
  - It is hidden while the current thread is empty.
- **"History"** is a ghost button with the `ClockCounterClockwise` icon. It opens the sheet below.

`copilot-panel.tsx` keys `<CopilotConversation>` by thread id, so moving between threads from History always remounts the reducer and the socket.

## History sheet

`copilot-history-sheet.tsx`: a shadcn `Sheet` with `side="right"` and `sm:max-w-sm`.

```text
┌ History ──────────────────────────── ✕ ┐
│ [ Mine | All members ]                  │ ← Owners and Admins only
│ Today                                   │
│  Compare Priya and Marcus on take…  2h  │ ← current thread: bg-accent
│  Backend leads stalled this week    5h  │
│ Previous 7 days                         │
│  Prep for 11:00 call with Dana      3d  │
│ Older                                   │
│  …                                      │
│           [ Load more ]                 │
└─────────────────────────────────────────┘
```

**Service.** `src/server/services/copilot/list-copilot-threads.ts`:

```ts
/** Workspace threads the viewer may open, newest activity first, one page at a time. */
export async function listCopilotThreads(input): Promise<CopilotThreadPage>
// input = { organizationId, userId, scope: CopilotHistoryScope, cursor: CopilotThreadCursor | null, limit, database? }
// CopilotThreadPage = { threads: CopilotThreadSummary[]; nextCursor: CopilotThreadCursor | null }
// CopilotThreadSummary = { id, title, lastMessageAt, author: { userId, name } }
```

- **Scope.** `CopilotHistoryScope` is `Mine | AllMembers`.
  - The service always calls `assertOrganizationRole` with `COPILOT_HISTORY_SCOPE_ROLES[scope]`: every role for `Mine`, `ORGANIZATION_MANAGER_ROLES` for `AllMembers`. A Member asking for `AllMembers` gets `OrganizationRoleRequiredError`. This is how README constraint 5 ("Owners and Admins can read") shows up in the list.
  - `Mine` adds `createdByUserId = userId`.
- Both scopes filter `organizationId = ? and lastMessageAt is not null`, so an empty or never-sent thread never lists.
- **Ordering.** It orders by `(lastMessageAt desc, id desc)` and fetches `limit + 1` rows, so it knows whether another page exists without a count query.
  - The keyset cursor is `{ lastMessageAt, id }`. Postgres scans 02's ascending indexes backward.
  - `lastMessageAt` is written from a JS `Date`, so it has millisecond precision and the cursor matches exactly.
- It joins `user` once for the author name.
- `COPILOT_HISTORY_PAGE_SIZE = 30`.

**Loading: fetched when the sheet opens.**
- Opening the sheet calls `listCopilotThreadsAction` (`src/app/org/[orgSlug]/actions.ts`, schema `listCopilotThreadsSchema`) through `useTransition`, with skeleton rows while the first page loads.
- "Load more" appends the next page.
- A reply to a superseded request (a reopen, a scope switch) is dropped.
- A failed load shows inline with "Try again".
- Every open refetches, so the list is always current. That is why there's no server-seeded first page and no optimistic prepend from the socket, and the reducer and socket hook carry no history state.
- Ages are measured from the fetch time.

**Scope toggle.** For Owners and Admins, the sheet shows a two-option `ToggleGroup` under its title, defaulting to "Mine". The panel passes `canReadAllThreads`, computed on the server from the member's role, and the toggle isn't rendered without it. In "All members" every row shows its author's name as a muted second line, and opening another member's thread lands on 02's read-only reader view. Switching scope clears the list and refetches the first page.

**Grouping.** `groupCopilotThreadsByRecency` (`src/lib/helpers/copilot/group-copilot-threads-by-recency.ts`, pure, unit-tested) buckets by the viewer's local calendar day, using the `CopilotHistoryBucket` enum: `Today | Yesterday | PreviousSevenDays | Older`. The right-hand age uses `formatTimeDistance`.

**Selecting.** Each row is a `Link` to `/copilot/<id>`, wrapped in `SheetClose`. The panel is a server page, so switching threads is a real navigation, and 02's access check applies: the author gets the full view, and an Owner or Admin gets the reader view.

Rename, delete and title search are deferred (see Open questions).

## Greeting and focus starters

`copilot-empty-state.tsx` grows from 02's single line into this layout. The composer sits centered under the greeting until the first send, then docks at the bottom.

```text
            Good afternoon, {firstName}
   Ask anything about your roles, candidates and assessments.
   ╭──────────────────── composer ─────────────────────╮
     ( What did they build first? ) ( How did they use the AI? ) …   ← only with a pinned assessment
```

- **Greeting.**
  - `COPILOT_GREETING_BY_DAYPART: Record<CopilotDaypart, string>` holds "Good morning", "Good afternoon" and "Good evening". `CopilotDaypart` has three values: `Morning` before 12:00, `Afternoon` before 18:00, and `Evening` otherwise.
  - The daypart is computed **on the client** from the local hour. To avoid a hydration mismatch, the server renders "Hi, {firstName}", and `useSyncExternalStore` swaps in the daypart once hydrated (server snapshot `null`).
  - `firstName` is the first whitespace token of `user.name`, passed down from the panel.
- **Focus starters.**
  - When a chip is pinned (for example, seeded by 02's `?focus=` context pill), a row of chips comes from `COPILOT_FOCUS_STARTERS: Record<CopilotEntityKind, readonly string[]>`, keyed by the first pinned entity's kind.
  - The greeting's second line becomes "Ask about {label}."
  - Clicking a starter **sends** it with the pinned focus, like any send.
  - Only `Assessment` has questions ("What did they build first?", "How did they use the AI?", "Anything a reviewer should look at?"). `Candidate` and `Role` are empty until 04 and 05 give those kinds tools that can answer them. Removing the chip removes the starters.
- **Motion.** The empty state fades in with `BlurFade`. It is skipped when motion's `useReducedMotion()` is true.

## Steps summary

A turn's tool rows are folded into one collapsible line above the turn's prose:

```text
✦ Copilot
▸ Read 2 assessments · 6 lookups · 4.2s
Here's how they approached it…
```

**Grouping.** `groupCopilotTurns` (`src/lib/helpers/copilot/group-copilot-turns.ts`, pure) runs over the reducer's flat, ordinal-sorted rows and returns `CopilotTurnView[]`, one per user message: `{ user, steps, segments, status, durationMs }`.
- **Status.** Any failed row fails the turn; otherwise any streaming row keeps it streaming. A canceled turn is a failed row, so the UI treats it as failed.
- **Rendering.** `copilot-conversation.tsx` maps turns with `useMemo`. The new `copilot-turn.tsx` renders the user bubble, then `copilot-steps-summary.tsx`, then each segment through `copilot-message.tsx`.
  - Segments render one after another rather than merged into one string, so reasoning blocks and the streaming caret behave exactly as before.
  - `copilot-message.tsx` no longer renders tool rows.

Rounds interleave text and tools (PR #96), but the steps line still sits once, above all of the turn's prose. The narration sentences ("Let me check their commits…") stay in the prose, where they read naturally.

**Label.** `summarizeCopilotSteps({ steps, durationMs })` (`src/lib/helpers/copilot/summarize-copilot-steps.ts`, pure):
- It counts distinct entity ids by kind through `COPILOT_TOOL_ENTITY_ARG: Record<CopilotToolName, CopilotEntityKind | null>` and `COPILOT_ENTITY_ARG_KEY: Record<CopilotEntityKind, string>`. The args are read defensively, because they are whatever the model sent.
- It builds "Read 2 assessments, 1 role", then adds "· N lookups" (the tool call count), then "· 4.2s" ("1m 5s" from a minute up). The "Read" clause is left out when no record was read, as with a lone `search_workspace` call.
- Errors add "· 1 failed" in `text-destructive`. The line is **open by default** when any step failed, even one that fails mid-stream, so a recruiter sees why an answer is thin. Their own toggle wins from then on.
- The `Record` over `CopilotToolName` is exhaustive, so every tool 04 and 05 add must declare its entity kind.

**Live state.** While a turn streams, the line reads "Working… · 3 lookups" in `AnimatedShinyText`, with the newest step's `COPILOT_TOOL_LABELS` entry beside it ("Reading commits").

**Expanded view.** A `Collapsible` reveals 02's tool cards in call order, unchanged.

**Duration.** The turn's duration is the last segment's `durationMs`, and it shows only on a completed turn.
- On a live turn, the reducer stamps `done.durationMs` on the Text row at `done.ordinal`, creating an empty completed row if the final round streamed no text.
- On reload, `load-copilot-thread.ts` computes it for each completed Text row as its `completedAt` minus the preceding user row's `createdAt`.

## Policy footnote

A single muted line under the last segment of each **completed** assistant turn:

```text
─ Facts only. Copilot doesn't rank candidates.
```

- The text lives in `COPILOT_POLICY_FOOTNOTE: Record<CopilotRankingPolicy, string>` in `src/lib/constants/copilot.ts`. `CopilotRankingPolicy` (the single value `FactsOnly`, TS-only) is declared here in `src/lib/enums/copilot.ts`, and 05 inherits it rather than redeclaring it.
- This is the second of the three `Record` sites the README promises. 05 adds the prompt rules and the tool set.
- `copilot-turn.tsx` reads `COPILOT_POLICY_FOOTNOTE[COPILOT_DEFAULT_RANKING_POLICY]` directly. In v1 the policy never varies, so threading it through four components would be ceremony; 05 can turn it into a prop once it does.

The composer's helper text from doc 11 ("advisory… never scores, ranks, or compares") is removed. The footnote replaces it and now appears where the claim applies, not on every keystroke.

## Small fixes folded in

- **Retry.** "Try again" moves into `copilot-turn.tsx`, so it sits under the failed last turn, not at the bottom of the list.
- **Copy.** Each completed turn gets a hover `Copy` icon button. It copies the non-empty segment text, joined, using `navigator.clipboard.writeText` in the click handler, and shows a `sonner` toast.
- **Composer autosize.** shadcn's `Textarea` already had `field-sizing-content`. The cap rises from `max-h-40` to `max-h-48`.

## Files added / changed

| Path | Change |
|---|---|
| `src/server/services/copilot/list-copilot-threads.ts` | **new** |
| `src/server/services/copilot/load-copilot-thread.ts` | per-row `durationMs` on completed Text rows |
| `src/app/org/[orgSlug]/actions.ts` | `listCopilotThreadsAction` (takes `scope`) |
| `src/app/org/[orgSlug]/layout.tsx` | mounts `<Toaster />` |
| `src/lib/schemas.ts` | `listCopilotThreadsSchema`, `copilotThreadCursorSchema` |
| `src/lib/enums/copilot.ts` | `CopilotHistoryScope`, `CopilotHistoryBucket`, `CopilotDaypart`, `CopilotRankingPolicy` |
| `src/lib/constants/copilot.ts` | `COPILOT_HISTORY_PAGE_SIZE`, `COPILOT_HISTORY_SCOPE_ROLES`, `COPILOT_GREETING_BY_DAYPART`, `COPILOT_FOCUS_STARTERS`, `COPILOT_DEFAULT_RANKING_POLICY`, `COPILOT_POLICY_FOOTNOTE`, `COPILOT_TOOL_LABELS`, `COPILOT_TOOL_ENTITY_ARG`, `COPILOT_ENTITY_ARG_KEY` |
| `src/lib/types/copilot.ts` | `CopilotThreadSummary`, `CopilotThreadPage`, `CopilotThreadGroup`, `CopilotTurnView`, `CopilotStepsSummary`; `durationMs` on `CopilotTextMessageView` |
| `src/lib/helpers/copilot/{group-copilot-threads-by-recency,group-copilot-turns,summarize-copilot-steps}.ts` | **new**, pure |
| `src/lib/helpers/copilot/reduce-copilot.ts` | `done` stamps `durationMs` |
| `src/app/org/[orgSlug]/copilot/components/copilot-panel.tsx` | `firstName`, `canReadAllThreads`, keyed by thread id |
| `src/app/org/[orgSlug]/copilot/components/{copilot-header,copilot-history-sheet,copilot-turn,copilot-steps-summary}.tsx` | **new** |
| `src/app/org/[orgSlug]/copilot/components/{copilot-conversation,copilot-empty-state,copilot-composer,copilot-message,copilot-tool-card}.tsx` | turn grouping, greeting and starters, centered empty layout, helper text removed, shared tool labels |
| `tests/unit/copilot/{group-copilot-threads-by-recency,group-copilot-turns,summarize-copilot-steps,list-copilot-threads}.test.ts` | **new** |
| `tests/unit/copilot/reduce-copilot.test.ts` | `done` duration cases |

## Key decisions

- **Grouping in a pure helper, not in the reducer.** The reducer stays a faithful fold of frames into rows, as in doc 11. Turn grouping is a view concern, recomputed with `useMemo` from the rows.
- **History fetched on open.** It keeps the socket and reducer free of list state. It costs a round trip per open, and in return the list is never stale.
- **Starters send.** A chip that only pre-fills a box feels broken.
- **"Mine" by default, even for admins.** Admins mostly want their own threads. Reading others' threads is an explicit act, one toggle away.
- **Daypart on the client.** The server doesn't know the viewer's timezone, and a wrong "Good morning" is worse than none.

## Rejected alternatives

- **A left thread rail (Draft B).** Rejected at design review. It takes width from the answer column, and most recruiters work in one thread at a time.
- **Model-generated thread titles.** An extra model call per thread on the free chain, for little gain. The title stays the first message, truncated (02).
- **Server-seeded first page, kept live from the socket.** This was the original plan. It couples the socket hook and reducer to a list the page mostly doesn't show.
- **Domain starter cards before 05.** Replaced by assessment-shaped questions, they would duplicate the focus starters and still send recruiters to tools that can't list anything.

## Verification

- `bun run check` passes.
- Unit:
  - Recency buckets at the midnight, day-1, day-7 and day-8 boundaries, with local-constructed dates.
  - `groupCopilotTurns` on interleaved rounds, failed, canceled and streaming turns, and rows before the first prompt.
  - `summarizeCopilotSteps` counts distinct entities, not calls, handles a search-only turn, flags errors, and formats durations across the minute boundary.
  - `listCopilotThreads`: the roles depend on scope, `Mine` scopes by author, the cursor keysets, and `nextCursor` is set only when an extra row came back.
  - The reducer's `done` stamps `durationMs`, including on a final round that streamed no text.
- By hand:
  - An empty `/copilot` shows "Good {daypart}, {firstName}" with the composer centered.
  - Opening from the assessment pill shows the three focus chips, and clicking one sends it with the chip pinned.
  - After two chats, History lists both under Today with the current one highlighted. "Load more" appears after 30 threads. Clicking another thread navigates and remounts.
  - As an Admin, "All members" lists another member's thread with their name, and opening it shows the read-only view. As a Member, the toggle is absent, and a crafted `scope: "all_members"` action call returns `ORGANIZATION_ROLE_REQUIRED`.
  - An answer with several tool calls shows one "Read … · N lookups · Xs" line that expands to the cards. It says "Working…" while streaming, and a forced tool error opens it.
  - The footnote and Copy appear under completed answers only, not under failed or canceled ones, and Copy's toast shows.
  - "Try again" sits under the failed turn.
  - After a reload, durations still show.

## Open questions

- **Rename and delete threads.** Deferred. They are writes to the user's own data, not the hiring record, so they wouldn't need 04's confirm card. They're left out only to keep this PR small.
- **Search in History.** Deferred. A title `ilike` would be cheap, and it can wait until thread counts grow.
