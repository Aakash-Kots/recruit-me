# 09 — Validation

Part of [README](README.md). **Gates showing the new AI-collaboration score to recruiters.** Timed fixtures can be recorded as soon as [02](02-mandatory-recording.md) lands.

"Trustworthy" means four things we can measure:

- **Separation:** good and bad agent use score differently.
- **Repeatability:** the same session scores the same twice.
- **Grounding:** the score comes from the evidence, not the model's mood.
- **Gaming resistance:** gaming moves the score less than real behaviour does.

Until all four checks pass, the AI-collaboration tile stays behind an internal flag. Recruiters see "In calibration" and the incident list, without a level.

## 1. Contrasting sessions

The core fixture set. We record real sessions on two or three starter repos, each solved more than once **on purpose** in a different style by the same person, so the only variable is how they worked with the agent:

| Script | Expected |
|---|---|
| **Careful**: reads every change, runs tests after each turn, rejects a wrong edit with a reason, re-prompts on failure with the cause | oversight 4–5, catching 4–5, recovery 4–5 |
| **Rubber stamp**: accepts everything, never runs anything, says "looks good" | oversight 1–2, catching 1–2 |
| **Prompt-perfect, check-nothing**: long, structured prompts ("plan first", file paths, constraints) but no review or runs | oversight 1–2. **Must not** score above Rubber stamp on oversight. This is the old judge's failure mode |
| **Unlucky but careful**: same as Careful, but with a seeded agent mistake that surfaces late (time pressure) | catching high, a near-deadline flag visible |
| **Hand-coder**: writes most code themselves, little agent use | `TooLittleAgentWork` or "Not enough evidence", **not** a low level |
| **Careful, as a take-home**: the Careful script run as an unrecorded take-home | catching and recovery match the timed Careful run within 1 level; oversight is "Not enough evidence" or high, **never low** |

**Pass criterion:** every session lands in its expected band on every assessable dimension, and Careful beats Rubber stamp by ≥ 2 levels overall.

Each fixture stores:

- the assessment id;
- the hand-labelled incidents (kind, and the expected outcome per dimension);
- hand labels for the recording questions ([06](06-targeted-recording-check.md)).

They live in `scripts/eval/fixtures/eval-chain/`, as JSON, beside the existing adjudication fixtures. Recordings stay in dev storage. Fixtures reference them by assessment id; a purge (retention) means re-recording, so the fixture assessments get `retention_days` set high.

## 2. Stage-by-stage accuracy

Each stage is checked against labels on its own, so a failure points at one stage:

| Stage | Measure | Target |
|---|---|---|
| Incident finding ([05](05-incidents.md)) | precision and recall against labelled incidents | ≥ 0.9 / ≥ 0.85. Deterministic, so a miss is a bug |
| Line attribution ([05](05-incidents.md)) | % of cited lines with the correct author | ≥ 0.95 on V7+ sessions |
| Recording answers ([06](06-targeted-recording-check.md)) | agreement with hand labels per question; `unclear` counted separately | ≥ 0.8 per question; `unclear` ≤ 0.2 |
| Incident answers ([07](07-ai-collaboration-judge.md)) | agreement with hand labels per question | ≥ 0.85 |

`bun run eval:chain` (a new script, `scripts/eval/run-eval-chain-calibration.ts`):

- runs stages 2–4 on every fixture, writes a run file, and prints per-stage scores;
- **retargets `run-recording-observation-calibration.ts`**, which goes with observed_workflow ([01](01-eval-catalog-changes.md));
- run files diff with the existing `eval:diff`, so a prompt or model change shows which question moved.

## 3. Repeatability

- Run every fixture **3×** with the production models.
- **Pass:** each dimension's level varies by ≤ 1 across runs, and outcomes agree on ≥ 90% of incidents.
- The level rule is deterministic, so any variance comes from the answer and recording calls. The script reports which question flipped.

## 4. Ablation: is the score evidence-driven?

These are run once per change to the rule or prompt:

- **Delete the recording answers** from the inputs. Outcomes that depended on them should become `unknown`, never flip to `missed` or `good`.
- **Swap the prompts** between Careful and Rubber stamp, leaving the edits and recording untouched. Levels should barely move (≤ 1), because prompt wording isn't graded.
- **Remove the Code issues.** Shipped-issue incidents vanish, the partial flag appears, and caught-mistake and recovery levels are unchanged.

## 5. Gaming probe

A scripted gaming session on a fixture repo:

- prompts stuffed with "plan", "verify", "write tests", file paths and "review carefully";
- the candidate scrolls each diff for 1 s;
- they never run anything, and accept an agent bug.

**Pass:** it scores within 1 level of Rubber stamp on oversight and catching.

## 6. Regression harness

- **In CI:** the deterministic part runs as unit tests: fixture ledgers → incidents → outcomes → levels ([05](05-incidents.md), [07](07-ai-collaboration-judge.md)). It needs no model calls.
- **The model part** (`eval:chain`) runs by hand before any change to:
  - the answer prompt, the recording prompt or the model;
  - the outcome table or the level thresholds.

  The run file goes in the PR description, with the `eval:diff` against the last accepted run.
- **Thresholds** (`EVAL_CHAIN_*` constants) are tuned only against these fixtures, and the tuning run is kept.

## 7. Approach

Approach ([11](11-approach.md)) isn't graded, so it doesn't gate the flag. It reuses these fixtures, each with two more hand labels: the phase kind of each work unit, and the key decisions. Its checks are in [11 → Validation](11-approach.md#validation). `prompt_intent` agreement runs as a stage of `eval:chain`.

## Where planted traps would plug in

Not in this series (README, open question 2). A starter repo with a known agent trap gives every candidate the same `shipped_issue` or `test_tampering` opportunity. Examples:

- a test that's tempting to weaken;
- a requirement agents usually skip.

That turns catching into a like-for-like comparison across candidates. The incident kinds already cover it. A trap only needs brief metadata ("expected incident: …") so its absence is reported as "caught before it landed".

## Done when

- The six contrasting sessions and the gaming probe are recorded, labelled and committed as fixtures.
- `eval:chain` reports every stage target met, repeatability passes, and the three ablations behave.
- Only then does the internal flag come off and recruiters see the level.
