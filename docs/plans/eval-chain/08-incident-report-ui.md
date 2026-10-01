# 08 — Incident report UI

Part of [README](README.md). Depends on [05](05-incidents.md)–[07](07-ai-collaboration-judge.md). Files below are under `src/app/org/[orgSlug]/assessments/[assessmentId]/components/`.

The AI-collaboration report becomes **a list of incidents**. Each one shows:

- the code;
- who wrote it;
- the prompt;
- what the candidate did, with a jump into the recording;
- the outcome.

The recording stays fully watchable, and incidents become markers on it.

## The AI-collaboration report

It keeps the existing report frame in `eval-report-panel.tsx`, which holds the verdict, scorecard, about, findings and coverage. Inside the frame:

- **Verdict and scorecard** (`eval-report-verdict.tsx`, `eval-report-scorecard.tsx`):
  - the three dimensions, each showing its level and **its counts**, e.g. "Oversight 3 · reviewed 4 of 7 agent changes";
  - "Not enough evidence" for a dimension with no level;
  - the "partial evidence" flag as a quiet badge with a tooltip.
- **Incidents.** A new `eval-report-incidents.tsx` replaces the findings section for this eval.
  - Each incident is a card in time order, filterable by dimension and by outcome (`missed` first by default).
  - **Header:** a kind label in plain words ("Agent bug shipped", "Caught an agent mistake", "Test failed", "Agent said done, tests failing", "Tests weakened", "Large agent change"), the time, and an outcome pill (good, partial, missed, unknown).
  - **Body,** per kind, from `evidence` ([05](05-incidents.md)):
    - the cited code or patch excerpt (Shiki, as citations render today);
    - "Written by the agent / partly by the candidate";
    - the prompt that started the turn;
    - the failing command and its output tail.
  - **What they did:** the recording answers ([06](06-targeted-recording-check.md)) in one plain line ("Read the change for ~40 s, then ran the tests"), with a **Watch this moment** button (`recording-moment-jump-button.tsx`) per `O:` moment. With no footage, the line says so ("Not recorded") instead.
  - **For shipped issues:** a link to the issue on the Code tab.
- **Narrative** (summary and rationale, [07](07-ai-collaboration-judge.md)). `X3` citations render as chips that scroll to the incident card. `O:` citations render as jump chips, through the existing `eval-evidence-chip.tsx` path.
- **Coverage** (`eval-report-coverage.tsx`):
  - incidents dropped by the cap, per kind;
  - issues that couldn't be traced;
  - incidents judged without footage;
  - unrecorded agent activity ([02](02-mandatory-recording.md));
  - agent edit retention (kept, rewritten and reverted lines).

## The Code report

- Each issue ([04](04-code-eval-output-contract.md)) gets a small "who wrote it" line: agent, candidate, mixed, starter code or untraced.
- Traced issues add **How this happened →**, which opens the AI-collaboration tab scrolled to the incident.
- This comes from the incident rows, so it only shows once AI collaboration has completed. Until then the line reads "Tracing…" while AI collaboration runs, and nothing otherwise.

## The recording

`assessment-recording-detail.tsx` and `eval-report-recording.tsx`:

- **Incident markers** sit on the scrubber beside the commit and prompt markers. They're coloured by outcome, and hovering one shows the kind label. Clicking seeks to the incident window's start.
- **The phase timeline goes,** with observed_workflow ([06](06-targeted-recording-check.md)): `observed-workflow-timeline.tsx`, `observed-workflow-decision-list.tsx` and `observed-workflow-oversight-row.tsx`. Gaps, takes and markers stay.
- `eval-report-moment-jump-provider.tsx` already lets any report seek the recording, and incidents use it as-is.

## Tiles

- **`eval-tile-grid.tsx` / `eval-tile-radar.tsx`:** three tiles (Code, AI collaboration, Engineering process). The radar takes AI collaboration's three dimensions.
- **AI-collaboration tile while it waits on Code:** "Waiting for Code", then "Updating after the code re-run" when stale ([03](03-chain-orchestration.md)).
- **`eval-rerun-controls.tsx`:** re-running AI collaboration while Code is running says "Will run after Code finishes".

## Inspector and tour

- `eval-inspector.tsx` shows incidents raw, with their answers and outcomes, for internal checking.
- The eval-review tour (`eval-review-tour-host.tsx`, `GuidedTour`) has steps naming observed workflow and the old dimensions. Rewrite those steps for the incident list.

## Removed

- `eval-report-observed-workflow.tsx` and the three `observed-workflow-*` components.
- Observed-workflow branches in `queueable-eval.tsx` and `eval-run-state-card.tsx`.

Every page touched keeps its `loading.tsx` skeleton page-shaped. `eval-report-skeleton.tsx` gets an incident-card shape.

## Done when

- On a dev assessment with all kinds of incident, every card renders its evidence. Every Watch button seeks to a moment inside the incident window, and every `X` chip scrolls to its card.
- A Code issue's "How this happened" lands on the right incident, and a candidate-written issue has no link.
- The recording shows incident markers, and no observed-workflow UI remains.
- Visual QA in light and dark mode.
