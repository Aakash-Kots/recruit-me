# 02 — Public Ingestion

## Goal

Teach the existing ingestion pipeline to sync a profile it was not handed a token for: resolve a platform credential instead of the candidate's, and ask GitHub about a named login instead of about the token holder.

Three of the five workflow steps need no change at all.

## Depends on

`01-imported-profiles.md`, for the profile row to ingest into and the `display_name`/`avatar_url` columns to write. Both ship in PR 1; order them `01` then `02` within it.

---

## What actually blocks this

Two things, both narrower than they look.

**The token.** Every ingest activity independently calls `findGithubAccountToken({ candidateProfileId })` (`start-sync.ts:50`, `sync-repositories.ts:96`, `sync-repository-commits.ts:217`), which joins Better Auth's `account` table and throws `GithubAccountNotLinkedError` when there is no row. An imported profile has no `account` row by construction.

**The query shape.** `start-sync.ts:38` asks for `viewer { id databaseId login }` and `sync-repositories.ts:59` pages `viewer.repositories`. `viewer` resolves to whoever owns the bearer token. Handing these a platform token does not make them read a target profile — it makes them re-read the platform account, and `upsertGithubAccount` then writes that identity under the imported candidate's profile id. **This fails silently rather than loudly**, which is why the mode has to be explicit in the type rather than inferred from whether a token was found.

### What does not need to change

| Step | Why it already works |
|---|---|
| `sync-repository-commits` | `buildRepositoryCommitsQuery` takes `repositories` (owner/name pairs) and `authorId` as explicit inputs and queries `repository(owner:, name:) { history(author:) }`. Repository-scoped, not viewer-scoped. Measured: author attribution held under a foreign token, 250 of 250 commits. |
| `apply-exclusions` | Pure database pass keyed on `githubAccountId`. |
| `mark-sync-status` | Pure database pass keyed on `candidateProfileId`. |

---

## The credential

A new server env var, added to the `server` section of `src/env.ts` and documented in `.env.example`:

```ts
GITHUB_IMPORT_TOKEN: z.string().min(1),
```

**A PAT with no scopes at all.** This is not a compromise — it is the correct least privilege. The measurement in the README showed the entire stored dataset is reachable with no authentication whatsoever; the token exists only to lift the anonymous rate limit, not to unlock data. A scoped token would grant the import path access to private repositories it must never read, and would make an accidental `viewer` query silently succeed with the platform account's own private history.

`createInstallationOctokit` (`src/server/github/app-auth.ts:84`, written but never called) is the natural later swap for more headroom, since installation limits scale with installations rather than being one fixed 5,000/hour pool. It is not used here because installation tokens are scoped to the repositories of an installation, which is the wrong shape for reading arbitrary public profiles.

### Resolution

```ts
// src/lib/types/github.ts
export type IngestionSource =
  | { candidateProfileId: string; login: null }
  | { candidateProfileId: string; login: string };
```

A null login resolves through `findGithubAccountToken` exactly as today and throws when the token is missing. A login returns `env.GITHUB_IMPORT_TOKEN`. The credential and the query shape are chosen from the same narrowed branch, so no activity can reach a `viewer` query without a linked token — that pairing is what makes the silent-corruption path unrepresentable.

An earlier draft of this file carried a separate `GithubIngestionMode` enum as the discriminant. It was dropped during implementation: `mode` was 1:1 with whether a `login` is present, so it encoded a fact `login` already carried, and keeping the two in agreement cost a validator, an error class and a test. The argument above never depended on the enum, only on the credential and the query being picked together. A third credential — an installation token — would be the reason to reintroduce a named mode, and `03` is where that decision lives.

The mismatched case fails loudly on its own rather than needing validation: an imported profile whose event arrives with no login takes the linked branch, finds no `account` row, and throws `GithubAccountNotLinkedError`, which is already non-retriable and already recorded as `sync_status = failed`.

Per the existing comment in `start-sync.ts:15-16`, the token is still never returned as step output: Inngest checkpoints step results into run state where they are readable from the dashboard. Each activity re-resolves it.

---

## Query shapes

`start-sync` and `sync-repositories` each gain a second query. The two shapes stay side by side rather than being built by string interpolation, so both are greppable and neither can be produced by accident.

```graphql
query IngestPublicIdentity($login: String!) {
  rateLimit { cost remaining resetAt nodeCount }
  user(login: $login) { id databaseId login name avatarUrl }
}
```

`name` and `avatarUrl` are new selections, and are why this file — not `03` — populates `candidate_profile.display_name` and `avatar_url`. The public identity query is the only place that knows them. `name` is frequently null on GitHub, so the fallback is the login.

```graphql
query IngestPublicRepositories($login: String!, $pageSize: Int!, $cursor: String, $languageLimit: Int!) {
  rateLimit { cost remaining resetAt nodeCount }
  user(login: $login) {
    repositories(
      first: $pageSize
      after: $cursor
      ownerAffiliations: [OWNER, COLLABORATOR, ORGANIZATION_MEMBER]
      orderBy: { field: PUSHED_AT, direction: DESC }
    ) { ...same selection set as the viewer query }
  }
}
```

The affiliation list is copied verbatim from the viewer query. The measurement showed `COLLABORATOR` survives for public repositories — the one collaborator-owned repository in the test set is visible with no token at all. `ORGANIZATION_MEMBER` is unverified and is the open question below.

A `user(login:)` that returns null means the login does not exist or was renamed. That is a per-item failure for `03` to record, not a workflow failure.

---

## Event payload

`INNGEST_EVENT_GITHUB_ACCOUNT_INGEST` currently carries `{ candidateProfileId }` and nothing else. It gains one optional field:

```ts
{ candidateProfileId: string; login?: string }
```

Absent means the candidate's own linked account, which is also what every event in flight at deploy time carries — so no default has to be declared and no version of the payload is invalid. A `login` present means read that public profile instead.

The workflow's `singleton: { key: candidateProfileId, mode: "skip" }` and `onFailure` handler are unchanged: both key on the profile, which exists either way.

---

## Rate limit

This is the real operational change, and it is a regression in kind rather than degree.

Today each linked candidate brings their own 5,000 points/hour, so budget scales with signups and `assertRateLimitHeadroom` (reserve 50) effectively never fires. Under import, every profile shares one token's pool for the first time.

Two guards already exist and now start to matter:

- `GITHUB_INGEST_CONCURRENCY_LIMIT = 5` — five runs in flight, all now spending from one budget.
- `GITHUB_INGEST_THROTTLE_LIMIT = 30` per minute — 1,800 runs/hour, which is above what 5,000 points/hour sustains for anything but the smallest profiles.

The measured 5 points for a 15-repository profile is a floor. A profile at the caps (100 repositories with commit sync, 1,000 commits each) costs orders of magnitude more. `03` therefore throttles the fan-out itself rather than relying on these, and the concrete number should come from the sweep the README asks for.

A shared budget also means one pathological profile can starve the queue. `GithubRateLimitError` already becomes a `RetryAfterError` that waits for GitHub's `resetAt`, so the failure mode is a stall rather than data loss — but a stall that now blocks other candidates, including real linked users whose sync happens to be queued behind an import.

**Consider a separate Inngest function id for imports** so linked-user syncs keep their own concurrency lane. This is the strongest argument for splitting the workflow rather than adding a mode to it, and it is the open question below.

---

## Loading a corpus without an admin screen

`03` builds the admin surface, but it is in PR 2 and gated on a measurement that PR 1 has to produce first. So PR 1 needs some way to create imported profiles and start their ingestion — otherwise there is nothing to measure.

That is one ops script, not a UI:

```text
scripts/ops/import-profiles.ts <fixture.json>
  for each login:
    user(login:) resolves?                        no ──► report and continue
    github_account exists for that database id?  yes ──► report and continue
    insert candidate_profile (userId null, origin imported, isSearchable false)
    sendEvent("github/account.ingest", { candidateProfileId, login })
```

It writes no batch records and has no retry — that is exactly what `03` adds, and why `03` exists. `isSearchable` is left false; the measurement flips it deliberately for a run rather than the loader deciding.

The script stays after `03` ships. An operator loading a fixture from a terminal is a different job from a staff member pasting logins into a screen, and the first one is what a scripted measurement sweep uses.

---

## Files touched

| File | Change |
|---|---|
| `src/env.ts` | `GITHUB_IMPORT_TOKEN` under `server` |
| `scripts/ops/import-profiles.ts` | new — the PR 1 loader described above |
| `tests/fixtures/import-corpus.json` | the login list the gate measures |
| `.env.example` | document it |
| `src/lib/types/github.ts` | `IngestionSource`, keyed on `login` |
| `src/server/services/github/resolve-ingestion-token.ts` | new |
| `workers/activities/github/start-sync.ts` | public identity query, mode branch, writes `displayName`/`avatarUrl` |
| `workers/activities/github/sync-repositories.ts` | public repositories query, mode branch |
| `workers/workflows/github/ingest-account.ts` | threads `mode`/`login` |
| `src/lib/constants/inngest.ts` | payload type |

---

## Test plan

- Unit: `resolveIngestionToken` returns the env token for `Public` and throws `GithubAccountNotLinkedError` for `Linked` with no account row.
- Unit: the public identity mapper falls back to the login when GitHub returns a null `name`.
- Integration (manual, needs the operator to run the stack): import a known public login and diff the result against `scratchpad/probe-public-github.ts` for the same login. They should agree exactly.

---

## Open questions

1. ~~**Is `ORGANIZATION_MEMBER` visible third-party?**~~ **Answered: yes.** Measured with the import credential against `defunkt`, whose first page of `user(login:).repositories` returns repositories owned by the `mustache` and `fakefs` organizations alongside collaborator repositories owned by other users. Organization-owned work is visible to a third party, so an organization-heavy population does not lose its most professionally relevant repositories.
2. **Does the import token need rotation handling?** A revoked PAT fails every import at once with a 401 that today's error mapping turns into `GithubTokenInvalidError` per run, with no alert.
3. **Nothing enforces that the credential is scopeless.** The first token configured in development carried `repo`, `admin:org`, `gist` and `user`, and the public repositories query duly returned three private repositories for a test login that an anonymous read cannot see. `sync-repositories` now drops private repositories on the public branch and warns with a count, so the leak is contained and audible rather than silent — but that guard is a backstop, not the control. A startup assertion against `X-OAuth-Scopes`, or moving to an installation credential, is the real answer and belongs in `03`.

> **Settled:** one workflow or two. **PR 1 adds a mode to the existing function; PR 2 splits it.** At PR 1 volumes — a fixture of 20–30 logins — an import cannot meaningfully delay a new user's first sync, so a second function would be scaffolding with nothing to hold up. Bulk volume arrives with `03`, and that is where the split belongs; the shape it takes is recorded there under *Throttling*.
