# 08 — Candidate report

Part of [README](README.md). Depends on [01](01-foundation.md). Can start once Code, Steering and the process metrics exist, and gains sections as [03](03-outcome.md), [06](06-ownership.md), [07](07-ranking.md) and [10](10-agent-baseline.md) land. Outcome is deferred ([README](README.md#build-order)).

One report per candidate per role assessment: everything in this series on one page in the app, and the same content as a PDF a recruiter can export and share with a hiring manager.

## What it contains

1. **Header:** candidate, role, assessment, task type, date; the tier, rank and confidence band, or "not ranked" with the reason (small cohort, evals in calibration); any must-have flags; the agent-baseline comparison, once [10](10-agent-baseline.md) exists.
2. **Summary:** structured, not a free paragraph. The report's only new model call, and every line cites an eval result, so it can say nothing the results don't:
   - **Headline:** one sentence restating the tier, and the baseline comparison when there is one. Both are already computed.
   - **Strengths** and **Concerns:** two or three bullets each.
   - **Ask about in interview:** two or three questions aimed at the weakest or least certain areas ("Outcome couldn't confirm the retry criterion; ask them to walk through it"). This is probably the most useful part for whoever runs the next round.
3. **One section per eval:**
   - **Outcome:** each criterion's verdict with priority, and a one-line evidence excerpt; build and test-suite status. Until Outcome lands, this shows the Code reviewer's criterion verdicts, labelled as read from the code rather than run, with no build or test status.
   - **Code:** the four dimension levels as bars, with the profile named; the top issues with file and line.
   - **Steering:** the three dimensions with their rates, and the incidents with their outcomes.
   - **Ownership:** each question, the verdict and a short quote, and the change's verdict. Omitted when skipped.
   - An eval in calibration shows its evidence and the words "In calibration", with no level.
4. **Process (descriptive, not scored).** Visuals of how they worked, labelled on the page as context that doesn't affect the scores:
   - a **phase strip**: the session as a timeline of [Approach](../eval-chain/11-approach.md) phases, with prompts and commits marked;
   - an **activity mix**: time per observed activity (prompting, reviewing agent output, editing, running tests, researching), from recording observations;
   - **who wrote the code**: agent vs. hand-written vs. unattributed lines, and agent lines kept, rewritten or reverted;
   - **verification moments**: test and build runs over time, passing and failing;
   - **prompt mix**: prompt intents (`explore`, `plan`, `implement`, `fix`, `verify`…) over the session;
   - **Efficiency** figures ([07](07-ranking.md#efficiency)).
5. **Footer:** eval, profile and prompt versions; generated-at time; a link back to the web report.

The phase strip depends on Approach (eval-chain PR 7). Until then, the strip is drawn from recording observations and turn times alone.

## How it's built

- **One view model, two renderers.** `buildCandidateReport` (a service in `src/server/services/candidate-report/`) loads settled results, the cohort rank, the baseline, frozen metrics, Approach and observations into one typed `CandidateReport`. The web page renders it with the app's components; the PDF renders the same object, so the two can't drift.
- **Summary generation** runs once per set of settled results, not per view. It's stored beside the inputs it was built from and rebuilt when any of them change. Capped at $2 like an eval ([01](01-foundation.md#cost-caps)).
- **PDF:** `@react-pdf/renderer`, server-side, the same way `render-resume-pdf.tsx` renders resumes. Charts are drawn with react-pdf's SVG primitives from the same series the web charts use, not screenshots.
- **Export:** a manager-only action that streams the PDF. Generated on demand; the PDF itself isn't stored.
- **Where it lives:** the web report replaces the per-assessment evidence on the candidate person page, so the page and the PDF share one layout.

## Sharing is the PDF

No share links in v1: links need access control, expiry, revocation and an audit trail, which is its own feature. Two cheap safeguards instead:

- every page's footer reads "Confidential, prepared for {organization}" with the generated-at date;
- an export log, so there's a record once a file leaves the app.

**Evidence in the PDF:** the web report links into the recording and the diff; the PDF can't, so each citation prints its timestamp or file and line, and the footer links back to the web report.

**What stays out:** the grader-only reference, raw prompt text beyond short quoted excerpts, and any eval's level while it's in calibration. A PDF leaves our access control, so it carries only what the hiring team should see.

## Export log

A new table, `candidate_report_export`, with one row per PDF export. No general audit-log table exists to reuse; if one is built later, this folds into it.

| Column | Type | Notes |
|---|---|---|
| `id` | text pk | |
| `organization_id` | fk → `organization`, cascade | |
| `assessment_id` | fk → `assessment`, cascade | Gives the candidate and the role assessment |
| `exported_by_user_id` | fk → `user`, set null | |
| `exported_at` | timestamp | |
| `contents` | jsonb `CandidateReportExportContents` | The eval run ids, attempts and eval, profile and prompt versions the report was built from |

- **Written** in the export action, before the PDF streams. A failed write fails the export, so no export goes unrecorded.
- **Read** only by a "Last exported by {name} on {date}" line on the web report in v1.
- **Why keep it:** it records who holds a copy outside the app, answers a candidate's data request ("exported twice, by these two people"), and shows who holds stale numbers after a re-run changes a score.
- Generated migration, no hand fix.

## Done when

- The web report and the PDF for the same dev candidate show the same sections and numbers.
- Every summary line links to the eval result it cites.
- Exporting writes a `candidate_report_export` row, and the web report shows "Last exported by".
- The PDF contains no reference text and no level for an eval in calibration.
