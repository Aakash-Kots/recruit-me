# 02 — Organization membership

## Goal

Record the GitHub organizations a candidate publicly belongs to, and match them against the employers on their resume — so an employment claim can be corroborated by a fact that the organization's administrators control, not the candidate.

## Depends on

Nothing. This is a self-contained ingestion PR plus one column on the verifiable-claim read model. `04-verification-integration.md` renders it; `05-candidate-evidence-guidance.md` tells candidates how to make a membership visible.

---

## Scope

- **In:** public organization memberships from `viewer.organizations`, persisted per account; a pure employer-matching helper; `companyName` on `VerifiableClaim`.
- **Out:** private memberships (need `read:org`); anything in the evidence bundle or rubric (`04`); the candidate-facing nudge (`05`).

---

## Source

`viewer.organizations(first: 100)` with:

```text
id
login
name
description
websiteUrl
isVerified                          # the org has verified its domain with GitHub
repositories(privacy: PUBLIC) { totalCount }
createdAt
```

> **Without the `read:org` scope, this connection returns public memberships only.**

A candidate makes their membership public from the organization's people page (`github.com/orgs/<login>/people`). That is the candidate's action to take, and it is the right shape: the candidate can choose to *reveal* a membership, but only an admin of the organization can *create* one. `read:org` was considered and rejected as a scope change — see `02-github-ingestion.md` → "OAuth scope" for why any scope widening is a one-way door. Verification step 1 confirms the public-only behaviour against the live API.

One page of 100 is above any realistic membership count. `organizationListTruncated` is persisted anyway, because a cap that cannot be told from an absence is the failure mode this repo keeps designing against.

---

## Schema changes

### Tables

```ts
export const githubOrganization = pgTable(
  "github_organization",
  {
    id: text("id").primaryKey().$defaultFn(() => crypto.randomUUID()),
    githubAccountId: text("github_account_id")
      .notNull()
      .references(() => githubAccount.id, { onDelete: "cascade" }),
    githubOrgId: text("github_org_id").notNull(),               // node id
    login: text("login").notNull(),
    name: text("name"),
    description: text("description"),
    websiteUrl: text("website_url"),
    isVerified: boolean("is_verified").notNull().default(false),
    publicRepositoryCount: integer("public_repository_count").notNull().default(0),
    orgCreatedAt: timestamp("org_created_at", { withTimezone: true }).notNull(),
    membershipEndedAt: timestamp("membership_ended_at", { withTimezone: true }),
    observedAt: timestamp("observed_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
  },
  (table) => [
    uniqueIndex("github_organization_account_org_idx").on(table.githubAccountId, table.githubOrgId),
  ],
);
```

`membershipEndedAt` is set when a sync no longer lists an organization that an earlier sync did. Rows are **marked, never deleted**, so a `claim_evidence` row that cites an organization keeps resolving after the candidate leaves it (or hides it). A resync that lists the organization again clears the field.

### Columns on `github_account`

| Column | Type | Meaning |
|---|---|---|
| `organizationListTruncated` | `boolean`, default `false` | `viewer.organizations` reported a next page. |

---

## Employer matching

Every `role_seniority` claim already carries `resumeExperienceId`, and `resume_experience` carries `companyName`. The join is one column away:

- `VERIFIABLE_CLAIM_COLUMNS` in `src/server/services/verification/helpers.ts` gains `companyName: resumeExperience.companyName` via a left join on `resume_experience`, and `VerifiableClaim` gains `companyName: string | null`. Claims not attached to an experience get `null`.
- A pure helper, `matchOrganizationsToEmployer`, normalizes both sides — casefold, strip a trailing legal suffix (`inc`, `llc`, `ltd`, `corp`, `co`, `gmbh`), strip punctuation and whitespace — and matches when the org `login` equals the normalized employer, the org `name` equals it, or the `websiteUrl` hostname contains it. It returns **both** matched and unmatched organizations.

> **No fuzzy scoring.** A false employer match produces a false corroboration, which is the worse error. The model reads the matched list and the unmatched list and reasons about near-misses in prose.

---

## Files added / changed

| Path | Change |
|---|---|
| `src/server/db/schema.ts` | Add `github_organization`; add `organizationListTruncated` on `github_account`. |
| `src/lib/types/github.ts` | Add `GithubOrganizationNode`, `IngestedOrganization`. |
| `src/lib/types/claims.ts` | `VerifiableClaim` gains `companyName: string \| null`; add `EmployerOrganizationMatch` (`matched`, `unmatched`). |
| `src/lib/helpers/github/to-ingested-organization.ts` | **new** — pure: node → `IngestedOrganization`. |
| `src/lib/helpers/verification/match-organizations-to-employer.ts` | **new** — pure normalization and matching described above. |
| `src/server/services/github/upsert-github-organizations.ts` | **new** — upsert listed orgs, set `membershipEndedAt` on unlisted ones, clear it on relisted ones, set the truncation flag; one transaction. |
| `src/server/services/verification/helpers.ts` | `VERIFIABLE_CLAIM_COLUMNS` and `findVerifiableClaim` gain the `resume_experience` left join. |
| `workers/activities/github/sync-organizations.ts` | **new** — fetch one page with headroom check, persist, return `{ organizationCount, endedCount, isTruncated }`. |
| `workers/workflows/github/ingest-account.ts` | Add step `sync-organizations` after `sync-repositories`. |
| `tests/unit/verification/match-organizations-to-employer.test.ts` | **new** — suffix stripping, login vs name vs hostname match, no fuzzy matches, empty employer, both lists returned. |
| `tests/unit/github/to-ingested-organization.test.ts` | **new** — null name/website, verified flag, repo count. |

---

## Workflow structure

```text
github-ingest-account
  start-sync
  sync-repositories
  sync-organizations                ← new; one page, one activity
  sync-contribution-months          (01, if landed)
  sync-commits-<githubRepoId> …
  apply-exclusions
  complete-sync
  trigger-downstream
```

---

## Anti-gaming rules

Anyone can create an organization named "Acme" and add themselves. The design does not try to stop that; it makes it legible:

- **Substance is rendered beside the match.** `isVerified`, `publicRepositoryCount` and `orgCreatedAt` travel with every organization into the bundle. An unverified, empty organization created last month whose name matches the employer reads as exactly that, and the rubric rule in `04` says membership corroborates employment in proportion to the organization's substance.
- **Employer-owned repositories are a second, independent line.** If the candidate has commits in repositories whose `ownerLogin` matches an organization login, the gatherer reports those repository numbers separately. A shell org has no such repositories.
- **Unmatched organizations are shown too.** A candidate at "Acme" who belongs only to "acme-labs-2024" and "my-side-projects" gives the model the near-miss and lets it say so rather than silently reporting zero matches.

---

## Key decisions

- **Public memberships only, forever.** Widening scope to `read:org` would reveal private memberships, but it is the same one-way door as `repo`, and a candidate can already opt in per organization on GitHub. `05` tells them how.
- **Matching is deterministic and conservative.** Equality after normalization, or hostname containment. The model is better than a similarity threshold at explaining "the org is `acmecorp-eng`, the resume says Acme", and a false negative here is neutral while a false positive is a false corroboration.
- **Ended memberships are kept.** Citation integrity outranks tidiness; `resolveCitedEvidence` will still find the row, and the bundle renders `membershipEndedAt` so the model can weigh a membership that ended.
- **`companyName` joins into the claim, not into the gatherer.** The gatherer receives a `VerifiableClaim` and should not need a second query to learn which employer the claim is about.

---

## Rejected alternatives

- **`read:org` scope.** Reveals private memberships at the cost of a scope prompt every existing candidate would have to re-accept, and of private org names appearing in evidence snapshots. Public opt-in per org is the right granularity.
- **Fuzzy string similarity for employer matching.** Trigram or Levenshtein thresholds trade a neutral false negative for a harmful false positive. See above.
- **Matching on the employer's domain from a resume email.** Resumes carry the candidate's email, not the employer's; nothing to match against.
- **A separate `resume_experience → github_organization` link table.** The match is recomputed at gather time from normalized strings; persisting it would mean invalidating it on every resume re-upload and org resync for no read-path benefit.

---

## Verification

1. **Live-API check of the public-only assumption.** With a test account that belongs to one organization with membership *private* and one with membership *public*, confirm `viewer.organizations` under `read:user` returns only the public one. Then make the private one public and confirm it appears on the next query. Record the result in the PR description.
2. Unit tests for `matchOrganizationsToEmployer` cover: "Acme, Inc." matches login `acme`; "Acme" matches name "Acme Corporation" only if the normalizer strips `corporation` (decide and pin it — the test is the spec); "Acme" matches `websiteUrl: https://www.acme.com`; "Acme" does not match `acme-labs`; both lists come back with every input organization in exactly one of them.
3. After an ingest, `github_organization` rows equal the candidate's public memberships; `organizationListTruncated` is `false`.
4. Leave an organization (or make the membership private), resync, and confirm `membershipEndedAt` is set and the row remains. Rejoin, resync, confirm it clears.
5. `findVerifiableClaim` for a claim with `resumeExperienceId` returns the experience's `companyName`; for one without, returns `null`.
6. `bun run check` passes.

---

## Open questions

- **Should the organization list appear on the candidate's own GitHub tab?** It would make "why doesn't my employer show up" self-explanatory. Probably yes, as a small list under `GithubLinkDetails`, but this PR does not add UI.
- **Should `membershipEndedAt` narrow the claim window or only annotate it?** A membership that ended in 2022 on a claim of "2020–present" is suggestive, not conclusive: people leave org membership behind when they change teams, not only when they change employers. Annotate for now; the rubric can weigh it.
- **Do OAuth App access restrictions under-report here too?** Organizations that restrict third-party OAuth apps may hide membership from this token regardless of the public setting. `02-github-ingestion.md` raises the same question for repositories. The live-API check should include one such organization if one is available.
