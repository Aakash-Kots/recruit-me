# 10 — Agent baseline

Part of [README](README.md). Depends on [02](02-check-runner.md), [03](03-outcome.md) and [04](04-code.md).

**Built last, and not yet ready to build.** How it scales is still open ([below](#scaling-open)). Ranking and the report work without it: they show the baseline comparison only once a baseline exists.

**Not an eval of anyone.** One reference run per role assessment: what an unsteered agent does with the task on its own.

## What it gives

- **"vs. agent alone"** on every candidate: "passed 9 of 10 criteria; the agent alone passed 4".
- **A discrimination warning** to the company: if the agent alone clears every must-have, the task can't separate candidates.
- **An anchor for small cohorts:** "above the agent baseline" means something with two candidates; a percentile doesn't ([07](07-ranking.md#small-cohorts)).

## The run

1. **An unsteered agent** (Claude Code headless, in an E2B sandbox) gets the template and the README and is told to complete the task, capped at the assessment's time limit.
2. **Outcome and Code** run on its result, unchanged ([03](03-outcome.md), [04](04-code.md)). Steering and Ownership don't apply: there's no human.
3. **Stored** as a baseline result on the role assessment, with the versions it ran under ([01](01-foundation.md#version-stamps)).

### Company-paid keys

The agent runs on the **company's own Anthropic key** from `organization_ai_key`, through the AI key proxy, the same way candidates' company-paid keys work. Its spend is recorded against the role assessment, separately from candidates' `ai_budget_usd`.

- **No Anthropic key on the organization:** the baseline settles as skipped with a reason. The wizard says "Add an Anthropic key to see how an agent alone does", and everything else works without it.
- The Outcome and Code runs on its result are ours, on the eval model proxy, under the usual $2 caps ([01](01-foundation.md#cost-caps)).

### Storage: a git bundle

The agent's work is kept as a **git bundle in Supabase Storage**, not a repo: a scratch repo would sit on the company's GitHub App installation and clutter their org. The bundle is immutable and private. The check runner and the reviewer clone it from a signed URL ([02](02-check-runner.md#the-sandbox)), a small change beside cloning from GitHub.

### When it runs

- **At publish**, and again when the brief, success criteria, task reference, template or time limit change.
- **Debounced** per role assessment like setup detection ([02](02-check-runner.md#when-it-runs)), with a longer period since each run is a full agent session. An inputs hash skips runs when nothing that matters changed.
- **"Run baseline again"** in the role assessment, for a company that wants a fresh one.

## Scaling (open)

To settle before a PR doc:

- **Cost on the company's key:** a full agent session per publish and per material edit. Should edits after publish re-run it automatically, or only on request?
- **Sandbox time:** up to the full time limit (90 minutes on a typical timed task) of E2B per run. How many run at once across organizations, and does it need the capacity pattern code review uses?
- **One run or several:** a single agent run is one sample of a noisy process. Is one enough for "the agent alone passed 4", or do we need a small number and a range?
- **Which agent:** Claude Code only, or the agents candidates actually use?

## Done when

Written once scaling is settled. At minimum:

- Publishing a role assessment on an organization with an Anthropic key produces a baseline with Outcome and Code results, and every candidate row shows the comparison.
- An organization without one sees the skip reason and nothing else changes.
- The bundle is downloadable only through a signed URL.
