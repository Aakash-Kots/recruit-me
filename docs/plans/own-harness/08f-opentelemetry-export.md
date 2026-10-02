# 08f — Committed capture: OpenTelemetry export (opt-in)

## Context

This is the last PR of [08](08-committed-claude-capture.md), and optional depth. Claude Code can export OpenTelemetry metrics and log events. With a per-brief opt-in, the committed settings gain an `env` block that points that export at our OTLP/HTTP-JSON receiver. It is opt-in, and not in the committed file by default, for the reasons below.

What OTel adds over hooks and transcripts:
- `claude_code.token.usage` and `claude_code.cost.usage` by `model` and `query_source` (`main`/`subagent`/`auxiliary`);
- `claude_code.code_edit_tool.decision` (accept/reject by tool and language);
- `claude_code.active_time.total` (user versus CLI);
- `lines_of_code.count`, `commit.count`, `pull_request.count`;
- `api_request` events (duration, tokens, cache tokens, model);
- `tool_decision` events (`config`, `user_permanent`, `user_temporary`, `user_abort`, `user_reject`).

`prompt.id` joins events to hook rows, and `tool_result.tool_use_id` matches the hook's `tool_use_id`.

## Depends on

- **[08a](08a-committed-settings-provisioning.md):**
  - the provisioning activity;
  - `renderCommittedClaudeSettings`;
  - the `repo` token, which the OTLP routes authenticate like hooks;
  - `isOwnHarnessDisclosureVersion`.
- **Not required:** 08b–08d or transcript sync ([agentic-data 10](../agentic-data/10-claude-code-transcript.md)). The rollup joins on `prompt.id` and `tool_use_id` when those rows exist, and the OTel datapoints stand alone when they don't.

## Reconciliation with what shipped (read before coding)

- **There is no per-brief capture flag.** `assessment_brief` (`src/server/db/schema.ts`, around line 1099) and `assessment` both carry `environment`, and `assessment` copies it at issue. `captureOtel` needs:
  - the same pattern: a `capture_otel` boolean on `assessment_brief`, copied to `assessment` at issue so a later brief edit can't change a live assessment;
  - a toggle in the brief editor, shown for `OwnHarness` only.

  08 listed only the datapoint table; these two columns are added here.
- **Disclosure resolution takes only `environment` today.** `resolveEnvironmentDisclosureVersion(environment)` is called by both the acceptance screen and the accept service. An OTel-conditional version needs it to take `{ environment, captureOtel }`, and both callers must pass the assessment's flag.

---

## Why it is opt-in

- **The candidate's own telemetry.** A candidate's employer may already export their Claude Code telemetry through `OTEL_*` in user or managed settings. A project `env` that sets the endpoint and headers would redirect it: we would receive their employer's data, or they would lose it. We must not silently risk that harm.
- **Timing.** Project `env` applies only after trust, or at startup in `-p`/SDK mode. OTel reads its variables once at startup, so an interactive first launch exports nothing until the next launch. Whether the endpoint variables count as "safe" is unverified (08 §1).
- **Privacy.** Standard attributes include `user.email`, `user.account_uuid` and `organization.id`. They must be stripped at the receiver before any write.

## Design

- **The per-brief flag.** `captureOtel` adds an `env` block to the committed file:
  - `CLAUDE_CODE_ENABLE_TELEMETRY=1`;
  - `OTEL_METRICS_EXPORTER=otlp`, `OTEL_LOGS_EXPORTER=otlp`;
  - `OTEL_EXPORTER_OTLP_PROTOCOL=http/json`;
  - `OTEL_EXPORTER_OTLP_ENDPOINT=https://<api>/api/harness/otlp`;
  - `OTEL_EXPORTER_OTLP_HEADERS=Authorization=Bearer <repo token>`;
  - `OTEL_LOG_TOOL_DETAILS=1`;
  - never `OTEL_LOG_USER_PROMPTS`, since hooks already carry prompts under redaction.
- **The receiver.** A new route pair, `POST /api/harness/otlp/v1/metrics` and `/v1/logs`:
  - validates OTLP/JSON with a schema in `src/lib/schemas.ts`;
  - strips identity attributes in `src/server/services/harness/ingest-otlp-export.ts`;
  - appends rows to `assessment_otel_datapoint`: `assessment_id`, `session_id`, `name`, `attributes` jsonb, `value`, `observed_at`.
- **The rollup** reads cost and edit decisions from it.
- **The connect card** tells the candidate that OTel is on, and that it overrides any `OTEL_*` they set for this repository.

The settings render takes `captureOtel` alongside `disclosureVersion`. `HARNESS_COMMITTED_SETTINGS_VERSION` is bumped.

## Disclosure

The OTel lines are shown only to candidates on a brief with `captureOtel` on:
- V9 is the previous version plus:
  - **seen:** "Claude Code's own usage metrics for this repository: cost, token usage, active time and edit accept/reject decisions";
  - **notSeen:** "your Claude Code telemetry for any other repository or employer".
- `resolveEnvironmentDisclosureVersion({ environment: OwnHarness, captureOtel: true })` returns V9. With `captureOtel: false` it returns the previous version.

## Schema changes

- The `assessment_otel_datapoint` table.
- `capture_otel` (boolean, default false) on `assessment_brief` and `assessment`.

> After editing `src/server/db/schema.ts`, the user runs `bun run db:generate` then `bun run db:migrate`. Never hand-edit `src/server/db/migrations/`.

## Files added / changed

| File | Change |
|---|---|
| `src/server/db/schema.ts`, `src/server/db/types.ts` | `assessment_otel_datapoint`; `capture_otel` columns |
| `src/lib/schemas.ts` | OTLP/JSON metrics and logs schemas; brief `captureOtel` |
| `src/server/services/harness/ingest-otlp-export.ts` | **new**: identity stripping and append |
| `server/routes/harness.ts` | `/otlp/v1/metrics`, `/otlp/v1/logs` |
| `server/lib/helpers/harness/render-committed-claude-settings.ts` | `env` block when `captureOtel` |
| `src/server/services/assessments/load-provisioning-context.ts` | `captureOtel` on the context |
| brief editor and issue service | the toggle; copy to `assessment` at issue |
| `src/lib/enums/assessments.ts`, `src/lib/constants/assessments.ts`, `src/lib/helpers/assessments/resolve-environment-disclosure-version.ts` (and its two callers), `is-own-harness-disclosure-version.ts` | V9 |
| `src/lib/helpers/workbench/compute-workbench-metrics.ts`, `src/server/services/workbench/recompute-workbench-metrics.ts` | cost and edit decisions from datapoints |
| `src/app/dashboard/(shell)/assessments/[assessmentId]/components/own-harness-section.tsx` | "OTel is on" notice |
| `tests/unit/harness/*` | see Verification |

## Verification

1. **Fixtures.**
   - Capture OTLP/JSON metrics and logs exports from the current Claude Code version.
   - **Verify whether `OTEL_EXPORTER_OTLP_ENDPOINT` and `OTEL_EXPORTER_OTLP_HEADERS` apply from project `env`** in an interactive first launch, in `-p` and in an Agent SDK session.
   - Record which identity attributes appear.
2. **`bun run check`** passes.
3. **Vitest:**
   - OTLP identity stripping;
   - schema acceptance of the captured fixtures;
   - the `env` block present only when `captureOtel` is on;
   - disclosure resolution by flag.
4. **Manual:** issue a brief with `captureOtel` on, then provision, accept and run two sessions. Confirm datapoints arrive with no identity attributes, and that the connect card and the V9 disclosure say OTel is on.

## Open questions

- Should a brief be able to require transcript sync ([agentic-data 10](../agentic-data/10-claude-code-transcript.md)) and 08f, or are they always the candidate-visible defaults set by the business?
- Should the OTel-conditional disclosure be its own version, as above, or a conditional block inside one version? A conditional block would break the "one version, one fixed copy" rule the other versions keep.
