# B3 — Extension first-save line counts

PR title: `fix(extension): diff each save against the file on disk`

Part of [README](README.md) · Track: Bugs · Parallel-safe with: P1, P2, P3, P4, B1, B2, B4, B5

## Context

The editor extension emits a `file_saved` event for every manual save, carrying `linesAdded` / `linesRemoved`. It diffs each save against an in-memory `savedContent` map, which it fills **only on saves it has already seen**. So the first save of any file in a capture session diffs against `""`, and every line of the file counts as added.

Saving one line in a 400-line file reports `+400/−0`. The map is rebuilt on every window reload and every reconnect, so the inflation recurs for every file after each of those.

The same map causes a second, quieter bug:
- Claude Code writes files on disk, and VS Code reloads the buffer without a save event.
- The next manual save then diffs against the candidate's *previous manual save*, not what was on disk.
- So the agent's lines are counted as hand-edited.

**Where the numbers land:**
- **`manualLinesChanged`** (`src/lib/helpers/workbench/compute-workbench-metrics.ts:198-201`), shown on:
  - the metrics panel (`src/shared-components/workbench-metrics-panel.tsx:109`);
  - the candidate working summary (`src/app/org/[orgSlug]/candidates/[candidateProfileId]/components/candidate-working-summary.tsx:41`);
  - working habits ("Edited N lines by hand", `src/lib/helpers/workbench/build-working-habits.ts:133-139`);
  - the working-style line (`src/lib/helpers/workbench/describe-working-style.ts:16-27`);
  - the reasoning snapshot (`src/server/services/workbench/claim-reasoning-snapshot.ts:128`).
- **Reasoning slices.** `src/lib/helpers/workbench/build-reasoning-slice.ts:185-186` renders `saved <path> (+a/−r)`. Both the 09c graph and R2's session windows (`src/server/services/assessment-evals/load-ai-collaboration-session-windows.ts:121`) put that text in front of a judge.
- **Not R2's features.** R2 uses `file_saved` only as a presence check event (`src/server/services/assessment-evals/load-ai-collaboration-inputs.ts:72-81`, `src/lib/helpers/assessment-evals/summarize-ai-collaboration-turns.ts:46-51`), so its counts and features are unaffected. Only the rendered slice text is inflated.

## Depends on

Nothing. The fix is self-contained in `vscode-extension/`. It needs a new extension build to reach candidates.

## Current code (read before coding)

- **`vscode-extension/extension.ts`** (484 lines):
  - `startCaptureSession` (127–352) owns everything per connection.
  - `savedContent = new Map<string, string>()` at 248 is never evicted and is rebuilt on each `startCaptureSession`.
  - `onDidSaveTextDocument` (269–295) runs these steps in order:
    1. it returns early while `identity === null`;
    2. it maps the uri with `toWorktreeRelativePath` (86–92);
    3. an agent-caused save (`isAgentCausedSave`) records its text into `savedContent` and returns;
    4. otherwise `previousContent = savedContent.get(path) ?? ""` (284), and it stores the new text and calls `queue.track(toFileSavedDraft(...))`.
  - `identity` comes from `/me` via `refreshIdentity` (166–183), once at start (335) and on every heartbeat.
- **`vscode-extension/emitters/saves.ts`:**
  - `SaveReading` (12–17);
  - `isAgentCausedSave` (33–44), which checks for a same-path agent write within `HARNESS_AGENT_SAVE_SUPPRESSION_MS` (2 s, `src/lib/constants/harness.ts:356`);
  - `toFileSavedDraft` (47–61), which calls `countLineChanges`.
- **`src/lib/helpers/workbench/count-line-changes.ts:18-45`:**
  - a single-hunk approximation that trims the common head and tail;
  - `previous === ""` makes every line of `next` count as added;
  - it splits on `"\n"`, so CRLF is compared consistently as long as both sides keep their `\r`.
- **Tests:** `vscode-extension/__tests__/emitters.test.ts` (bun:test):
  - `isAgentCausedSave` at 77–110;
  - `toFileSavedDraft` at 112–127, one case.
  - `bun run ext:check` (root `package.json:20`) runs typecheck, tests and build. It is part of `bun run check` (`scripts/check.sh:36`).
- **The sandbox daemon does not have this bug.**
  - `sandbox-daemon/fs/write-file.ts:42-50` reads the on-disk bytes before it writes. A missing file is a conflict, not a create.
  - It diffs with `countLineChanges(previous.toString("utf8"), content)` at 64.
  - `sandbox-daemon/fs/fs-channel.ts:254-264` emits those counts.

  This PR copies that pattern.
- **Package:**
  - `vscode-extension/package.json` is `recruit-me-harness` 0.1.0, publisher `recruit-me`, with `"package": "vsce package"`.
  - `build.ts` stamps `RECRUIT_ME_EXTENSION_VERSION` from the package version.
  - Marketplace publish is still unverified (own-harness 04), so few or no candidates run a published build.

## Change

### Options considered

| Option | How | Verdict |
|---|---|---|
| **A. Open-time snapshot** | Seed `savedContent` from `workspace.textDocuments` at start and on `onDidOpenTextDocument`. | **Rejected.** A document opened before an agent's disk write keeps a stale baseline, which is the second bug above. It also holds a copy of every open file in memory and needs close-time eviction. |
| **B. Git blob** | Diff against `HEAD:<path>`. | **Rejected.** It counts every uncommitted agent change as manual, needs git and a spawn per save, and a new file still needs a special case. |
| **C. Skip the first save** | Emit `0/0` or drop counts until a baseline exists. | **Rejected.** It loses every first edit, which for short sessions is most of them. |
| **D. Read the disk at will-save** | `onWillSaveTextDocument` → `event.waitUntil(workspace.fs.readFile(uri))`. The bytes on disk just before the write are the exact baseline. | **Chosen.** It matches the daemon. It needs no long-lived map, and agent disk writes are already in the baseline. |

### 1. Baseline from the file on disk

In `startCaptureSession`, replace `savedContent` with a short-lived map of pending baselines. Each entry is written in will-save and consumed in did-save:

```ts
// Keyed by path; set during a save's will-save and taken by its did-save, so it
// never outlives one save. null means the baseline could not be read.
const saveBaselines = new Map<string, string | null>();
```

- **`onWillSaveTextDocument(event)`:**
  - return when `identity === null` or `toWorktreeRelativePath` is null;
  - otherwise `event.waitUntil(readSaveBaseline(event.document.uri).then((baseline) => { saveBaselines.set(path, baseline); }))`.
  - `waitUntil` makes VS Code wait for the read before it writes, so the read can never see the new bytes.
- **`onDidSaveTextDocument(document)`:**
  - `const baseline = saveBaselines.get(path) ?? null;` then `saveBaselines.delete(path)`;
  - an agent-caused save returns after the delete. It needs no bookkeeping now.
  - otherwise it calls `toFileSavedDraft({ path, previousContent: baseline, nextContent: document.getText(), worktreeId })`.

A new file-local helper in `extension.ts` (it needs the `vscode` API, so it can't live in `emitters/`):

```ts
// Missing on disk means the save creates the file, so every line is genuinely new;
// any other failure, or a file past the read cap, leaves the counts unknown.
/** The text on disk just before a save, "" for a file the save creates, or null when unreadable. */
async function readSaveBaseline(uri: vscode.Uri): Promise<string | null> {
  try {
    const { size } = await vscode.workspace.fs.stat(uri);
    if (size > WORKBENCH_READ_FILE_MAX_BYTES) return null;
    return new TextDecoder().decode(await vscode.workspace.fs.readFile(uri));
  } catch (error) {
    return error instanceof vscode.FileSystemError && error.code === "FileNotFound"
      ? ""
      : null;
  }
}
```

- `TextDecoder` strips a UTF-8 BOM by default, and so does `document.getText()`.
- `WORKBENCH_READ_FILE_MAX_BYTES` (2 MB, `src/lib/constants/workbench.ts:463`) is the cap the daemon's editor already reads under.

### 2. `toFileSavedDraft` accepts an unknown baseline

- `SaveReading.previousContent` becomes `string | null`, with the JSDoc "The file on disk before the save, or null when it could not be read."
- `toFileSavedDraft` emits `linesAdded: 0, linesRemoved: 0` for `null`.
  - The save still counts toward `manualSaveCount`.
  - Only its size is unknown, which undercounts rather than inflating.
- Comment: "an unknown baseline reports no lines rather than guessing the whole file".

### Edge cases

- **A file the save creates** (Save As, or a new untitled file saved into the workspace). `stat` throws `FileNotFound`, so the baseline is `""` and every line counts as added. That is correct.
- **A file opened before capture started, or before a reload.** The baseline is still the disk, so the count is correct. This is the bug being fixed.
- **Agent writes on disk between manual saves.** They are in the baseline, so they no longer count as manual.
- **An agent-caused save** (an editor-buffer agent that saves through VS Code). It is suppressed as today, and its pending entry is dropped.
- **A save with no changes.** Disk equals the buffer, so `0/0`.
- **Auto-save (`afterDelay`).** Each save reads the file once, in milliseconds, and small diffs add up correctly. Today the running total is also right after the first save, so only the first save changes.
- **Format-on-save.** Formatter edits run in will-save participants and count as manual lines, the same as today.
- **The save fails, or a participant cancels it.** `onDidSave` never fires. The pending entry is overwritten by the next will-save for that path.
- **Save budget.** VS Code gives will-save participants a small time budget and stops calling a listener that keeps overrunning. A local `stat` + `readFile` takes milliseconds. If it is cut off, the did-save finds no entry and reports `0/0`.
- **Remote workspaces** (SSH, WSL, Codespaces). `workspace.fs` resolves through the remote file system provider, which `node:fs` would not.
- **Non-UTF-8 files.** Decoding as UTF-8 while VS Code decodes the declared encoding makes non-ASCII lines differ, so those lines overcount. This is rare in assessment repos and is accepted.
- **Memory.** Nothing is retained past one save. The unbounded `savedContent` map is gone.

### 3. Version bump

`vscode-extension/package.json` goes to `0.1.1`. The build stamps it into `RECRUIT_ME_EXTENSION_VERSION`, so the server logs show which build sent an event.

### Historical rows

**Recommendation: no data correction.**
- **Rows can't be reliably identified.** An inflated first save looks exactly like creating a file (`+N/−0`). The session boundaries that reset `savedContent` (a reload or reconnect) aren't recorded.
- **Few rows exist.** Marketplace publish is unverified, so few or no candidates have run the extension.
- **Everything downstream recomputes.** `manualLinesChanged` is derived by the rollup from events, and nothing stores it independently. Correcting it would mean rewriting event payloads, which are append-only by design.

If the user wants to size the problem, this read-only query counts `+N/−0` harness saves:

```sql
select count(*) as zero_removed_saves,
       count(*) filter (where (payload->>'linesAdded')::int >= 50) as large_ones
from assessment_session_event
where source = 'harness' and kind = 'file_saved'
  and (payload->>'linesRemoved')::int = 0;
```

## Schema changes

None.

## Files added / changed

| File | Change |
|---|---|
| `vscode-extension/extension.ts` | `saveBaselines` replaces `savedContent`; new `onWillSaveTextDocument`; `readSaveBaseline` |
| `vscode-extension/emitters/saves.ts` | `SaveReading.previousContent: string \| null`; `null` → `0/0` |
| `vscode-extension/package.json` | `0.1.1` |
| `vscode-extension/__tests__/emitters.test.ts` | new `toFileSavedDraft` cases |

## Verification

1. **`vscode-extension/__tests__/emitters.test.ts`**, in `describe("toFileSavedDraft")`:
   - "counts every line of a file the save creates": `previousContent: ""` gives `+3/−0`;
   - "counts only the edited line against the on-disk baseline": 400 lines with one changed gives `+1/−1`;
   - "reports no lines when the baseline is unknown": `null` gives `0/0`, and the kind is still `FileSaved`;
   - "a CRLF file diffs cleanly": `"a\r\nb\r\n"` → `"a\r\nB\r\n"` gives `+1/−1`.

   The existing case at 113 stays green.
2. **`bun run ext:check`**, then **`bun run check`**.
3. **Manual (ask the user; agents never start servers or install extensions):**
   - [ ] `cd vscode-extension && bun run build && bunx vsce package` produces `recruit-me-harness-0.1.1.vsix`.
   - [ ] Install it with `code --install-extension recruit-me-harness-0.1.1.vsix`, or "Install from VSIX…" in Cursor or Windsurf, then reload the window.
   - [ ] With the stack running, connect it to an own-harness assessment. Open an existing 100+ line file, change one line and save. The org events page shows `file_saved` with `+1/−1`, not `+100/−0`.
   - [ ] Reload the window and repeat on the same file. It still shows `+1/−1`.
   - [ ] Let Claude Code edit a file, then change one other line by hand and save. It shows `+1/−1`, and the agent's lines aren't counted.
   - [ ] Create a new 5-line file and save it. It shows `+5/−0`.
   - [ ] The metrics panel's "hand-edited lines" matches the sum of those saves.

## Decisions

- **D-B3-1: which baseline?** **Recommendation: D, the disk read at will-save.** It is exact, it matches the daemon, and it fixes the agent-write miscount too.
- **D-B3-2: what to report when the baseline is unreadable?** `0/0` undercounts. Diffing against `""` reintroduces the bug. Dropping the event loses `manualSaveCount`. **Recommendation:** `0/0`.
- **D-B3-3: cap large files?** **Recommendation:** yes, at `WORKBENCH_READ_FILE_MAX_BYTES`. This keeps will-save fast and bounds the read. Files that big are rarely hand-edited in an assessment.
- **D-B3-4: correct historical rows?** **Recommendation:** no, for the reasons above. Offer the sizing query instead.
- **D-B3-5: publish now or with the next extension change?** **Recommendation:** package and sideload it to verify now. Publish with the first Marketplace release. Until then no candidate has the inflated build.
