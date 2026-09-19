# 06 — Recruiter provenance

## Goal

Recruiters and candidates always know which signals were self-reported by the candidate's harness, which were observed by us, and which are absent and why. No metric on an own-harness assessment renders as a bare zero or a bare dash; every absent value says what would have supplied it. The candidate's connection card says what we can see, in the V3 words, and whether we are currently receiving anything.

## Depends on

- 01 (environment value, harness source, provenance-aware nulls, `count-session-events-by-source.ts`, `hasActivity`).
- Grows with 02 (transcript rows without enrichment), 03 (`redactedOnDevice` and enrichment notes), 04 (editor kinds under the harness source), 05 (provider values).
- Existing: `src/app/org/[orgSlug]/assessments/[assessmentId]/components/assessment-detail-panel.tsx` (`WorkbenchSection`, the events link), `src/lib/types/workbench.ts` (`WorkbenchDisclosure`, `WorkbenchCoverageView`), `src/server/services/workbench/load-workbench-disclosure.ts`, `resolve-workbench-disclosure.ts`, `src/server/services/recruiter-chat/build-assessment-tools.ts`, `src/app/dashboard/(shell)/assessments/[assessmentId]/components/assessment-progress.tsx`, `src/app/org/[orgSlug]/assessments/[assessmentId]/events/components/session-events-panel.tsx`.

---

### 1. Coverage carries provenance

`WorkbenchCoverageView` in `src/lib/types/workbench.ts` today holds `workbenchCommitShare`. It gains `environment: AssessmentEnvironment` and `presentSources: readonly SessionEventSource[]`, filled by `load-workbench-disclosure.ts` from the assessment row and `count-session-events-by-source`. The `Available` branch of `WorkbenchDisclosure` therefore knows, at render time, whether the numbers came from our sandbox and browser or from the candidate's harness, and which signal families exist at all.

A pure helper, `src/lib/helpers/workbench/describe-coverage.ts`, turns that into the coverage note: for a workbench assessment, the existing text; for own-harness, "Self-reported by the candidate's Claude Code hooks. No editor signal." or "…plus the editor extension." depending on `presentSources` and on whether any heartbeat-bearing rows exist. The same helper yields a per-metric reason keyed by metric name, so the panel and the recruiter chat tools read one source of truth.

### 2. Absent metrics say why

01 already stores `null` for `activeMs`, `idleMs`, `diffReviewMs`, `diffReviewCount`, `reviewAfterTurnRate` and `workbenchCommitShare` when their sources are absent. This PR makes the recruiter panel render each null with its reason rather than a dash:

| Metric | Reason when null on own-harness |
|---|---|
| `activeMs`, `idleMs` | "n/a — no editor presence signal" |
| `diffReviewMs`, `diffReviewCount`, `reviewAfterTurnRate` | "n/a — no diff-reading signal" |
| `workbenchCommitShare` | "n/a — pushes not observed; commits arrive from GitHub" |
| `inputTokens`, `outputTokens` and cost, when every turn reports zero | "n/a — token usage is not reported by hooks" (03 fills it) |

The metric grid already treats `null` as absent; the change is a tooltip or inline note component, `MetricAbsentReason`, beside the existing value cell. Workbench assessments never hit these branches, because both sources are always present.

### 3. Recruiter surfaces

- `assessment-detail-panel.tsx`: the environment label from `ASSESSMENT_ENVIRONMENT_LABELS`; `WorkbenchSection` retitled per environment ("Workbench activity" versus "Harness activity, self-reported"); the coverage note from §1 under the heading; the events link labeled "Harness events" for own-harness.
- Session list: a provider badge from `AgentProviderKind` and, for doc 02 sessions with no enrichment, a "final reply only" marker read from the `system_note` transcript row doc 03 writes when enrichment ran and from its absence otherwise.
- Transcript viewer: a banner on own-harness sessions saying tool outputs were redacted on our side (02) or on the candidate's machine (03, from the `redactedOnDevice` note).
- `session-events-panel.tsx`: `Harness` in the source facet with the same label.
- `build-assessment-tools.ts`: each workbench tool's description gains the coverage note and the per-metric reasons, so the recruiter chat model never narrates an absent signal as zero effort. The tool result payloads include `coverage` so the model can cite it.

### 4. Candidate connection card

`OwnHarnessSection` in `assessment-progress.tsx` becomes the finished card:

- State: "Not connected" (no harness rows), "Waiting for the first event" (token minted, no `agent_session_started` yet), "Connected since <first event>" with events received and last event time.
- What we can see: the V3 "seen" and "not seen" lists, verbatim from `ASSESSMENT_VISIBILITY_DISCLOSURES`.
- How to stop: delete `.claude/settings.local.json` (02) or run `bunx @recruit-me/harness disconnect` (03); the card says the recruiter will see the gap.
- The one-liner, the paste block and the CLI and extension alternatives from 02, 03 and 04, each shown only once its doc has shipped.

### 5. Business events page

The temporary events page already lists rows by source and kind. It gains the coverage note at the top and nothing else; provenance there is the `source` column, which was the point of the harness value.

## Schema changes

None.

## Files added / changed

| File | Change |
|---|---|
| `src/lib/types/workbench.ts` | `environment` and `presentSources` on `WorkbenchCoverageView` |
| `src/lib/helpers/workbench/describe-coverage.ts` | **new** — coverage note and per-metric reasons |
| `src/lib/constants/workbench.ts` | Reason strings keyed by metric |
| `src/server/services/workbench/load-workbench-disclosure.ts` | Fills the new coverage fields |
| `src/server/services/recruiter-chat/build-assessment-tools.ts` | Coverage in tool descriptions and results |
| `src/app/org/[orgSlug]/assessments/[assessmentId]/components/assessment-detail-panel.tsx` | Titles, note, link label, `MetricAbsentReason` |
| `src/app/org/[orgSlug]/assessments/[assessmentId]/components/metric-absent-reason.tsx` | **new** |
| Session list and transcript viewer components under the same directory | Provider badge, enrichment marker, redaction banner |
| `src/app/org/[orgSlug]/assessments/[assessmentId]/events/components/session-events-panel.tsx` | Harness label; coverage note |
| `src/app/dashboard/(shell)/assessments/[assessmentId]/components/assessment-progress.tsx` | Finished connection card |
| `tests/unit/workbench/describe-coverage.test.ts` | **new** |

## Key decisions

- Provenance is derived from `presentSources` and the environment, never from a per-metric flag stored in the rollup. The rollup stays a table of numbers.
- One helper produces both the human note and the chat tools' wording, so the model and the recruiter read the same sentence.
- The candidate card states the disclosure verbatim; it does not paraphrase what we see.

## Rejected alternatives

- Storing a `provenance` JSON column on `assessment_workbench_metrics`: duplicates what `presentSources` derives, and would need a migration every time a signal family is added.
- Hiding absent metrics entirely on own-harness: a recruiter comparing two candidates needs to see that the field exists and why it is empty.
- A separate "harness" section instead of reusing `WorkbenchSection`: two components to keep in step for one table of numbers.

## Verification

1. `bun run check` passes.
2. Vitest: `describeCoverage` for workbench (both sources), own-harness with hooks only, own-harness with hooks and extension, own-harness with nothing; per-metric reasons match the table in §2; the recruiter chat tool descriptions include the note.
3. Manual with the user's running stack: one workbench and one own-harness assessment side by side in the recruiter view. Confirm the workbench view is unchanged, and the own-harness view shows the retitled section, the note, reasons on every null, the provider badge, the harness facet, and the candidate card cycling through not connected, waiting and connected.

## Open questions

- Whether recruiters want a single "integrity" line per assessment ("observed" versus "self-reported") in the list view, ahead of opening the detail panel.
- How the reasoning graph's evidence citations should label harness-sourced evidence; the graph cites event ids, so a source suffix in the citation renderer is the likely answer, deferred until someone reads one.
