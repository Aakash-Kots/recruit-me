# 06c — Agent Sessions: Stores, Socket & UI

## Context

This PR renders the agent experience in the browser: the workbench's first Zustand chat stores, the socket wiring that streams `agent:<id>` frames into them, the tab strip and chat components that fill `02`'s centre pane, and the telemetry provider that finally has a pane-sourced event (`tab_switched`) to expose. It consumes the wire contract and server actions from `06a` and speaks to the daemon from `06b`; against a mock daemon it can be built and tested independently of `06b`.

This is the repo's **first Zustand chat store discipline in earnest**: logic lives in pure reducers under `src/lib/helpers/workbench/` with deterministic ids and unit tests; the stores are only wiring — exactly the `reduce-workbench-*` pattern already in `src/stores/workbench-store.ts`.

## Depends on

`06a` (all agent enums/types/schemas, the agent frame arms, `claimDriver`, the three server actions `createAgentSession`/`closeAgentSession`/`loadAgentTranscriptPage`, and the shared `derive-session-title`/`truncate-tool-output` helpers). `06b` (the daemon that produces the frames; for a full end-to-end test). `04b` (the `WorkbenchTelemetry` emitter this PR turns into a provider). `03` (`use-workbench-socket.ts`, the ring-buffer replay-gap signal). `02` (`workbench-shell.tsx` centre pane, the workbench `layout.tsx`).

## Reconciliation with what shipped (read before coding)

- **`src/stores/workbench-store.ts` exists**: a `dispatch` fans one `WorkbenchDispatch` into four pure `reduce-workbench-*` reducers; slices are `connection`/`bootstrap`/`worktrees`/`terminal`/`paneLayout`. **No agent slice, no tab slice.** This PR adds tab slices here and a **separate** `agent-sessions-store.ts` (both live outside React; the split keeps per-session delta churn from re-rendering the tab strip).
- **`use-workbench-socket.ts`** exposes `subscribeChannel({ channelRef, onFrame })` + `send(frame)`, tracks last-rendered `seq` per channel key, fires direct listeners *ahead of* the store dispatch, and re-attaches every registered channel on reconnect (`sendAttachments`). `WorkbenchDispatchKind` is the store's action enum. Agent channels subscribe through this; the hook must attach/re-attach agent channels with `claimDriver` and handle the `ReplayGap` control frame by triggering a transcript reload.
- **The centre pane seam is live**: `workbench-shell.tsx` renders `<ClaudeConnectPanel>` when `bootstrap.stage === Ready`. The tab strip + chat mount there (the connect panel becomes the composer's `credential_missing` state, not the whole pane). `WorktreeRail` is a placeholder noted "arrives in 06" — this PR does not build the rail (`07`); it fills the agent pane.
- **`workbench-telemetry.tsx`** (`04b`) exports `WorkbenchTelemetry({ assessmentId })`, `"use client"`, **returns null**, holds a `createTelemetryQueue(...)` with `queue.track(event, occurredAt?)`. There is **no `use-telemetry.ts` hook**. This PR renames it `WorkbenchTelemetryProvider`, provides `track` via context, and adds the hook.
- **shadcn**: `tabs`, `scroll-area`, `sonner` are **not installed** (no toast usage anywhere); `textarea` **is**. `MarkdownContent` (`src/shared-components/markdown-content.tsx`) is a server component with **no `rehype-raw`** (comment to amend). `AnimatedShinyText` at `src/shadcn-components/animated-shiny-text.tsx`; status-line precedent `src/app/org/[orgSlug]/search/components/search-status-line.tsx`. Terminal-render precedent `terminal-buffer.tsx` / `terminal-line.tsx`.
- **Render/store enums land here** (not `06a`): `AgentMessageKind`, `ToolUseStatus`, `AgentHistoryStatus`, and the dispatch-kind enums (`AgentSessionDispatchKind`, `WorkbenchTabsDispatchKind`).

---

## Stores

### `agent-sessions-store` — `src/stores/agent-sessions-store.ts` (new)

```ts
/** Every agent session on the page, keyed by id, including background ones. */
export type AgentSessionsStoreState = {
  sessions: Record<string, AgentSessionChatView>;
  nextPendingSessionIndex: number;
};
```

`AgentSessionChatView` (chat-render view; named to avoid `06a`'s server `AgentSessionView`) holds `id` (real, or `pending:<n>`), `worktreeId`, `title`, `status`, `queuePosition`, `isDriver`, `messages: AgentMessage[]` (sorted by ordinal, pending prompts last), `oldestLoadedOrdinal`, `historyStatus: AgentHistoryStatus`, `lastSeq`, `turnStartedAt`, `lastError`, and `draft: AgentComposerDraft`. Flat per the components rule: one keyed map, one level of session fields; `messages` is replaced immutably by the reducer. The store is `create()` + a `dispatch` that calls `reduceAgentSession`.

### `workbench-store` tab slices — `src/stores/workbench-store.ts` (extend)

Add `tabsByWorktreeId: Record<string, WorkbenchTab[]>`, `activeTabIdByWorktreeId: Record<string, string | null>`, and `nextPendingTabIndex`. Fold `reduceWorkbenchTabs` into the existing `dispatch` fan (the same one-action-every-reducer pattern). `WorkbenchTab` is a discriminated union on `WorkbenchTabKind` (`AgentSession { id, agentSessionId }` | `File { id, path }` — `File` is `08`'s).

---

## Reducers & deterministic ids (`src/lib/helpers/workbench/`, tested in `tests/unit/`)

| Helper | Pure function | Tested for |
|---|---|---|
| `reduce-agent-session.ts` | `(session, AgentSessionDispatch) → session` | delta accumulation into the reserved ordinal; `assistant_message` replacing deltas; `tool_result` completing its `tool_use` card; history merge by ordinal without duplicates; replayed frames idempotent; pending prompt rekeyed by `requestId`; rejection restoring the draft; `turn_state`/`driver_changed` |
| `reduce-workbench-tabs.ts` | `(tabsState, WorkbenchTabsDispatch) → tabsState` | open (focus if present), activate, close (activate right neighbor else left), `rekeyed` (temp→real, same position, active preserved), hydrate from server, worktree removed |
| `to-agent-message-id.ts` | `({ agentSessionId, ordinal }) → string` | stable, collision-free |
| `describe-agent-activity.ts` | `(session) → AgentActivity \| null` | the status-line copy |

`derive-session-title.ts` and `truncate-tool-output.ts` already shipped in `06a`; reuse them (the browser derives titles optimistically and never needs to re-truncate, since the daemon truncates before the wire).

**Deterministic ids** (the `reduce-search-terminal` precedent — a reducer that calls `randomUUID` can't be replayed):

- **Message id** = `${agentSessionId}:${ordinal}`. A tool card is keyed by its `tool_use`'s ordinal; its `tool_result` finds it via `toolUseId`. A re-sent frame replaces its message instead of duplicating.
- **Pending prompt id** = `${agentSessionId}:pending:${requestId}` (the `requestId` is generated by the socket hook and passed in as data). `prompt_accepted` carries the same `requestId`, rekeying the pending prompt to its ordinal.
- **Tab id** = `agent_session:${agentSessionId}` (or `file:${path}` for `08`).
- **Temp session id** = `pending:${nextPendingSessionIndex}` — a store counter, not a random value.

### `AgentMessage` render union (`src/lib/types/workbench.ts`)

The parent `06`'s union: `UserPrompt { text, isPending }`, `AgentText { markdown, isStreaming }`, `ToolUse { toolUseId, toolKind, title, detail, status: ToolUseStatus, output, durationMs }`, `SystemNote { note: AgentSystemNoteView }`. `turn_result` rows don't render as messages — they set status and, for interrupted/failed, add a `SystemNote`; when a turn ends, any still-`running` `ToolUse` becomes `interrupted`. `AgentSystemNoteView` is a union on `AgentSystemNoteKind`-plus-render kinds: `turn_interrupted`, `turn_failed { errorKind }`, `sandbox_recreated`.

---

## Socket wiring — `src/hooks/use-workbench-socket.ts`

- Route `agent:*` frames to `agent-sessions-store.dispatch` (and tab/status side-effects to `workbench-store`) via `subscribeChannel`, one subscription per open agent channel.
- **Attach with `claimDriver`**: a page's initial attaches and a reconnect from a socket that *was* driver claim it (`claimDriver: true`); a reconnect from a demoted socket does not (a waking laptop doesn't silently steal a session back).
- **Prompt round-trip**: generate the `requestId` in the hook, send the `prompt` frame, and pass the `requestId` into the store as the pending-prompt key; `prompt_accepted` (carrying the same `requestId`) rekeys it.
- **Replay gap**: on `ReplayGap` for an agent channel, reload the newest transcript page via `loadAgentTranscriptPage` and merge by ordinal; keep live frames that arrive during the load (they have ordinals too).

---

## Telemetry — provider + `tab_switched`

- Rename `workbench-telemetry.tsx` → export `WorkbenchTelemetryProvider`, which wraps the shell and exposes the queue's `track` through context (it keeps all `04b` behavior — `workbench_opened`, heartbeat, idle, panel/terminal toggles).
- New `src/hooks/use-telemetry.ts` reads that context and throws outside the provider (as `04`'s `useTelemetry` section describes).
- Emit **`tab_switched`** from the tab strip's `onValueChange` (a click or keyboard activation), via `useTelemetry()` — **not** from an effect, and **not** for programmatic activation (a new session, a closed neighbor). This is the first pane-sourced event, which is why the emitter becomes a provider now. Compose metrics are counts/durations only; the composer never logs keystrokes.

---

## UI (`src/app/dashboard/(workbench)/assessments/[assessmentId]/workbench/components/`)

Six new components inside `02`'s centre pane, decomposed per the components rule:

```
workbench-tab-strip.tsx   shadcn Tabs over the active worktree's tabs; "+" creates a session
agent-chat.tsx            one session: message list + status line + composer; takeover banner
agent-message-list.tsx    ScrollArea, <ol role="list">, stick-to-bottom, "Load earlier messages"
agent-tool-card.tsx       one ToolUse: icon by toolKind, title, status, collapsible detail/output
agent-composer.tsx        Textarea, Send ⇄ Stop, compose metrics, draft in the store
agent-status-line.tsx     AnimatedShinyText copy from describeAgentActivity
```

- **Tab strip** — renders the active worktree's tabs from `workbench-store`, titles from `agent-sessions-store`. Each agent tab shows a `CircleNotch` spinner while running (`motion-safe:animate-spin`) and a dot for "finished while you were away". "+" (Phosphor `Plus`) dispatches a temp-id session, opens/activates `agent_session:pending:<n>`, calls `createAgentSession`; on `ok`, rekey both stores in place (same position, still active, draft carried) then attach with `claimDriver: true`; on error, remove the tab, reactivate the previous, keep the draft in a `sonner` toast action. A pending tab accepts typing but disables Send until rekeyed. Closing calls `closeAgentSession` optimistically + sends `close`; on failure the tab returns with a toast.
- **Chat** — selects one session by id; sub-components are the takeover banner, list, status line, composer. When not driven by this tab, the composer is replaced by "Open in another tab — Take over" (re-attaches with `claimDriver: true`).
- **Message list** — one `<ol role="list" aria-busy={isRunning}>` (à la `terminal-buffer.tsx`), a switch over `AgentMessage.kind` (à la `terminal-line.tsx`). User prompts right-aligned plain text (never markdown; pending dimmed); agent text through `MarkdownContent`. Auto-scroll only while at the bottom, else a "Jump to latest" button (an `IntersectionObserver` bottom sentinel is the one justified effect). Older history via an explicit "Load earlier messages" button, never infinite-scroll.
- **Tool card** — Phosphor icon by `toolKind` (`PencilSimple`, `FilePlus`, `FileText`, `Terminal`, `MagnifyingGlass`, `Wrench`), title from `detail`, status glyph, collapsed by default. `file_edit` → minimal before/after; `bash` → command + output in `font-mono`; else the output. Truncated output ends "… 12,345 characters omitted". A failed tool uses `text-destructive` on its glyph only; the card never turns red.
- **Composer** — Enter sends, Shift+Enter newline, Escape interrupts while running. Send becomes **Stop** while a turn is open, "Cancel" while queued. `composeMs` from the first change of an empty draft to Send; `pastedCharCount` sums `clipboardData.getData("text").length` over `onPaste`; both reset on Send and live in the store `draft` (survives tab switches). A `credential_invalid`/missing credential replaces the composer with `05`'s "Reconnect Claude" CTA.
- **Status line** — `<p role="status" aria-live="polite">` around `AnimatedShinyText` (reduced motion in CSS), rendered only while the turn is open; copy from `describeAgentActivity` ("Thinking…", "Writing…", "Editing src/app.ts…", "Waiting for a free slot — 2 turns ahead", "Stopping…").
- **Markdown** — reuse `MarkdownContent`; amend its comment (it's now client-rendered in the chat where text arrives by delta). `rehype-raw` stays absent (agent text must never become live HTML). Finished messages are `React.memo`'d by id+text; the streaming message passes its markdown through `useDeferredValue`.
- **Accessibility** — Radix Tabs (roving focus, arrow keys, `aria-selected`); list `aria-busy` while streaming; a visually-hidden `role="status" aria-live="polite"` announces each turn's end once; tool cards are buttons with `aria-expanded`; the composer `Textarea` has a visible label ("Message Claude") + `aria-describedby` for the queued/blocked reason; focus moves to the composer when a tab is activated; every clickable element carries `cursor-pointer`.

**Installs** (user approves first): `bunx shadcn@latest add tabs scroll-area sonner`; mount `<Toaster />` once in `02`'s workbench `layout.tsx`.

---

## Files added / changed

| Path | Change |
|---|---|
| `src/lib/enums/workbench.ts` | `AgentMessageKind`, `ToolUseStatus`, `AgentHistoryStatus`, `AgentSessionDispatchKind`, `WorkbenchTabsDispatchKind` |
| `src/lib/types/workbench.ts` | `AgentMessage`, `AgentSessionChatView`, `AgentComposerDraft`, `WorkbenchTab`, `AgentSystemNoteView`, store state + dispatch types |
| `src/lib/helpers/workbench/reduce-agent-session.ts`, `reduce-workbench-tabs.ts`, `to-agent-message-id.ts`, `describe-agent-activity.ts` | **new**, pure, tested |
| `src/stores/agent-sessions-store.ts` | **new** |
| `src/stores/workbench-store.ts` | tab slices folded into `dispatch` |
| `src/hooks/use-workbench-socket.ts` | `agent:*` routing; `claimDriver` attach/re-attach; replay-gap reload |
| `src/hooks/use-telemetry.ts` | **new** |
| `.../workbench/components/workbench-telemetry.tsx` | → `WorkbenchTelemetryProvider` (context `track`) |
| `.../workbench/components/workbench-tab-strip.tsx`, `agent-chat.tsx`, `agent-message-list.tsx`, `agent-tool-card.tsx`, `agent-composer.tsx`, `agent-status-line.tsx` | **new** |
| `.../workbench/components/workbench-shell.tsx` | mount the tab strip + chat in the centre pane |
| `.../workbench/layout.tsx` | mount `<Toaster />`; wrap in `WorkbenchTelemetryProvider` |
| `.../workbench/page.tsx` | load session list + newest page of the active tab only (see below) |
| `src/shared-components/markdown-content.tsx` | comment only |
| `src/shadcn-components/tabs.tsx`, `scroll-area.tsx`, `sonner.tsx` | **new** (shadcn installs) |
| `tests/unit/workbench/` | the four reducers |

**Initial load**: the page server component loads the session list (`listAgentSessions`) and the newest transcript page of **the active session tab of the active worktree only**. A background session's history loads when its tab is first shown; its live frames accumulate in the store meanwhile. (Twenty sessions' transcripts in the RSC payload would be megabytes nobody asked for.)

---

## Verification

1. `bun run check` passes. Unit tests: `reduce-agent-session` and `reduce-workbench-tabs` cover every dispatch kind (including replayed frames, history merged over live frames, temp-id rekeying); `to-agent-message-id` and `describe-agent-activity` cover their cases.
2. With `06a`+`06b` running: create a session — the tab appears instantly, then rekeys. Prompt "list the files and read the README": text streams, tool cards appear and complete, the status line tracks activity.
3. Reload mid-turn: history reloads from Postgres, the live stream resumes via replay, no message duplicated. Reload after the turn: the transcript is byte-identical to what was shown, including truncated outputs.
4. Interrupt: a system note appears, status is `interrupted`. Queue four sessions: three run, one shows "Waiting — 1 turn ahead"; cancel a queued turn cleanly.
5. Open the workbench in a second tab: it observes live; prompting from the first is rejected with the takeover banner; Take over in the second demotes the first to observer.
6. Revoke the token: every composer shows "Reconnect Claude"; after reconnect the next prompt resumes the same conversation. Terminate + reopen: every session shows the "sandbox was recreated" note and the next prompt starts fresh in the same tab.
7. Inspect `assessment_session_event`: `tab_switched` fires on click/keyboard activation only, never on programmatic activation; each row has `agentSessionId` set where the kind requires it.
