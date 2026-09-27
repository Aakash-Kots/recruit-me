# 06 — Mentions and focus

## Context

Names are ambiguous, and org-wide search costs a tool round. [02](02-copilot-core.md) built the **focus** plumbing for the context pill:
- focus refs on `user_message`;
- server-side `resolveCopilotFocus`;
- `user_accepted`;
- the fenced `<pinned_context>` block;
- the chip row;
- the `/copilot?focus=` deep link.

After 02, focus can only arrive by link. This PR lets the recruiter pin entities **from the composer**: typing `@` opens a picker of the workspace's candidates, roles, assessments and briefs. Picked entities join the same chip row and travel with the message as focus refs, exactly like the ones the pill seeds.

Constraint 1 from the [README](README.md#1-org-scoped-per-call-never-per-prompt) holds unchanged: **focus is a hint, not a grant**. Every tool call still runs its own scope guard.

## Depends on

- [02](02-copilot-core.md): `findCopilotEntities`, `CopilotEntityKind`, `resolveCopilotFocus`, `copilot-focus-chips.tsx`, the `focusDraft` state in `CopilotSession` (`copilot-conversation.tsx`), `COPILOT_FOCUS_MAX_REFS`, and `copilot-composer.tsx`.
- [04](04-copilot-actions.md): the Brief kind in search and focus.
- shadcn `command` (cmdk) and `popover` (with `PopoverAnchor`), flat under `src/shadcn-components/`.

## Mentionable kinds

A kind is mentionable only when all three hold:

1. **Recruiters know it by name** from a page or tab.
2. **A read tool takes its id** (`COPILOT_TOOL_ENTITY_ARG` on a `CopilotToolEffect.Read` tool), so pinning saves the model a search.
3. **One picker row means one thing.** A row's label alone tells the recruiter what they are pinning.

| Kind | Mentionable | Why |
|---|---|---|
| Candidate | yes | `get_candidate`, `get_candidate_resume` |
| Role | yes | `get_role_pipeline` |
| Assessment | yes | `get_assessment_overview` and the evidence tools |
| Brief | yes | `get_brief` |
| Lead | **no** | Fails test 3. Its label is the candidate's name, so `@pri` would list one "Priya S." per role, next to the candidate row. |
| Call, member | **no** | Fail test 2: no read tool takes their id. |
| Stages, notes, commits, PRs, sessions | **no** | Child records, reached through their parent's tools. |

The list lives in `COPILOT_MENTION_KINDS` (`src/lib/constants/copilot.ts`), in picker group order. A unit test checks that each kind is still some read tool's entity argument.

**Focus kinds are a superset of mention kinds.** Lead stays a `CopilotEntityKind`: the lead page's pill and `?focus=L:<id>` still pin a lead chip. The picker only narrows what the composer offers.

## Reconciliation with what shipped

- `findCopilotEntities` (in `copilot/helpers.ts`) already runs one kind's search, with org filtering, candidates reached only through org leads, and escaped `ilike`. `search_workspace` and `resolveCopilotFocus` use it, and so does the picker, so labels read the same everywhere.
- The picker does **not** reuse `searchCopilotEntities`. That function merges every kind by recency and cuts the merged list to one limit, which suits the model. In a grouped picker, one busy kind would crowd out the others.
- The composer's chip row and the max-refs limit come from 02. This PR adds only a way to put chips there. The wire protocol, the payload shape and the model message are unchanged.
- Nothing in the database changes, so there is no migration.

## Composer

```text
                ╭─ Candidates ──────────────────────────────────────╮
                │ ⚇ Priya Shah · Backend engineer                   │
                ├─ Assessments ─────────────────────────────────────┤
                │ ⟨⟩ Priya Shah · Payments                          │
                ╰───────────────────────────────────────────────────╯
                ╭───────────────────────────────────────────────────╮
                │ compare @pri                                      │
                │ [⟨⟩ Payments take-home ×]                         │
                │ ↵ to send message                             [↑] │
                ╰───────────────────────────────────────────────────╯
```

- The box is the shared `NestedActionTextbox` (ported from creatorwood): Send sits inside the border, the row folds to one line until focus, a draft or a chip holds it open, and it stays open mid-turn so Stop is reachable. Chips sit between the field and the send row.

- `@` is the only way in. There is no "Add context" button: the chip row shows only chips, as in 02.
- At `COPILOT_FOCUS_MAX_REFS` pinned, `@` is just a character.
- The placeholder reads "Ask Copilot… type @ to pin a candidate, role, assessment or brief", which is how the feature is discovered.
- In 02's read-only reader view the whole composer is absent.

## Picker

`copilot-mention-picker.tsx` is a controlled `Popover` holding a `Command` with `shouldFilter={false}`. It is anchored on the composer box through `PopoverAnchor`, opens above it, and spans the box's full width (`w-(--radix-popover-trigger-width)`, which Radix sets from the anchor).

**Opening and querying:**
- Opens on an `@` at the start of the draft or after whitespace, so an email address never triggers.
- The text from the `@` to the caret is the query. It may hold spaces (`@Priya Sh`), but not a line break, and it stops counting past `COPILOT_MENTION_QUERY_MAX_CHARS` (40). A spaced query that matches nothing closes the picker, so a sentence that merely began with `@` does not hold it open.
- A bare `@` (an empty query) lists each kind's most recent records.
- `searchCopilotMentionsAction` runs from `useCopilotMentionSearch`, debounced by `COPILOT_MENTION_DEBOUNCE_MS` (150ms). The debounce is event-driven, not an effect on the query. The action is called inside a `useTransition`, and a reply to a superseded query is dropped.

**Focus and keys:**
- Focus stays in the textarea. The popover skips its open auto-focus, a mouse press inside it does not blur the textarea, and a click inside the composer is not an outside click.
- The textarea forwards the picker's keys: ArrowUp/ArrowDown move the highlight and wrap, Enter or Tab picks, Escape closes. Any other key, including Shift+Enter, falls through to the composer, so Enter sends only when the picker is closed.
- Escape leaves the typed `@text` alone and remembers that `@`. The picker stays closed for it until the caret leaves the mention, and a new `@` elsewhere opens it again.

**Results:**
- Grouped by kind with `CommandGroup`, under the headings in `COPILOT_MENTION_GROUP_LABELS`. Each `CommandItem` shows the kind's icon (the chips' icon map, now in `copilot-entity-icon.tsx`), the label and a muted sublabel.
- Entities already pinned are left out.
- While the first search is pending, a skeleton shows. After that the empty state reads "No matches in {workspace}". An action error shows as one line.

**On pick:**
- A chip is added through `focusDraft`. The session dedupes by `kind:id` and caps at `COPILOT_FOCUS_MAX_REFS`.
- The `@query` is cut from the draft, a doubled space at the seam is closed up, and the caret lands where the mention was. The draft stays plain prose; chips are the only structure.
- The chip's label comes from the search result. `user_accepted` later replaces it with the server's label, as it does for seeded chips.

**Action.** `searchCopilotMentionsAction` lives in `src/app/org/[orgSlug]/actions.ts`. Its schema, `searchCopilotMentionsSchema`, is `{ organizationId, query }`, matching `listCopilotThreadsSchema`. There is **no `kinds` field**: the server owns the restriction. The action runs `searchCopilotMentions`, which:
1. asserts membership, because `organizationId` comes from the client;
2. runs `findCopilotEntities` once per mentionable kind, capped at `COPILOT_MENTION_RESULT_LIMIT` (5) each;
3. returns `{ groups }` in picker order, with empty groups dropped.

## Files added / changed

| Path | Change |
|---|---|
| `src/lib/types/copilot.ts` | `CopilotMentionKind`, `CopilotMentionGroup`, `CopilotMentionSearchResults`, `CopilotMentionQuery`, `CopilotMentionRemoval`, `CopilotMentionPickerControl`, and the two hook handles |
| `src/lib/constants/copilot.ts` | `COPILOT_MENTION_KINDS`, `COPILOT_MENTION_GROUP_LABELS`, `COPILOT_MENTION_RESULT_LIMIT`, `COPILOT_MENTION_DEBOUNCE_MS`, `COPILOT_MENTION_QUERY_MAX_CHARS` |
| `src/lib/schemas.ts` | `searchCopilotMentionsSchema` |
| `src/server/services/copilot/search-copilot-mentions.ts` | **new**: grouped, per-kind search |
| `src/app/org/[orgSlug]/actions.ts` | `searchCopilotMentionsAction` |
| `src/lib/helpers/copilot/find-copilot-mention-query.ts` | **new**, pure: the `@query` at the caret, and cutting it out on pick |
| `src/lib/helpers/copilot/to-copilot-entity-key.ts` | **new**: the `kind:id` key for dedupe and picker rows |
| `src/hooks/use-copilot-mention-search.ts` | **new**: debounced search, stale replies dropped |
| `src/hooks/use-copilot-mentions.ts` | **new**: caret tracking, forwarded keys, picks |
| `src/app/org/[orgSlug]/copilot/components/copilot-mention-picker.tsx` | **new** |
| `src/app/org/[orgSlug]/copilot/components/copilot-entity-icon.tsx` | **new**: the kind icon map, shared by the chips and the picker |
| `src/app/org/[orgSlug]/copilot/components/copilot-focus-chips.tsx` | uses `CopilotEntityIcon` |
| `src/app/org/[orgSlug]/copilot/components/copilot-composer.tsx` | the picker, the new placeholder, and `NestedActionTextbox` |
| `src/shared-components/nested-action-textbox.tsx` | **new**: textbox with the send button nested inside its border |
| `src/lib/enums/nested-action-textbox.ts` | **new**: `NestedActionMode`, `NestedActionSubmitKey` |
| `src/shadcn-components/input-group.tsx` | **new**: shadcn install |
| `src/app/org/[orgSlug]/copilot/components/copilot-conversation.tsx` | `handleAddFocus`; passes the workspace name through |
| `src/app/org/[orgSlug]/copilot/components/copilot-panel.tsx` | passes `workspaceName` |
| `tests/unit/copilot/find-copilot-mention-query.test.ts` | **new** |
| `tests/unit/copilot/search-copilot-mentions.test.ts` | **new** |
| `tests/unit/copilot/copilot-mention-kinds.test.ts` | **new** |
| `tests/unit/common/nested-action-textbox.test.tsx` | **new** |

## Key decisions

- **One focus pipeline, two ways in.** The pill and the picker both end in `focusDraft`, so the server, the prompt and history can't tell them apart. That is why the plumbing moved to 02, where the pill needs it first.
- **Four kinds, chosen by rule, not by taste.** The three tests above decide membership, and a unit test holds the second one in place.
- **Chips, not inline `@tokens` in the text.** Inline tokens need a rich-text editor, or fragile offset tracking in a `Textarea`, for little gain. Chips next to the prose are clearer and survive editing.
- **Search through an action, not the socket.** Picking is a request-response lookup that happens before a turn exists. Putting it on the turn socket would mix two lifecycles.
- **The mention is derived, not stored.** The open inline query is recomputed from the draft and the caret on every render, so a draft replaced from outside (a send, Ask again) cannot leave a stale picker open.

## Rejected alternatives

- **A contenteditable mention editor** (Tiptap, Lexical). It is a heavy dependency for a five-chip feature, and it would rewrite the composer's keyboard handling.
- **Focus granting access** (a closure per pinned entity, as in doc 11). The model would then be limited to what was pinned, which defeats org-wide questions, and it moves authorization into the client's hands.
- **Mentioning leads.** One row per candidate per role, each labelled with the candidate's name, next to the candidate's own row. Pinning the candidate already lets the model reach their leads. The lead page's pill still pins a specific lead.
- **Mentioning calls or members.** No read tool takes their id, so a pin would save nothing.
- **An "@ Add context" button** opening the same list with its own search box. It added a second mode to the picker and a control to the chip row for something `@` already does; the placeholder teaches `@` instead.
- **A client-supplied `kinds` filter on the action.** The restriction would then be the client's to change. The server owns the list instead.

## Verification

- `bun run check` passes.
- Unit:
  - `findCopilotMentionQuery` handles `@` at the start, `@` after a space or line break, an email address (no trigger), `@ `, the caret mid-word, spaces in the query, a line break, the length cap, a caret past the end and a caret at 0. `removeCopilotMentionQuery` closes up the seam and places the caret.
  - `searchCopilotMentions` queries the four kinds and never leads, groups them in order, drops empty groups, caps each kind at 5, and stops for a non-member.
  - Every mention kind has a group heading and is some read tool's entity argument.
- By hand:
  1. `@pri` shows "Priya S." once under Candidates and her assessments under Assessments, with no lead rows.
  2. Pick Priya, then ask "summarise their evidence": the tool log shows no `search_workspace` call.
  3. A bare `@` lists recent records per group.
  4. Escape leaves `@pri` in the draft. A new `@` elsewhere opens the picker again.
  5. `me@acme.com` never opens it.
  6. Enter with the picker open picks and doesn't send. Enter with it closed sends.
  7. Open from the assessment pill, then `@`-add the role: both chips go with the next message.
  8. A lead page's pill still pins a Lead chip.
  9. Pin 5: `@` types a literal `@`.
  10. The picker spans the composer box's full width.
  11. The reader view shows no composer.

## Open questions

- **Sticky chips.** `handleSend` clears `focusDraft` after each send, so chips go with one message only. The README mock shows chips staying for a follow-up. That is 02's rule, and this PR leaves it alone.
- **Sticky chips across page reloads.** Today they reset, except when the URL carries `?focus=`. Should the last message's focus re-seed the composer on reload?
