# 03 — Ingest and storage

> **Split across two PRs** ([README → PR plan](README.md#pr-plan)):
> - **PR 1:** §1 (schema, apart from `normalizeGitRemote`), §3 (storage layout) and §4 (candidate controls). The page ([05](05-candidate-page.md)) needs the tables and services, and the seed script writes to the storage layout.
> - **PR 3a:** §2 (the project and range routes, `announceAgenticProject` and `ingestAgenticRange`) and `normalizeGitRemote`, together with the backfill half of the CLI ([04](04-cli-profile-commands.md)).

## Goal

Accept condensed transcript ranges from a connected device and hold them durably, idempotently and deletably. After this piece:

- `POST /api/agentic-profile/projects` registers a project by name only. No transcript content comes with it.
- `POST /api/agentic-profile/sessions/ranges` accepts one range of one session's condensed records, and only for a project the candidate has included.
- Records land in Supabase Storage; per-session progress and counts land in Postgres.
- A redelivered range is a no-op, and a gap makes the CLI rewind, so a flaky network never duplicates or loses data.
- Projects carry a status the candidate controls. **Nothing from a project is stored until it is `included`.** Excluding one deletes its data and stops further uploads.

## Depends on

- **[01](01-connection-and-devices.md):** `agenticCaptureAuthMiddleware`, `rateLimitByAgenticDevice`, the route file and the error mapper. §2 only; §1, §3 and §4 ship beside 01 in PR 1.
- **[02](02-transcript-condensing.md):** `condensedRecordSchema`, and the rule that `consumedBytes` counts complete lines only. §2 only, which is why it waits for PR 3a.
- **Storage helpers** in `src/server/storage.ts`: `uploadObject`, `listObjectPaths`, `removeObjects`. It is a service-role client with no RLS, so every service proves ownership itself.
- **The key convention** `<prefix>/<ownerId>/…` used by resumes (`src/server/services/resume/create-resume-upload.ts:57`) and recordings (`src/server/services/assessment-recordings/helpers.ts:338`).

---

## 1. Schema (PR 1)

### `agentic_capture_project`

| Column | Type | Notes |
|---|---|---|
| `id` | `text` uuid pk | |
| `candidate_profile_id` | `text` not null | fk, `ON DELETE CASCADE` |
| `project_key` | `text` not null | normalised `github.com/owner/repo`, or `local:<sha256(repo root)>` |
| `display_name` | `text` not null | `owner/repo`, or the repo root's basename for `local:` keys |
| `git_remote` | `text` | normalised remote URL; null for `local:` |
| `status` | `agentic_capture_project_status` not null | `pending`, `included`, `excluded` |
| `status_changed_at` | `timestamptz` | when the candidate last decided |
| `created_at`, `updated_at` | `timestamptz` | |

Unique on `(candidate_profile_id, project_key)`.

**Normalising remotes.** `git@github.com:Owner/Repo.git`, `https://github.com/owner/repo` and `ssh://git@github.com/owner/repo.git` all become `github.com/owner/repo`: host plus path, lowercased, `.git` stripped, credentials stripped. The helper is pure, in `src/lib/helpers/agentic-profile/normalize-git-remote.ts`, because the CLI computes the key and the server recomputes it from `git_remote` to check it. It ships in **PR 3a**: nothing in PR 1 computes a key, and the seed script writes normalised keys directly.

### `agentic_capture_session`

| Column | Type | Notes |
|---|---|---|
| `id` | `text` uuid pk | also the storage folder name |
| `candidate_profile_id` | `text` not null | fk, `ON DELETE CASCADE` |
| `project_id` | `text` not null | fk `agentic_capture_project.id`, `ON DELETE CASCADE` |
| `device_id` | `text` | fk `agentic_capture_device.id`, `ON DELETE SET NULL` |
| `claude_session_id` | `text` not null | Claude Code's session id |
| `agent_id` | `text` not null default `''` | `''` for the main transcript, the sub-agent id otherwise |
| `source` | `agentic_capture_session_source` not null | `backfill` or `live`, from the first range |
| `acknowledged_offset` | `bigint` not null default 0 | source bytes consumed so far |
| `condensed_bytes` | `bigint` not null default 0 | |
| `record_count`, `prompt_count`, `tool_use_count` | `integer` not null default 0 | summed per range; cheap counts for the page |
| `claude_version`, `model` | `text` | latest seen |
| `first_event_at`, `last_event_at` | `timestamptz` | |
| `created_at`, `updated_at` | `timestamptz` | |

Unique on `(candidate_profile_id, claude_session_id, agent_id)`. `agent_id` is `''` rather than null so the unique index works without `NULLS NOT DISTINCT`. A sub-agent row finds its parent through the same `claude_session_id`.

### Enums

Both are pgEnum in `schema.ts` and TS enums in `src/lib/enums/agentic-profile.ts`, edited together:

- `agentic_capture_project_status`: `pending`, `included`, `excluded`
- `agentic_capture_session_source`: `backfill`, `live`

---

## 2. The project and range routes (PR 3a)

### Opt-in rule

A project's transcript content is accepted only while its status is `included`, and a project becomes `included` only by an explicit decision from the candidate:

- ticking it in the `profile connect` checklist, or
- pressing **Keep** on the page ([05](05-candidate-page.md)).

A project that live capture meets for the first time is **announced** (key, display name and remote, nothing else) and waits as `pending`. Its transcripts stay on the candidate's machine until they decide. Nothing is lost by waiting: the files remain on disk, `profile connect` has raised `cleanupPeriodDays` ([04](04-cli-profile-commands.md) §3), and the CLI uploads the backlog from offset 0 once the project is included.

### `POST /api/agentic-profile/projects`

Behind the device middleware and rate limiter. Body limit 16 KB.

```ts
type AgenticProjectAnnouncement = {
  projectKey: string;
  displayName: string;
  gitRemote: string | null;
  source: AgenticCaptureSessionSource; // backfill = ticked in the CLI; live = first seen by a hook
};
type AgenticProjectAnnouncementAck = { status: AgenticCaptureProjectStatus };
```

`announceAgenticProject` (`src/server/services/agentic-profile/announce-agentic-project.ts`) resolves the project by `(candidateProfileId, projectKey)`:

- **missing:** create it, `included` when `source` is `backfill`, `pending` when it is `live`;
- **`pending`** and `source` is `backfill`: set it to `included` (the candidate just ticked it in the terminal);
- **anything else:** leave it. A `live` announcement never changes a status, and neither source revives an `excluded` project: that takes **Include again** on the page.

It returns the resulting status, so the same call is how a device learns about a decision made on the page or on another machine. It writes no session rows and no storage objects.

**The key is checked, not trusted.** The announcement schema recomputes the key: with a `gitRemote`, `projectKey` must equal `normalizeGitRemote(gitRemote)`; without one, it must be `local:` followed by 64 hex characters. A mismatch is a 400, so a device cannot file one repository's sessions under another's name.

**Race-free create.** The insert uses `ON CONFLICT DO NOTHING` on `(candidate_profile_id, project_key)` and the promotion is a conditional `UPDATE … WHERE status = 'pending'`, so two machines announcing the same project at once cannot error or double-create.

### `POST /api/agentic-profile/sessions/ranges`

Behind the device middleware and rate limiter. Body limit `AGENTIC_RANGE_BODY_LIMIT_BYTES` = 4 MB. The CLI splits anything bigger.

Condensed records run about 21.5 MB per 100 sessions uncompressed and 4.3 MB gzipped ([02 → Results](02-transcript-condensing.md#results)), so the CLI sends the body gzipped (`Content-Encoding: gzip`) and the limit applies to the decompressed size. Hono does not decompress request bodies, so the route reads the raw bytes itself (`server/lib/helpers/agentic-profile/read-agentic-range-body.ts`): `bodyLimit` caps the bytes on the wire, `gunzipSync` runs with `maxOutputLength` set to the limit, and a body that inflates past it is a **413** `RANGE_TOO_LARGE`, however small it was compressed. Any count derived from records dedupes `usage` by `messageId` ([02 §2](02-transcript-condensing.md#2-the-condenser)).

```ts
type AgenticRangeUpload = {
  projectKey: string;        // the project was announced first; the range route never creates one
  claudeSessionId: string;
  agentId: string;           // '' for the main transcript
  source: AgenticCaptureSessionSource;
  fromOffset: number;        // source byte offset this range starts at
  consumedBytes: number;     // from the condenser; toOffset = fromOffset + consumedBytes
  formatVersion: number;     // AGENTIC_CONDENSED_FORMAT_VERSION
  records: CondensedRecord[];
};
type AgenticRangeAck = { acknowledgedOffset: number };
```

`ingestAgenticRange` (`src/server/services/agentic-profile/ingest-agentic-range.ts`):

1. **Validate.** Every record parses against `condensedRecordSchema`, and `formatVersion` is one the server knows. A malformed body is a 400 `INVALID_RANGE`. The CLI sends the same range again with `records: []`, which consumes its bytes and logs the skip, rather than retrying it: a condenser bug must not loop, and dropping the range client-side would leave a gap that 409s forever.
2. **Lock and resolve.** In one transaction, the device row and then the project row (by `(candidateProfileId, projectKey)`) are read `FOR SHARE` and held until the range commits. A revoke, an exclusion or a delete-all waits for an in-flight range and then deletes what it wrote, so no object can outlive them. The range route never creates a project:
   - `included`: continue;
   - missing or `pending`: throw `AgenticProjectNotIncludedError` → **403** `PROJECT_NOT_INCLUDED`, writing nothing. The CLI announces the project (or marks it `pending` locally) and stops sending for it;
   - `excluded`: throw `AgenticProjectExcludedError` → **410** `PROJECT_EXCLUDED`. The CLI records the exclusion locally and stops sending for that project.
3. **Resolve the session** by its unique key, creating it with `acknowledged_offset = 0` if missing. `source` and `device_id` come from the first range. A session already filed under a different project is a 400: a device cannot move an excluded project's session into an included one.
4. **Compare offsets:**
   - `fromOffset == acknowledged_offset`: store (step 5) and advance;
   - `fromOffset < acknowledged_offset`: a redelivery. Return the stored offset without writing;
   - `fromOffset > acknowledged_offset`: a gap. **409** `OFFSET_GAP` with `acknowledgedOffset`, and the CLI rewinds to it.
5. **Store, then advance.**
   - Upload the records as JSONL to the deterministic key below with upsert.
   - Then, in one `UPDATE … WHERE acknowledged_offset = fromOffset`, advance the offset and add the counts.
   - If that update touches no row, a concurrent request advanced first, so re-read and return the current offset.
   - The `FOR SHARE` locks from step 2 replace the planned project-status guard on the update: an exclusion cannot land mid-range, so there is no window to narrow.
   - A crash between upload and update leaves an object the next attempt overwrites byte-for-byte, because condensing is deterministic.
6. Respond `{ acknowledgedOffset }`.

An empty range (`consumedBytes` 0) is a 200 no-op that creates no session row. It happens when the hook fires before any complete line is written.

A range with **no records but consumed bytes** advances the offset without writing an object. It happens when every line in the range is a type the condenser skips, and when the CLI skips a line longer than `AGENTIC_MAX_LINE_BYTES` ([04](04-cli-profile-commands.md) §3), so the offset can never stick on one line.

**Session counts.** `summarizeCondensedRecords` (`src/lib/helpers/agentic-profile/summarize-condensed-records.ts`, pure) derives a range's deltas: `record_count`, `prompt_count` (`user_prompt` records), `tool_use_count`, the latest `claude_version` (`session_meta.version`) and `model` (`usage.model`), and the earliest and latest `ts`. None of them sum tokens, so none needs the `messageId` dedupe.

## 3. Storage layout (PR 1)

```text
agentic-transcripts/<candidateProfileId>/<sessionRowId>/<fromOffset, zero-padded to 12>.jsonl
```

- `AGENTIC_TRANSCRIPT_STORAGE_PREFIX = "agentic-transcripts"` in `src/lib/constants/agentic-profile.ts`.
- Zero-padding makes `listObjectPaths` order equal byte order, so reading a session back is a list and a concatenation, with no chunk table.
- One object per range. A live session produces a few objects per turn. A later compaction job could merge them, but there is no need in v1.
- The session row id, not the Claude session id, names the folder, so a candidate-supplied string never becomes a path segment.

## 4. Candidate controls (services, PR 1)

All in `src/server/services/agentic-profile/`, each taking `candidateProfileId` and checking ownership:

| Service | Does |
|---|---|
| `list-agentic-projects.ts` | projects with session counts, total prompts and last activity, `pending` first (a `pending` project has no sessions under the [opt-in rule](#opt-in-rule)) |
| `set-agentic-project-status.ts` | `pending` → `included` (**Keep**) is a status change only; the device learns of it on its next announcement and uploads the backlog. `excluded` flips the status first, then runs the delete below |
| `delete-agentic-project-data.ts` | removes every session row's storage prefix, then the session rows. The project row stays, as `excluded`, so the CLI keeps getting 410 |
| `delete-all-agentic-data.ts` | deletes the profile's device rows (which revokes them: a missing row authenticates as `DEVICE_REVOKED`), removes the whole `agentic-transcripts/<profileId>/` prefix, then deletes sessions and projects in one transaction |

- **Storage first, then rows.** If storage removal fails, the session and project rows survive and the candidate can retry. The reverse order would orphan objects no page shows.
- **Exclude flips the status before deleting**, so a range arriving mid-delete already gets 410 and cannot land in a folder that is being emptied.
- **Delete all removes devices first**, so no device can upload while the data goes. If storage then fails, the devices are already gone; the candidate reconnects after the retry.
- **Re-including an excluded project** sets it to `included` and does not bring data back. The CLI learns of it from its next announcement (every hook in that project re-announces it, as does `profile sync`) and uploads from offset 0 for transcripts still on disk.

## Files added / changed

| File | Change | PR |
|---|---|---|
| `src/server/db/schema.ts` | `agentic_capture_project`, `agentic_capture_session`, two enums | 1 |
| `src/lib/enums/agentic-profile.ts` | `AgenticCaptureProjectStatus`, `AgenticCaptureSessionSource` | 1 |
| `src/lib/constants/agentic-profile.ts` | storage prefix and padding width | 1 |
| `src/lib/constants/agentic-profile.ts` | range body limit, source read cap, longest line | 3a |
| `src/server/services/agentic-profile/` | the four control services, **new** | 1 |
| `src/server/services/agentic-profile/announce-agentic-project.ts` | **new** | 33a |
| `src/server/services/agentic-profile/ingest-agentic-range.ts` | **new** | 33a |
| `src/lib/helpers/agentic-profile/normalize-git-remote.ts`, `summarize-condensed-records.ts` | **new**, pure | 3a |
| `src/lib/schemas.ts`, `src/lib/types/agentic-profile.ts`, `src/lib/errors/agentic-profile.ts` | announcement, upload and ack shapes; `AgenticProjectNotIncludedError`, `AgenticProjectExcludedError`, `AgenticOffsetGapError` | 3a |
| `server/routes/agentic-profile.ts` | `POST /projects`, `POST /sessions/ranges` | 3a |
| `server/lib/helpers/api/read-json-body.ts` | **new**: raw body, optional gunzip with an inflated-size cap | 3a |
| `server/lib/helpers/api/to-agentic-capture-error-response.ts` | 403, 409 and 410 mappings | 3a |

## Verification

1. `bun run check` passes.
2. Vitest, PR 1:
   - ownership: a control service called with another profile's project id throws;
   - excluding a project removes its sessions' storage prefixes before its session rows, and leaves the project row `excluded`;
   - `deleteAllAgenticData` empties the profile's prefix, deletes all three tables' rows and revokes every device.
3. Vitest, PR 3a:
   - `normalizeGitRemote` over the SSH, HTTPS, `ssh://` and credentialed forms;
   - the offset state machine: equal (stores), lower (no write), higher (409 with the stored offset);
   - two concurrent equal-offset calls advance once;
   - an excluded project returns 410 and writes nothing;
   - a range for a missing or `pending` project returns 403, creates no project and writes nothing;
   - announcing: a `live` announcement creates `pending`, a `backfill` one creates `included`; `backfill` promotes `pending` to `included`; neither changes `included` or revives `excluded`; announcing writes no session rows or objects;
   - a record that fails the schema (for example a `tool_result` carrying an `output` field) is a 400.
   - a range with no records advances the offset and writes no object; an empty range creates no session row;
   - an announcement whose key does not match its remote is a 400;
   - a gzipped body that inflates past the limit is a 413.
4. Manual. PR 1 checks exclusion and deletion against seeded data ([05](05-candidate-page.md) → Verification). PR 3a, against a dev stack the user starts: tick a repo in `profile connect` and confirm it arrives `included` with its sessions; upload one session twice and confirm one set of objects and one offset; exclude the project on the page and confirm the next `profile sync` gets 410. PR 3b: open a new repo in Claude Code and confirm the project appears as `pending` with no sessions and no storage objects; press **Keep** and confirm the next turn uploads the session from offset 0.

## Open questions

- Is one Storage object per range going to be too many objects for a heavy live user over a year? Measure after a month of real use before designing a merge.
- **Account deletion.** Rows cascade from `candidate_profile`, but storage does not. There is no account-deletion path in the codebase yet (no Better Auth `deleteUser`, no action). Whichever one is built first must call `deleteAllAgenticData` before deleting the profile.
