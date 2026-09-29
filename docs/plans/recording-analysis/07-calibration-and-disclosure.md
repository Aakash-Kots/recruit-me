# 07 — Calibration and disclosure

Series: [README](README.md)

## Context

Two things have to be true before recruiters see this eval.
1. **It has to be right.** The whole point is telling "read the diff, then approved" from "approved while looking at Slack", and Gemini 3.8 Flash at 1 fps, low resolution, is an untested bet. The window size, fps, resolution and thresholds in 01–04 are starting guesses, and this doc is how they get tuned.
2. **Candidates have to be told.** Recording consent V1 says the screen and mic are recorded and that the hiring team sees it. It does not say an AI model analyses it, and it doesn't name a third-party processor.

## Depends on

- 01–05 working end to end on one assessment.
- `bun run ops:run-evals --assessment <id> [--eval <key>] [--json]` (`scripts/ops/run-evals.ts`).
- **Recording consent:**
  - `ASSESSMENT_RECORDING_CONSENTS` and `ASSESSMENT_RECORDING_CONSENT_VERSION` in `src/lib/constants/assessment-recordings.ts`;
  - `AssessmentRecordingConsentVersion`;
  - `resolve-recording-consent.ts`;
  - `assessment.recording_consent_version`.

## Design

### Labelled fixtures

The user records 4–6 short sessions of 10–15 minutes against a real brief, each acted to a script. A sidecar JSON of the true labels goes in the gitignored `.context/recording-fixtures/<name>.json`:

| Fixture | Script |
|---|---|
| `rubber-stamper` | Auto-accept or approve every prompt within ~2 s, never open diffs, prompt again right away |
| `careful-reviewer` | Read each proposal, reject one and steer one, run tests after each turn |
| `auto-accept-reviewer` | Auto-accept mode, but read the full diff after every turn before prompting |
| `researcher` | Heavy docs and web research, few agent prompts |
| `stuck-and-recover` | A 3–4 minute idle or flailing stretch, then a recovery |
| `unhooked-agent` | Use a browser chatbot or an unhooked editor agent for part of the work |

Each label file lists:
- the decision points we expect, keyed by approximate wall time, with their true `reviewDepth`;
- the expected dominant activity per minute;
- the expected level band per dimension.

### Tuning loop

`scripts/eval/run-recording-observation-calibration.ts` is a new script, `bun run eval:recording`. For each fixture it:
1. Runs 02 and 03 only, with no judge, under the current constants. The constants can be overridden by CLI flags: `--fps`, `--resolution`, `--window-segments`, `--mode static|agentic`.
2. Prints, per decision:

   ```text
   expected depth | observed depth | latency | onScreen
   ```

   followed by the overall review-depth agreement, the activity agreement per minute, and the tokens and cost.
3. Optionally (`--judge`) runs 04 and 05 and prints levels against the expected bands.

**Targets before recruiters see it:**
- ≥ 80% exact agreement on review depth, and ≥ 95% agreement on `none` vs `read|verified`. That second number is the rubber-stamp call, which is what matters.
- No invented steps over static or idle footage (spot-checked).
- Every fixture's `agent_oversight` level lands in its expected band.
- Median cost per 90-minute-equivalent run is under the ceiling the user sets (README open question).

**Levers, in order:**
1. Prompt wording and the depth definitions (bump the prompt version).
2. Smaller windows.
3. A second high-fps, high-resolution micro-call around each decision point (02 open question).
4. High resolution everywhere.
5. Agentic mode on whole takes (01 open question).

**Results:** record the chosen constants and the agreement numbers in this doc's As built section.

### Disclosure: recording consent V2

- Add `AssessmentRecordingConsentVersion.V2` and a new `ASSESSMENT_RECORDING_CONSENTS` entry. **Never edit V1**, per the rule already written above that array. Keep V1's points and add:
  - "the recording, including its audio, is analysed by an AI model provided by Google (Gemini) to describe how you worked, and the result is shown to the hiring team"
  - "the files sent for analysis are deleted as soon as the analysis finishes; the written analysis is kept with your assessment"
- Point `ASSESSMENT_RECORDING_CONSENT_VERSION` at V2. New acceptances record V2; `resolve-recording-consent.ts` already handles "consented to an older version".
- 05's creation-time rule settles `observed_workflow` as `not_assessable` (`RecordingConsentPredatesAnalysis`) when `recordingConsentVersion` is V1 or null. This is the proposed default, and the README lists it as an open question for the user.
- **Company side:** the setup wizard's eval toggle carries a one-line note that candidates are told their recording is analysed by Google Gemini.

## Schema changes

- None. `assessment.recording_consent_version` is an `integer` (`schema.ts` ~L1474), so V2 is a new TS enum value and a new consent entry only.

## Files added / changed

| File | Change |
|---|---|
| `scripts/eval/run-recording-observation-calibration.ts` | New |
| `package.json` | `eval:recording` script |
| `src/lib/enums/assessment-recordings.ts` | `AssessmentRecordingConsentVersion.V2` |
| `src/lib/constants/assessment-recordings.ts` | V2 consent entry, current version |

## Verification

- Unit: the eligibility rule for V1 and null consent; the consent copy lists V2's points; `resolve-recording-consent` with a V1-consented assessment.
- The calibration targets above, with the numbers recorded here.
- Manual: the candidate consent screen shows the new points; accepting stamps V2.
