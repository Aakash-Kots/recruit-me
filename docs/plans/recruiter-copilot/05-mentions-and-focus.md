# 05 — Mentions and focus

## Context

Names are ambiguous, and org-wide search costs a tool round. [02](02-copilot-core.md) built the **focus** plumbing for the context pill:
- focus refs on `user_message`;
- server-side `resolveCopilotFocus`;
- `user_accepted`;
- the fenced `<pinned_context>` block;
- the sticky chip row;
- the `/copilot?focus=` deep link.

After 02, focus can only arrive by link. This PR lets the recruiter pin entities **from the composer**: typing `@`, or clicking **"@ Add context"**, opens a picker of candidates, roles, assessments, leads and briefs. Picked entities join the same chip row and travel with the message as focus refs, exactly like the ones the pill seeds.

Constraint 1 from the [README](README.md#1-org-scoped-per-call-never-per-prompt) holds unchanged: **focus is a hint, not a grant**. Every tool call still runs its own scope guard.

## Depends on

- [02](02-copilot-core.md): `search-copilot-entities.ts`, `CopilotEntityKind`, `resolveCopilotFocus`, `copilot-focus-chips.tsx`, the `focusDraft` state in `CopilotSession` (`copilot-conversation.tsx`), `COPILOT_FOCUS_MAX_REFS`, and `copilot-composer.tsx`.
- [04](04-workspace-tools-and-citations.md) is soft: the Lead and Brief kinds in search, and `resolveCopilotCitationHref` for linking chips in the user bubble. Without 04, the picker offers Candidate, Role and Assessment only, and bubble chips are plain.
- shadcn `command` (cmdk) and `popover` (flat under `src/shadcn-components/`).

## Reconciliation with what shipped

- `search-copilot-entities.ts` already exists (02) with org filtering, candidates only through org leads, and escaped `ilike`. `search_workspace` uses it. The picker reuses it too, so there is no second search path.
- The composer's chip row, the max-refs limit and the stickiness rule all come from 02. This PR adds only a way to put chips there. The wire protocol, the payload shape and the model message are unchanged.

## Composer

```text
╭──────────────────────────────────────────────────────────────╮
│ compare them on the take-home                                │
│ [⚇ Priya S. ×] [⟨⟩ Payments take-home ×]  [@ Add context]   [➤] │
╰──────────────────────────────────────────────────────────────╯
```

- "@ Add context" is a ghost button at the end of 02's chip row, with the `At` Phosphor icon and `cursor-pointer`.
- When `COPILOT_FOCUS_MAX_REFS` is reached, the button is disabled with a tooltip, and `@` no longer opens the picker.
- The button is hidden in 02's read-only reader view, along with the rest of the composer.

## Picker

`copilot-mention-picker.tsx` is a `Popover` holding a `Command`.

**Triggers:**
- typing `@` at the start of the draft or after whitespace; the popover anchors to the textarea;
- clicking "@ Add context".

**Querying:**
- The text after `@`, up to the caret, is the query.
- `searchCopilotMentionsAction` runs, debounced by `COPILOT_MENTION_DEBOUNCE_MS` (150ms) in the input handler. There is no effect: debouncing is event-driven, and the action is called from a `useTransition`.
- Results are grouped by kind with `CommandGroup`. `CommandItem`s show the label and sublabel. The empty state reads "No matches in {workspace}".
- Entities already pinned are omitted from the results.

**Keys:** arrow keys and Enter pick, via cmdk. Escape closes and leaves the typed `@text` alone.

**On pick:**
- The `@query` text is removed from the draft, and a chip is added through `focusDraft`. The draft stays plain prose; chips are the only structure.
- The chip's label comes from the search result, and `user_accepted` later replaces it with the server's label, as it does for seeded chips.

**Action.** `searchCopilotMentionsAction` lives in `src/app/org/[orgSlug]/actions.ts`, with schema `searchCopilotMentionsSchema` (`{ orgSlug, query, kinds }`). It is a server action, so it runs through the usual auth and membership wrapper. It returns `CopilotFocusEntity[]` capped at `COPILOT_MENTION_RESULT_LIMIT` per kind.

## Files added / changed

| Path | Change |
|---|---|
| `src/app/org/[orgSlug]/actions.ts` | `searchCopilotMentionsAction` |
| `src/lib/schemas.ts` | `searchCopilotMentionsSchema` |
| `src/lib/constants/copilot.ts` | `COPILOT_MENTION_DEBOUNCE_MS`, `COPILOT_MENTION_RESULT_LIMIT` |
| `src/lib/helpers/copilot/find-copilot-mention-query.ts` | **new**, pure: the `@query` at the caret, or `null` |
| `src/app/org/[orgSlug]/copilot/components/copilot-composer.tsx` | `@` detection, "Add context" button |
| `src/app/org/[orgSlug]/copilot/components/copilot-mention-picker.tsx` | **new** |
| `tests/unit/copilot/find-copilot-mention-query.test.ts` | **new** |

## Key decisions

- **One focus pipeline, two ways in.** The pill and the picker both end in `focusDraft`, so the server, the prompt and history can't tell them apart. That is why the plumbing moved to 02, where the pill needs it first.
- **Chips, not inline `@tokens` in the text.** Inline tokens need a rich-text editor, or fragile offset tracking in a `Textarea`, for little gain. Chips next to the prose are clearer and survive editing.
- **Search through an action, not the socket.** Picking is a request-response lookup that happens before a turn exists. Putting it on the turn socket would mix two lifecycles.

## Rejected alternatives

- **A contenteditable mention editor** (Tiptap, Lexical). It is a heavy dependency for a five-chip feature, and it would rewrite the composer's keyboard handling.
- **Focus granting access** (a closure per pinned entity, as in doc 11). The model would then be limited to what was pinned, which defeats org-wide questions, and it moves authorization into the client's hands.

## Verification

- `bun run check` passes.
- Unit: `findCopilotMentionQuery` handles `@` at the start, `@` after whitespace, an email address (no trigger), and the caret in mid-word.
- By hand:
  - Type `@pri`, pick Priya, and ask "summarise their evidence": the tool log shows no `search_workspace` call.
  - Open from the assessment pill, then `@`-add the role: both chips go with the next message.
  - Pin 5 entities: "Add context" disables, and `@` types a literal `@`.
  - Escape leaves `@pri` in the draft.

## Open questions

- **Sticky chips across page reloads.** Today they reset, except when the URL carries `?focus=`. Should the last message's focus re-seed the composer on reload?
