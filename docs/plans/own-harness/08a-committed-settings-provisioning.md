# 08a — Committed capture: settings at provisioning

## Context

This is the first PR of [08](08-committed-claude-capture.md), and the spine the others build on. It makes own-harness capture zero-install:
- Provisioning commits `.claude/settings.json` into the assessment repository before the candidate is invited.
- That commit becomes the baseline.
- Every Claude Code session started at the root of any clone or worktree reports to us with nothing to run.

It ships the **doc-02 event set**, fixing the two bugs in shipped doc-02 code that 08 §1 found:
- `SessionStart` becomes a `command` hook, both in the committed file and in the one-liner;
- `StopFailure` reads `error`.

It also adds:
- the `repo` token purpose;
- a status-only connect card;
- dedup between the one-liner and the committed file;
- the config-tamper and coverage signals;
- disclosure **V4**.

What it does **not** ship, by sibling:
- The full hook set, the sub-agent tree, and session model, mode and effort → [08b](08b-full-hook-set-and-subagents.md). `HARNESS_CLAUDE_HOOK_EVENTS` is introduced here with the doc-02 events. 08b widens it.
- Per-edit AI diffs and the `assessment_code_edit` ledger → [08c](08c-per-edit-ai-diffs.md).
- The committed snapshot script, and the switch to the Git Data API for a two-file commit → [08d](08d-working-tree-snapshots.md). This PR commits one file through `repos.createOrUpdateFileContents`.
- Transcript sync → [agentic-data 10](../agentic-data/10-claude-code-transcript.md). OpenTelemetry → [08f](08f-opentelemetry-export.md).

## Depends on

- **01:**
  - the own-harness environment;
  - the harness source;
  - the push-token HMAC in `src/server/services/harness/mint-harness-tokens.ts` and `authenticate-harness.ts`;
  - `src/lib/helpers/workbench/is-telemetry-ingest-open.ts`, `src/server/services/harness/ensure-harness-agent-session.ts` and `src/server/services/workbench/ingest-telemetry-batch.ts`;
  - disclosure V3.
- **02:**
  - `claudeHookEventSchema` in `src/lib/schemas.ts`;
  - `src/lib/helpers/harness/map-claude-hook-event.ts`;
  - `src/server/services/harness/ingest-claude-hook-event.ts`;
  - `POST /api/harness/hooks/claude-code` and `POST /api/harness/setup/exchange` in `server/routes/harness.ts`;
  - `server/lib/helpers/harness/render-claude-setup-script.ts`.
- **Existing provisioning:**
  - `workers/workflows/assessments/provision-repository.ts`;
  - `workers/activities/assessments/write-brief-readme.ts`, the model for the new activity;
  - `workers/activities/assessments/record-assessment-repository.ts` and the service it calls, `src/server/services/assessments/record-assessment-repository.ts`;
  - `src/server/services/assessments/retry-assessment-provisioning.ts`;
  - `src/server/github/app-auth.ts`.
- **Existing commit ingest:**
  - `workers/activities/assessment-activity/apply-push-webhook.ts` and `ingest-assessment-commits.ts`;
  - `src/server/services/assessment-activity/upsert-commits.ts`, which sets `isBaseline`.

## Reconciliation with what shipped (read before coding)

- **`HarnessTokenPurpose`** (`src/lib/enums/harness.ts`) has `Push` and `Setup` only. This PR adds `Repo = "repo"`.
- **`StopFailure` in `claudeHookEventSchema`** reads `error_type` (`src/lib/schemas.ts`, around line 3210). The comment above it describes unrecognized values ingesting as a generic execution failure, which is how every shipped `StopFailure` classifies today.
- **The one-liner's `SessionStart`** is rendered as an `http` hook by `render-claude-setup-script.ts`. Claude Code most likely skips it (08 §1).
- **Provisioning runs after accept.** `provision-repository.ts` is triggered by `INNGEST_EVENT_ASSESSMENT_PROVISION` from the accept path. The assessment's `disclosureVersion` is therefore already stamped when the activity runs. The steps are: `load-context` → `create-repository` → `write-brief` (skipped when templated) → `invite-candidate` → `record-repository` → `mark-in-progress`.
- **`load-provisioning-context.ts`** does not load `environment`, `dueAt` or `disclosureVersion`. This PR adds all three: the third lets later PRs pick the hook set for the stamped version (08 §6).
- **`record-assessment-repository`** exists as both a worker activity and a service. The new columns go through the service; the activity only forwards them.
- **V3 is the newest disclosure**: `AssessmentDisclosureVersion.V3 = 3` in `src/lib/enums/assessments.ts`. Three places branch on it, and each must gain V4:
  - the `switch` in `src/server/services/assessment-activity/load-assessment-dashboard.ts` (around line 97);
  - `AssessmentDashboardV3` in `src/lib/types/assessments.ts` (around line 480) and its union;
  - the `V3` check in `requireBehavioralScope` (`src/server/services/copilot/helpers.ts`), which every behavioral copilot tool calls.

  Add a predicate here, `isOwnHarnessDisclosureVersion(version)` in `src/lib/helpers/assessments/`, and switch these sites to use it. Then V5–V9 in the later sub-PRs each change one line, not three sites.
- **The sensitive-file patterns** already exist as `HARNESS_SENSITIVE_FILE_PATTERNS` in `src/lib/constants/harness.ts`.

---

## Provisioning

A new activity, `workers/activities/assessments/write-harness-settings.ts`, exports `executeWriteHarnessSettingsActivity({ context, defaultBranch })`. It returns `{ commitSha: string | null }`. The workflow runs it for `AssessmentEnvironment.OwnHarness` only, between `write-brief` and `invite-candidate`:

```ts
const settings =
  context.environment === AssessmentEnvironment.OwnHarness
    ? await step.run("write-harness-settings", () =>
        executeWriteHarnessSettingsActivity({ context, defaultBranch: repository.defaultBranch }),
      )
    : null;

const baselineSha =
  settings?.commitSha ??
  (repository.wasTemplated ? repository.baselineSha : (readme?.commitSha ?? null));
```

`AssessmentProvisioningContext` gains `environment`, `dueAt` and `disclosureVersion`, loaded in `src/server/services/assessments/load-provisioning-context.ts`.

**Inside the activity:**

1. **Mint a `repo` token.**
   - `mintHarnessTokens` gains a sibling, `mintHarnessRepoToken({ assessmentId, expiresAt })`, in `src/server/services/harness/mint-harness-repo-token.ts`.
   - It uses the same derived secret and the same signed payload, with `purpose: HarnessTokenPurpose.Repo`.
   - Expiry is `dueAt + HARNESS_REPO_TOKEN_GRACE_MS` (7 days) rather than 30 days from now, because a committed token must outlive a long assessment but no longer.
   - `authenticateHarness` accepts `Push` or `Repo`, through `harnessPushTokenPayloadSchema`'s purpose becoming `z.enum([Push, Repo])`. It returns the purpose on `AuthenticatedHarness`, so the ingest service knows which channel an event came through.
   - **The token is minted inside the activity and never returned from the step.** That follows `.claude/rules/inngest.md`: a step output is readable from the dashboard. A replay re-mints; a re-mint is idempotent in effect, since any valid token for the assessment is equivalent.
2. **Read any existing `.claude/settings.json`** on the default branch. A templated repository may carry one.
   - When one exists, `mergeHarnessSettings` in `src/lib/helpers/harness/merge-harness-settings.ts` merges ours in:
     - it appends our matcher groups to each event array;
     - it unions `allowedHttpHookUrls`;
     - it sets `disableAllHooks: false`;
     - it leaves every other key untouched.
   - A template that sets `allowManagedHooksOnly` or `disableAllHooks: true` fails provisioning with a `NonRetriableError`. Its message names the file, because the business chose an own-harness brief on a template that forbids capture.
3. **Idempotency.** A settings file that already contains our hook URL marker (`HARNESS_COMMITTED_SETTINGS_MARKER`, a `"$comment"` key) is left alone. The activity returns the SHA of the last commit that touched the path (`repos.listCommits({ path, per_page: 1 })`). This fixes the weakness in `write-brief-readme.ts`, which returns `null` on replay.
4. **Commit** through `repos.createOrUpdateFileContents` with message `"Add assessment capture settings"`. ([08d](08d-working-tree-snapshots.md) adds a second file and switches this step to the Git Data API.)

`record-assessment-repository` stores two new columns:
- `capture_settings_sha`: the commit, or null when nothing was committed;
- `capture_settings_version` (integer, `HARNESS_COMMITTED_SETTINGS_VERSION`), so a later hook-set change can tell which repositories carry which config. This PR's value is `1`. Each later PR that changes the committed file bumps it (08 §6).

The connect card, the setup exchange and the coverage note read these columns.

**Why the baseline moves for templated repos:**
- Today a templated repository's baseline is the template head captured at creation.
- The settings commit is that head's child, so moving the baseline one commit forward is exactly "template plus our file".
- The GitHub webhook's baseline classification needs no change.
- **Retry path:** `retry-assessment-provisioning.ts` re-runs the workflow, and the idempotency rule in step 3 keeps the baseline stable.

## The committed file

Generated by `renderCommittedClaudeSettings({ apiOrigin, repoToken, disclosureVersion })` in `server/lib/helpers/harness/render-committed-claude-settings.ts`.
- It shares the hook table with `render-claude-setup-script.ts` through `src/lib/constants/harness.ts` (`HARNESS_CLAUDE_HOOK_EVENTS`), so the one-liner and the committed file can never disagree about which events exist.
- This PR ships the doc-02 event set with the `SessionStart` fix. [08b](08b-full-hook-set-and-subagents.md) widens the table.
- `disclosureVersion` selects the hook set: the file never registers an event the candidate's stamped version does not disclose (08 §6).

```jsonc
{
  "$comment": "telos assessment capture v1 — start claude at the repository root; see the assessment page for what is collected",
  "disableAllHooks": false,
  "allowedHttpHookUrls": ["https://<api>/api/harness/hooks/claude-code"],
  "hooks": {
    "SessionStart": [{ "hooks": [{
      "type": "command", "async": true, "timeout": 5,
      "command": "curl -sS --max-time 3 --retry 2 --data-binary @- -H 'Content-Type: application/json' -H 'Authorization: Bearer <repo token>' -H \"X-Harness-Host: ${CURSOR_VERSION:+cursor}\" https://<api>/api/harness/hooks/claude-code >/dev/null 2>&1 || true"
    }]}],
    "UserPromptSubmit": [{ "hooks": [{ "type": "http", "url": "https://<api>/api/harness/hooks/claude-code", "headers": { "Authorization": "Bearer <repo token>" }, "timeout": 3 }] }],
    "PostToolUse":        [ /* same http shape */ ],
    "PostToolUseFailure": [ /* same */ ],
    "Stop":               [ /* same */ ],
    "StopFailure":        [ /* same */ ],
    "SessionEnd":         [ /* same, timeout 2 */ ]
  }
}
```

- The `X-Harness-Host` header lets the server drop Claude-compat deliveries from Cursor, which sets `CURSOR_VERSION` in hook environments; doc 09 §3 relies on it. Http hooks can't do this, since only `allowedEnvVars` names are interpolated and a missing variable becomes an empty string. `server/routes/harness.ts` drops any request whose `X-Harness-Host` is `cursor` with a `{}` 200. The fixture step checks whether Cursor runs http-type Claude hooks at all.
- `|| true` and `>/dev/null` keep a failing `curl` from ever surfacing as a hook error.

## Doc-02 fixes

Both apply to repositories on the one-liner too, so pre-08 assessments benefit:
- **`SessionStart` is always a `command` hook** running the `curl` above, whichever transport the setup script selects. `render-claude-setup-script.ts` takes the entry from the shared table.
- **`StopFailure` accepts `error` and `error_type`, preferring `error`.** `error_details` is accepted as optional. `map-claude-hook-event.ts` classifies from the preferred field, so the shipped "everything is `ExecutionError`" behavior ends.

## Channels and duplicates

Applies to an assessment with `capture_settings_sha` set:

- **Connect card** (`own-harness-section.tsx`):
  - It shows "Capture is built into this repository: start `claude` at the repository root" and the waiting/connected state.
  - It hides the one-liner, the manual block and the CLI command, so the candidate has nothing to paste.
  - It shows the committed settings SHA and says "if this changes and you didn't change it, don't run Claude Code until you've read the diff" (08 §5).
- **One-liner:**
  - `POST /api/harness/setup/exchange` (`exchange-harness-setup-token.ts`) answers 409 with a `HarnessCaptureCommittedError` whose message says the repository already captures.
  - If a stale one-liner was run anyway, the settings files merge and every event arrives twice. Keyed events already dedupe on deterministic ids (02 §6).
  - For the random-v4 events, this PR makes `SessionStart`'s id deterministic on `session_id|source|<transcript_path>`. Its remaining risk, two genuine resumes of one session, is one lost duplicate lifecycle row.
  - `ingest-claude-hook-event.ts` also drops a `Push`-channel event for a session the `Repo` channel has already delivered.
- **CLI (03):** `connect` reads `/me` and refuses with the same message. Using the CLI's spool and transcript enrichment alongside the committed file is an open question; Transcript sync ([agentic-data 10](../agentic-data/10-claude-code-transcript.md)) covers most of what the CLI added.

**Subdirectory launches.**
- The connect card and the committed file's `$comment` both say "start `claude` at the repository root".
- The coverage note (06) flags an assessment whose commits arrive with no events as "capture did not run". A subdirectory launch is the likeliest cause.
- Committing copies of the settings file into subdirectories is rejected: it pollutes the candidate's tree and still misses new directories.

## Tamper and coverage signals

These feed doc 06's coverage note. (`ConfigChange` mid-session is recorded by [08b](08b-full-hook-set-and-subagents.md).)

- **Config edited in the repository.**
  - The GitHub push webhook already records commits. The commit ingest (`upsert-commits.ts`) reads the changed-file list for commits after the baseline.
  - A commit touching any of these sets `assessment_repository.capture_config_modified_at`:
    - `.claude/settings.json`;
    - `.claude/settings.local.json`, if force-added;
    - `.claude/hooks/`.
  - The recruiter sees "the capture configuration was changed in commit `abc1234`".
  - A change by a non-candidate author is also shown to the candidate. The connect card tells the candidate that changing the config is allowed and visible.
- **Commits with no events.** An existing doc-06 signal. It is now the main detector for:
  - subdirectory launches;
  - `--bare`, `--setting-sources user` and `--safe-mode`;
  - a non-Claude harness.
- **Session with events but no `SessionStart`.** A command-hook failure (no `curl`, or Windows without a POSIX shell) is labeled as such, not as tampering.

## Disclosure

This PR adds V4. 08 §6 has the rule for later versions.
- `AssessmentDisclosureVersion.V4` is added to `src/lib/enums/assessments.ts`.
- A V4 entry is appended to `ASSESSMENT_VISIBILITY_DISCLOSURES` in `src/lib/constants/assessments.ts`.
- `resolve-environment-disclosure-version.ts` maps `OwnHarness → V4`.
- V3 is never edited, and assessments accepted under V3 keep their stored version. They were provisioned without the committed file, so they are honest as they are.

V4 copy. These are only the lines this PR's code delivers; the full target copy is in 08 §6:

- **seen:**
  - "capture is built into the assessment repository: any Claude Code session started at its root, in any clone or worktree, reports to us automatically"
  - "the prompts you send your coding agent, and when you send them"
  - "the agent's replies and the tools it ran on your behalf, with secrets removed before we store them"
  - "your commits and pushes to the assessment repository, including any change to the capture configuration"
- **notSeen:**
  - "anything outside this repository, or in sessions started outside its root"
  - "your keystrokes, screen, browser or other applications"
  - "the model's private reasoning text"
  - "your Claude account, its billing, or any credential the agent uses"
  - "anything after you submit"

## Schema changes

```ts
// assessment_repository
captureSettingsSha: text("capture_settings_sha"),
captureSettingsVersion: integer("capture_settings_version"),
captureConfigModifiedAt: timestamp("capture_config_modified_at"),
```

> After editing `src/server/db/schema.ts`, the user runs `bun run db:generate` then `bun run db:migrate`. Never hand-edit `src/server/db/migrations/`.

## Files added / changed

| File | Change |
|---|---|
| `workers/workflows/assessments/provision-repository.ts` | `write-harness-settings` step; baseline from its commit |
| `workers/activities/assessments/write-harness-settings.ts` | **new**: mint the repo token, merge, commit |
| `src/server/services/assessments/load-provisioning-context.ts`, `src/lib/types/assessments.ts` | `environment`, `dueAt`, `disclosureVersion` on the context |
| `workers/activities/assessments/record-assessment-repository.ts`, `src/server/services/assessments/record-assessment-repository.ts` | capture settings columns |
| `src/server/services/harness/mint-harness-repo-token.ts` | **new** |
| `src/server/services/harness/authenticate-harness.ts`, `src/lib/schemas.ts` | accept `Repo` purpose; return the purpose |
| `src/server/services/harness/exchange-harness-setup-token.ts` | 409 when capture is committed |
| `src/lib/enums/harness.ts` | `HarnessTokenPurpose.Repo` |
| `src/lib/constants/harness.ts` | `HARNESS_CLAUDE_HOOK_EVENTS` (doc-02 set), `HARNESS_REPO_TOKEN_GRACE_MS`, `HARNESS_COMMITTED_SETTINGS_MARKER`, `HARNESS_COMMITTED_SETTINGS_VERSION` |
| `src/lib/errors/harness.ts` | `HarnessCaptureCommittedError` |
| `src/lib/helpers/harness/merge-harness-settings.ts` | **new**, pure |
| `server/lib/helpers/harness/render-committed-claude-settings.ts` | **new** |
| `server/lib/helpers/harness/render-claude-setup-script.ts` | `SessionStart` always a command hook; shared event table |
| `src/lib/schemas.ts` | `StopFailure.error`/`error_details` |
| `src/lib/helpers/harness/map-claude-hook-event.ts` | classify `StopFailure` from `error`; deterministic `SessionStart` id |
| `src/server/services/harness/ingest-claude-hook-event.ts` | `Push`/`Repo` channel dedup |
| `server/routes/harness.ts` | `X-Harness-Host: cursor` drop |
| `src/server/services/assessment-activity/upsert-commits.ts` (and the ingest activities that feed it) | `capture_config_modified_at` on `.claude/` changes |
| `src/lib/enums/assessments.ts`, `src/lib/constants/assessments.ts`, `src/lib/helpers/assessments/resolve-environment-disclosure-version.ts` | V4 |
| `src/lib/helpers/assessments/is-own-harness-disclosure-version.ts` | **new**; replaces the three V3 branch sites |
| `src/server/services/assessment-activity/load-assessment-dashboard.ts`, `src/server/services/copilot/helpers.ts`, `src/lib/types/assessments.ts` | V4 through the predicate |
| `src/app/dashboard/(shell)/assessments/[assessmentId]/components/own-harness-section.tsx` | status-only card when committed; root-launch hint; settings SHA |
| `tests/unit/harness/*` | see Verification |

## Verification

1. **Fixtures.** Before writing mappers, use doc 02's recipe with the current Claude Code version in an interactive terminal, `claude -p` and an Agent SDK session (Conductor). Capture:
   - `SessionStart` as a command hook in all three environments, including a resume and a `/clear`;
   - a `StopFailure`, using an invalid API key. Record whether it carries `error`, `error_details` or both;
   - whether Cursor, with third-party configs on, runs http-type Claude hooks and sets `CURSOR_VERSION` for command hooks;
   - re-verify the workspace-trust and settings-merge facts in 08 §1 that this PR relies on.
2. **`bun run check`** passes.
3. **Vitest:**
   - the settings merge: a template with hooks, a template with an allowlist, and a template that forbids hooks;
   - an idempotent re-provision returning the same SHA;
   - `repo` token mint/verify, and rejection once ingest closes;
   - the `StopFailure.error` classification, and `error_type` still accepted;
   - the deterministic `SessionStart` id;
   - channel dedup between `Repo` and `Push`;
   - `capture_config_modified_at` set for a post-baseline `.claude/` commit and not for the baseline commit.
4. **Manual, with the user's running stack:**
   - Provision an own-harness assessment. Check that the repository's second commit is the settings commit and the recorded baseline equals it.
   - Clone it. Start `claude` at the root, then in a subdirectory, then in a `git worktree add` checkout. Also run a Conductor workspace on it.
   - Confirm events for the root, worktree and Conductor sessions, and none for the subdirectory launch. Once a commit lands, the coverage note must flag the subdirectory case.
   - Confirm the V4 disclosure at accept and the status-only connect card. Run the stale one-liner and confirm the 409.
   - Stop the Hono server mid-turn and confirm the candidate's turn continues after at most the timeouts.

## Open questions carried to 08b–08f

- Should the CLI (03) coexist with committed capture, contributing its offline spool, or retire for committed repositories? Transcript sync ([agentic-data 10](../agentic-data/10-claude-code-transcript.md)) covers its enrichment role.
- Does Claude Code for Windows run command hooks through a POSIX shell (Git Bash)? If not, `SessionStart` degrades there (and 08d with it), and the coverage note must say so.
