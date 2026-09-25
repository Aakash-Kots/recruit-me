# 03 — Focused canvas polish: history, greeting, steps summary, footnote

## Context

[02](02-copilot-core.md) ships a working copilot page, but the page is plain: a centered prompt, a message column and a composer. This PR brings it up to the approved **Draft A** ([README](README.md#the-approved-design--draft-a-focused-canvas)):
- a header with **History** and **+ New chat**;
- a greeting empty state with **starter cards** grouped by domain, or focus starters when the page opens with an entity pinned;
- each assistant turn's tool calls **collapsed into one steps summary line**;
- a **policy footnote** under answers.

It is UI plus one list service. It adds no tools and changes no protocol.

## Depends on

- [02](02-copilot-core.md): the copilot page, `copilot_thread.lastMessageAt`, `copilot_message.completedAt`, `done.durationMs`, the `reduceCopilot` state behind `use-copilot-socket`, the tool card, the seeded focus chips, and `resolveCopilotThreadAccess` with its org-wide `(organization_id, last_message_at desc)` index.
- `assertOrganizationRole` (`src/server/services/organizations/assert-organization-role.ts`) and `OrganizationRole` (`src/lib/enums/organizations.ts`).
- shadcn `sheet`, `collapsible`, `scroll-area`, `button`, `card`, `skeleton` (flat under `src/shadcn-components/`).
- `formatTimeDistance` (`src/lib/helpers/common/format-time-distance.ts`), `requireWorkspace` (`src/server/organizations.ts`).
- `CopilotRankingPolicy`, with the single value `FactsOnly`. 02 left it out as dead code, so whichever of 03 and [04](04-workspace-tools-and-citations.md) lands first declares it.

## Reconciliation with what shipped

- Doc 11's `AssessmentChatThreadSwitcher` was a dropdown of org-visible threads for one assessment. 02 deleted it, together with `list-assessment-chat-threads.ts`. History here is a new, per-user list that spans the whole workspace.
- Doc 11's starters (`RECRUITER_CHAT_STARTER_QUESTIONS`) were four assessment-scoped strings. 02 moved them to `COPILOT_*` unchanged, and this PR replaces them with grouped, org-level starters.
- Doc 11's overlay rendered every tool call as its own card inline. On a page where one answer may take six lookups, that buries the prose, so this PR folds the cards.

## Header

```text
✦ Copilot                                        [⟲ History]  [+ New chat]
```

`copilot-header.tsx` is a client component rendered by `copilot-panel.tsx` above the message column. It spans the full page width (`border-b`, `h-12`, `px-4`) and does not follow the max-w column.
- **"+ New chat"** is a `Link` to `/copilot`. It is hidden while the current thread is empty, since there is nothing to leave.
- **"History"** opens the sheet below. It is a ghost button with the `ClockCounterClockwise` icon.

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
export async function listCopilotThreads(input: ListCopilotThreadsInput): Promise<CopilotThreadPage>
// ListCopilotThreadsInput = { organizationId, userId, scope: CopilotHistoryScope, cursor: CopilotThreadCursor | null, limit, database? }
// CopilotThreadPage = { threads: CopilotThreadSummary[]; nextCursor: CopilotThreadCursor | null }
// CopilotThreadSummary = { id, title, lastMessageAt, author: { userId, name } }
```

- **Scope.** `CopilotHistoryScope` is `Mine | AllMembers`.
  - `Mine` filters `createdByUserId = userId`.
  - `AllMembers` drops that filter, and the service first calls `assertOrganizationRole` with `allowedRoles: [Owner, Admin]`. A Member asking for it gets the same typed error the rest of the codebase uses for role checks. This is how README constraint 5 ("Owners and Admins can read") shows up in the list.
- Both scopes filter `organizationId = ? and lastMessageAt is not null`, so an empty or never-sent thread never lists (README open question "Empty threads").
- It orders by `(lastMessageAt desc, id desc)` and uses a keyset cursor `{ lastMessageAt, id }`. That matches 02's per-author index for `Mine` and its org-wide index for `AllMembers`.
- It joins `user` once for the author name.
- `COPILOT_HISTORY_PAGE_SIZE = 30`.

**Loading.**
- `copilot-panel.tsx` loads the first page on the server alongside the thread and passes it as props; there is no effect fetch.
- "Load more" calls `listCopilotThreadsAction` (`src/app/org/[orgSlug]/actions.ts`, schema `listCopilotThreadsSchema`) through `useTransition`.
- The sheet's list lives in the `reduceCopilot` state as `historyThreads` (02 has no store; the hook runs a per-mount `useReducer`), so when a first send creates a thread, the hook can prepend it optimistically (title from the message, `lastMessageAt` now) without a refetch.
- A `done` frame moves the current thread to the top.

**Scope toggle.** For Owners and Admins, the sheet shows a two-option `ToggleGroup` under its title, defaulting to "Mine". The panel passes `canReadAllThreads` (computed on the server from the member's role), and the toggle isn't rendered without it. In "All members", rows by other people show the author's name as a muted second line, and opening one lands on 02's read-only reader view. Switching scope refetches the first page through the action, and the list resets.

**Grouping.** `groupCopilotThreadsByRecency` (`src/lib/helpers/copilot/group-copilot-threads-by-recency.ts`, pure, unit-tested) buckets by the viewer's local calendar day. The buckets are the `CopilotHistoryBucket` enum: `Today | Yesterday | PreviousSevenDays | Older`. The right-hand age uses `formatTimeDistance`.

**Selecting.** Each row is a `Link` to `/copilot/<id>`, which closes the sheet on navigation. The panel is a server page, so switching threads is a real navigation, and 02's access check applies: the author gets the full view, and an Owner or Admin gets the reader view.

Rename and delete are out of scope. Both are writes, but to the user's own data rather than the hiring record, so they don't breach "read-only". They are left out only to keep this PR small (open question below).

## Greeting and starter cards

`copilot-empty-state.tsx` grows from 02's single line into the approved layout:

```text
                         ✦
            Good afternoon, {firstName}
   Ask anything about your roles, candidates and assessments.
   ╭──────────────────── composer ─────────────────────╮
   ┌ ▦ Pipeline ─────────┐ ┌ ⟨⟩ Assessments ────┐ ┌ ⚇ People ─────────┐
   │ Which Backend leads │ │ Who submitted this │ │ Summarise Priya's │
   │ have stalled 7+ d?  │ │ week, not reviewed?│ │ evidence for Staff│
   └─────────────────────┘ └────────────────────┘ └───────────────────┘
```

- **Greeting.**
  - `COPILOT_GREETING_BY_DAYPART: Record<CopilotDaypart, string>` holds "Good morning", "Good afternoon" and "Good evening". `CopilotDaypart` has three values: `Morning` before 12:00, `Afternoon` before 18:00, and `Evening` otherwise.
  - The daypart is computed **on the client** from the local hour, so the server's timezone never leaks into it. To avoid a hydration mismatch, the server renders only the name line ("Hi, {firstName}"), and the daypart replaces it after mount through `useSyncExternalStore` with a server snapshot of `null`.
  - `firstName` is the first whitespace token of `user.name` from the session, which the panel passes as a prop.
- **Starters.**
  - `COPILOT_STARTER_GROUPS` in `src/lib/constants/copilot.ts` is a readonly array of `{ kind: CopilotStarterKind, questions: readonly string[] }`. `CopilotStarterKind` is `Pipeline | Assessments | People`.
  - Each kind maps to a Phosphor icon and a label through `Record<CopilotStarterKind, …>` in the component.
  - The three cards show the first question of each group. On `sm` and above, each card gets a small "More" that expands it to its full list.
  - Clicking a question **sends** it. It doesn't only fill the composer, because a starter is a finished question.
- **Focus starters.** When the page opens with focus seeded by the context pill (02's `?focus=`), the three domain cards give way to one row of chips from `COPILOT_FOCUS_STARTERS: Record<CopilotEntityKind, readonly string[]>`, keyed by the first pinned entity's kind. For example, for an assessment: "What did they build first?", "How did they use the AI?", "Anything a reviewer should look at?". The greeting's second line becomes "Ask about {label}". Clicking one sends with the pinned focus, like any send. In this PR only the `Assessment` entry is reachable. 04 fills `Candidate` and `Lead` when it adds their pills, and the `Record` keeps them from being forgotten.
- **Starters must be answerable by the tools that exist when they ship.** In this PR, before 04's workspace tools, the Pipeline and People groups carry assessment-shaped questions ("Which assessments are waiting on a human review?", "Summarise the most recent submission"). 04 swaps in the questions from the wireframe. The constant's JSDoc says so, and 04's file list edits it.
- Motion: the empty state fades in with `blur-fade.tsx` (already installed), wrapped in `motion-reduce:` so it's skipped under reduced motion.

## Steps summary

A turn's tool rows are folded into one collapsible line above the turn's prose:

```text
✦ Copilot
▸ Read 2 assessments · 6 lookups · 4.2s
Here's how they approached it…
```

**Grouping.** `groupCopilotTurns` (`src/lib/helpers/copilot/group-copilot-turns.ts`, pure) runs over the store's flat, ordinal-sorted rows and returns `CopilotTurnView[]`, one per user message: `{ user, steps: CopilotToolRowView[], segments: CopilotTextRowView[], status, durationMs }`. The rendering changes to:
- `copilot-conversation.tsx` maps turns, not rows;
- the new `copilot-turn.tsx` renders the user bubble, then `copilot-steps-summary.tsx`, then the concatenated segments through `copilot-message.tsx`.

Rounds interleave text and tools (PR #96), but the steps line still sits once, above all of the turn's prose. The narration sentences ("Let me check their commits…") stay in the prose, where they read naturally.

**Label.** `summarizeCopilotSteps(steps)` (`src/lib/helpers/copilot/summarize-copilot-steps.ts`, pure):
- It counts distinct `args.assessmentId` / `candidateProfileId` / `roleId` values by entity kind, using `COPILOT_TOOL_ENTITY_ARG: Record<CopilotToolName, CopilotEntityKind | null>`.
- It builds "Read 2 assessments · 1 role", then adds "· N lookups" (the tool call count), then "· 4.2s".
- Errors add "· 1 failed" in `text-destructive`. The line is **open by default** when any step failed, so a recruiter sees why an answer is thin.
- The `Record` over `CopilotToolName` is exhaustive, so every tool 04 adds must declare its entity kind.

**Live state.** While a turn streams, the line reads "Working… · 3 lookups" with `animated-shiny-text.tsx`. The newest step's label shows beside it ("Reading commits"), taken from 02's `TOOL_LABELS`.

**Expanded view.** `Collapsible` reveals 02's tool cards in call order, unchanged, including args, the result preview and error styling from 01.

**Duration.**
- On a live turn it comes from `done.durationMs`.
- On reload it is the last assistant row's `completedAt` minus the user row's `createdAt`, computed in `load-copilot-thread.ts` and carried on the loaded view.
- A failed or canceled turn shows no duration.

## Policy footnote

A single muted line under the last segment of each **completed** assistant turn:

```text
─ Facts only. Copilot doesn't rank candidates.
```

`COPILOT_POLICY_FOOTNOTE: Record<CopilotRankingPolicy, string>` lives in `src/lib/constants/copilot.ts`. This is the second of the three `Record` sites the README promises (04 adds the prompt rules and the tool set, and moves 02's single prompt string into its `Record`). The component reads the policy from a panel prop; in v1 that is always `FactsOnly`, from `COPILOT_DEFAULT_RANKING_POLICY`.

The composer's helper text from doc 11 ("advisory… never scores, ranks, or compares") is removed. The footnote replaces it, and it now appears where the claim applies, not on every keystroke.

## Small fixes folded in

- **Retry.** 02 carries over doc 11's "Try again", which re-sends the last user text. It moves into `copilot-turn.tsx` so it sits under the failed turn, not at the bottom of the list.
- **Copy.** A hover `Copy` icon button on each completed turn copies the concatenated segment text. It uses `navigator.clipboard.writeText` in the click handler and shows a `sonner` toast.
- **Composer autosize.** The `Textarea` grows up to `max-h-48` via `field-sizing-content` (Tailwind v4), with no JS measuring.

## Files added / changed

| Path | Change |
|---|---|
| `src/server/services/copilot/list-copilot-threads.ts` | **new** |
| `src/server/services/copilot/load-copilot-thread.ts` | turn durations on the loaded view |
| `src/app/org/[orgSlug]/actions.ts` | `listCopilotThreadsAction` (takes `scope`) |
| `src/lib/schemas.ts` | `listCopilotThreadsSchema`, `copilotThreadCursorSchema` |
| `src/lib/enums/copilot.ts` | `CopilotHistoryBucket`, `CopilotHistoryScope`, `CopilotDaypart`, `CopilotStarterKind` |
| `src/lib/constants/copilot.ts` | `COPILOT_HISTORY_PAGE_SIZE`, `COPILOT_GREETING_BY_DAYPART`, `COPILOT_STARTER_GROUPS`, `COPILOT_FOCUS_STARTERS`, `COPILOT_POLICY_FOOTNOTE`, `COPILOT_TOOL_ENTITY_ARG`, `COPILOT_DEFAULT_RANKING_POLICY` |
| `src/lib/types/copilot.ts` | `CopilotThreadSummary`, `CopilotThreadPage`, `CopilotThreadCursor`, `CopilotTurnView` |
| `src/lib/helpers/copilot/{group-copilot-threads-by-recency,group-copilot-turns,summarize-copilot-steps}.ts` | **new**, pure |
| `src/lib/helpers/copilot/reduce-copilot.ts` | `historyThreads`, optimistic prepend and move-to-top |
| `src/hooks/use-copilot-socket.ts` | prepend on first send; move to top on `done` |
| `src/app/org/[orgSlug]/copilot/components/copilot-panel.tsx` | first history page, `firstName`, `canReadAllThreads`, policy props |
| `src/app/org/[orgSlug]/copilot/components/{copilot-header,copilot-history-sheet,copilot-turn,copilot-steps-summary}.tsx` | **new** |
| `src/app/org/[orgSlug]/copilot/components/{copilot-conversation,copilot-empty-state,copilot-composer,copilot-message}.tsx` | turn grouping, greeting and starters, footnote, autosize |
| `tests/unit/copilot/{group-copilot-threads-by-recency,group-copilot-turns,summarize-copilot-steps}.test.ts` | **new** |

## Key decisions

- **Grouping in a pure helper, not in the reducer.** The reducer stays a faithful fold of frames into rows, as in doc 11. Turn grouping is a view concern, and it is recomputed with `useMemo` from the rows.
- **Starters send.** Draft A shows them as cards, and a card that only pre-fills a box feels broken.
- **"Mine" by default, even for admins.** Admins mostly want their own threads. Reading others' threads is an explicit act, one toggle away.
- **Daypart on the client.** The server doesn't know the viewer's timezone, and a wrong "Good morning" is worse than none.

## Rejected alternatives

- **A left thread rail (Draft B).** Rejected at design review. It takes width from the answer column, and most recruiters work in one thread at a time.
- **Model-generated thread titles.** An extra model call per thread on the free chain, for little gain. The title stays the first message, truncated (02).

## Verification

- `bun run check` passes.
- Unit:
  - Recency buckets at the day boundaries, using fixed `now` values.
  - `groupCopilotTurns` on interleaved rounds, a failed turn and a canceled turn.
  - `summarizeCopilotSteps` counts distinct entities, not calls, and flags errors.
- By hand:
  - An empty `/copilot` shows the greeting for the local daypart and three starter cards; clicking one sends it.
  - After two chats, History lists both under Today, the current one highlighted; "Load more" appears after 30 threads.
  - As an Admin, "All members" lists another member's thread with their name, and opening it shows the read-only view. As a Member, the toggle is absent, and a crafted `scope: AllMembers` action call is refused.
  - Opening from the assessment pill shows the assessment focus starters, not the domain cards.
  - An answer with several tool calls shows one "Read … · N lookups · Xs" line that expands to the cards; a forced tool error opens the line by default.
  - The footnote appears under completed answers only, and not under failed or canceled ones.

## Open questions

- **Rename and delete threads.** They are writes to the user's own data. Should they come in this PR or a later one?
- **Search in History.** A title `ilike` would be cheap. Is it wanted before thread counts grow?
