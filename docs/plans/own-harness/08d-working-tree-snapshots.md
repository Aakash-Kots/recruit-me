# 08d — Committed capture: working-tree snapshots

## Context

This is the fourth PR of [08](08-committed-claude-capture.md). Hooks see only the agent's `Edit`/`Write` tools. They miss:
- **agent edits made through the shell**: `sed -i`, code generators, formatters, `npm init`, `git apply`;
- **the candidate's own hand edits.**

A committed POSIX script, `.claude/hooks/telos-snapshot.sh`, fills both gaps using nothing but `git` and `curl`. It writes `agent_shell` and `human` rows into [08c](08c-per-edit-ai-diffs.md)'s ledger.

On its first run per session it also sends doc 07's git context. That ships **07's dimensions 1–3** on the zero-install path:
- the real branch;
- one `assessment_worktree` row per real git worktree;
- the base branch and merge-base.

What it does **not** ship:
- Transcript sync through the same script → [agentic-data 10](../agentic-data/10-claude-code-transcript.md) (formerly 08e).
- The Cursor snapshot hook that reuses this mechanism → doc [09](09-cursor-hooks-and-attribution.md) 09b.
- Commit attribution of hand edits after the last `Stop` → doc 09 09a.

## Depends on

- **[08a](08a-committed-settings-provisioning.md):** the provisioning activity, the committed file, the `repo` token and the settings version.
- **[08c](08c-per-edit-ai-diffs.md):** the `assessment_code_edit` ledger, `CodeEditOrigin`, `record-code-edits.ts`, and the per-turn `agent_tool` rows that the subtraction uses.
- **[08b](08b-full-hook-set-and-subagents.md)** (soft): `ensureHarnessAgentSession`'s 07 §5 changes. 08d adds the `gitContext` branch on top. If 08d ships before 08b, it carries that part of 07 §5 itself.
- **07 §2, §3 and §5:** the `assessment_worktree` deltas, `harnessGitContextSchema` and `ensureHarnessWorktree`.

## Reconciliation with what shipped

Where this section and the rest of the doc disagree, this section describes the code.

- **Doc 07 never shipped, so this PR creates its pieces.**
  - `harnessGitContextSchema` and `ensureHarnessWorktree` are new.
  - `assessment_worktree` gains 07's four columns plus `last_snapshot_at`.
  - The existing `(assessment_id, slug)` index stays; a second worktree's `w-<key prefix>` slug keeps it unique, lengthening the prefix past 8 characters on a collision.
- **The worktree binding runs under an advisory lock on `${assessmentId}:worktrees`** (`resolve-worktree-binding.ts`):
  - a row already carrying the key → use it;
  - otherwise, no default row, or an unkeyed one → upsert the default through `ensureDefaultWorktree` and **adopt** it by stamping the key and lineage;
  - otherwise → insert a keyed `w-…` row.
  - A top-level session bound elsewhere is **re-pointed** with its sub-agents, their session events and their code edits. So the first http hook, which usually lands before the first snapshot, never leaves an empty `main` row behind.
  - `load-harness-identity` (`/me`) has no git context and stays on `ensureDefaultWorktree`.
- **The boundary comes from argv**, and the origin and repo token are baked into the rendered script. The command is `sh "$CLAUDE_PROJECT_DIR/.claude/hooks/telos-snapshot.sh" snapshot prompt|stop`. Running it through `sh` means a lost exec bit is harmless, and `snapshot` as the mode leaves room for `transcript` ([agentic-data 10](../agentic-data/10-claude-code-transcript.md)).
- **The git work is synchronous, but the upload is a backgrounded `curl`**, so a prompt never waits on the network. Git context rides **every** upload, not only the first, so the branch stays current after a `git switch`.
- **The chain file is `$gitdir/telos/last`**, holding `<tree> <head|-> <boundary>` and written with an atomic `mv`. The stale-lock break is one minute.
- **The window kind comes from the (previous, current) boundary pair.**
  - `human` only for stop-or-none → prompt.
  - Everything else is `agent_shell`, including an interrupted turn whose `Stop` never fired.
- **The subtraction set is chosen by worktree and time, not by turn.** It is the `agent_tool` rows on the same worktree that are `applied` or `modified` and resolved after `last_snapshot_at`. That covers background sub-agents and a second session in the same checkout.
  - Filtering is **per hunk**, using a multiset of changed lines. A hunk goes only when every line in it is explained; a surviving hunk is stored verbatim and counts only its unexplained lines.
  - Paths match exactly, or by suffix when the hook's cwd sits below the repository root.
- **A HEAD move resets the chain.**
  - HEAD moving only through `commit`, `commit (amend)` or `commit (initial)` reflog entries keeps the window.
  - Anything else (checkout, merge, pull, rebase, reset), or a previous tree `gc` pruned, sends `headMoved=1` with no patch. This stops another branch's work from being counted as `human`.
- **The sensitive-file excludes apply to `diff-tree` as well as `add`.** The first-run baseline is `HEAD^{tree}`, which would otherwise upload a tracked `.env` as removals. The server re-checks every path with `isSensitiveFilePath`, redacts line by line, and caps each file's patch exactly as it caps an `agent_tool` row's.
- **The snapshot rows are immutable.** They are inserted with `onConflictDoNothing` on `clientEditId = uuidv5(worktreeKey|prevTree|tree|boundary|session_id|prompt_id|path)`, and never merged through `recordCodeEdit`.
- **The 08c metrics count only `agent_tool` rows**, since nobody reviewed a shell or hand edit.
- **The route answers `{}` 200 for everything**, including a Cursor host, a non-`repo` token, a disclosure below V7, a bad body and an ingest fault.
- **Cursor and Copilot edits land in `human`.** "Human" means outside a Claude Code agent turn, which is why V7's copy says "by hand or with other tools". Doc 09 narrows it.

---

## Mechanism

A private index:
- `GIT_INDEX_FILE="$gitdir/telos/index" git add -A -- . <exclude pathspecs>`, then `git write-tree`, gives a tree SHA of the working tree.
- It never touches the candidate's index, their staging, their `HEAD` or their refs.
- It writes only blob and tree objects into the object store. Git collects them as unreachable, so nothing appears in `git status` or `git log`.
- `.gitignore` is honored, so `node_modules` and build output are skipped.
- The exclude pathspecs mirror `HARNESS_SENSITIVE_FILE_PATTERNS`: `:(exclude,glob)**/.env*`, `**/*.pem`, `**/*.key`, `**/id_*`.
- `$gitdir` is `git rev-parse --absolute-git-dir`, which is **per worktree**, so each worktree keeps its own snapshot chain. A Conductor workspace, a `git worktree add` and a second clone never interfere.

The script is referenced from the committed settings as `"$CLAUDE_PROJECT_DIR"/.claude/hooks/telos-snapshot.sh`. It is generated by `src/lib/helpers/harness/render-snapshot-script.ts`.

**When it snapshots.** Two synchronous command hooks, on `UserPromptSubmit` and `Stop` (timeout 10 s). They are synchronous so the snapshot reflects the tree *at* the boundary. Each run:
1. writes the current tree;
2. reads the previous tree from `$gitdir/telos/tree`, falling back to `HEAD^{tree}` on the first run;
3. if they differ, runs `git diff-tree -p -M --no-color --no-ext-diff <prev> <cur> | head -c 2000000`;
4. POSTs the untouched hook JSON on stdin and the patch as `multipart/form-data` (`curl -F "event=<$tmp" -F "patch=<$patch" …`) to `POST /api/harness/hooks/claude-code/snapshot`, with the `repo` token and the `X-Harness-Host` header from 08a.

No JSON parsing happens in shell, and `jq` is never needed. A `mkdir`-based lock serializes two sessions in one worktree.

## What each window means

| Window | Attributed to |
|---|---|
| `Stop` (or session start) → next `UserPromptSubmit` | `human`: the candidate edited between turns |
| `UserPromptSubmit` → `Stop`, minus the lines this turn's `agent_tool` ledger rows already explain | `agent_shell`: the agent changed files through the shell or a tool we don't model |

- **The subtraction** is a per-file multiset difference of added-line hashes. It runs at ingest in `src/server/services/harness/record-snapshot-window.ts`, and only the remainder is stored as `agent_shell` rows. Snapshot rows use `clientEditId = uuidv5(snapshot | path)`, so a redelivery dedupes.
- **Stated limitation:** hand edits made *while* a turn runs are attributed to `agent_shell`.
- **After the last `Stop`:** hand edits made before a commit are caught by doc 09's commit attribution, as lines no ledger row explains.

## Git context for free

On the first run per session, the script also sends these fields in the multipart body:
- `git rev-parse --show-toplevel` (basename only);
- the sha256 of `git-common-dir|toplevel`;
- `symbolic-ref --short HEAD`;
- `rev-parse HEAD`;
- the `origin/HEAD` base branch;
- `merge-base HEAD <base>`.

These are exactly doc 07's `harnessGitContextSchema` fields. The snapshot route calls 07's `ensureHarnessWorktree(gitContext)`, with the adopt-or-re-point rule above. So **dimensions 1–3 of doc 07 ship on the zero-install path** and do not need the CLI. 07's schema deltas for `assessment_worktree` ship in this PR.

## Failure and cost

**Failure.** Every command is `|| exit 0`. Any of these just means no snapshot:
- a missing `git`;
- a non-repository;
- a Windows host without a POSIX shell;
- a timeout.

The http hooks still run, and the coverage note says "working-tree snapshots unavailable".

**Cost.** `git add -A` against a warm private index is a stat walk: tens of milliseconds on assessment-sized repositories. It runs twice per turn, never per tool call. The first run of a session hashes the whole tree once.

## Provisioning: one commit, two files

08a's `write-harness-settings` activity switches from `repos.createOrUpdateFileContents` to the Git Data API: `git.createTree` then `git.createCommit` then `git.updateRef`. The settings file and the script land in one commit, so the baseline is one SHA.
- The script blob is created with mode `100755`.
- The idempotency marker check still reads `.claude/settings.json`. A repository provisioned before this PR keeps its one-file commit and its older settings version.

The committed settings gain the two snapshot command hooks. `HARNESS_COMMITTED_SETTINGS_VERSION` is bumped. 08a's tamper signal already covers `.claude/hooks/`.

## Security: snapshot content

- It is limited to files git would track.
- It excludes the sensitive patterns.
- It is redacted at the edge (`redactSecrets` on the patch).
- It never includes ignored files.
- The script is committed code that runs on the candidate's machine. 08a's connect-card SHA and tamper signal cover a collaborator editing it (08 §5).

## Disclosure

V7 is the previous version plus:
- **seen:**
  - "changes to files in the repository between your prompts, including ones you make by hand, taken as diffs when you send a prompt or the agent finishes (not keystrokes)";
  - "your branch, worktrees and the commit each was started from".

`agent_shell`/`human` rows and git context are ingested only for V7+ assessments, which are also the only ones whose repositories carry the script.

## Schema changes

- `code_edit_origin` gains `agent_shell` and `human`, and `CodeEditOrigin` gains the same.
- `assessment_worktree` gains doc 07's four columns (`base_branch_name`, `merge_base_sha`, `head_sha`, `git_worktree_key`) and the partial unique `assessment_worktree_git_key_idx`.

> After editing `src/server/db/schema.ts`, the user runs `bun run db:generate` then `bun run db:migrate`. Never hand-edit `src/server/db/migrations/`.

## Files added / changed

| File | Change |
|---|---|
| `src/lib/helpers/harness/render-snapshot-script.ts` | **new**: the committed POSIX script |
| `workers/activities/assessments/write-harness-settings.ts` | Git Data API; two files, one commit |
| `src/lib/helpers/harness/render-committed-claude-settings.ts` | snapshot command hooks |
| `src/lib/constants/harness.ts` | settings version bump; snapshot size caps |
| `src/lib/enums/harness.ts`, `src/server/db/schema.ts` | `agent_shell`, `human`; `assessment_worktree` columns and index |
| `src/lib/schemas.ts` | `harnessGitContextSchema`; snapshot multipart meta |
| `src/server/services/harness/ensure-harness-worktree.ts` | **new** (07 §5), with adopt-or-re-point |
| `src/server/services/harness/ensure-harness-agent-session.ts` | `gitContext` branch |
| `src/server/services/harness/record-snapshot-window.ts` | **new**: window attribution and subtraction |
| `server/routes/harness.ts` | `POST /hooks/claude-code/snapshot` |
| `src/lib/enums/assessments.ts`, `src/lib/constants/assessments.ts`, `src/lib/helpers/assessments/resolve-environment-disclosure-version.ts`, `is-own-harness-disclosure-version.ts` | V7 |
| `tests/unit/harness/*` | see Verification |

## Verification

1. **Fixtures.**
   - Run the rendered script against a scratch repository with a linked worktree and a second clone, and check that the three snapshot chains stay separate.
   - Check whether Claude Code for Windows runs command hooks through a POSIX shell (Git Bash).
2. **`bun run check`** passes.
3. **Vitest:**
   - the snapshot-window subtraction, including a turn whose shell edit overlaps an `agent_tool` row;
   - `human` versus `agent_shell` window classification;
   - adopt-or-re-point of the default worktree;
   - `ensureHarnessWorktree` idempotency on the git key;
   - the Git Data API commit carrying both files, and an idempotent re-provision.
4. **Manual:**
   - Run `sed -i` through the agent.
   - Hand-edit a file, then prompt again.
   - Run a Conductor workspace and a `git worktree add` checkout on the same repository.
   - Confirm:
     - the `agent_shell` and `human` ledger rows;
     - two worktree rows with real branches;
     - the candidate's `git status` clean of our state;
     - the V7 disclosure at accept.

## Open questions carried to agentic-data 10 / 09

- Should the snapshot also run on `SessionEnd` so the final between-turn window is not left to commit attribution? It shares the 1.5 s budget.
