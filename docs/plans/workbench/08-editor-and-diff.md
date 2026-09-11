# 08 — Editor and Diff

## Goal

Give the workbench the two surfaces a candidate needs to work by hand beside the agent: a real code editor and an always-on diff of the active worktree. Both read and write through one new WebSocket channel — `fs` — that the daemon serves against the worktree's real filesystem. The editor is CodeMirror 6 with a theme built from the app's CSS tokens; file tabs join `06`'s tab strip; Cmd+P quick-open lists the worktree's files. The diff panel is `@codemirror/merge` over `(baseline, current)` file pairs, lazily loaded per file, refreshed through one debounced store action. Manual saves become the authoritative `file_saved` signal, and time spent in the diff panel becomes `diff_panel_dwell`/`diff_file_viewed` through `04`'s dwell machine.

After this PR the workbench is complete for a single worktree: agent, terminal, editor, diff. `07` (worktrees) and `08` are independent after `06`; `09` reads the `file_saved` and dwell events this PR emits.

## Depends on

- `06-agent-sessions.md` — the `workbench-store` shape (`editorBuffers: Record<string, EditorBufferView>`, the `WorkbenchTab` union with `agent_session | file`, `diff: WorkbenchDiffView`), `reduce-workbench-tabs.ts` (file tabs join the same strip), the stores-are-wiring / reducers-are-logic discipline, and `use-workbench-socket.ts` which this PR extends to route `fs` frames.
- `04-telemetry-ingest.md` — the `file_opened`/`diff_panel_dwell`/`diff_file_viewed` (browser) and `file_saved` (daemon) kinds and payloads already declared, and the `DiffRefreshReason`/`TelemetrySurface` enums. `useTelemetry` comes from `06`, which adds it on `04b`'s emitter. **As built, `08` owns the dwell machine**: `compute-dwell-transitions.ts` (with its test), `DwellMachineInputKind`, the `WORKBENCH_DWELL_*` constants and `use-dwell-telemetry.ts` ship here, designed as `04` §"The dwell machine" and §"`useTelemetry` and `useDwellTelemetry`" describe. `DiffFileStatus` did not ship in `04` either.
- `03a-daemon-protocol-git.md` and `03b-terminal.md` (the original `03`, since split) — the WS envelope, the `attach`/replay ring buffer, the `control` channel, `GET /bootstrap` with `repository.baselineSha`, the credential helper, and the shell/PTY model. Note `03a`'s deviation 1: the envelope discriminates on a literal `channel` with a separate `channelId`, so the `fs` channel below is `channel: fs` rather than a prefixed string. This PR adds the `fs` channel and a daemon HTTP route for pause preparation.
- `02-sandbox-platform.md` (not yet written; follow contract §7/§10) — the resizable panes, the right-pane diff placeholder, `openWorkbench`, and the `workbench-pause-idle-sandboxes` cron whose pause activity this PR extends.

---

## What 08 owns

Contract §5 assigns the `fs` channel to `08`; §10 assigns the editor, file tabs, quick-open, and the diff panel; §4's browser taxonomy assigns `file_opened`, `diff_panel_dwell`, `diff_file_viewed`, and the daemon `file_saved`. Nothing here adds a table, a pgEnum, or an env var. The new enums are TS-only; the new schemas are WS frames in `src/lib/schemas.ts`. The daemon gains an `fs/` module and one HTTP route; the browser gains the editor and diff components, two pure reducers, and the CodeMirror theme.

The rule from `06` holds: **stores are wiring, reducers are the tested logic.** `reduce-editor-buffers.ts` and `reduce-workbench-diff.ts` are pure and deterministic; the CodeMirror `EditorView` and the fs socket are the external systems the components sync to.

---

## Shape of the flow

```text
 browser (one socket, 03)                    daemon (Bun, in sandbox)                  worktree fs / git
 ─────────────────────────                   ────────────────────────                  ─────────────────
 Cmd+P quick-open ──► list_files ──────────► git ls-files (+ others) ◄──────────────── worktree tree
 ◄── files_listed {files} ──────────────────
 open a file ──► read_file {path} ─────────► stat, sniff binary, hash ◄──────────────── read bytes
 ◄── file_read {content, contentHash} ──────  buffer: loaded, baseHash set
 file_opened (browser telemetry)
 type ──► buffer dirty (local only)
 Cmd+S ──► write_file {content, baseHash} ─►  hash on disk == baseHash?
                                              │ no  → FS_WRITE_CONFLICT {theirs} ──► banner: keep/take
 ◄── file_written {contentHash, +/-} ───────  │ yes → atomic temp+rename, record hash
                                              file_saved (daemon telemetry, authoritative)
 turn_completed / files_changed ──► requestDiffRefresh(reason)  [debounced]
                    └► diff_summary ────────► git diff <baseline> + ls-files --others
 ◄── diff_summarized {files, baselineSha} ──  diff panel list
 select file ──► read_file_at_ref {baseline} + read_file  ──► unifiedMergeView (read-only)
 dwell on panel ──► useDwellTelemetry ──────► diff_panel_dwell {ms, startedAfter}
 agent/terminal edits disk ◄──────────────── fs watcher (debounced, self-writes suppressed)
 ◄── files_changed {paths, reason} ─────────  open buffers reload (clean) or conflict (dirty)
```

Two things never cross the wire the naive way: the daemon truncates nothing here (files are whole up to the read cap, unlike `06`'s transcripts), and manual saves are the *only* writes on this channel, which is what makes `file_saved` a clean manual-work signal.

---

## The `fs` WebSocket channel

`03` owns the envelope — server→client `{ v: 1, channel, seq, kind, payload }` with per-channel monotonic `seq`; client→server `{ v: 1, channel, requestId, kind, payload }` with responses echoing `requestId` — and the ring-buffer replay on `attach`. `08` defines the `fs` channel's kinds in `workbenchClientFrameSchema` and `workbenchServerFrameSchema`, discriminated by `channel: "fs"` + `kind`. Every `fs` payload carries `worktreeId` (contract §5); the daemon maps it to the worktree's checkout path and rejects an unknown or deleted worktree with `WORKTREE_NOT_MATERIALIZED`.

### Frames

Client → daemon (each is one request/response; the response echoes `requestId`):

| Kind | Payload | Response kind | Response payload |
|---|---|---|---|
| `list_files` | `{ worktreeId }` | `files_listed` | `{ worktreeId, files: FsFileEntry[], truncated }` |
| `read_file` | `{ worktreeId, path }` | `file_read` | `{ worktreeId, path, content, sizeBytes, contentHash, mtimeMs, isBinary, truncated }` |
| `write_file` | `{ worktreeId, path, content, baseHash }` | `file_written` | `{ worktreeId, path, contentHash, mtimeMs, linesAdded, linesRemoved }` |
| `diff_summary` | `{ worktreeId }` | `diff_summarized` | `{ worktreeId, baselineSha, files: DiffFileSummary[], truncated }` |
| `read_file_at_ref` | `{ worktreeId, path, ref }` | `file_at_ref_read` | `{ worktreeId, path, ref, content, isBinary, exists }` |

Daemon → client, server-initiated (carries `seq`, not `requestId`):

| Kind | Payload | When |
|---|---|---|
| `files_changed` | `{ worktreeId, paths: string[], reason: FileChangeReason, truncated }` | the fs watcher observes changes the daemon did not make itself, debounced |

Rejections use `03`'s error response echoing `requestId`, with codes in `src/lib/errors/workbench.ts`: `WORKTREE_NOT_MATERIALIZED`, `FS_PATH_INVALID` (escapes the worktree root, or absolute), `FS_FILE_TOO_LARGE`, `FS_FILE_BINARY` (a `read_file` for editing on a binary), `FS_FILE_NOT_FOUND`, `FS_WRITE_CONFLICT` (below), `WORKBENCH_NOT_DRIVER` (writes only).

`FsFileEntry` is `{ path, sizeBytes, isTracked }`. `DiffFileSummary` is `{ path, previousPath: string | null, status: DiffFileStatus, additions: number, deletions: number, isBinary }`. Types live in `src/lib/types/workbench.ts`; the schemas in `src/lib/schemas.ts`.

### Baseline: `assessment_repository.baselineSha`, not merge-base

The diff compares the worktree against `assessment_repository.baselineSha` (surfaced by `/bootstrap` as `repository.baselineSha`), **including uncommitted and untracked changes**, never against the merge-base with the default branch. `baselineSha` is "the SHA the repository had before the candidate could push" (`src/server/db/schema.ts` line 1053; `07` excludes `isBaseline` commits by exactly this line). It is pinned once at provisioning and never moves.

Merge-base with the default branch was the alternative and is wrong here: the default branch can move after provisioning (a company pushes a fix, a rebase lands), which would silently drop or re-attribute the candidate's work and make the panel disagree with `07`'s commit metrics. `baselineSha` is the single fixed reference the whole assessment track already uses, so the diff panel shows exactly what `09`'s reviewer will count. When `baselineSha` is null (older assessments provisioned before it was recorded), the daemon falls back to the repository's root commit (`git rev-list --max-parents=0 HEAD`, first line) and the summary sets a `baselineSha` echo so the browser can label the fallback.

### `diff_summary`: exact git

Run in the worktree checkout, all paths relative to its root:

```text
git diff --numstat -M <baseline> --          # tracked: committed + staged + unstaged, vs baseline
git diff --name-status -M <baseline> --      # statuses A / M / D / R<pct> (rename → previousPath)
git ls-files --others --exclude-standard -z  # untracked, .gitignore respected
```

`git diff <commit>` (one commit, no second) compares that commit's tree to the *working tree*, so committed branch work and uncommitted edits both land in one pass — the "including uncommitted" the contract asks for. Untracked files are added separately as `status: added`, `deletions: 0`; their `additions` is the file's line count, read directly (binary untracked files report `isBinary` and no counts). `-M` turns a delete+add into one `renamed` row with `previousPath`. Binary files show `-`/`-` in numstat and are marked `isBinary`. The result is filtered through `is-ignored-diff-path.ts` (below), sorted by path, and capped at `WORKBENCH_DIFF_MAX_FILES` (500) with `truncated`.

### `read_file_at_ref`: the baseline side

`git show <ref>:<path>` (with `ref = baselineSha`) returns the baseline content for the merge view's left side. A path that did not exist at the baseline (an added or untracked file) exits non-zero → `{ exists: false, content: "" }`, which the merge view renders as an all-additions diff. A deleted file has no working-tree side, so the current side is empty and the baseline side carries the content. Binary blobs return `isBinary: true` and no content.

### `read_file` / `list_files`: caps and binary detection

- `list_files` merges `git ls-files -z` and `git ls-files --others --exclude-standard -z`, so it is `.gitignore`-respecting by construction, sorts, and caps at `WORKBENCH_LIST_FILES_MAX` (10,000) with `truncated`. This is the quick-open index, not a tree.
- `read_file` stats first: over `WORKBENCH_READ_FILE_MAX_BYTES` (2 MiB) → `FS_FILE_TOO_LARGE`. It reads the head bytes and, on a NUL byte within `WORKBENCH_BINARY_SNIFF_BYTES` (8,192), returns `FS_FILE_BINARY` — the editor cannot show it and the diff view renders a placeholder instead. `contentHash` is the SHA-256 of the file bytes; `mtimeMs` is the stat mtime. Both feed optimistic concurrency.

### `write_file`: atomic, with optimistic concurrency

The editor sends the `baseHash` it last loaded or saved. The daemon:

1. reads the file's current on-disk bytes and hashes them;
2. if the current hash differs from `baseHash`, an agent turn or a terminal command changed the file since the editor loaded it → **reject `FS_WRITE_CONFLICT`** with `{ currentContent, currentHash, mtimeMs }`. The daemon never silently overwrites work it did not originate;
3. otherwise, compute `linesAdded`/`linesRemoved` as a line-count diff of the new content against those current bytes, write to `<path>.<rand>.tmp` in the same directory, `fsync`, and `rename` over the target (atomic on the same filesystem), and record the written hash so the watcher can recognise its own change;
4. respond `file_written` and emit the daemon `file_saved` telemetry event (below).

A new file (the path does not exist) is a write with `baseHash` of the empty content; a mismatch there means someone else created it first. Writes are driver-only (`WORKBENCH_NOT_DRIVER` otherwise), matching `06`'s fence; reads are allowed to any attached socket.

### The watcher and `files_changed`

The daemon runs one debounced filesystem watcher per worktree (Bun's `fs.watch`; verify recursive support on the pinned Bun/E2B kernel, else a shallow watch plus git-status polling — the implementer decides in `03`'s watcher slot). On a batch of changes it coalesces over `WORKBENCH_FS_WATCH_DEBOUNCE_MS` (300 ms) and pushes one `files_changed` with the distinct paths and a `FileChangeReason`.

The watcher must not echo the daemon's own `write_file`: when a changed path's new hash equals the last hash the daemon wrote there, it is a manual save the editor already knows about, and the path is dropped from the notification. What remains — agent SDK edits, `git checkout`, a terminal `sed` — is genuinely external, and that is exactly what the diff panel and open editors must learn about. `FileChangeReason` (`agent_edit`, `terminal_or_other`) is the daemon's best attribution, not proof: agent edits are the changes that arrive while an agent turn is running in that worktree; everything else is `terminal_or_other`.

---

## The editor

### CodeMirror as a legitimate non-React system

`code-file-editor.tsx` holds an `EditorView` in a ref and never re-creates it on render — the same "external system synced through an effect" the components rule allows (`use-element-size.ts`, `use-comment-measurements.ts` are the precedents). One effect constructs the view on mount and destroys it on unmount; a second reconciles the document when the buffer's `content` changes from outside (a silent reload) without resetting the cursor when the change originated in the view itself. Edits flow the other way through an `updateListener` that dispatches `EditorBuffersDispatchKind.Edited` into the store. React never owns the text; it owns the buffer metadata (dirty, conflict, load status).

### The theme, from CSS tokens

`src/lib/helpers/workbench/codemirror-theme.ts` exports `workbenchEditorTheme` (an `EditorView.theme`) and `workbenchHighlightStyle` (a `HighlightStyle` over `@lezer/highlight` tags). It is bundle-safe: CodeMirror is a client library, no infra import. Chrome maps to the app's semantic tokens so light/dark track the rest of the app for free (globals.css lines 57–143):

| CodeMirror surface | Token |
|---|---|
| editor + gutter background | `var(--card)` |
| default text | `var(--foreground)` |
| gutter text, fold marks | `var(--muted-foreground)` |
| active line | `color-mix(in oklch, var(--muted) 60%, transparent)` |
| cursor | `var(--primary)` |
| selection | `var(--accent)` / text `var(--accent-foreground)` |
| matching bracket | `var(--accent)` |
| search match | `var(--accent)` |
| invalid | `var(--destructive)` |
| font | `var(--font-mono)` |

Syntax highlighting is the one place the app's palette is insufficient: `--chart-*` and `--contrib-*` are a green monochrome ramp (globals.css lines 84–94), which cannot distinguish a keyword from a string. So `08` adds a small dedicated group to `globals.css` — `--cm-keyword`, `--cm-string`, `--cm-comment`, `--cm-number`, `--cm-function`, `--cm-type`, `--cm-property`, `--cm-punctuation`, `--cm-tag`, `--cm-attribute` — a low-saturation code palette tuned once for `:root` and once for `.dark`, in the same oklch style as the existing tokens, so dark-mode correctness is handled where every other token handles it. The highlight style maps lezer tags to these vars:

| Lezer tag(s) | Var |
|---|---|
| `keyword`, `controlKeyword`, `moduleKeyword`, `operatorKeyword` | `--cm-keyword` |
| `string`, `special(string)`, `regexp` | `--cm-string` |
| `lineComment`, `blockComment`, `docComment` | `--cm-comment` |
| `number`, `bool`, `null` | `--cm-number` |
| `function(variableName)`, `function(definition(variableName))` | `--cm-function` |
| `typeName`, `className`, `namespace` | `--cm-type` |
| `propertyName`, `attributeName` | `--cm-property` |
| `operator`, `punctuation`, `bracket` | `--cm-punctuation` |
| `tagName` | `--cm-tag` |
| `invalid` | `var(--destructive)` |

Comments derived from muted-foreground and punctuation from a dim token keep the view calm; keyword/string/type carry the color. The concrete oklch values are chosen for legibility against `--card` in both modes; the doc does not fix them, because tuning belongs beside the palette.

### Language, lazily

`detect-language-by-extension.ts` (pure, tested) maps a path's extension to a `@codemirror/language-data` `LanguageDescription` name; the component calls that descriptor's `.load()` on demand and reconfigures the view through a `Compartment` when it resolves. `@codemirror/language-data` pulls each grammar as a dynamic import, so the initial editor bundle stays small and a Rust file does not ship a Python grammar. An unknown extension gets no language and renders as plain text — correct, not an error.

### Buffers in the store

`workbench-store.editorBuffers` is `Record<string, EditorBufferView>`, keyed by `to-editor-buffer-key.ts` = `${worktreeId}:${path}` (pure, tested). The key is worktree-scoped, not the tab id `file:${path}` from `06`, because two worktrees can have the same path open at once and their buffers must not collide; the tab id disambiguates by strip, the buffer key by content. (This qualifies `06`'s "keyed by file tab id" note — see Open questions.)

```ts
/** One open file's editable state; content is the live view, savedContent the disk truth. */
export type EditorBufferView = {
  worktreeId: string;
  path: string;
  loadStatus: EditorBufferLoadStatus;   // loading | loaded | error
  content: string;                       // what the view shows
  savedContent: string;                  // last confirmed on disk
  baseHash: string;                      // hash write_file must match
  mtimeMs: number;
  isDirty: boolean;                      // content !== savedContent, kept by the reducer
  isSaving: boolean;
  conflict: EditorBufferConflict | null; // set by FS_WRITE_CONFLICT or a dirty external change
  languageName: string | null;
};
```

`EditorBufferConflict` is `{ theirsContent, theirsHash, theirsMtimeMs }`. `EditorBufferLoadStatus` and the dispatch-kind enum `EditorBuffersDispatchKind` (`Opened`, `Loaded`, `LoadFailed`, `Edited`, `SaveStarted`, `Saved`, `SaveConflicted`, `ExternalChanged`, `ConflictResolved`, `Closed`) are TS-only in `src/lib/enums/workbench.ts`.

### Opening, saving, closing

- **Open** (quick-open, "open in editor", or a persisted tab on load) dispatches `Opened` (buffer `loading`), opens/focuses the `file:${path}` tab through `06`'s `reduce-workbench-tabs.ts`, sends `read_file`, and emits `file_opened` through `useTelemetry()`. `file_read` → `Loaded` with content, hash, mtime, and the resolved language.
- **Save** is Cmd+S (a keymap binding in the view, dispatched to the handler, not a document effect): send `write_file { content, baseHash }`, `SaveStarted`. `file_written` → `Saved` (savedContent := content, baseHash := new hash, dirty cleared). `FS_WRITE_CONFLICT` → `SaveConflicted` with the server's content.
- **Dirty dot** on the tab is `isDirty`; the tab strip already renders per-tab adornments from `06`.
- **Close a dirty buffer** opens an `AlertDialog` ("You have unsaved changes"): Save then close, Discard, or Cancel. A clean buffer closes silently. `Closed` drops the buffer entry.

### External-change handling

A `files_changed` naming an open buffer's path:

- **buffer clean** → re-`read_file` and dispatch `ExternalChanged` that silently replaces `content`, `savedContent`, and `baseHash`. The candidate sees the agent's edit appear; there is nothing to lose.
- **buffer dirty** → dispatch `ExternalChanged` that sets `conflict` (from a fresh `read_file`) without touching `content`. The editor shows a banner: **"This file changed on disk"** with **Keep mine** (re-send `write_file` with `baseHash := theirsHash`, forcing the overwrite) and **Take theirs** (`ConflictResolved` replaces the buffer with `theirsContent`, dirty cleared). No auto-merge; the candidate decides.

The same banner and the same two buttons serve a `FS_WRITE_CONFLICT` on save — one resolution path for both races.

### File tabs join `06`'s strip

File tabs are `{ kind: WorkbenchTabKind.File; id: "file:${path}"; path }` in the same `tabsByWorktreeId` strip, activated and closed by the same `reduce-workbench-tabs.ts`. `08` adds no new tab reducer; it dispatches file opens/closes through the existing one, and the tab strip switches its content by `WorkbenchTabKind` — `agent_session` renders `06`'s chat, `file` renders `code-file-editor.tsx`. The strip's "+" still creates an agent session; files arrive through quick-open and the diff panel.

### Quick-open (Cmd+P)

`quick-open-dialog.tsx` is a shadcn `command` `CommandDialog`, opened by Cmd/Ctrl+P (a `keydown` listener on the workbench root — the external system justifying the effect). It fetches `list_files` once for the active worktree, caches it in a `paths` field the diff store already refreshes on `files_changed`, and fuzzy-filters client-side (the `command` primitive's own filtering). Selecting a path opens it. No fuzzy library is added; `cmdk`'s built-in scoring is enough for a flat list capped at 10,000.

### No file tree in v1

There is no persistent tree. A tree needs recursive lazy listing, watch-driven expansion state, and create/rename/delete affordances — and the workbench does file management through the agent and the terminal, not a sidebar. Quick-open covers "open a file I can name", the diff panel's "open in editor" covers "open a file I changed", and the agent's tool cards (`06`) show what it touched. A tree is additive and listed under Open questions.

---

## The diff panel

The right pane (contract §10; `02`'s placeholder). Three components:

- `diff-panel.tsx` — owns the panel: header (worktree name, total +/-, a manual refresh button, and the dwell surface root), the file list, and the selected file's view. Carries `data-telemetry-surface={TelemetrySurface.DiffPanel}` and the dwell ref callback.
- `diff-file-list.tsx` — one row per `DiffFileSummary`: a status glyph by `DiffFileStatus` (Phosphor `FilePlus` added, `PencilSimple` modified, `Trash` deleted, `ArrowRight` renamed), the path, and `+additions −deletions`. Selecting a row loads that file's pair lazily.
- `diff-file-view.tsx` — read-only `@codemirror/merge` `unifiedMergeView` over `(baseline, current)`, sharing the editor's theme and lazy language so diffs are syntax-highlighted and dark-mode-correct. Unchanged regions collapse (`collapseUnchanged`). Binary files render a "Binary file — not shown" placeholder; an ignored file never appears. A per-row **Open in editor** button opens the writable buffer.

The pair loads on selection: `read_file_at_ref { ref: baselineSha }` for the left, `read_file` for the right (or empty for an added/deleted side). The view is read-only — the candidate reviews here and edits in the editor; accepting/rejecting hunks is not a workbench gesture.

### Ignored paths

`is-ignored-diff-path.ts` (pure, tested) drops lockfiles, `node_modules`, `dist`/`build`, common generated and vendored directories, and binaries by extension, matching `WORKBENCH_DIFF_IGNORED_PATHS` in `src/lib/constants/workbench.ts`. Dropped files are still counted in the summary's `truncated`-adjacent note so the candidate knows they exist. The business-platform `08` doc names `ASSESSMENT_REVIEW_IGNORED_PATHS` for the same purpose, but that PR has not shipped and the constant does not yet exist in `src/`. `08` defines its own list now and notes the two should converge into one shared constant once the review PR lands (Open questions).

### One refresh action, debounced

Every refresh trigger funnels through a single store action, `requestDiffRefresh(reason: DiffRefreshReason)`, debounced by `WORKBENCH_DIFF_REFRESH_DEBOUNCE_MS` (400 ms). It records `lastRefresh = { reason, at }`, sets a pending flag, and — after the debounce — sends `diff_summary` for the active worktree; `diff_summarized` clears pending and replaces the summary, preserving the selected path if it still exists. The reducer `reduce-workbench-diff.ts` owns all of this; the debounce timer is the imperative shell in the store action.

| Trigger | Reason | Source |
|---|---|---|
| an agent turn completed in the active worktree | `turn_completed` | a `workbench-store` subscription to `agent-sessions-store` status transitions |
| `files_changed` for the active worktree | `manual`? no → a dedicated push path, reason `turn_completed` if a turn is running else `manual` | the fs socket handler |
| the refresh button | `manual` | `diff-panel.tsx` |
| worktree became active | `worktree_switched` | the worktree rail (`07`) / initial mount |
| a successful `write_file` | `file_saved` | the editor save handler |

`files_changed` uses the daemon's `FileChangeReason` to pick `turn_completed` (agent edit) or `manual` (terminal/other), so `startedAfter` on the resulting dwell segment attributes review correctly. `lastRefresh` is read by the dwell hook — a segment that opens after a `turn_completed` refresh *is* a review of that turn, which is how `09` computes `reviewAfterTurnRate` without a timestamp join (`04`).

### Diff store slice

```ts
/** The diff panel's per-worktree state; 08 owns this slice of workbench-store. */
export type WorkbenchDiffView = {
  byWorktreeId: Record<string, WorktreeDiffState>;
  paths: Record<string, string[]>;      // quick-open index per worktree, refreshed on files_changed
};

export type WorktreeDiffState = {
  status: DiffLoadStatus;               // idle | loading | loaded | error
  baselineSha: string | null;
  files: DiffFileSummary[];
  selectedPath: string | null;
  lastRefresh: DiffRefreshMark | null;  // { reason: DiffRefreshReason, at: number }
  isRefreshPending: boolean;
  fileContentByPath: Record<string, DiffFilePair>; // lazy per-file cache
};
```

`DiffLoadStatus`, `DiffFilePair` (`{ baselineContent, currentContent, isBinary, loadStatus }`), `DiffRefreshMark`, and the dispatch-kind enum `WorkbenchDiffDispatchKind` are TS-only in the workbench enum/type files.

---

## Reducers and deterministic ids

Following `06`'s discipline (and the `reduce-search-terminal.ts` precedent that a reducer calling `randomUUID` cannot be replayed), every id here is derived from data, and every transition is a pure reducer with unit tests:

| Helper | Pure function | Tested for |
|---|---|---|
| `reduce-editor-buffers.ts` | `(buffers, EditorBuffersDispatch) → buffers` | open→load; `Edited` sets `isDirty` from `content !== savedContent`; `Saved` updates `savedContent`/`baseHash` and clears dirty; `SaveConflicted` and `ExternalChanged` (clean vs dirty) set/skip `conflict`; both `ConflictResolved` paths; `Closed` drops the entry; unknown-path dispatch is a no-op |
| `reduce-workbench-diff.ts` | `(diff, WorkbenchDiffDispatch) → diff` | summary load preserves `selectedPath` when the file survives; `requestDiffRefresh` sets/clears `isRefreshPending` and records `lastRefresh`; per-file `DiffFilePair` lazy cache fills once; worktrees stay isolated in `byWorktreeId`; a replayed `diff_summarized` is idempotent |
| `to-editor-buffer-key.ts` | `({ worktreeId, path }) → string` | `${worktreeId}:${path}`, collision-free across worktrees sharing a path |
| `detect-language-by-extension.ts` | `(path) → string \| null` | known extension → the `@codemirror/language-data` descriptor name; unknown → null |
| `is-ignored-diff-path.ts` | `(path) → boolean` | lockfiles, `node_modules`/`dist`/generated/vendored, binary extensions → true; source files → false |

- **Buffer id / key** = `${worktreeId}:${path}` (`to-editor-buffer-key.ts`). **File tab id** = `file:${path}` (`06`'s scheme, per worktree strip). The two differ on purpose (Open questions).
- **Diff selection** is `selectedPath` per worktree, not an index, so a refresh that reorders files keeps the selection stable.
- File opens/closes dispatch through `06`'s `reduce-workbench-tabs.ts` unchanged; `08` adds no tab reducer.

---

## Telemetry wiring

`04` declared every kind and payload; `08` only emits them.

| Kind | Source | Emitted when | Payload notes |
|---|---|---|---|
| `file_opened` | browser | a file tab opens (quick-open, open-in-editor, restored tab) | `{ path }`; `worktreeId` on the envelope from `activeWorktreeId` |
| `diff_panel_dwell` | browser | a dwell segment on the diff panel closes ≥ `WORKBENCH_DWELL_MIN_SEGMENT_MS` | `{ ms, startedAfter }`; `04`'s machine |
| `diff_file_viewed` | browser | a per-file dwell segment closes | `{ path, ms }` |
| `file_saved` | daemon | a `write_file` succeeds | `{ path, linesAdded, linesRemoved }` — **authoritative** |

### Diff-panel dwell

`08` attaches `04`'s `useDwellTelemetry({ surface: TelemetrySurface.DiffPanel, worktreeId: activeWorktreeId, isOpen: isDiffPanelOpen, lastRefresh })` to the panel root; `lastRefresh` comes from the active worktree's `WorktreeDiffState`. The hook already reads `isDiffPanelOpen` from the `paneLayout` slice (`04`) for its hard stop, watches intersection/pointer/focus, and stamps `occurredAt` at the segment start so the event sorts next to the turn that prompted the review. `08` passes `lastRefresh` and nothing else changes in the hook.

### Per-file dwell

`04` left it to `08` whether `diff_file_viewed` reuses the same machine. It does: a lightweight `compute-dwell-transitions` instance keyed on `selectedPath`, hard-stopped when the selection changes (the segment belongs to the file that was open), with no `startedAfter` (a file view is not "after a refresh" in the sense the panel is). Reusing the tested machine means one grace/attention model for both metrics rather than a second timer to reason about.

### `file_saved` is the manual-edit signal

The daemon owns `file_saved` because a manual save is precisely a `write_file` on the `fs` channel, and that request exists only when a human pressed Cmd+S in the editor. The distinction from agent edits is structural, not heuristic:

- **Agent edits** go through the Claude SDK's own `Edit`/`Write` tools, which touch the disk directly inside the sandbox — never the `fs` channel. The watcher sees them and pushes `files_changed`, but no `file_saved` is emitted, and `06` already records them as `agent_tool_used { toolKind: file_edit | file_write }`.
- **Manual saves** are the only writes that flow through `write_file`, so they are the only `file_saved` events, and their `linesAdded`/`linesRemoved` are computed daemon-side against the file's previous on-disk bytes — the actual manual delta, which `09` uses for `manualSaveCount` and `manualLinesChanged`.
- **Everything else** (a terminal `git checkout`, `sed`, a formatter run in the shell) is attributed `terminal_or_other` on the `files_changed` push and produces neither a `file_saved` nor an `agent_tool_used`; it is visible only as a diff change, which is honest — the platform did not witness the keystrokes.

Because a manual save cross-checks against the diff (`04`'s integrity table: "`file_saved` line counts vs the final diff size"), a candidate cannot claim more manual work than the change contains.

---

## Unpushed-work safety

The contract (§0 "Tolerate hybrid", README Constraint 5, decision log "Uncommitted work") forbids auto-commits: an auto-commit would land in `assessment_commit` with the candidate as author and pollute `07`'s authorship metrics and `09`'s `workbenchCommitShare` unless filtered like `isBaseline` everywhere. So the workbench **warns** about stale uncommitted work and **pushes real commits** on pause — it never commits for the candidate.

### Reporting

The daemon computes per worktree, cheaply, on a timer and on demand:

- `uncommittedChangeCount` — `git status --porcelain` line count (tracked + untracked).
- `unpushedCommitCount` — `git rev-list --count @{upstream}..HEAD`, or all of `HEAD` when the branch has no upstream yet.
- `oldestUncommittedAt` — the mtime of the oldest dirty tracked file (best-effort; null when clean).

These ride the `control` channel as a `worktree_safety` frame (a `03`-owned channel; `08` adds the kind), so the header and the worktree rail can render warnings without a new HTTP round trip. After `oldestUncommittedAt` is older than `WORKBENCH_UNCOMMITTED_WARN_MS` (10 min), the header shows a quiet "You have uncommitted changes for 12 min — commit and push to keep them safe" with a link to the compare page; the rail badges the worktree. Warnings are advisory: the candidate keeps `push` (Constraint 4) and the workbench never blocks on them.

### Push-on-pause

**Decision: the pause cron calls the daemon; the daemon also pushes proactively on its own idle.** Both, because there are two ways a sandbox pauses.

1. **Cron-driven (the normal path).** `02`'s `workbench-pause-idle-sandboxes` already loads the `assessment_sandbox` row (it has `daemonUrl`). Before it calls `provider.pause()`, its pause activity `POST`s the daemon `POST /prepare-pause` with a short-TTL bearer minted from the derived per-sandbox secret — the same `workbench-access-token.ts` codec `03` uses for the WS upgrade, so no new auth primitive. The daemon pushes each `workbench/<slug>` branch's unpushed commits (using the credential helper for a fresh installation token) and responds with a per-worktree push summary; the cron then pauses. If `/prepare-pause` is unreachable or times out (`WORKBENCH_PREPARE_PAUSE_TIMEOUT_MS`, ~10 s), the cron pauses anyway — the commits survive the E2B memory+disk snapshot and push on resume; only a later recreation-after-expiry loses them, which is the documented exception (README assumptions).
2. **Proactive (the backstop).** E2B's own `timeoutMs` can pause a sandbox without the cron running (contract §7). So the daemon also pushes on an internal idle timer (`WORKBENCH_DAEMON_IDLE_PUSH_MS`, a few minutes after the last WS/agent/terminal activity), guarded so it does not race the cron's request. Both paths are `git push` of existing commits, which is idempotent — a second push of the same refs is a no-op.

Why call the daemon rather than have Next push: the working tree, the branches, and the credential helper all live in the sandbox; Next has no checkout. Why not have the daemon be the sole authority: the cron is the one component that knows "about to pause", and E2B's own timeout is the only case it doesn't cover — which the proactive timer handles. Uncommitted changes are never committed or pushed by either path; they are warned about and rely on the snapshot.

---

## Schema changes

None. No table, no pgEnum, no column. New enums are TS-only in `src/lib/enums/workbench.ts` (payload/state/frame values, so no migration): `EditorBufferLoadStatus`, `EditorBuffersDispatchKind`, `DiffLoadStatus`, `WorkbenchDiffDispatchKind`, `FsClientFrameKind`, `FsServerFrameKind`, `FileChangeReason`. `DiffFileStatus`, `DiffRefreshReason`, and `TelemetrySurface` already exist from the contract/`04`. No new env var; no new `assessment_session_event_kind` value (`file_opened`, `diff_panel_dwell`, `diff_file_viewed`, `file_saved` all shipped in `04`).

---

## UI

Inside `02`'s panes; components in `src/app/dashboard/(workbench)/assessments/[assessmentId]/workbench/components/`:

```text
components/
├── code-file-editor.tsx     EditorView in a ref; Cmd+S; dirty/conflict banner; language compartment
├── quick-open-dialog.tsx    shadcn CommandDialog over list_files; Cmd+P
├── diff-panel.tsx           right pane: header, dwell surface, list + selected view
├── diff-file-list.tsx       status glyph, path, +/- per DiffFileSummary
└── diff-file-view.tsx       read-only unifiedMergeView, collapsed unchanged, open-in-editor
```

- The editor tab content renders when the active tab is `WorkbenchTabKind.File`; `06`'s chat renders for `agent_session`. Both carry `data-telemetry-surface` (`editor`, plus the existing agent/terminal/diff surfaces).
- The conflict banner is a shadcn `Alert`-style strip inside the editor with **Keep mine** / **Take theirs**; the close-dirty prompt is a shadcn `AlertDialog`.
- Every clickable element carries `cursor-pointer`; icons are Phosphor; colors are semantic tokens (plus the new `--cm-*` group, which is semantic-in-kind, not raw palette).
- **Installs** (the user approves before any run): `codemirror`, `@codemirror/language-data`, `@codemirror/merge`, `@lezer/highlight` (pinned); `bunx shadcn@latest add command popover`, landing in `src/shadcn-components/`.

---

## Files added / changed

| Path | Change |
|---|---|
| `src/lib/enums/workbench.ts` | `EditorBufferLoadStatus`, `EditorBuffersDispatchKind`, `DiffLoadStatus`, `WorkbenchDiffDispatchKind`, `FsClientFrameKind`, `FsServerFrameKind`, `FileChangeReason` (all TS-only) |
| `src/lib/types/workbench.ts` | `EditorBufferView`, `EditorBufferConflict`, `WorkbenchDiffView`, `WorktreeDiffState`, `DiffFilePair`, `DiffRefreshMark`, `FsFileEntry`, `DiffFileSummary`, fs frame payload types |
| `src/lib/constants/workbench.ts` | `WORKBENCH_READ_FILE_MAX_BYTES`, `WORKBENCH_BINARY_SNIFF_BYTES`, `WORKBENCH_LIST_FILES_MAX`, `WORKBENCH_DIFF_MAX_FILES`, `WORKBENCH_DIFF_IGNORED_PATHS`, `WORKBENCH_DIFF_REFRESH_DEBOUNCE_MS`, `WORKBENCH_FS_WATCH_DEBOUNCE_MS`, `WORKBENCH_UNCOMMITTED_WARN_MS`, `WORKBENCH_DAEMON_IDLE_PUSH_MS`, `WORKBENCH_PREPARE_PAUSE_TIMEOUT_MS` |
| `src/lib/errors/workbench.ts` | `FsPathInvalidError`, `FsFileTooLargeError`, `FsFileBinaryError`, `FsFileNotFoundError`, `FsWriteConflictError`, `WorktreeNotMaterializedError` (if `03` did not add it) |
| `src/lib/schemas.ts` | fs frame branches in `workbenchClientFrameSchema`/`workbenchServerFrameSchema`; `fsFileEntrySchema`, `diffFileSummarySchema` |
| `src/lib/helpers/workbench/codemirror-theme.ts` | **new** — theme + highlight style from CSS vars |
| `src/lib/helpers/workbench/detect-language-by-extension.ts` | **new** — pure, tested |
| `src/lib/helpers/workbench/to-editor-buffer-key.ts` | **new** — pure, tested |
| `src/lib/helpers/workbench/is-ignored-diff-path.ts` | **new** — pure, tested |
| `src/lib/helpers/workbench/reduce-editor-buffers.ts` | **new** — pure, tested |
| `src/lib/helpers/workbench/reduce-workbench-diff.ts` | **new** — pure, tested |
| `src/stores/workbench-store.ts` | `editorBuffers` and `diff` slices + their dispatch; `requestDiffRefresh` action; the turn-completed subscription |
| `src/hooks/use-workbench-socket.ts` (`03`'s) | route `fs` frames (`file_read`, `file_written`, `diff_summarized`, `file_at_ref_read`, `files_changed`) to the store |
| `src/app/globals.css` | the `--cm-*` syntax token group, `:root` and `.dark` |
| `.../workbench/components/code-file-editor.tsx`, `quick-open-dialog.tsx`, `diff-panel.tsx`, `diff-file-list.tsx`, `diff-file-view.tsx` | **new** |
| `src/shadcn-components/command.tsx`, `popover.tsx` | **new** (shadcn installs) |
| `sandbox-daemon/fs/fs-channel.ts`, `list-files.ts`, `read-file.ts`, `write-file.ts`, `diff-summary.ts`, `read-file-at-ref.ts`, `file-watcher.ts`, `detect-binary.ts`, `git-safety.ts` | **new** — the daemon fs module |
| `sandbox-daemon/` channel router (`03`'s) | `fs` handler; `worktree_safety` on `control`; idle-push timer |
| `sandbox-daemon/http/prepare-pause.ts` (or `03`'s HTTP surface) | **new** — `POST /prepare-pause`, bearer-authenticated |
| `workers/activities/workbench/*` (`02`'s pause activity) | call `/prepare-pause` before `provider.pause()` |
| `sandbox-daemon/package.json` | `codemirror` et al. are browser-only; the daemon adds nothing beyond git/fs |
| `tests/unit/workbench/*` | the six pure helpers below |

---

## Key decisions

**Baseline is `assessment_repository.baselineSha`, diffed against the working tree.** One fixed reference pinned at provisioning, agreeing with `07`'s `isBaseline` exclusion and stable across branch and default-branch drift; the diff includes uncommitted and untracked work via `git diff <baseline>` plus `ls-files --others`.

**Optimistic concurrency on `write_file` by content hash.** The editor sends the hash it loaded; a mismatch is a conflict, never a silent overwrite. One banner with **Keep mine** / **Take theirs** resolves both the save-time and the external-change race.

**The `fs` channel is the manual-work boundary.** Manual saves are the only writes through it, so `file_saved` is authoritative and unambiguous; agent edits (SDK tools) and terminal edits (the shell) never flow through it and are attributed elsewhere. The watcher suppresses its own writes so the two never blur.

**CodeMirror in a ref, theme from tokens, languages lazy.** The view is an external system synced through effects; the theme reads the app's semantic tokens plus a dedicated `--cm-*` group so syntax highlighting is legible where the green-mono palette is not; grammars load on demand.

**One debounced `requestDiffRefresh(reason)`.** Every trigger — turn completed, files changed, manual, worktree switch, save — funnels through it, and the reason it carries is what lets `04`'s dwell `startedAfter` attribute a review to the turn that caused it, with no timestamp join in `09`.

**Warn, don't auto-commit; push commits on pause.** Auto-commits would pollute authorship metrics; the daemon pushes only real commits, on the cron's `/prepare-pause` call and on its own idle backstop, both idempotent. Uncommitted work is warned about and relies on the E2B snapshot.

**No file tree in v1.** Quick-open, open-in-editor, and the agent's tool cards cover navigation; a tree with create/rename/delete is a larger surface the workbench does not otherwise offer.

---

## Rejected alternatives

- **Merge-base with the default branch as the diff baseline.** Moves when the default branch moves, drops or re-attributes candidate work, and disagrees with `07`. `baselineSha` is fixed.
- **Last-write-wins on `write_file`.** Simple, and it silently destroys an agent edit or a terminal change that landed while the file was open. The hash check costs one stat.
- **Server-relayed file reads/writes through Next.** Puts a stateful hop and our servers in the edit path, violating the "browser talks to the daemon directly" plane (README topology). The `fs` channel is the documented WebSocket exception.
- **A `useReducer`/component-local editor buffer.** Dies on tab unmount; a buffer must survive tab and worktree switches like an agent stream (`06`'s Zustand rationale).
- **diff2html or a hand-rolled unified diff.** Brings its own CSS universe that cannot speak semantic tokens; `@codemirror/merge` inherits the editor's theme and language machinery (README decision log).
- **Auto-commit-on-pause (a shadow ref).** Pollutes `assessment_commit` authorship unless filtered like `isBaseline` everywhere; warn-and-push-real-commits is honest.
- **A polling diff (re-run `diff_summary` on a timer).** Wasteful and laggy; the fs watcher plus the turn-completed subscription cover every real change with a debounce.
- **A full file tree in v1.** Scope: recursive listing, watch-driven expansion, and file-management affordances the workbench does not have.

---

## Verification

1. `bun run check` passes. Unit tests cover: `detect-language-by-extension` (known/unknown extensions), `to-editor-buffer-key` (worktree+path uniqueness), `is-ignored-diff-path` (lockfiles/generated/binaries dropped, source kept), `reduce-editor-buffers` (open→load, edit sets dirty, save clears dirty and updates baseHash, save-conflict sets conflict, external change on a clean vs dirty buffer, both conflict resolutions, close), `reduce-workbench-diff` (summary load preserves selection, refresh pending/clear, per-file lazy cache, worktree isolation).
2. Ask the user to start the stack and open a workbench on a `workbench` assessment with a materialized worktree. Quick-open (Cmd+P): the file list appears; select a file; it opens in a tab with syntax highlighting and the app theme in both light and dark.
3. Edit and Cmd+S: the dirty dot clears, `file_written` returns, and a `file_saved` event lands with plausible `linesAdded`/`linesRemoved`. Verify `assessment_session_event` has the row with `source = daemon` and the active `worktreeId`.
4. Have the agent edit an open, clean file (prompt it to change that file): a `files_changed` arrives, the editor reloads silently, and no `file_saved` is emitted (only `06`'s `agent_tool_used`). Verify no self-echo: saving from the editor does not also produce a `files_changed` for that path.
5. Make the same file dirty, then edit it from the terminal (`echo >> file`): the conflict banner appears; **Take theirs** loads the terminal content; redo, then **Keep mine** overwrites and the terminal change is gone. A `write_file` whose `baseHash` is stale returns `FS_WRITE_CONFLICT`.
6. Open the diff panel: files changed since baseline appear with correct statuses and +/- counts, including a committed change, an uncommitted edit, and an untracked file; a lockfile and a binary are absent (binary shows a placeholder if selected). Select a file: the merge view shows baseline vs current with unchanged regions collapsed. **Open in editor** opens the writable buffer.
7. Complete an agent turn in the active worktree: the diff refreshes within the debounce; `requestDiffRefresh` fired with `turn_completed`. Switch worktrees and back: `worktree_switched` refresh; the previous selection restores if still present.
8. Read the diff panel for several seconds with attention, then move away: one `diff_panel_dwell` with a plausible `ms` and, when it followed a turn, `startedAfter = turn_completed`. Select two files in turn: two `diff_file_viewed` events with per-file `ms`.
9. Try `read_file` on a 3 MiB file → `FS_FILE_TOO_LARGE`; on a binary → `FS_FILE_BINARY`; on a path with `../` → `FS_PATH_INVALID`. `list_files` on a repo with a `.gitignore` omits ignored paths.
10. Leave uncommitted changes for over ten minutes: the header and rail show the uncommitted-work warning. Commit but do not push, then let the pause cron run (or trigger it): `/prepare-pause` pushes the commit (verify on GitHub / `assessment_commit` after the webhook), and the sandbox pauses. Resume and confirm the working tree and open buffers survive.
11. Pause via E2B's own timeout (no cron): confirm the daemon's idle-push had already pushed the commits.
12. `rg "codemirror|@lezer" src/server server workers` — no matches (browser-only); `rg "@codemirror/merge" src/app` matches only `diff-file-view.tsx`.

---

## Open questions

- **`ASSESSMENT_REVIEW_IGNORED_PATHS` convergence.** Business-platform `08` names it for PR-review diffs but has not shipped; `08` defines `WORKBENCH_DIFF_IGNORED_PATHS` now. When the review PR lands, the two should become one shared constant (likely in `src/lib/constants/`), since "what is noise in a diff" is one decision, not two.
- **Buffer key vs `06`'s tab id.** `06` says buffers are "keyed by file tab id" (`file:${path}`); this doc keys them `${worktreeId}:${path}` so two worktrees viewing the same path do not collide. The divergence is small and this key is the correct one — flagged for `06`'s author to reconcile the wording.
- **`worktree_safety` on the `control` channel.** This adds a `control` kind that `03` owns. The alternative is a `GET /worktree-safety` HTTP poll; the frame avoids a second round trip and rides the existing subscription. `03`'s call.
- **`POST /prepare-pause` on the daemon.** The daemon exposing an HTTP route (beyond its WS) and authenticating Next→daemon with a token minted from the derived secret both extend `03`'s surface. The alternative — daemon pushes only on its own idle — loses the cron's precise "about to pause" signal. Recommend both; `02`/`03` confirm the daemon's HTTP shape.
- **`FileChangeReason` attribution.** "Agent edit while a turn runs, else terminal/other" is heuristic; a `git checkout` mid-turn would be mislabelled `agent_edit`. It only steers the dwell `startedAfter` and is never presented as fact. A firmer signal (the SDK reporting the paths it wrote) is additive.
- **Rename detection threshold.** `-M` uses git's default similarity; a large refactor may show as delete+add. Tunable via `-M<n>` if `09`'s reviewers find it noisy.
- **`--cm-*` values.** The doc fixes the mapping, not the oklch values. They should be tuned once against `--card` in both modes and reviewed for contrast; a design pass, not a code decision.
- **Where daemon fs tests run.** Same question `06` raised: `sandbox-daemon/fs/*` is Bun/git-integration code. Whether it runs under the root Vitest or the daemon's own runner is `03`'s call; the pure browser helpers here run under the root Vitest regardless.
- **Large-file editing.** The 2 MiB cap refuses huge files outright. A read-only "view first N KiB" mode is possible but unbuilt; the agent and terminal handle files the editor won't.
