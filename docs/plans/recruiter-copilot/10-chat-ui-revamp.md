# 10 — Chat UI revamp

> **A set of small steps, shipped one at a time on one branch.** Each step below stands alone: it can be built, checked and committed without the ones after it, unless its **Depends on** line says otherwise. Order is a suggestion: the quick client-only wins come first, the action card rework and the server-side step labels come last.

The copilot works, but the chat doesn't look like it was designed:

- The recruiter's bubble is the loudest thing on screen.
- A failed lookup throws raw JSON and Zod dumps at the recruiter.
- Proposal cards read like a settings form.
- A paused stream looks frozen.

This doc collects the UI changes the user picked on 2026-10-06. It changes no product rules: README constraints 1–5 (org scope, facts not verdicts, proposals the recruiter confirms, cite-or-don't-link, author-owned threads) all stand.

Out of scope: suggested follow-up chips under an answer (raised in the same review, not picked), the 09 canvas, and any change to what the model may do.

## Decisions

| Decision | Choice | Status |
|---|---|---|
| User bubble colour | **A, accent tint** (`bg-accent text-accent-foreground`). Alternatives: B, neutral muted; C, keep `bg-primary` | Decided (2026-10-06) |
| Settled proposals | **Shrink to a one-line receipt** that expands back to the full card on click | Default. The alternative is the full card, muted |
| Failed lookups | Hidden when they are the model correcting its own arguments; otherwise one muted line in plain English. Raw args and results are never rendered | Decided. Reverses 01's "bad arguments surface as a failed card so the recruiter sees the mistake" |
| Live indicator | One status line for the whole turn, replacing "Working… · N lookups" and the separate "Thinking…" line | Decided |

## Step index

| # | Step | Size | Touches the server | Depends on |
|---|---|---|---|---|
| 1 | [User bubble](#1-user-bubble) | S | No | — |
| 2 | [Activity log for tool calls](#2-activity-log-for-tool-calls) | M | No | — |
| 3 | [Quiet step failures](#3-quiet-step-failures) | S | Shared constants only | 2 |
| 4 | [One live status line](#4-one-live-status-line) | S | No | 2 |
| 5 | [Failed-turn notice](#5-failed-turn-notice) | S | Frame + payload field | — |
| 6 | [Streaming caret](#6-streaming-caret) | S | No | — |
| 7 | [Answer actions row](#7-answer-actions-row) | S | No | — |
| 8 | [Styled answer tables](#8-styled-answer-tables) | S | No | — |
| 9 | [Day separators](#9-day-separators) | S | Loader + frame field | — |
| 10 | [Action card redesign](#10-action-card-redesign) | L | No | — |
| 11 | [Settled proposal receipts](#11-settled-proposal-receipts) | M | No | 10 |
| 12 | [Step labels with record names](#12-step-labels-with-record-names) | M | Yes | 2 |
| 13 | [Grouped proposals with Confirm all](#13-grouped-proposals-with-confirm-all) | M | Yes | 10, 11 |

---

## 1. User bubble

**Now.** `UserMessage` in `copilot-message.tsx` renders `rounded-lg bg-primary text-primary-foreground`: a solid #04585c block in light mode and an almost-white block in dark mode. Its focus chips sit *above* the bubble.

**Target.**

```text
                                   ╭──────────────────────────────╮
                                   │ Who are the strongest Rust   │
                                   │ candidates on Backend Eng?   │
                                   ╰────────────────────────────╮─╯
                                         ◎ Backend Engineer  ◎ Rust
```

- The colour is `bg-accent text-accent-foreground` (#e0f7f7 / #033d43 light, #0a3537 / #b0ebe7 dark). Both are semantic tokens, so the theme flip needs no extra work.
- The shape is `rounded-2xl rounded-br-md` (the tight corner reads as a tail), with `px-4 py-2.5` and `max-w-[75%]`.
- The chips move below the bubble, still right-aligned.
- "Not sent." stays under everything, in `text-muted-foreground`.

**Changes.** `copilot-message.tsx` (`UserMessage` only). Also, so the swap doesn't shift the layout, match the skeleton's question bars in `copilot-conversation.tsx` (`rounded-lg` → `rounded-2xl`).

**Done when** both themes show the tinted bubble, chips sit under it, and the loading skeleton's bubble has the same shape.

---

## 2. Activity log for tool calls

**Now.**
- `CopilotStepsSummary` folds a turn's read calls into "Read 2 assessments · 6 lookups · 4.2s".
- Expanding it shows one `CopilotToolCard` per call, each a collapsible box whose content is `JSON.stringify(args)` plus the raw result text in a monospace `<pre>`.
- Recruiters can't read either of those.

**Target.** The tool card goes away. The expanded steps are a plain list of past-tense lines with a status glyph, and nothing in the list expands further.

```text
▸ Looked at 3 candidates and 1 role · 6.2s

▾ Looked at 3 candidates and 1 role · 6.2s
   ✓ Listed candidates on a role
   ✓ Read a resume
   ✓ Read an assessment overview
   ◌ Couldn't open a recording
   ✓ Compared candidates side by side
```

- **Summary label.** Rework `summarizeCopilotSteps` so it says "Looked at {entity counts} · {duration}" and drops the "N lookups" count. When no entity was read (only searches or lists), it says "Searched the workspace · 4.2s".
- **Line labels.**
  - Add `COPILOT_TOOL_DONE_LABELS: Record<CopilotToolName, string>` in past tense ("Listed candidates", "Read a resume", "Searched company docs").
  - Step 4 adds a present-progressive map for the live line.
  - `COPILOT_TOOL_LABELS` is used only by the two files this step rewrites, so delete it rather than keep three maps.
- **Glyphs.** Phosphor `Check` for done, `CircleDashed` for a quiet failure (step 3), and `CircleNotch` spinning for the call in flight. Everything is `text-muted-foreground`; nothing in the list is red.
- **Fold behaviour.** The list is always folded by default and never auto-opens on a failure. The `failedCount > 0` auto-open and the red "· N failed" go away (step 3 owns failures).
- **Entity names.** Lines name the record *kind* ("Read a resume") until step 12 adds names ("Read Jane Doe's resume").

**Changes.**
- Delete `copilot-tool-card.tsx`.
- Rewrite the body of `copilot-steps-summary.tsx` into a list sub-component.
- Update `summarize-copilot-steps.ts` and its unit test.
- In `lib/constants/copilot.ts`, replace `COPILOT_TOOL_LABELS` with the done-label map.
- `CopilotStepsSummary` (the type) loses `failedCount` once step 3 lands. Keep it until then if step 3 ships separately.

**Done when** no JSON or monospace output appears anywhere in a turn and the summary label has no lookup count.

---

## 3. Quiet step failures

**Now.** Every tool error is `isError: true` with model-facing text as its `result`. There are three shapes, all produced in `src/server/ai/tool-completion.ts`:

1. `"Arguments were not valid JSON"`: the model's own malformed call.
2. `"Invalid arguments: ✖ …"`: Zod rejected the model's arguments.
3. `{"error":{"code":"…","message":"…"}}`: an `AppError` thrown by the tool, such as a foreign or missing id, or a recording that doesn't exist yet.

Shapes 1 and 2 are the model talking to itself; it almost always retries correctly on the next call. Shape 3 is the only one the recruiter might care about.

**Target.**
- **Self-corrections are hidden.** They are left out of the activity list and out of the summary's counts entirely.
- **Domain failures are one muted line**, with the `CircleDashed` glyph and plain English: "Couldn't open a recording". No code, no message, no red.
- **The error text the model saw is never rendered.** It stays in the database and the server logs for debugging.

**How to classify without string-sniffing scattered across the client:**
- Add `CopilotStepFailure` (`src/lib/enums/copilot.ts`): `None`, `SelfCorrected`, `Domain`.
- Add a pure helper `src/lib/helpers/copilot/to-copilot-step-failure.ts` that reads a `CopilotToolMessageView`:
  - `!isError` → `None`.
  - `result` starts with one of the argument-error prefixes → `SelfCorrected`.
  - anything else → `Domain`.
- Move the two prefixes into shared constants (`COPILOT_TOOL_ARGUMENT_ERROR_PREFIXES` in `src/lib/constants/copilot.ts`, or an AI-wide constants file). `tool-completion.ts` then builds its messages from the same constants, so the producer and the classifier can't drift.
- The failed line's text comes from a third label map, `COPILOT_TOOL_FAILED_LABELS` ("Couldn't open a recording", "Couldn't read a resume"). It is exhaustive like the others, so a new tool must say how it fails.
- An interrupted call (the turn died before the result came back) reads the same as a domain failure: "Couldn't read a resume".

**Changes.**
- New enum value set, helper and unit test.
- The label map and prefix constants.
- `tool-completion.ts` uses the constants, and its "so the recruiter sees the mistake" comment is updated to the new intent.
- The step list from step 2 filters `SelfCorrected` and renders `Domain`.
- `summarizeCopilotSteps` counts only non-self-corrected steps.

**Done when** forcing a bad-argument call (e.g. a fake id the schema rejects) leaves no trace in the UI, and a not-found id shows one grey line.

---

## 4. One live status line

**Now.** A live turn can show two indicators in two places:
- `LiveStepsLabel` on the steps line ("Working… · 3 lookups" plus the newest tool's label).
- `CopilotThinkingIndicator` below the prose ("🧠 Thinking…").

The turn has to work out which one shows (`isThinking` in `copilot-turn.tsx`).

**Target.** One shimmering line at the bottom of the live turn that always says what is happening now:

```text
✦ Thinking…
✦ Reading a resume…
✦ Comparing candidates side by side…
✦ Writing…            (the first prose token has arrived and is revealing)
```

- `CopilotLiveStatus` replaces `CopilotThinkingIndicator`. It takes the turn's steps and segments and picks its text:
  - a step is streaming → that tool's live label;
  - otherwise → "Thinking…";
  - and it hides once prose is streaming, because the caret (step 6) takes over that job.
- Add `COPILOT_TOOL_LIVE_LABELS` (present progressive) to `lib/constants/copilot.ts`.
- The steps line stays as a quiet, non-shimmering "▸ Looked at …" while live, and the count ticks up as calls finish.
- The `Brain` icon is replaced by the copilot's ✦ mark (the `Sparkle` glyph the sidebar card already uses).
- The slot never remounts between labels: the text cross-fades in place, so the line doesn't jump.

**Changes.**
- Replace `copilot-thinking-indicator.tsx` with `copilot-live-status.tsx`.
- In `copilot-turn.tsx`, collapse `isThinking`/`isLookupRunning` into "isLive and prose isn't streaming".
- Delete `LiveStepsLabel` from `copilot-steps-summary.tsx`.

**Depends on** 2 (the summary rewrite and the label maps).

---

## 5. Failed-turn notice

**Now.** `RetryNotice` in `copilot-turn.tsx` prints `retry.error` in `text-destructive`, followed by an outline "Try again" button. The error is whatever the socket or the tool loop reported, model-chain diagnostics included.

**Target.**

```text
╭─────────────────────────────────────────────────────────────╮
│  ⚠ Copilot hit a snag answering this.            ( Retry )  │
╰─────────────────────────────────────────────────────────────╯
```

- `rounded-xl border bg-muted/50 px-4 py-3`, with a muted `WarningCircle` and fixed copy.
- A canceled turn says "You stopped this answer." instead.
- `retry.error` is no longer rendered. If a specific error is genuinely useful to the recruiter (rate limits are the likely one), map it to copy in a small `Record` keyed by an error enum. Never print the raw string.
- `AssistantMessage`'s two failure lines ("Copilot could not answer…", "The answer was interrupted.") fold into this one notice, so a failed turn shows its problem once.

**Changes.**
- A TS-only `CopilotTurnFailure` enum (`Errored`, `Canceled`, `UserRateLimited`, `WorkspaceRateLimited`), keyed to fixed copy in `COPILOT_TURN_FAILURE_COPY`.
- The `Failed` frame carries a `reason`, defaulted to `Errored` so an older server's frames still parse. The rate limiters send their own reasons.
- A stopped round writes `canceled: true` into its text row's jsonb payload (no migration), so a reload still says "You stopped this answer."
- Each failed text row and each turn view carries `failure`. `CopilotTurnRetry` and `CopilotState.error` are gone.
- `TurnFailureNotice` replaces `RetryNotice` in `copilot-turn.tsx`. Every failed turn shows it; only the author's last turn gets Retry.
- `copilot-message.tsx` drops its failed-text lines.

---

## 6. Streaming caret

**Target.** While a segment is revealing (`isRevealing` in `AssistantMessage`), a soft block caret sits at the end of the text:
- `▍` in `text-primary/60`, blinking at about 1 Hz;
- hidden under `motion-reduce`, where it stays solid instead.

A pause in the stream then reads as "still going" rather than "frozen".

**How.**
- Streamdown renders blocks, so the caret can't just be appended as a sibling of the last text node.
- Two workable options:
  - **(a)** Append a sentinel character to `visibleText` while revealing, and style it through a component override, e.g. render a zero-width `<span data-caret>` via a custom `text` handling; or
  - **(b)** Use a CSS `::after` on the Streamdown root's last block (`[data-streaming] > :last-child::after`).
- Prefer (b): no text munging, and copy/strip helpers never see a caret. Check it on paragraphs, list items and table cells, since the last block may be any of them.

**Changes.** `copilot-message.tsx` (a `data-streaming` attribute) and one rule in `globals.css` (`@keyframes caret-blink`, plus a reduced-motion override).

---

## 7. Answer actions row

**Now.** `AnswerFooter` is one ghost Copy icon at `opacity-0` that shows on hover, so it is invisible on touch and easy to miss.

**Target.**

```text
  …so Priya's take-home has the stronger test coverage.

  ⧉  ↻
```

- A left-aligned row under a completed answer, with icon-only ghost buttons at `size-7` and `opacity-40`, going to full opacity on hover and on focus-visible. Each has a tooltip ("Copy answer", "Ask again").
- **Copy:** unchanged behaviour (`stripCopilotEntityLinks`, toast).
- **Retry (`ArrowClockwise`):** only on the thread's **last** turn, only for the author, and only when no turn is live. It resends that turn's prompt with its focus chips as a new turn, reusing the path `handleRetry` already uses for failed turns, generalised to completed ones. Readers never see it.
- Failed turns keep the step 5 notice and don't show this row.

**Changes.** `copilot-turn.tsx` (`AnswerFooter` → `AnswerActions`). `copilot-conversation.tsx` passes one `onResend` to the last turn, which replaced `retry` in step 5. The failure notice and this row both use it. It is a `useCallback`, and `areTurnPropsEqual` compares it, so the memo stays stable.

**Decided: append.** Should a retry of a completed answer *replace* the old answer, as regenerate does in most chats, or append a new turn? Appending is free with today's storage, so "Ask again" appends. Replacing would need a superseded flag on the turn.

---

## 8. Styled answer tables

**Now.** `MARKDOWN_COMPONENTS` renders tables as bare `border-b` cells. A `compare` answer looks like a spreadsheet dump.

**Target.**

```text
╭───────────────┬───────────────┬───────────────╮
│               │ ◎ Priya Shah  │ ◎ Marcus Lee  │   ← header row, bg-muted, font-medium
├───────────────┼───────────────┼───────────────┤
│ Commits       │ 23            │ 9             │
│ PR threads    │ 3             │ 0             │   ← zebra: even rows bg-muted/40
│ Tests added   │ 14            │ 2             │
╰───────────────┴───────────────┴───────────────╯
```

- The wrapper is `rounded-xl border overflow-hidden`, and keeps its own `overflow-x-auto` for wide tables.
- `thead` gets `bg-muted`; body rows alternate `even:bg-muted/40`, with no inner vertical borders.
- Cells are `px-3 py-2` with `text-sm`. The first column is `text-muted-foreground` (it holds row labels in compare answers).
- Entity links in cells are already pills (`CopilotAnswerLink`). Check they stay single-line, using `whitespace-nowrap` on the pill, not the cell.
- Override in `COPILOT_MARKDOWN_COMPONENTS` (`copilot-message.tsx`), not in the shared `MARKDOWN_COMPONENTS`, so other Markdown surfaces don't change. If the user wants it everywhere later, move it.

**Changes.** `copilot-message.tsx`, with `table`/`thead`/`tr`/`th`/`td` overrides as sub-components.

---

## 9. Day separators

**Target.** When a thread spans days, a faint centred divider sits before the first turn of each new day:

```text
──────────────────────  Yesterday  ──────────────────────
──────────────────────   Oct 3    ──────────────────────
```

- Labels: "Today", "Yesterday", the weekday for the last 7 days, then "Oct 3", with the year added when it differs. All in the reader's zone via `useLocalTimeZone`.
- No divider before the first turn if it is from today, so most threads show none.

**Data.**
- `CopilotUserMessageView` has no timestamp. Add `sentAt: string` (ISO).
  - `load-copilot-thread.ts` already selects `copilotMessage.createdAt`, so map it through.
  - The optimistic user message uses the client's `new Date()`.
  - The `user_accepted` frame replaces it with the server's copy. Add the field to that frame's schema in `src/lib/schemas.ts`, alongside the existing fields.
- `areCopilotTurnsEqual` compares `sentAt` too.

**Changes.**
- The view type, the loader, the frame schema and the reducer (`reduce-copilot.ts`), each a one-field change.
- A new helper, `src/lib/helpers/copilot/to-copilot-day-label.ts`, with a unit test.
- A `DaySeparator` sub-component rendered between turns in `copilot-conversation.tsx`'s turn list.

---

## 10. Action card redesign

**Now.** `copilot-action-card.tsx` (about 1,100 lines) renders three bordered bands:
- a header: an uppercase kind eyebrow ("SET STATUS") over a target line ("Jane Doe · Backend Engineer");
- a `6.5rem` label/value grid;
- a footer with expiry text and the buttons.

Rows like "Source: Copilot" and "Email: None sent. Share the link from the candidate page" take space without helping the decision.

**Principles.**
1. **The headline is the action, as a sentence**: "Reject Jane Doe", "Add "Payments API refactor" to Backend Engineer". The target's context line goes under it: the role, or "Draft · Timed 90 min · Code, Steering, Ownership".
2. **Changes are diffs, not forms.**
   - Status changes: `[ Active ] → [ Rejected ]` as two `Badge`s.
   - Edited text fields: old value struck through in `text-muted-foreground`, new value in `font-medium`.
   - The brief body keeps `CopilotBriefBodyDiff`.
3. **Two or three rows up front, the rest behind "Details".** A `Collapsible` labelled with what it holds: "▸ Details (criteria 4 · follow-up 2 · reference · stack)".
4. **One surface, no inner borders.**
   - `rounded-xl bg-card`.
   - A pending card gets `ring-1 ring-primary/25` so it reads as waiting on you.
   - Destructive pending cards ring `ring-destructive/30`, and their icon sits in a `bg-destructive/10` circle.
5. **Quiet expiry.** "Expires in …" shows only under an hour, beside the buttons. Over an hour it only appears in a tooltip on the buttons row.
6. **Warnings go in the footer.** The hiring-decision warning becomes a short `⚠ This is a hiring decision.` on the buttons row, not its own band.

**Drafts.**

```text
╭─────────────────────────────────────────────────────────────╮
│  ⚑  Reject Jane Doe                                         │
│     Backend Engineer                                        │
│                                                             │
│     [ Active ]  →  [ Rejected ]                             │
│                                                             │
│  ⚠ This is a hiring decision.        Dismiss   ( Reject )   │
╰─────────────────────────────────────────────────────────────╯

╭─────────────────────────────────────────────────────────────╮
│  ⊕  Add "Payments API refactor" to Backend Engineer         │
│     Draft · Timed 90 min · Code, Steering, Ownership        │
│                                                             │
│     Build a small idempotent payments endpoint that…        │
│     Show more                                               │
│                                                             │
│  ▸ Details  (criteria 4 · follow-up 2 · reference · stack)  │
│                                          Dismiss  ( Add )   │
╰─────────────────────────────────────────────────────────────╯
```

**Per-kind headline and up-front rows.** Everything not listed goes behind Details.

| Kind | Headline | Context line | Up front |
|---|---|---|---|
| SetRoleCandidateStatus | "{Verb} {candidate}" (Reject / Hire / Withdraw / Reopen) | role | status badges |
| AddRoleCandidateNote | "Add a note on {candidate}" | role · "posted as you" | note body (clamped) |
| CreateRole | "Create role {name}" | category (· guessed) | description (2 lines) |
| ShortlistCandidate | "Shortlist {candidate} for {role}" | "Also on: …" if any | — |
| IssueAssessment | "Send {assessment} to {candidate}" | role · ~{h}h | due, invitation expiry |
| UpdateRole | "Edit {role}" | — | changed fields as diffs |
| CancelAssessment | "Cancel {candidate}'s {assessment}" | role | status badges, repository freeze line |
| CompleteAssessment | "Complete {candidate}'s {assessment}" | role | status badges |
| AddRoleAssessment | "Add {title} to {role}" | status · settings · evals | brief body (clamped) |
| UpdateRoleAssessment | "Edit {title}" | role · version bump if any | title, settings and body diffs |
| SetRoleAssessmentStatus | "{Publish/Archive/Move to draft} {title}" | role | status badges |
| RemoveRoleAssessment | "Remove {title} from {role}" | "archived, N sent kept" or "deleted" | — |

**Structure.** The file is already the largest in the folder. Split it while redesigning:
- `copilot-action-card.tsx`: the shell (surface, header, footer, Details).
- `copilot-action-fields.tsx`: per-kind headline, context, up-front and detail rows, as one `toActionCardContent(preview)` returning a named type.
- The confirm-label maps and `toOutcomeLink` stay with the shell.

All copy still comes from the server-written preview, never from the model's prose (04's rule).

**Changes.** `copilot-action-card.tsx` and a new fields file. `CopilotBriefBodyDiff` is reused unchanged. No schema or preview change: every headline is built from fields the preview already carries.

**Done when** every `CopilotActionKind` renders in the new shell (check each against a seeded thread or a Storybook-style scratch page), Reader view still hides the buttons, and destructive kinds show the destructive ring and button.

---

## 11. Settled proposal receipts

**Target.** Once a proposal is decided, its card collapses to one line. Clicking the line expands the full step 10 card in its settled state (read-only, no buttons).

```text
✓ Rejected Jane Doe · Backend Engineer · 2:14 PM            Open candidate →
○ Dismissed: Add note to Sam Lee · nothing changed
⧖ Expired: Send "Payments API" to Sam Lee                          Ask again
✕ Couldn't shortlist Ana Ruiz: she's already on this role.          Ask again
```

- **Confirmed:** `CheckCircle` in `text-primary`. The headline is in the past tense: add a `done` verb beside each `ConfirmLabel`, e.g. `{ idle: "Reject", busy: "Rejecting…", done: "Rejected" }`. Then the decided time and the outcome link.
- **Dismissed / Expired:** muted, prefixed with the state. The strikethrough and `opacity-60` go.
- **Failed:** `XCircle` in `text-destructive`, with the server's `errorMessage` (already recruiter-facing copy), then Ask again.
- **Reader view:** the same receipts with "by {author}".
- A card that settles while on screen (the recruiter just clicked Confirm) animates from card to receipt with a height collapse, 180 ms ease-out, `REDUCED_MOTION_TRANSITION` under reduced motion. On load, settled cards render as receipts with no animation.

**Changes.** `copilot-action-card.tsx` gains a `Receipt` sub-component and an expanded/collapsed state, defaulting to collapsed when settled. The `ConfirmLabel` type gains `done`.

**Depends on** 10.

---

## 12. Step labels with record names

**Why.** "Read a resume" tells the recruiter little. "Read Jane Doe's resume" tells them what the copilot actually looked at, and makes a thin answer easy to diagnose.

**Shape.**
- The tool result already loads the record, so the tool can return a display label alongside its result.
- Add an optional `subject: string | null` to the `ToolResult` event and to the persisted tool payload. Each read tool's `execute` names it, e.g. the candidate's name, the role's name, "Priya Shah and Marcus Lee" for `compare`, and the query for search tools.
  - Extend `defineTool` so an `execute` can return `{ result, subject }`, or add a separate `describeSubject(result)` on the tool definition. Prefer the latter: `execute` keeps its plain return, and the subject is derived from it.
- `CopilotToolMessageView` gains `subject: string | null`. The live, done and failed label maps become functions of the subject: `(subject) => subject === null ? "Read a resume" : \`Read ${subject}'s resume\``.
- Rows already stored have no subject and keep the kind-only label.
- The subject is shown to the recruiter, never fed back to the model, so it doesn't widen what the model sees. It is shown only to the thread's author and to Owners and Admins, the same audience that can already open the record.

**Changes.**
- `src/server/ai/tool-completion.ts` (the event field).
- `define-tool.ts`.
- Each read tool under the copilot tool builders.
- `run-copilot-turn.ts` (persist it).
- The frame schema in `src/lib/schemas.ts`.
- The reducer and loader.
- The label maps from steps 2–4.
- No migration: the tool payload lives in the jsonb `copilot_message.payload`, so `subject` is a field on its schema, not a column.

**Depends on** 2 (and reads best after 3 and 4).

---

## 13. Grouped proposals with Confirm all

**Why.** "Reject these four" produces four stacked full cards and four separate confirms.

**Target.** When one turn proposes three or more actions, they render in one group:

```text
╭─────────────────────────────────────────────────────────────╮
│  4 changes to review                  Dismiss all  ( Confirm all ) │
│  ─────────────────────────────────────────────────────────  │
│  ⚑ Reject Jane Doe · Backend Engineer          Dismiss  Reject │
│  ⚑ Reject Sam Lee · Backend Engineer           Dismiss  Reject │
│  ⚑ Reject Ana Ruiz · Backend Engineer          Dismiss  Reject │
│  ⚑ Reject Tom Wu · Backend Engineer            Dismiss  Reject │
╰─────────────────────────────────────────────────────────────╯
```

- Each row is the step 10 card in a compact one-line mode, and expands to the full card on click.
- Each row still has its own Confirm and Dismiss. "Confirm all" sends the decisions one by one over the existing `action_decision` frame, in card order. It does not use a new batch frame, so each action keeps its own claim, preflight and outcome, and one failure doesn't block the rest.
- A destructive group (any hiring decision or cancellation) makes "Confirm all" destructive and asks for a second click ("Confirm 4 rejections?") before sending.
- Rows settle into step 11 receipts independently. When every row has settled, the group header reads "4 changes · 3 confirmed · 1 failed".

**Changes.**
- A new group component in `copilot-turn.tsx`, or its own file.
- A compact mode on the action card.
- A small client loop in `copilot-conversation.tsx` that calls `onDecide` per action.
- The server needs no change unless decisions should be serialised server-side. Check that `decideCopilotAction` tolerates several claims racing on one thread before relying on the client loop.

**Depends on** 10 and 11.

---

## Testing

- Unit tests (`tests/unit/`) for every new or changed pure helper:
  - `summarizeCopilotSteps` (new label, self-corrected steps left out);
  - `toCopilotStepFailure` (all three shapes plus interrupted);
  - `toCopilotDayLabel` (today, yesterday, this week, older, cross-year, zone edges);
  - the reducer's `sentAt` handling;
  - the subject-aware label functions.
- `bun run check` after each step.
- Visual QA needs the dev stack, which the user runs. For each step, note in the commit which states to look at:
  - a failed lookup;
  - a canceled turn;
  - every action kind in pending, confirmed, dismissed, expired and failed states;
  - a thread spanning days;
  - a `compare` table in both themes.
