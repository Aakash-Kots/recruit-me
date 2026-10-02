# 09 — Analytics export

Part of [README](README.md). Constrains L1 ([03](03-canonical-model.md)) and L3 ([05](05-annotations.md)). Ships nothing yet.

**Analytics** here means questions across scopes: how a candidate's verification habits compare with everyone else on the brief, how a brief's metric spread moved between versions, which roles see the most agent-written code reverted. Questions about one scope are the [query API](07-query-api.md)'s job.

Today's cross-candidate views (the brief Insights tab, [A2](../timed-assessments/analytics/a2-brief-cohort-insights.md)) read assessments and eval runs per brief, in Postgres, in memory. That's fine at our size, and capture metrics join the same way. This doc does two things:

1. sets the **shape rules** 01–05 must keep, so moving analytics out of Postgres later is a copy, not a redesign;
2. says **when** to build the export and what it looks like, so nobody builds it early.

## Shape rules

Each is already true of the design. Reviews of the 01–05 PRs check they stay true.

| Rule | Where it holds | Why the export needs it |
|---|---|---|
| Every L1 and L3 row carries `scope_id` | [03](03-canonical-model.md#common-columns), [05](05-annotations.md#capture_annotation) | One join to the scope gives every grouping key |
| The scope carries `organization_id`, `candidate_profile_id` and `role_assessment_id`, copied at creation and never changed | [01](01-scope-and-streams.md#capture_scope) | Grouping by brief, role or organisation never joins back to `assessment`, so exported rows group without the operational tables |
| Anything a query filters or groups on is a typed column, never inside jsonb | [03](03-canonical-model.md#common-columns) | Columnar formats store typed columns; a jsonb field is an opaque string to them |
| Metrics are long format: one row per metric, value in `value_numeric` | [05](05-annotations.md#capture_annotation) | A new metric adds rows, not columns, so the export schema never changes for one |
| Every row carries its version: `projector_version` on L1, `version` on annotations | [03](03-canonical-model.md#versioning-and-replay), [05](05-annotations.md#capture_annotation) | Queries group or filter by version and never mix two definitions of one metric |
| Ids are deterministic | [03](03-canonical-model.md#deterministic-ids) | An export re-run overwrites rows instead of duplicating them |
| Times are corrected server-clock timestamps | [README](README.md#clock) | Durations and orderings compare across candidates |
| Everything is deleted by cascade from the scope | [01](01-scope-and-streams.md#capture_scope) | One rule for what the export must forget |

## Cohort reads in Postgres

The first capture analytics (a candidate's metric against the brief's spread, on the person page or the Insights tab) are plain queries over `capture_annotation` joined to `capture_scope`. Two rules keep them honest:

- **Frozen metrics only.** Each collected scope contributes its newest `ready` session record's frozen rows ([04](04-session-record.md)). Live metrics move while a candidate works, and in-progress attempts aren't a cohort.
- **One version at a time.** A spread is over one metric version. Scopes frozen under an older version are shown as "not comparable", not merged. After a version bump, the next eval run re-freezes them under the new version ([04](04-session-record.md#storage)).

A missing metric row stays "couldn't see" here too ([05](05-annotations.md#seen-nothing-vs-couldnt-see)): it's left out of the spread and counted beside it ("12 of 15 candidates had an editor stream").

The index these need, on `capture_annotation (kind, metric_name, version)` plus the scope's `role_assessment_id`, is added with the first such query, not before.

## When to export

The export is built when one of these happens, not before:

- a cohort query on a page the recruiter waits on is slow (p95 over 1 s) and an index doesn't fix it;
- a question needs a scan across organisations or many briefs at once, the kind Postgres answers slowly and an OLAP engine answers in a second;
- a question needs historic snapshots that operational tables don't keep.

## What the export looks like

- **DuckDB over Parquet in Supabase Storage first.** A nightly Inngest cron, `capture-analytics-export`, writes one Parquet file per table per organisation: `capture_scope`, the L1 tables and `capture_annotation`. Queries run in DuckDB inside the Hono server or a worker. Nothing new to operate.
- **Full rewrite per organisation, not increments.** While an organisation's capture data fits in a nightly copy, rewriting its files is the simplest correct answer to deletes: a scope deleted by cascade is simply absent from the next export. Increments come only when a full rewrite is too slow, and need a deletion log.
- **ClickHouse only if DuckDB isn't enough**: many concurrent dashboard queries, or sub-second freshness. Neither is a need today.

### What leaves Postgres

Typed columns and keys only. **Free text stays behind**: prompts, replies, plans, patches, output tails, commit messages and model quotes. Analytics needs counts, durations, enums and versions, not what a candidate typed. Leaving text out keeps the export small and stops a second copy of candidate content from outliving a deletion in Postgres for up to a day.

## Not in this cut

- **Cross-organisation benchmarks** ("this candidate against everyone on Telos"). Possible in shape, since rows carry `organization_id`, but it needs terms that let one organisation's candidates inform another's view. A product decision before an engineering one.
- **Any export code, cron or Storage bucket.**

## Done when

There's nothing to ship. The doc is done when the 01–05 PRs merge with every [shape rule](#shape-rules) intact.

## Open questions

1. **Delete lag.** A full nightly rewrite means a deleted candidate's typed rows can live in Parquet for up to a day. With free text excluded that's counts and timings, keyed by ids that no longer resolve. Recommendation: accept the day; rewrite an organisation's files on demand if a deletion request needs it sooner.
