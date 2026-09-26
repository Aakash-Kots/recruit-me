# 03 — Source repositories

## Goal

A company connects **any repository their GitHub App installation can see** as the starting point for a brief. For each candidate we create a fresh private repository containing a **single-commit snapshot** of that source, taken at a commit pinned when the brief is issued, **minus grader-only paths**. Grader-only material (hidden tests, reference solution, reviewer fixtures) remains available to reviewers and never reaches the candidate.

## What exists

- `assessment_brief.templateRepositoryFullName`, validated on save by `validate-template-repository.ts`: same account as the installation, visible to it, `is_template` on, not archived.
- `create-assessment-repository.ts` calls `repos.createUsingTemplate` when a template is set. Otherwise it creates an empty repository (`createInOrg`, or `createForAuthenticatedUser` for personal installs). It is private, named by `build-repository-name.ts`, and idempotent on re-run.
- `write-brief-readme.ts` writes the brief into blank repositories only. `write-harness-settings.ts` commits `.claude/settings.json` through the git data API for own-harness. That is a working example of building a commit from a tree.
- `assessment_repository.baselineSha` is the diff base for activity and metrics.

### Problems with template generation for assessments

| Problem | Why it matters |
|---|---|
| Requires `is_template` | Friction: companies must change a setting on a repository they already have |
| Copies full history (`include_all_branches` aside) | A solution that was committed and then removed is still in the log |
| Uses the template's HEAD at the moment each candidate accepts | Candidates in the same cohort can get different starting code |
| No way to withhold files | Hidden tests and reference solutions can't live alongside the starter code |
| Personal (User) installations | `createForAuthenticatedUser` with an installation token is probably not allowed by GitHub, so this is effectively org-only already |

## Moving pieces

### 1. Connect and pin

- Replace the free-text `template-repository-field.tsx` with a **repository picker** that lists the installation's repositories (`GET /installation/repositories`), with search.
- New brief fields:
  - `source_repository_full_name`: this replaces `templateRepositoryFullName`. Migrate the value, then drop the old column.
  - `source_ref` (a branch, default the repository's default branch).
  - `source_commit_sha`: **resolved and stored when the brief is first issued**, and re-resolved whenever the company presses "Update to latest", which bumps the brief version.
- Validation drops the `is_template` requirement. It keeps the checks for same account, visibility and not archived, and adds a size cap (file count and bytes) so a monorepo can't be snapshotted by accident.
- The editor shows "Pinned to `abc1234` · 3 days ago · Update to latest".

### 2. Snapshot copy

A new provisioning activity, `copy-source-snapshot`, replaces `createUsingTemplate`:

1. Create an empty private repository (existing path).
2. Read the source tree at `source_commit_sha` recursively (`git.getTree` with `recursive`).
3. Filter out grader-only paths (§3) and platform-reserved paths.
4. Create the blobs in the new repository. Large files go through `git.createBlob`, and this needs batching and rate-limit handling (reuse `to-inngest-error.ts` / `RetryAfterError`).
5. Create one tree and one root commit ("Starting point"). Point the default branch at it.
6. That commit is `baselineSha`. Own-harness capture settings stack on top as today (`write-harness-settings.ts`), and the brief README is written for blank sources.

Idempotency: the activity checks whether the default branch already points at a commit whose tree equals the filtered source tree, and skips if so.

Alternative worth measuring: `git clone --depth 1` → filter → push from a worker. It is fewer API calls for large repositories, but needs git and disk on the worker. The API approach fits the existing architecture, so start there.

### 3. Grader-only material

**Decided (2026-09-26): hidden tests live in the company's connected source repository.** At review time a sandbox combines them with the candidate's repository (05 §3).

- The brief stores `grader_only_paths[]` globs (for example `grading/**`, `tests/hidden/**`, `solutions/**`).
- The candidate copy excludes those paths. Test runners fetch them from the source at `source_commit_sha` with the installation token.
- One repository to maintain. The risk is a glob typo leaking a file, so the editor preview below is required, not optional.

A separate grading repository was considered and dropped. It removes the glob-typo risk, but the company has two repositories to keep in sync.

Also:

- A **platform-reserved path list** is always excluded from the copy: `.recruit-me/`, and anything the platform writes itself.
- A **preview** in the editor: a tree of what the candidate gets, with the held-back files greyed out.
- Reviewers (05) read grader-only files through a service, `loadGradingAssets({ briefId, briefVersion })`, never from the candidate's repository.

### 4. What gets pinned where

| Value | Pinned on | When |
|---|---|---|
| `source_commit_sha` | brief version | first issue / "Update to latest" |
| grader-only globs / grading repository sha | brief version | same |
| actual copied commit | `assessment_repository.source_commit_sha` + `baselineSha` | provisioning |

### 5. Timed interplay

Provisioning runs on accept, before Start (02 §1). A large source copy therefore never costs the candidate time. The `ready` state waits on it.

## Touch points

| Path | Change |
|---|---|
| `src/server/db/schema.ts` | brief `source_*` + grader-only columns; `assessment_repository.source_commit_sha`; drop `templateRepositoryFullName` after migrating |
| `src/server/services/assessment-briefs/validate-template-repository.ts` | becomes `validate-source-repository.ts` without `is_template`; resolves the sha |
| `src/server/services/assessment-briefs/update-brief.ts` | pinning, version bump on re-pin |
| `workers/activities/assessments/create-assessment-repository.ts` | always create empty |
| new `workers/activities/assessments/copy-source-snapshot.ts` | tree read, filter, blobs, root commit |
| new `src/lib/helpers/assessments/filter-source-tree.ts` | pure glob filter, unit tested |
| new `src/server/services/assessment-briefs/load-grading-assets.ts` | for reviewers |
| `briefs/[briefId]/components/template-repository-field.tsx` | becomes a repository picker + pin + preview |

## Open questions

Edge cases, with MVP defaults (accepted 2026-09-26):

- **Repositories the company doesn't own.** Our GitHub App can only read repositories in the company's own installation. A company that wants to start candidates from someone else's public repository (for example an open-source starter kit) would need a different read path. *Default: not supported; fork or copy it into your org first.*
- **Git LFS.** Repositories that store large binaries (images, datasets, models) through Git LFS keep those files outside normal git, so the snapshot copy would carry only pointer files. *Default: reject LFS sources at validation with a clear error.*
- **Personal GitHub accounts.** If the company installed the GitHub App on a personal account rather than a GitHub organization, creating candidate repositories most likely fails today (installation tokens can't create repositories on a user account). *Default: require an organization install and say so in the connect flow.*
