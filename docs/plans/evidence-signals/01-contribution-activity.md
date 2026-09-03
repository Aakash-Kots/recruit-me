# 01 — Contribution activity

## Goal

Record how active a candidate was in each calendar month, including work in private repositories, using GitHub's own contribution accounting — so a role or period claim can be supported by activity the platform cannot otherwise see.

This is the only signal in the series that reaches private work, and it reaches it as a count. A count says the candidate was doing something; it never says what, in which language, or for whom. The doc, the schema and the rubric rule in `04` all hold that line.

## Depends on

Nothing. This is a self-contained ingestion PR. `04-verification-integration.md` is its first consumer.

---

## Scope

- **In:** monthly contribution totals from `viewer.contributionsCollection`, split into GitHub's public and restricted (private) buckets, persisted per account per month, refreshed on every ingest.
- **Out:** anything about *which* private repositories the activity was in; any change to the evidence bundle or rubric (`04`); the candidate-facing prompt to share private counts (`05`).

---

## Reconciling with `02-github-ingestion.md`

That doc rejected ingesting the contribution calendar *instead of* commits, because the calendar is a rendered aggregate with no repository, language or message attached. This PR ingests the aggregate *beside* commits, for a question commits cannot answer: was this person active in a period whose work is private? The original objection is exactly why `04` confines this signal to presence.

---

## Source

`viewer.contributionsCollection(from: $from, to: $to)` with:

```text
restrictedContributionsCount
hasAnyRestrictedContributions
totalCommitContributions
totalPullRequestContributions
totalPullRequestReviewContributions
totalIssueContributions
contributionCalendar { totalContributions }
```

GitHub caps a single `contributionsCollection` range at one year. Rather than take yearly slices, the activity walks **calendar months** from `max(viewer.createdAt, now − GITHUB_CONTRIBUTION_LOOKBACK_YEARS)` to the current month, one request per month, sequentially, with `assertRateLimitHeadroom` before each request. Each request costs one rate-limit point, so a ten-year-old account costs at most ~120 points — well under `GITHUB_RATE_LIMIT_RESERVE` pressure and a fraction of what commit sync spends.

Monthly granularity is the coarsest that still answers "were they active during this job", and the finest that keeps the restricted/public split, which GitHub only exposes at the range level.

---

## The fidelity caveat that shapes everything

> **`restrictedContributionsCount` is non-zero only when the candidate has enabled "Include private contributions on my profile" in their GitHub settings.**

With that setting off, private activity is invisible even to the candidate's own token, and the result is indistinguishable from "no private work". The platform must never confuse those two states, so:

- `github_account.privateContributionsVisible` is set to `true` when any fetched month reports `hasAnyRestrictedContributions`. It is a persisted boolean, not inferred from counts, for the same reason `repositoryListTruncated` is.
- Coverage (`04`) renders a three-way state honestly: *private counts shared* / *not shared, or no private work* / *not synced*. The middle state is deliberately one string; the platform cannot tell the two apart and must not pretend to.
- Verification step 1 below confirms the assumption against the live API before anything else is built on it.

`05-candidate-evidence-guidance.md` is where the candidate is told about the setting. This PR only records what it finds.

---

## Schema changes

### Tables

```ts
export const githubContributionMonth = pgTable(
  "github_contribution_month",
  {
    id: text("id").primaryKey().$defaultFn(() => crypto.randomUUID()),
    githubAccountId: text("github_account_id")
      .notNull()
      .references(() => githubAccount.id, { onDelete: "cascade" }),
    monthKey: text("month_key").notNull(),                     // "2024-03", UTC
    totalContributionCount: integer("total_contribution_count").notNull(),
    restrictedContributionCount: integer("restricted_contribution_count").notNull(),
    commitContributionCount: integer("commit_contribution_count").notNull(),
    pullRequestContributionCount: integer("pull_request_contribution_count").notNull(),
    reviewContributionCount: integer("review_contribution_count").notNull(),
    issueContributionCount: integer("issue_contribution_count").notNull(),
    observedAt: timestamp("observed_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
  },
  (table) => [
    uniqueIndex("github_contribution_month_account_month_idx").on(table.githubAccountId, table.monthKey),
  ],
);
```

Rows are upserted on `(githubAccountId, monthKey)` and never deleted; a month that GitHub later revises (see resync overlap) is overwritten in place.

### Columns on `github_account`

| Column | Type | Meaning |
|---|---|---|
| `privateContributionsVisible` | `boolean`, default `false` | Any synced month reported `hasAnyRestrictedContributions`. |
| `contributionsSyncedThroughMonth` | `text`, nullable | Last `monthKey` fully synced. Drives the resync window. |

`monthKey` reuses the format `to-utc-month-key.ts` already produces for the evidence bundle's monthly activity, so the two never disagree about month boundaries.

---

## Files added / changed

| Path | Change |
|---|---|
| `src/server/db/schema.ts` | Add `github_contribution_month`; add two columns on `github_account`. |
| `src/lib/constants/github.ts` | Add `GITHUB_CONTRIBUTION_LOOKBACK_YEARS`, `GITHUB_CONTRIBUTION_RESYNC_OVERLAP_MONTHS`, `GITHUB_CONTRIBUTION_MONTH_IMPLAUSIBLE_LIMIT`. |
| `src/lib/types/github.ts` | Add `GithubContributionsCollectionNode`, `ContributionMonthWindow`, `IngestedContributionMonth`. |
| `src/lib/helpers/github/build-contribution-month-windows.ts` | **new** — pure: given account creation, last synced month, lookback and overlap, returns the ordered list of `{ monthKey, from, to }` UTC windows to fetch. |
| `src/lib/helpers/github/to-ingested-contribution-month.ts` | **new** — pure: maps a `contributionsCollection` response plus its window to an `IngestedContributionMonth`, flagging months above the implausibility limit. |
| `src/server/services/github/upsert-contribution-months.ts` | **new** — batch upsert; updates `privateContributionsVisible` and `contributionsSyncedThroughMonth` in the same transaction. |
| `workers/activities/github/sync-contribution-months.ts` | **new** — loads the token, walks the windows with headroom checks, persists, returns `{ monthCount, restrictedTotal, isVisible }`. |
| `workers/workflows/github/ingest-account.ts` | Add step `sync-contribution-months` after `sync-repositories`. |
| `tests/unit/github/build-contribution-month-windows.test.ts` | **new** — month boundaries in UTC, overlap on resync, lookback clamp, account younger than lookback, account created mid-month. |
| `tests/unit/github/to-ingested-contribution-month.test.ts` | **new** — restricted split, implausibility flag, zero month. |

---

## Workflow structure

```text
github-ingest-account
  start-sync
  sync-repositories
  sync-contribution-months          ← new; one activity, sequential monthly requests inside it
  sync-commits-<githubRepoId> …
  apply-exclusions
  complete-sync
  trigger-downstream
```

The step sits before commit sync deliberately: it is cheap and bounded, so a run that later fails on a large repository still leaves the contribution history in place, and `onFailure` still only moves `syncing → failed`.

On resync the windows start `GITHUB_CONTRIBUTION_RESYNC_OVERLAP_MONTHS = 2` months before `contributionsSyncedThroughMonth`. GitHub back-dates contributions when a branch is merged late, the same reason commit sync re-reads a `GITHUB_COMMIT_SYNC_OVERLAP_DAYS` trailing window.

---

## Constants

| Constant | Value | Why |
|---|---|---|
| `GITHUB_CONTRIBUTION_LOOKBACK_YEARS` | `10` | Longer than any resume period the platform would try to verify; bounds the first sync at ~120 requests. |
| `GITHUB_CONTRIBUTION_RESYNC_OVERLAP_MONTHS` | `2` | Late merges and squash-merges of old branches land contributions in past months. |
| `GITHUB_CONTRIBUTION_MONTH_IMPLAUSIBLE_LIMIT` | `3_000` | ~100 contributions a day. Not a ceiling; a flag rendered into the bundle, in the loose-threshold spirit of `GITHUB_DAILY_COMMIT_LIMIT`. |

---

## Anti-gaming rules

Private contributions are trivially inflatable: commit to a private repository you own, as often as you like, and the count goes up. The design accepts this and limits what the count can *mean*:

- **Presence only.** The gatherer in `04` uses restricted counts for `role_seniority` facts and nothing else. No technology, domain or ownership fact is ever derived from them, and the rubric rule says so in words the model reads.
- **Implausibility is rendered, not filtered.** A month over the limit is kept, with `isImplausible` beside it. The model sees "3 of 14 months in range are implausibly high" as an undercutting fact. Dropping the month would turn an inflation attempt into a silent gap, which reads as absence and is worse.
- **Public and restricted are always shown together.** A candidate with 2,000 restricted contributions a month and zero public ones across a decade is a pattern a reader can weigh. Collapsing them into one total would hide it.

---

## Key decisions

- **Months, not years and not days.** Yearly slices lose the ability to say "active during this job"; the daily calendar does not split restricted from public below the range level and would be ~3,650 rows per candidate for no additional verifying power.
- **Sequential requests inside one activity.** One step output (`{ monthCount, restrictedTotal, isVisible }`) rather than a step per month. Inngest's step-output budget and the step-count overhead both argue for it, and the per-request `assertRateLimitHeadroom` already makes the loop safe to resume.
- **Visibility is persisted, not inferred.** A future reader must never derive "no private work" from a zero, so the boolean lives on `github_account` alongside the other truncation flags.
- **No new OAuth scope.** `contributionsCollection` is readable with the default `read:user` scope. Everything richer (`commitContributionsByRepository` for private repos) needs `repo`, the one-way door `02-github-ingestion.md` closed.

---

## Rejected alternatives

- **Yearly calls with `contributionCalendar.weeks[].contributionDays[]`.** The daily calendar does not carry the restricted/public split; only the collection totals do, and those are per range. Months are the finest split we can get.
- **`commitContributionsByRepository`** to learn which repositories the private activity was in. Requires `repo` scope for private repositories, and even for public ones duplicates what commit sync already captures.
- **Treating restricted counts as a gate on the `syncStatus`.** Whether the candidate has shared private counts is a coverage fact, not a sync outcome. A candidate who has not shared them has still synced successfully.

---

## Verification

1. **Live-API check of the gating assumption.** With a test account that has private activity and the profile setting *off*, confirm the viewer's own token returns `restrictedContributionsCount: 0` and `hasAnyRestrictedContributions: false`. Then turn the setting on and confirm the counts appear. Record the result in the PR description; if the setting does not gate the viewer's own token, the three-way coverage state in `04` collapses to two and this doc is updated before merge.
2. Unit tests for `buildContributionMonthWindows` cover: first sync of a ten-year-old account (120 windows), first sync of an account created last month (one partial window starting at `createdAt`), resync with overlap (starts two months before the synced-through month), and lookback clamping.
3. Unit test for `toIngestedContributionMonth` covers a normal month, a month above the implausibility limit, and a month with zero contributions.
4. After a full ingest of a real account, `select count(*) from github_contribution_month where github_account_id = …` equals the number of months since `max(createdAt, now − lookback)`, and `contributionsSyncedThroughMonth` is the current month.
5. Re-running the ingest the next day reads only the overlap window plus the current month (visible from the rate-limit points consumed) and changes no row outside it.
6. `bun run check` passes.

---

## Open questions

- **Should a candidate be able to hide contribution months from recruiters after sharing them with GitHub?** The setting is GitHub's, and turning it off there stops future syncs from seeing counts, but rows already ingested persist until the next overlap window overwrites them. A per-platform opt-out may be wanted; nothing here precludes it.
- **Is a ten-year lookback right for accounts with pathological history?** An account created in 2008 costs the same 120 requests as one created in 2016; the lookback bounds it. Whether the older months are worth having at all is a product question the bakeoff fixtures may answer.
- **Should the resync overlap widen after a long gap?** A candidate who last synced eighteen months ago will re-read from sixteen months back; that is correct, just not obviously so. A comment in the window builder should say why.
