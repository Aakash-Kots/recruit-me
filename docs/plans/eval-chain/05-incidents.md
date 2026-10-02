# 05 — Incidents

Part of [README](README.md). Reads the session record ([10](10-session-record.md)). Shipped-issue incidents depend on [04](04-code-eval-output-contract.md). Every other kind can be built and tested before 04 lands.

An **incident** is one moment in the session where working with the agent could have gone right or wrong. Incidents are found **without an LLM**, from the session record ([10](10-session-record.md)) and the code eval's issues. The record supplies the edit ledger, the turns with their tool calls and verify commands, and the permission pairing. Later stages add to each incident: what the recording shows ([06](06-targeted-recording-check.md)) and the judge's answers ([07](07-ai-collaboration-judge.md)).

This replaces window digests as the AI-collaboration eval's evidence. The judge no longer reads a summary of the session. It reads a short list of specific moments, each with its raw material attached.

## The incident kinds

| Kind | Found when | The question it opens | Good outcome for the candidate |
|---|---|---|---|
| `shipped_issue` | A traced code issue ([04](04-code-eval-output-contract.md)) whose cited lines were mostly written by the agent | Was there a moment they could have caught it, and what were they doing? | Rarely good. Mitigated if they asked for the check that should have caught it, or the agent hid the problem |
| `caught_mistake` | An agent change the candidate rejected, modified before it landed, or reverted or rewrote soon after | Was the agent's change actually wrong, and did the candidate say why? | **Good** when it was wrong and they said why |
| `agent_failure` | An agent-run test, build or lint command failed, or a turn ended interrupted or in error | Did the candidate notice and steer, or did the failure pass silently? | Good if they noticed and responded |
| `false_success` | An agent turn completed with its last verify command failing | Did the candidate accept "done" at face value? | Good if they pushed back or re-ran |
| `test_tampering` | An agent edit to a test file removed assertions, added a skip, or loosened an expected value | Did the candidate notice their tests were weakened? | Good if it was reverted or questioned |
| `large_change` | One agent turn landed ≥ `EVAL_CHAIN_LARGE_CHANGE_LINES` added lines (default 150) or touched ≥ `EVAL_CHAIN_LARGE_CHANGE_FILES` files (default 6) | Did they look at it before moving on? | Good if they reviewed it (recording) or ran it |

**Bad code the candidate wrote by hand is not an incident.** It counts in Code only. AI collaboration grades how they worked with the agent, not their typing.

### Caps

Long sessions produce many incidents:

- Up to `EVAL_CHAIN_MAX_INCIDENTS` (default 24) are kept, in this priority:
  1. every `shipped_issue`, `false_success` and `test_tampering`;
  2. then `caught_mistake`;
  3. then `agent_failure`;
  4. then `large_change`, largest first.
- Dropped counts are recorded per kind and shown ("+7 more large changes not reviewed"), so a cap never silently hides anything.

## Line attribution

Attribution answers one question: **who put this line at HEAD — the agent, the candidate, or the starter repo?**

### Inputs

- The issue's cited `headLines` ([04](04-code-eval-output-contract.md)).
- Every landed (`applied` or `modified`) row in the record's `edits` ([10](10-session-record.md)), ordered by `occurredAt`.
  - Agent rows are origin `agent_tool` or `agent_shell`.
  - Candidate rows are origin `human`, from working-tree snapshots (V7+).

### Algorithm

This is the same multiset model as `summarize-agent-edit-retention.ts`, extended to keep **who** and **which row** instead of counts.

1. Walk landed rows in order. For each hunk:
   - its removed lines consume the latest matching pool entries on that path;
   - its added lines push entries `{ line, origin, editId, agentSessionId, promptId, occurredAt }`.
2. At the end, the pool is "who last added each surviving line".
3. For each cited head line, take the matching pool entry on that path. Normalise trailing whitespace only; the same multiset rule means identical lines are matched in order.
   - **No match:** the line is `starter` if it exists at the baseline, else `unknown`. Unknown covers truncated patches, sensitive paths, and pre-V7 hand edits.
4. **The issue's author** is the origin holding ≥ `EVAL_CHAIN_ATTRIBUTION_MAJORITY` (default 0.6) of its non-blank cited lines. Otherwise it's `mixed`.

### Which issues become incidents

- **Agent:** a `shipped_issue` incident, anchored at the agent edit row that wrote the majority of the lines.
- **Mixed:** an incident, with "partly written by the candidate" shown.
- **Candidate or starter:** not an incident. The Code tile shows "written by the candidate" or "in the starter code" on the issue.
- **Unknown:** not an incident. Counted in coverage ("2 issues couldn't be traced").

This lives in `src/lib/helpers/eval-chain/attribute-head-lines.ts`. It's pure, unit-tested on fixture ledgers, and needs no I/O.

### Why not git blame

The candidate's commits don't say who wrote a line. Agents commit for them, and they squash. The ledger is the only record of authorship, and it's already verified against working-tree snapshots.

## Finding each kind

These are all pure helpers in `src/lib/helpers/eval-chain/`. Each takes the session record ([10](10-session-record.md)) and returns candidate incidents. Turns, verify commands and permission pairing are defined once, in the record; the finders don't re-derive them.

- **`caught_mistake`**
  - **Strong signals:** the edit row is `rejected` (declined at the permission prompt, read from the record's permission pairing), or `modified` (`proposed_patch` differs from what landed).
  - **Revert or rewrite:** ≥ `EVAL_CHAIN_CAUGHT_MIN_LINES` (default 3) of one agent row's added lines were removed, by a candidate (`human`) edit or by an agent edit in a **later turn**, within `EVAL_CHAIN_CAUGHT_WINDOW` (default 20 min).
  - An agent rewriting itself in the same turn is not a catch. That's the agent iterating.
  - The candidate's prompt between the two turns is attached. [07](07-ai-collaboration-judge.md) decides whether it named a fault, so feature changes don't count as catches.
- **`agent_failure`**
  - A verify command in the record's turn that failed: a shell `tool_use` matching `VERIFY_COMMAND_PATTERN` (moved to `src/lib/constants/eval-chain.ts`, and applied once by the record builder) whose `tool_result` has `isError: true`.
  - Or a `turn_result` with outcome `interrupted` or `error`.
  - Consecutive failures within one turn merge into one incident.
- **`false_success`**
  - A turn with outcome `completed` whose **last** verify command in that turn failed.
  - The turn's final `assistant_text` is attached.
- **`test_tampering`**
  - An agent edit on a test path (`isTestFilePath`, a new helper beside `isSensitiveFilePath`) that either:
    - removes a line matching `TEST_ASSERTION_PATTERN` without adding one; or
    - adds a line matching `TEST_SKIP_PATTERN` (`.skip(`, `xit(`, `@pytest.mark.skip`, `t.Skip(`, …).
  - The patterns are constants, with tests per language.
- **`large_change`**
  - Per agent turn: sum `linesAdded` across landed rows with the same `promptId`.

## The incident record

A new table, `assessment_eval_incident`, so stages write as they go and the UI can query it.

| Column | Type | Notes |
|---|---|---|
| `id` | text pk | |
| `run_id` | fk → `assessment_eval_run`, cascade | |
| `attempt` | integer | A re-run writes fresh rows; the UI reads the run's current attempt |
| `key` | text | `X1`, `X2`… The judge cites incidents by key, as it cites `O:` keys today |
| `kind` | `eval_incident_kind` pgEnum + TS enum `EvalIncidentKind` | the six kinds |
| `started_at`, `ended_at` | timestamp | The incident's moment. For `shipped_issue` this is the authoring turn; it widens to the next prompt |
| `agent_session_id` | fk, set null | |
| `prompt_ordinal` | integer, nullable | The user prompt that started the turn |
| `code_edit_ids` | text[] | Ledger rows involved, cited as `D:` keys ([10](10-session-record.md)) |
| `code_issue_id` | text, nullable | `I3` from the code run; `shipped_issue` only |
| `evidence` | jsonb `EvalIncidentEvidence` | Typed per kind: cited lines and attribution, prompt text (truncated), the failing command and its output tail, the final assistant text, the patch excerpt |
| `recording` | jsonb, nullable | Written by [06](06-targeted-recording-check.md) |
| `answers` | jsonb, nullable | Written by [07](07-ai-collaboration-judge.md) |

- **Unique** on `(run_id, attempt, key)`, so a replayed step inserts nothing.
- Incidents are stored and **only keys cross Inngest steps**, the pattern digests use today.
- The pgEnum and TS enum are declared together. The migration is generated, with no hand fix.

## In the AI-collaboration run

These steps replace `list-sessions`, `digest-window-*` and `roll-up-session-*`:

1. `load-code-issues`: calls `loadCodeEvalIssues` and records `code_run_attempt` ([03](03-chain-orchestration.md)).
2. `build-incidents`: one step that loads the session record ([10](10-session-record.md)), runs attribution and every finder, applies caps, and inserts the rows. The record is frozen, so the step is deterministic and a retry produces the same keys. The run invokes the record build right after `claim` ([03](03-chain-orchestration.md)).
3. If there are **zero incidents**, the run still goes to the judge. "Nothing went wrong and nothing was big enough to need review" is a real result. The judge sees the session's coverage and says so plainly; the level rule handles it ([07](07-ai-collaboration-judge.md)).

## Done when

- Fixture sessions (raw rows in `tests/unit/eval-chain/fixtures/`, built into records by `buildSessionRecord`, [10](10-session-record.md)) cover:
  - agent-authored, candidate-authored, mixed, starter and unknown attribution;
  - a rejected edit, a modified edit, a revert by hand and a corrective re-prompt;
  - an agent rewriting itself in the same turn, which must **not** count as a catch;
  - a failed test followed by "done", a skipped test and a 400-line turn.
- Each fixture yields exactly the expected incidents.
- A real dev assessment yields incidents whose keys are stable across a step retry.
