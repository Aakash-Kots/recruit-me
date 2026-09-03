# 07 — Package ownership

## Goal

Link packages a candidate has published on npm, PyPI or crates.io to repositories the platform already knows they authored — so an ownership claim ("maintain the X library", "author of Y") can be corroborated by a registry record, and so download counts exist as a fact for a later PR to build on.

## Depends on

`04-verification-integration.md`. This adds a fourth new citable kind on the pattern `04` establishes for three, and bumps `CLAIM_EVIDENCE_VERSION` a second time.

---

> **A package counts only when the registry and the repository point at each other.**

Anyone can write any name into a `package.json`. Anyone can publish a package whose `repository` field names somebody else's repository. Only a registry record whose repository URL resolves to an ingested repository the candidate authored, *and* whose name appears in that repository's manifest, is evidence. Everything weaker is stored for the candidate's own view and kept out of the bundle.

---

## Scope

- **In:** manifest discovery across the candidate's public repositories; public registry lookups; a bidirectional link check; a `registry_package` table; a package sync workflow; a fourth citable kind, ownership and technology facts, one rubric rule; candidate-declared packages that go through the same check.
- **Out:** making `scale` claims verifiable (recorded below as the unlock); registries beyond the first three; embedding packages as chunks.

---

## Discovery

No candidate input is needed for the common case. For the top `PACKAGE_MANIFEST_REPOSITORY_LIMIT = 50` public, non-fork, non-archived repositories by `candidateCommitCount`, one aliased GraphQL query per batch of `PACKAGE_MANIFEST_BATCH_SIZE = 5` repositories fetches the blobs at:

```text
object(expression: "HEAD:package.json")    { ... on Blob { text } }
object(expression: "HEAD:pyproject.toml")  { ... on Blob { text } }
object(expression: "HEAD:Cargo.toml")      { ... on Blob { text } }
```

About one point per batch, ten batches at the cap. Blobs over `PACKAGE_MANIFEST_BYTE_LIMIT = 64_000` are skipped (a manifest that large is not a manifest).

Pure parsers in `src/lib/helpers/packages/parse-package-manifest.ts` extract `{ registry, name, isPrivate }` per manifest kind: `package.json` `name` and `private`; `pyproject.toml` `[project].name` or `[tool.poetry].name`; `Cargo.toml` `[package].name` and `publish = false`. A private or unpublishable manifest yields nothing. Workspace roots (`workspaces` in `package.json`, `[workspace]` in `Cargo.toml`) yield nothing at the root; member packages are out of scope for this PR and recorded as an open question.

---

## Registry lookup

One unauthenticated public request per discovered name, through registry clients in `src/server/registries/<registry>.ts` (server-only fetch wrappers with a shared `RegistryRequestError` in `src/lib/errors/packages.ts`, carrying the registry and status):

| Registry | Record | Downloads |
|---|---|---|
| npm | `registry.npmjs.org/<name>` — `repository.url`, `time.created`, `time.modified`, `dist-tags.latest` | `api.npmjs.org/downloads/point/last-month/<name>` |
| PyPI | `pypi.org/pypi/<name>/json` — `info.project_urls` (Source, Repository, Homepage), `info.version`, release dates | `pypistats.org/api/packages/<name>/recent` |
| crates.io | `crates.io/api/v1/crates/<name>` — `crate.repository`, `crate.created_at`, `crate.updated_at`, `crate.max_version`, `crate.recent_downloads` | inline |

crates.io requires a descriptive `User-Agent`; the client sets one naming the platform and a contact URL. A 404 means the name is not published and yields a `manifest_only` row; a 5xx or network error fails that one package's step, not the run.

---

## Link strength

```ts
export enum PackageLinkStrength {
  Bidirectional = "bidirectional",
  ManifestOnly = "manifest_only",
  Declared = "declared",
}
```

| Strength | Meaning | In bundle? |
|---|---|---|
| `bidirectional` | Registry repository URL normalizes to the same `owner/name` as an ingested repository with `candidateCommitCount > 0`, and the name was found in that repository's manifest (or the candidate declared it and the URL check passed). | **Yes**, rendered and citable. |
| `manifest_only` | Name found in a manifest; the registry has no record, no repository URL, or a URL pointing elsewhere. | No. Counted in coverage. |
| `declared` | Candidate-entered; registry URL did not resolve to an authored public repository. | No. Shown only to the candidate, with the reason. |

URL normalization in `src/lib/helpers/packages/normalize-repository-url.ts` handles `git+https://`, `git@github.com:`, `.git` suffixes, `github:` shorthand, and case, and returns `{ ownerLogin, name } | null`. Non-GitHub hosts return `null` — a package hosted on GitLab cannot be linked to a GitHub repository the platform ingested.

### Candidate-declared packages

A repository may be private, or outside the top fifty, or the manifest may live in a subdirectory. A small form on the GitHub tab lets the candidate enter `registry + name`. The platform runs the **same** lookup and the **same** URL check; the result is `bidirectional` or `declared`, never anything in between. The candidate sees which, and why. A typed-in name therefore never reaches the bundle unverified, and a candidate cannot claim a package whose registry record points at a repository they did not author.

`registryPackageDeclarationSchema` in `src/lib/schemas.ts`; action `declareRegistryPackage` in `src/app/dashboard/actions.ts`; a `PACKAGE_DECLARATION_LIMIT = 20` per profile.

---

## Schema changes

### Enums

```ts
export const packageRegistryEnum = pgEnum("package_registry", ["npm", "pypi", "crates"]);
export const packageLinkStrengthEnum = pgEnum("package_link_strength", ["bidirectional", "manifest_only", "declared"]);
```

with matching TS enums `PackageRegistry` and `PackageLinkStrength` in `src/lib/enums/packages.ts`.

### Tables

```ts
export const registryPackage = pgTable(
  "registry_package",
  {
    id: text("id").primaryKey().$defaultFn(() => crypto.randomUUID()),
    candidateProfileId: text("candidate_profile_id")
      .notNull()
      .references(() => candidateProfile.id, { onDelete: "cascade" }),
    githubRepositoryId: text("github_repository_id")
      .references(() => githubRepository.id, { onDelete: "set null" }),
    registry: packageRegistryEnum("registry").notNull(),
    name: text("name").notNull(),
    linkStrength: packageLinkStrengthEnum("link_strength").notNull(),
    latestVersion: text("latest_version"),
    firstPublishedAt: timestamp("first_published_at", { withTimezone: true }),
    lastPublishedAt: timestamp("last_published_at", { withTimezone: true }),
    repositoryUrl: text("repository_url"),
    monthlyDownloadCount: integer("monthly_download_count"),
    isDeclared: boolean("is_declared").notNull().default(false),
    observedAt: timestamp("observed_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
  },
  (table) => [
    uniqueIndex("registry_package_profile_registry_name_idx").on(table.candidateProfileId, table.registry, table.name),
  ],
);
```

`githubRepositoryId` is `set null` on delete rather than cascade, because a cited package must keep resolving even if the repository row is later removed; the bundle then renders it without a repository link. `isDeclared` survives a re-check so a declared package that later becomes `bidirectional` still shows the candidate where it came from.

### Columns on `candidate_profile`

| Column | Type | Meaning |
|---|---|---|
| `packagesSyncedAt` | `timestamp`, nullable | Last completed package sync. Joins the staleness predicate. |

---

## Workflow structure

A new Inngest function, `packages-sync-candidate`, in `workers/workflows/packages/sync-candidate-packages.ts`, on `INNGEST_EVENT_PACKAGES_SYNC = "packages/candidate.sync"` (added to `src/lib/constants/inngest-events.ts`), with `singleton` on `candidateProfileId` in `skip` mode and `concurrency` at `PACKAGES_SYNC_CONCURRENCY_LIMIT = 5`.

```text
packages-sync-candidate
  load-manifest-targets                 top-50 repositories by candidateCommitCount → ids only
  read-manifests-<batchIndex>           one GraphQL batch of 5; parse; upsert manifest_only rows; return names
  lookup-<registry>-<name>              one registry request; upsert the row with strength and counts
  recheck-declared                      re-run lookups for existing declared rows
  complete-sync                         set packagesSyncedAt
  trigger-verify                        step.sendEvent → claims/profile.verify
```

Triggered by `ingest-account.ts` in its `trigger-downstream` fan-out (alongside the existing chunks-embed and claims-verify events), and by `declareRegistryPackage` for the single declared name. `lookup-*` steps are independent, so a registry outage fails the packages of that registry and the run's `onFailure` leaves `packagesSyncedAt` untouched; the next ingest retries.

Because `ingest-account` already sends `claims/profile.verify`, and this function sends it again after packages land, a claim can be adjudicated twice in quick succession on the first run. The second run is a no-op for claims already at the current version with `adjudicatedAt` after `packagesSyncedAt` — which is exactly why `packagesSyncedAt` must be in the predicate.

---

## Verification integration

- `CLAIM_EVIDENCE_VERSION` goes from `2` to `3`.
- `listClaimsToVerify`'s staleness predicate becomes `greatest(profileClaim.createdAt, coalesce(githubAccount.lastSyncedAt, profileClaim.createdAt), coalesce(candidateProfile.packagesSyncedAt, profileClaim.createdAt))`. Without this, new package evidence is never adjudicated.
- `GithubEvidenceSource` and `GithubEvidenceCorpus` gain `packages` (bidirectional rows only, joined to their repository); coverage gains `packageCount`, `manifestOnlyPackageCount`, `declaredUnlinkedPackageCount`.
- A fourth new citable kind, `<package number=… registry=… name=… repository=… first-published=… downloads-last-month=…>`, capped at `CLAIM_ADJUDICATION_MAX_PACKAGES = 10`, with `citedPackageNumbers` on the schema and `citedPackageIds` on `claim_evidence`; `resolveAdjudicationCitations` maps six kinds.
- `OwnershipEvidenceFacts` gains `matchedPackageNumbers` (packages whose linked repository `matchRepositoryTerms` matched) and `maxMonthlyDownloads` across them. `TechnologyEvidenceFacts` gains `packagesInEcosystem` (npm → JavaScript, TypeScript; PyPI → Python; crates → Rust), a count only.
- One rubric rule appended: *A package linked both ways between a registry and an authored repository is the candidate's published artifact; it corroborates ownership of that repository's project. Download counts describe reach, and never establish a technology or a period on their own.*
- One worked example (an ownership claim corroborated by a bidirectional package) and two fixtures (a `manifest_only` package that must not appear; a package linked to a repository the candidate merely forked, which must not be `bidirectional` because `candidateCommitCount` on a fork's own history is not authorship of the upstream).
- `resolveCitedEvidence` composes registry URLs: `npmjs.com/package/<name>`, `pypi.org/project/<name>`, `crates.io/crates/<name>`.
- The bakeoff gate is re-run before the bump ships, as in `04`.

---

## The unlock this leaves behind

`CLAIM_TYPES_NEVER_VERIFIABLE` marks `scale` claims unverifiable, and today it is right: nothing in the corpus can check "10k weekly downloads" or "used by 200 companies". After this PR, download counts and stargazer counts are facts in the corpus, and a subset of scale claims — the ones shaped like *N downloads / N stars / N users of <package or repository>* — become checkable.

Making them so touches the extraction prompt (mark that subset `partially_verifiable` with a subject that names the package or repository), removes `scale` from the never-verifiable list conditionally, and adds `gather-scale-evidence.ts`. That is its own PR with its own fixtures. It is the reason download counts are stored now rather than later.

---

## Files added / changed

| Path | Change |
|---|---|
| `src/server/db/schema.ts` | Two enums, `registry_package`, `candidate_profile.packagesSyncedAt`, `claim_evidence.citedPackageIds`. |
| `src/lib/enums/packages.ts` | **new** — `PackageRegistry`, `PackageLinkStrength`, `PackageManifestKind`. |
| `src/lib/types/packages.ts` | **new** — `ParsedPackageManifest`, `RegistryPackageRecord`, `IngestedRegistryPackage`, `NormalizedRepositoryRef`, `RegistryPackageView`. |
| `src/lib/constants/packages.ts` | **new** — the limits above, registry base URLs, `PACKAGE_REGISTRY_LABELS`. |
| `src/lib/constants/inngest-events.ts` | Add `INNGEST_EVENT_PACKAGES_SYNC`. |
| `src/lib/constants/verification.ts` | `CLAIM_EVIDENCE_VERSION = 3`; `CLAIM_ADJUDICATION_MAX_PACKAGES`. |
| `src/lib/errors/packages.ts` | **new** — `RegistryRequestError`, `PackageDeclarationLimitError`. |
| `src/lib/schemas.ts` | `registryPackageDeclarationSchema`; `claimAdjudicationSchema` gains `citedPackageNumbers`. |
| `src/lib/helpers/packages/parse-package-manifest.ts` | **new** — pure, one parser per manifest kind. |
| `src/lib/helpers/packages/normalize-repository-url.ts` | **new** — pure. |
| `src/lib/helpers/packages/build-manifest-query.ts` | **new** — pure, aliased GraphQL for a batch. |
| `src/server/registries/npm.ts`, `pypi.ts`, `crates.ts` | **new** — fetch wrappers returning `RegistryPackageRecord | null`. |
| `src/server/services/packages/list-manifest-targets.ts` | **new** |
| `src/server/services/packages/upsert-registry-packages.ts` | **new** |
| `src/server/services/packages/declare-registry-package.ts` | **new** — limit check, upsert as `declared`, send the sync event. |
| `src/server/services/packages/find-registry-packages.ts` | **new** — candidate view. |
| `src/server/services/verification/list-claims-to-verify.ts` | Staleness predicate. |
| `src/server/services/verification/helpers.ts` | Load bidirectional packages. |
| `workers/workflows/packages/sync-candidate-packages.ts` | **new** |
| `workers/workflows/functions.ts` | Register the function. |
| `workers/workflows/github/ingest-account.ts` | Send the packages event in `trigger-downstream`. |
| `workers/activities/packages/read-manifests.ts`, `lookup-registry-package.ts`, `complete-packages-sync.ts` | **new** |
| `src/lib/helpers/verification/*` | Citables, citations, corpus, rubric, ownership and technology gatherers, bundle defect reader — as in `04`, for one more kind. |
| `src/server/services/search/resolve-cited-evidence.ts` | Registry URLs. |
| `src/app/dashboard/github/components/registry-packages-card.tsx` | **new** — list with strength labels; declare form. |
| `src/app/dashboard/actions.ts` | `declareRegistryPackage`. |
| `scripts/eval/adjudication-fixtures.json` | Package fixtures. |
| `tests/unit/packages/parse-package-manifest.test.ts`, `normalize-repository-url.test.ts` | **new** |

---

## Key decisions

- **Bidirectional or nothing.** The registry's repository URL is set by whoever published the package; the manifest is in a repository the candidate authored. Requiring both to agree means a forger needs write access to both sides, which is what ownership is.
- **Discovery before declaration.** Most published packages are in public repositories; the platform finds those without asking. The declaration form exists for the rest and is held to the same check, so the candidate cannot see it as a softer path.
- **Public registry APIs, no registry auth.** npm login, PyPI tokens and crates.io tokens would each prove "this person can publish", which is stronger than the URL check — and each is a per-registry OAuth-shaped integration for a marginal gain over a link that is already checkable in public.
- **A separate workflow, not a step in `ingest-account`.** Registry HTTP has different failure modes and rate limits from GitHub GraphQL, and a registry outage should not fail a GitHub sync. The `packagesSyncedAt` column is the price of that separation.
- **Ecosystem is a count on technology facts, not a language attribution.** A published npm package is JavaScript-ecosystem work; it says nothing about whether the claim's language is TypeScript. The repository's language table already answers that.

---

## Rejected alternatives

- **Registry OAuth or token verification.** See above.
- **Trusting a maintainer username the candidate types in.** npm's `maintainers` array lists usernames; anyone can claim to be any of them. The URL check does not have that hole.
- **A challenge token published in a release** ("add `recruit-me: <token>` to your next `package.json`"). Proves publish access, but asks candidates to cut a release to prove ownership, and pollutes their package metadata with the platform's name.
- **Reading manifests from every ingested repository.** Fifty by `candidateCommitCount` covers the repositories a candidate would actually claim; the declaration form covers the tail.
- **Storing the full registry record.** A large, changing blob with maintainers' names in it. The columns above are what the bundle renders; nothing else is kept.

---

## Verification

1. Unit tests for `parsePackageManifest`: a normal `package.json`; `private: true`; a workspace root; a scoped name; `pyproject.toml` under `[project]` and under `[tool.poetry]`; `Cargo.toml` with `publish = false`; malformed input returns `null` rather than throwing.
2. Unit tests for `normalizeRepositoryUrl`: `git+https://github.com/o/r.git`, `git@github.com:o/r.git`, `github:o/r`, `https://github.com/O/R/` (case-folded), a GitLab URL → `null`.
3. Against a seeded account with one published npm package in an authored repository: one `bidirectional` row with a download count; a `manifest_only` row for a private manifest is **not** created; a name published by someone else with a different repository URL yields `manifest_only`.
4. Declaring a package whose registry URL points at a repository the candidate did not author yields `declared` and shows the reason; declaring one that resolves yields `bidirectional` and the row shows `isDeclared`.
5. Bakeoff gate re-run with the package fixtures passes; the fork fixture stays out of the bundle.
6. After the version bump and backfill, an ownership verdict on the seeded account cites the package and the detail panel links to the registry page.
7. `listClaimsToVerify` returns the seeded profile's claims as stale immediately after `packagesSyncedAt` advances, and as fresh after re-adjudication.
8. `bun run check` passes.

---

## Open questions

- **Which registries next?** Docker Hub, Maven Central, RubyGems, Go modules (via `pkg.go.dev`, which has no JSON API), and NuGet each need a client and a manifest parser. The enum and the client folder are built to take them one at a time.
- **Monorepo members.** A workspace root yields nothing today; the packages that matter may be in `packages/*`. Reading `workspaces` globs and fetching each member's manifest is bounded but costs a query per member. Probably the first follow-up.
- **How stale may a download count be before it is hidden?** Counts are refreshed on every package sync, which runs on every GitHub ingest. A candidate who has not signed in for a year shows a year-old count with no marker. `observedAt` is stored; rendering it is a product call.
- **Should packages become `profile_chunk` rows?** "Author of a popular Python library" retrieves on nothing today. Same shape as the pull-request question in `03`, same answer: probably, later.
