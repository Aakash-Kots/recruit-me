# 04 — `recruit-me submit`

## Goal

A candidate types `recruit-me submit` in their assessment repository, and the CLI:

1. works out which assessment the repository belongs to;
2. checks that their work is committed and pushed;
3. shows what will be submitted;
4. makes them confirm by typing the repository name;
5. flushes any queued capture telemetry;
6. submits;
7. tears down local capture;
8. prints the final commit and the fact that the repository is now read-only.

`recruit-me status` also learns the server-side state and deadline.

## Depends on

- **01:** `submitAssessment({ userId, assessmentId })` with no PR, returning `{ submittedAt, submissionHeadSha }`.
- **02:** the Node runtime, origins, and the package name.
- **03:** credentials, `runtime/api-client.ts`, `/api/cli`, and `repositoryFullName` on the assessment list.
- **Existing CLI:**
  - `runDisconnect` (`harness-cli/commands/disconnect.ts`)
  - `flushSpool` (`harness-cli/spool/flush-spool.ts:101`)
  - `withSpoolLock` (`harness-cli/spool/lock-spool.ts`)
  - `readConnection` (`harness-cli/runtime/connection.ts`)
  - `readInstalledAssessment` (`harness-cli/settings/install-marker.ts`)
  - `runStatus` (`harness-cli/commands/status.ts`)

---

### 1. Server route

`server/routes/cli.ts` gains `POST /assessments/:assessmentId/submit`, which runs behind `authMiddleware`:

- On success it calls `submitAssessment({ userId: c.get("user").id, assessmentId })` and returns 200 with `CliSubmitResult`:
  ```ts
  {
    status: AssessmentStatus;
    submittedAt: string;
    submissionHeadSha: string;
    repositoryHtmlUrl: string;
    assessmentUrl: string; // `${NEXT_PUBLIC_APP_URL}/dashboard/assessments/${id}`
  }
  ```
- Typed errors map to status codes:

  | Error | Status | Code |
  |---|---|---|
  | `AssessmentNotFoundError` | 404 | — |
  | `AssessmentInvalidTransitionError` | 409 | `ALREADY_CLOSED` (the CLI reads the current status from `GET /assessments` for the message) |
  | `AssessmentProvisioningError` | 409 | `NOT_READY` |
  | GitHub REST error | 502 | — |

- The route adds no rules of its own (README constraint 3). Ownership, status and the final-commit read all stay in the service.

### 2. Resolving the assessment

A new `harness-cli/git/read-repo-remote.ts` runs read-only `git` through `node:child_process` `execFile`, with a 2-second timeout and `cwd` set to the current directory:

- `git rev-parse --show-toplevel`: if this fails, the CLI reports "Not inside a git repository" and exits 1.
- `git remote get-url origin`, normalized to `owner/name`. It handles `https://github.com/o/n(.git)`, `git@github.com:o/n(.git)` and `ssh://git@github.com/o/n`, and compares case-insensitively.

A new `harness-cli/assessment/resolve-assessment.ts` works out the assessment in this order:

1. The `--assessment <id>` flag.
2. The marker file (`readInstalledAssessment`), if `connect` was run here.
3. Otherwise `GET /api/cli/assessments`, keeping entries whose `repositoryFullName` matches the remote.
   - None: "This repository isn't one of your assessments."
   - Several (possible once a repository is reused): pick the `in_progress` one. If there's still more than one, list them and ask for `--assessment`.

The first two results are still checked against the list, so the CLI never submits an id the signed-in user doesn't own. The server would refuse anyway, but the message is better.

### 3. Preflight (local, read-only)

A new `harness-cli/git/read-work-state.ts` returns a named `WorkState`:

- `dirtyPaths` from `git status --porcelain=v1`, excluding the CLI's own local files: `.claude/settings.local.json` and `.claude/recruit-me-harness.json`
- `currentBranch` from `git symbolic-ref --quiet --short HEAD`
- `defaultBranch` from `git rev-parse --abbrev-ref origin/HEAD`, stripped of `origin/`, with the default branch from the assessment list as the fallback
- `ahead` / `behind` of `@{upstream}` from `git rev-list --left-right --count`, after a `git fetch --quiet origin` with a 10-second timeout that's skipped if it fails
- `localHead`
- `remoteDefaultHead` from `git rev-parse origin/<default>`

`submit` then applies these rules:

| State | Behavior |
|---|---|
| Uncommitted changes | List up to 10 paths, then "Commit and push them, or pass `--allow-dirty` to submit without them". Exit 1 |
| Current branch ahead of upstream, or has no upstream | Ask "Push `<branch>` to origin now? [y/N]". `y` runs `git push` (with `-u origin <branch>` when there's no upstream) and streams its output. `N` aborts. With no TTY, it aborts with the command to run |
| Current branch isn't the default branch and isn't merged into it | Warn: "Only `<default>` at `<sha>` is recorded as your submission. `<branch>` is preserved in the repository but isn't the submitted commit." Continue to the confirm step |
| Local `<default>` behind `origin/<default>` | Informational only. The server reads origin |

### 4. Summary and confirmation

```text
recruit-me submit

  Assessment   Payments API take-home · Acme Inc
  Repository   acme-assessments/priya-payments
  Final commit a1b2c3d  "Add idempotency keys"  (main, pushed 3 min ago)
  Deadline     Fri 26 Sep 17:00 (in 2h 14m)

  Submitting is final. The repository becomes read-only and
  your working window closes.

  Type the repository name to confirm (priya-payments): _
```

- **The final commit** shown is `remoteDefaultHead`, which is what the server will read.
- **No TTY** (`process.stdin.isTTY` and `process.stdout.isTTY` are both false): print "`recruit-me submit` must be run by you in an interactive terminal." and exit 2. There is **no** `--yes`, `--force` or env override, so an agent's shell tool can't submit for the candidate (README constraint 1).
- **Wrong input**: "Cancelled. Nothing was submitted." Exit 1.
- **The prompt** uses `node:readline/promises`, in a new `runtime/prompt.ts` shared with the push question.

### 5. Final flush, submit, teardown

1. **Flush.** If `readConnection(assessmentId)` finds a local capture connection, run `withSpoolLock(id, () => flushSpool(connection))`. This lands queued events while the ingest window is still fully open. The 15-minute late-telemetry grace in `freeze-repository.ts` stays as a backstop.
2. **Submit.** `callCliApi({ method: "POST", path: /assessments/:id/submit })`.
3. **Teardown.** If a connection existed, run the disconnect body, which removes the hooks, marker and stored push token. To support that, `runDisconnect` is split: a new exported `disconnectAssessment({ assessmentId, cwd })` does the work and returns a named removal result, and `runDisconnect` becomes the command shell that resolves the id and prints. That split is the only change to `disconnect.ts`.

   A repository using committed capture (own-harness 08a) has no local connection, so there's nothing to tear down. Its committed repo token stops working when the ingest window closes, 15 minutes after submit. The success message says so.
4. **Print:**
   ```text
   ✓ Submitted at 14:46. Final commit a1b2c3d.
     Your repository is now read-only. Capture is disconnected.
     View it: https://…/dashboard/assessments/<id>
   ```

If the flush fails, a warning is printed and the submit goes ahead: the grace window covers stragglers. If the submit fails, nothing is torn down and the error is printed with its code. A `409 ALREADY_CLOSED` prints "Already submitted at …", read from the list endpoint, and exits 0.

### 6. `status`, server-aware

`commands/status.ts` keeps its local spool output. When credentials exist and an assessment resolves (§2), it adds:

- status
- deadline and time remaining
- repository
- submitted-at and final commit, once submitted

It stays usable offline: a server failure prints a single "(server unreachable)" line.

### 7. The dashboard points at the CLI

On the candidate assessment page, next to 01's submit button, `assessment-progress.tsx` adds: "Or from your repository: `npx @recruit-me/cli submit`". It uses the existing copy-command pattern from `own-harness-section.tsx`.

## Schema changes

None.

## Files added / changed

| File | Change |
|---|---|
| `server/routes/cli.ts` | `POST /assessments/:id/submit`, error mapping |
| `src/lib/types/cli.ts`, `src/lib/schemas.ts` | `CliSubmitResult` + schema |
| `harness-cli/commands/submit.ts` | **new** |
| `harness-cli/git/read-repo-remote.ts`, `git/read-work-state.ts` | **new**: read-only git |
| `harness-cli/assessment/resolve-assessment.ts` | **new** |
| `harness-cli/runtime/prompt.ts` | **new**: TTY check, confirm, y/N |
| `harness-cli/commands/disconnect.ts` | extract `disconnectAssessment` |
| `harness-cli/commands/status.ts` | server-side section |
| `harness-cli/main.ts`, `harness-cli/README.md` | `submit` command and docs |
| `src/app/dashboard/(shell)/assessments/[assessmentId]/components/assessment-progress.tsx` | CLI hint |

## Key decisions

- **The TTY and typed-name confirmation, with no bypass flag, is the agent guard.** It's cheap, it can't be silently circumvented from a non-interactive shell, and it matches the weight of an irreversible action.
- **The assessment is resolved from the git remote, and the user's own list confirms it.** It works for both committed-capture and CLI-connected repositories without any new committed file.
- **Pushing is offered, never automatic.** The candidate sees exactly which branch goes to origin.
- **The final flush happens before submit.** Telemetry lands inside the open window, and the grace period is only a backstop.
- **The CLI shows the same commit the server records** (`origin/<default>`), so the printed summary is true.

## Rejected alternatives

- **Committing a `.recruit-me.json` with the assessment id at provisioning.** The remote plus the user's list already identifies the assessment, and it avoids another file in 08a's provisioning commit.
- **Auto-committing dirty files.** The candidate should decide what goes in their final commit.
- **A `--yes` flag for scripting.** No legitimate candidate workflow submits unattended, and it's exactly what an agent would use.

## Verification

1. `bun run check` passes.
2. Vitest:
   - the submit route returns 200 with the result;
   - 409 when already submitted;
   - 404 for another user's assessment (mocked session);
   - the service is called with the session user's id.
3. `bun test` in `harness-cli/`:
   - remote normalization across https, scp-style and ssh forms;
   - `resolveAssessment`: flag, marker, single match, no match, and multiple matches;
   - `readWorkState` against a temporary git repository with a bare origin: clean, dirty, ahead with no upstream, a feature branch not merged, and detached HEAD;
   - `submit` refuses with no TTY;
   - a wrong confirmation cancels without calling the API;
   - the happy path flushes, submits, then disconnects, in that order;
   - a submit failure leaves the connection intact.
4. **Manual, on your running stack:**
   1. Log in, then in a provisioned repository make a commit without pushing and run `recruit-me submit`. Accept the push, type the name, and see the success output.
   2. Confirm the assessment is `submitted` with the right `submission_head_sha`.
   3. Confirm the candidate is read-only on GitHub after the freeze runs.
   4. Confirm `.claude/settings.local.json` hooks are gone for a CLI-connected clone.
   5. Run it again and see "Already submitted".
   6. Ask Claude Code in that repository to run `recruit-me submit` and confirm it refuses.

## Open questions

- Should `submit` refuse, not just warn, when the current branch has unmerged work? It warns in this doc (README open question 1).
- After submit, should the CLI offer `recruit-me logout` on shared machines?
