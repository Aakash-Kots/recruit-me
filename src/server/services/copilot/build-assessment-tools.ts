import { ASSESSMENT_COLLECTED_STATUSES } from "@/lib/constants/assessments";
import {
  CAPTURE_QUERY_LIST_LIMIT_DEFAULT,
  CAPTURE_QUERY_LIST_LIMIT_MAX,
  CAPTURE_QUERY_SEARCH_LIMIT_DEFAULT,
  CAPTURE_QUERY_SEARCH_LIMIT_MAX,
  CAPTURE_QUERY_WINDOW_MAX_ROWS,
} from "@/lib/constants/capture";
import {
  COPILOT_CAPTURE_SEARCH_HIT_KINDS,
  COPILOT_LIST_LIMIT_DEFAULT,
  COPILOT_LIST_LIMIT_MAX,
  COPILOT_RESULT_ENVELOPE_CHARS,
  COPILOT_SEARCH_LIMIT_DEFAULT,
  COPILOT_SEARCH_LIMIT_MAX,
  COPILOT_TOOL_RESULT_MAX_CHARS,
  COPILOT_TRANSCRIPT_WINDOW_MAX_ROWS,
} from "@/lib/constants/copilot";
import { AssessmentDisclosureVersion } from "@/lib/enums/assessments";
import { CaptureMetricName } from "@/lib/enums/capture";
import {
  CaptureQueryResultKind,
  CaptureQueryUnavailableReason,
  CaptureWindowRangeKind,
  WorkingWithAiKind,
} from "@/lib/enums/capture-query";
import { CopilotToolName } from "@/lib/enums/copilot";
import { ReasoningEvidenceKind } from "@/lib/enums/workbench";
import { CaptureQueryRangeInvalidError } from "@/lib/errors/capture";
import { hasBehavioralDisclosure } from "@/lib/helpers/assessments/has-behavioral-disclosure";
import { summarizeAssessmentEvidence } from "@/lib/helpers/assessment-evals/summarize-assessment-evidence";
import { fitCaptureQueryPage } from "@/lib/helpers/capture-query/fit-capture-query-page";
import { getWindow } from "@/lib/helpers/capture-query/get-window";
import { listCaptureWindowBodyHashes } from "@/lib/helpers/capture-query/list-capture-window-body-hashes";
import { listChanges } from "@/lib/helpers/capture-query/list-changes";
import { listTurnIntents } from "@/lib/helpers/capture-query/list-turn-intents";
import { listTurns } from "@/lib/helpers/capture-query/list-turns";
import { renderCaptureRows } from "@/lib/helpers/capture-query/render-capture-rows";
import { searchCapture } from "@/lib/helpers/capture-query/search-capture";
import { summarizeResolvedEvidence } from "@/lib/helpers/capture-query/summarize-resolved-evidence";
import { toCapturePreview } from "@/lib/helpers/capture-query/to-capture-preview";
import { toCaptureQueryUnavailable } from "@/lib/helpers/capture-query/to-capture-query-unavailable";
import { escapeTagDelimiters } from "@/lib/helpers/common/escape-tag-delimiters";
import { defineTool } from "@/lib/helpers/copilot/define-tool";
import { toCopilotCaptureOverview } from "@/lib/helpers/copilot/to-copilot-capture-overview";
import { toCopilotCaptureSessions } from "@/lib/helpers/copilot/to-copilot-capture-sessions";
import { toReasoningEvidenceKey } from "@/lib/helpers/workbench/to-reasoning-evidence-key";
import {
  copilotAssessmentInputSchema,
  copilotPageInputSchema,
  getTranscriptWindowInputSchema,
  getWindowInputSchema,
  listChangesInputSchema,
  listTurnsInputSchema,
  resolveEvidenceInputSchema,
  searchActivityInputSchema,
  type GetWindowInput,
} from "@/lib/schemas";
import type { ToolDefinition } from "@/lib/types/ai";
import type { CaptureBodyContents } from "@/lib/types/capture";
import type {
  CaptureQueryResult,
  CaptureQueryUnavailable,
  CaptureView,
  CaptureWindowRange,
} from "@/lib/types/capture-query";
import type {
  CopilotAgentSessions,
  CopilotAssessmentScope,
  CopilotCaptureWindow,
  CopilotChangePage,
  CopilotEvidenceResolution,
  CopilotOverview,
  CopilotPromptPage,
  CopilotSearchResults,
  CopilotTurnPage,
} from "@/lib/types/copilot";
import { dbRead, type DbOrTransaction } from "@/server/db/client";
import { loadBusinessAssessment } from "@/server/services/assessments/load-assessment";
import { loadBusinessAssessmentDashboard } from "@/server/services/assessment-activity/load-assessment-dashboard";
import { listAssessmentPullRequestViews } from "@/server/services/assessment-activity/list-pull-requests";
import { resolveAssessmentEvidence } from "@/server/services/assessment-activity/resolve-assessment-evidence";
import { loadCaptureBodies } from "@/server/services/capture/load-capture-bodies";
import { loadLatestCaptureView } from "@/server/services/capture-query/load-latest-capture-view";
import { resolveEvidence } from "@/server/services/capture-query/resolve-evidence";
import {
  listAssessmentCommitPage,
  loadAssessmentTranscriptWindow,
  requireBehavioralScope,
  requireCollectedScope,
  requireCopilotAssessment,
  searchAssessmentActivity,
} from "@/server/services/copilot/helpers";
import { listAgentSessions } from "@/server/services/workbench/list-agent-sessions";
import { listBusinessWorkbenchTerminalCommands } from "@/server/services/workbench/list-business-workbench-terminal-commands";
import { listWorkbenchPromptViews } from "@/server/services/workbench/list-workbench-prompt-views";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

// The closure carries only the org and the actor; the assessment is a tool input,
// proven to be this workspace's on every call before any evidence is read.
type BuildAssessmentToolsInput = {
  organizationId: string;
  actorUserId: string;
  database?: DbOrTransaction;
};

/** A session tool's checked assessment and its latest session record, or why there is none. */
type CaptureToolScope = {
  scope: CopilotAssessmentScope;
  capture: CaptureQueryResult<CaptureView>;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// Without it a model may find an old tool first and cite workbench `E:` keys the
// capture tools can't page from.
const LEGACY_TOOL_NOTE =
  "Prefer list_turns / get_window / search_activity; this reads the older workbench record and is going away.";

// Each capture tool fits its items to this, leaving room for the result's other fields.
const CAPTURE_TOOL_BUDGET_CHARS =
  COPILOT_TOOL_RESULT_MAX_CHARS - COPILOT_RESULT_ENVELOPE_CHARS;

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** Clamp a model-supplied page size into range, defaulting when it is omitted. */
function clampLimit(
  requested: number | null,
  fallback: number,
  max: number,
): number {
  if (requested === null) return fallback;
  return Math.min(Math.max(requested, 1), max);
}

/** A model-supplied ISO time, refused as an invalid range when it doesn't parse. */
function parseToolTime(value: string | null): Date | null {
  if (value === null) return null;
  const at = new Date(value);
  if (Number.isNaN(at.getTime())) throw new CaptureQueryRangeInvalidError();
  return at;
}

/** The window range a `get_window` call names, by turns or by time. */
function toWindowRange(input: GetWindowInput): CaptureWindowRange {
  if (input.fromTurnKey !== null) {
    return {
      kind: CaptureWindowRangeKind.Turns,
      fromTurnKey: input.fromTurnKey,
      toTurnKey: input.toTurnKey,
    };
  }
  const from = parseToolTime(input.from);
  const to = parseToolTime(input.to);
  if (from === null || to === null) throw new CaptureQueryRangeInvalidError();
  return { kind: CaptureWindowRangeKind.Time, from, to };
}

/** A body as a JSON-safe preview, or null when there is none. */
function toPromptPreview(
  bodies: CaptureBodyContents,
  sha256: string | null,
): string | null {
  const text = sha256 === null ? undefined : bodies.get(sha256);
  return text === undefined
    ? null
    : escapeTagDelimiters(toCapturePreview(text));
}

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Every tool is always registered: a behavioral tool on a V1 assessment answers with
// an error the model can relay, since which assessment is asked about is per call.
/** The read-only tools the copilot model may call over any of the workspace's assessments. */
export function buildAssessmentTools({
  organizationId,
  actorUserId,
  database = dbRead,
}: BuildAssessmentToolsInput): ToolDefinition<CopilotToolName>[] {
  const requireScope = (
    assessmentId: string,
  ): Promise<CopilotAssessmentScope> =>
    requireCopilotAssessment({ organizationId, assessmentId, database });
  const requireBehavioral = async (
    assessmentId: string,
  ): Promise<CopilotAssessmentScope> => {
    const scope = await requireScope(assessmentId);
    requireBehavioralScope(scope);
    requireCollectedScope(scope);
    return scope;
  };
  // Tools are built per turn, so a many-call turn loads the record once and the
  // next turn sees a record or label run that finished in between.
  const views = new Map<string, Promise<CaptureQueryResult<CaptureView>>>();
  const loadView = (
    assessmentId: string,
  ): Promise<CaptureQueryResult<CaptureView>> => {
    const cached = views.get(assessmentId);
    if (cached !== undefined) return cached;
    const loading = loadLatestCaptureView({ assessmentId, database });
    views.set(assessmentId, loading);
    return loading;
  };
  const requireCaptureView = async (
    assessmentId: string,
  ): Promise<CaptureToolScope> => {
    const scope = await requireBehavioral(assessmentId);
    return { scope, capture: await loadView(scope.assessmentId) };
  };

  return [
    defineTool({
      name: CopilotToolName.GetAssessmentOverview,
      description:
        "Get the assessment's headline facts: title and role assessment version, status, candidate, due date, milestone timestamps, activity metrics, counts, and a `capture` block summarising the session record (row counts, streams, frozen metrics, which labels exist). Call this first to orient before drilling in.",
      inputSchema: copilotAssessmentInputSchema,
      execute: async (input): Promise<CopilotOverview> => {
        const scope = await requireScope(input.assessmentId);
        const { assessmentId } = scope;
        // Null without behavioral disclosure, as `workbenchMetrics` is.
        const loadCapture =
          async (): Promise<CaptureQueryResult<CaptureView> | null> => {
            if (!hasBehavioralDisclosure(scope.disclosureVersion)) return null;
            if (!ASSESSMENT_COLLECTED_STATUSES.includes(scope.status)) {
              return toCaptureQueryUnavailable(
                CaptureQueryUnavailableReason.NotSubmitted,
              );
            }
            return loadView(assessmentId);
          };
        const [detail, dashboard, capture] = await Promise.all([
          loadBusinessAssessment({
            organizationId,
            actorUserId,
            assessmentId,
            database,
          }),
          loadBusinessAssessmentDashboard({
            organizationId,
            actorUserId,
            assessmentId,
            database,
          }),
          loadCapture(),
        ]);
        const view =
          capture?.kind === CaptureQueryResultKind.Available
            ? capture.value
            : null;

        const workbenchMetrics =
          dashboard.disclosureVersion !== AssessmentDisclosureVersion.V1 &&
          dashboard.workingWithAi.kind === WorkingWithAiKind.Available
            ? dashboard.workingWithAi.metrics
            : null;

        return {
          title: detail.briefTitle,
          version: detail.roleAssessmentVersion,
          status: detail.status,
          disclosureVersion: detail.disclosureVersion,
          candidateName: detail.candidateName,
          dueAt: detail.dueAt?.toISOString() ?? null,
          isOverdue: detail.isOverdue,
          milestones: detail.milestones,
          metrics: dashboard.metrics,
          workbenchMetrics,
          counts: {
            commits: dashboard.metrics.commitCount,
            pullRequests: dashboard.metrics.pullRequestCount,
            prompts:
              view?.rows.turns.length ??
              workbenchMetrics?.[CaptureMetricName.PromptCount] ??
              0,
            agentSessions:
              view?.rows.sessions.length ??
              workbenchMetrics?.[CaptureMetricName.SessionCount] ??
              0,
          },
          capture:
            capture === null ||
            capture.kind === CaptureQueryResultKind.Unavailable
              ? capture
              : toCopilotCaptureOverview(capture.value),
        };
      },
    }),
    defineTool({
      name: CopilotToolName.ListCommits,
      description:
        "List the assessment repository's commits, newest first, paged by cursor. Each carries its `C:<sha>` key, one-line summary, additions and deletions, and whether it was candidate-authored or baseline (template) rather than real work.",
      inputSchema: copilotPageInputSchema,
      execute: async (input) =>
        listAssessmentCommitPage({
          scope: await requireScope(input.assessmentId),
          cursor: input.cursor,
          limit: clampLimit(
            input.limit,
            COPILOT_LIST_LIMIT_DEFAULT,
            COPILOT_LIST_LIMIT_MAX,
          ),
          database,
        }),
    }),
    defineTool({
      name: CopilotToolName.GetPullRequests,
      description:
        "List every pull request on the assessment with its title, state, size, review tallies, and CI verdict. Use this to ground claims about what was submitted and how it fared in review.",
      inputSchema: copilotAssessmentInputSchema,
      execute: async (input) => {
        const { assessmentId } = await requireScope(input.assessmentId);
        return listAssessmentPullRequestViews({
          organizationId,
          actorUserId,
          assessmentId,
          database,
        });
      },
    }),
    defineTool({
      name: CopilotToolName.ListTurns,
      description:
        "Find prompts by filter (session, time, outcome, intent, path touched, plan mode, checks, a failed check after the agent finished). Each turn carries its `E:` key, a prompt preview and what it did, counted, paged by cursor. Read one with get_window.",
      inputSchema: listTurnsInputSchema,
      execute: async (
        input,
      ): Promise<CopilotTurnPage | CaptureQueryUnavailable> => {
        const { capture } = await requireCaptureView(input.assessmentId);
        if (capture.kind === CaptureQueryResultKind.Unavailable) return capture;
        const view = capture.value;
        const page = listTurns({
          view,
          filter: {
            agentSessionKey: input.agentSessionKey,
            from: parseToolTime(input.from),
            to: parseToolTime(input.to),
            outcomes: input.outcomes,
            intents: input.intents,
            pathTouched: input.pathTouched,
            planMode: input.planMode,
            verification: input.verification,
            failedVerificationAfter: input.failedVerificationAfter,
          },
          cursor: input.cursor,
          limit: clampLimit(
            input.limit,
            CAPTURE_QUERY_LIST_LIMIT_DEFAULT,
            CAPTURE_QUERY_LIST_LIMIT_MAX,
          ),
        });
        if (page.kind === CaptureQueryResultKind.Unavailable) return page;
        const { items, nextCursor, totalCount } = page.value;
        const bodies = await loadCaptureBodies({
          scopeId: view.scopeId,
          sha256s: items.map(({ promptSha256 }) => promptSha256),
          database,
        });
        const fitted = fitCaptureQueryPage({
          items: items.map(
            ({
              promptSha256,
              cursor: _cursor,
              startedAt,
              endedAt,
              ...item
            }) => ({
              ...item,
              startedAt: startedAt.toISOString(),
              endedAt: endedAt?.toISOString() ?? null,
              promptPreview: toPromptPreview(bodies, promptSha256),
            }),
          ),
          cursors: items.map(({ cursor }) => cursor),
          nextCursor,
          budgetChars: CAPTURE_TOOL_BUDGET_CHARS,
        });
        return {
          kind: CaptureQueryResultKind.Available,
          turns: fitted.items,
          nextCursor: fitted.nextCursor,
          totalCount,
        };
      },
    }),
    defineTool({
      name: CopilotToolName.GetWindow,
      description:
        "Read everything between two turns (fromTurnKey, toTurnKey) or two times (from, to): prompts, replies, tool calls, file changes, the candidate's commands, commits, and what the screen recording shows, each with its citation key. Use a cursor to read on.",
      inputSchema: getWindowInputSchema,
      execute: async (
        input,
      ): Promise<CopilotCaptureWindow | CaptureQueryUnavailable> => {
        const { capture } = await requireCaptureView(input.assessmentId);
        if (capture.kind === CaptureQueryResultKind.Unavailable) return capture;
        const view = capture.value;
        const rows = getWindow({
          view,
          range: toWindowRange(input),
          include: { observations: true },
          cursor: input.cursor,
        });
        const include = { patches: input.includePatches, checkOutput: true };
        // Rows past the row cap are never printed, so their bodies aren't loaded.
        const bodies = await loadCaptureBodies({
          scopeId: view.scopeId,
          sha256s: listCaptureWindowBodyHashes({
            rows: rows.slice(0, CAPTURE_QUERY_WINDOW_MAX_ROWS),
            include,
          }),
          database,
        });
        const rendered = renderCaptureRows({
          rows,
          bodies,
          budgetChars: CAPTURE_TOOL_BUDGET_CHARS,
          toTimeLabel: (at) => at.toISOString().slice(11, 19),
          include,
          intents: listTurnIntents(view),
        });
        return {
          kind: CaptureQueryResultKind.Available,
          date: rows[0]?.startedAt.toISOString().slice(0, 10) ?? null,
          text: rendered.text,
          truncated: rendered.truncated,
          nextCursor: rendered.nextCursor,
        };
      },
    }),
    defineTool({
      name: CopilotToolName.ListChanges,
      description:
        "List file changes, oldest first, optionally under one path. Each carries its `D:` key, who made it, its status and line counts, and the prompt of the turn that made it, paged by cursor. Read one with get_window.",
      inputSchema: listChangesInputSchema,
      execute: async (
        input,
      ): Promise<CopilotChangePage | CaptureQueryUnavailable> => {
        const { capture } = await requireCaptureView(input.assessmentId);
        if (capture.kind === CaptureQueryResultKind.Unavailable) return capture;
        const view = capture.value;
        const { items, nextCursor, totalCount } = listChanges({
          view,
          path: input.path,
          cursor: input.cursor,
          limit: clampLimit(
            input.limit,
            CAPTURE_QUERY_LIST_LIMIT_DEFAULT,
            CAPTURE_QUERY_LIST_LIMIT_MAX,
          ),
        });
        const bodies = await loadCaptureBodies({
          scopeId: view.scopeId,
          sha256s: items.flatMap(({ promptSha256 }) =>
            promptSha256 === null ? [] : [promptSha256],
          ),
          database,
        });
        const fitted = fitCaptureQueryPage({
          items: items.map(
            ({
              promptSha256,
              cursor: _cursor,
              proposedAt,
              resolvedAt,
              ...item
            }) => ({
              ...item,
              proposedAt: proposedAt?.toISOString() ?? null,
              resolvedAt: resolvedAt?.toISOString() ?? null,
              promptPreview: toPromptPreview(bodies, promptSha256),
            }),
          ),
          cursors: items.map(({ cursor }) => cursor),
          nextCursor,
          budgetChars: CAPTURE_TOOL_BUDGET_CHARS,
        });
        return {
          kind: CaptureQueryResultKind.Available,
          changes: fitted.items,
          nextCursor: fitted.nextCursor,
          totalCount,
        };
      },
    }),
    defineTool({
      name: CopilotToolName.ListPrompts,
      description: `List the candidate's prompts to the agent, oldest first, paged by cursor. Each carries its \`E:<eventId>\` key and timing gaps. ${LEGACY_TOOL_NOTE}`,
      inputSchema: copilotPageInputSchema,
      execute: async (input): Promise<CopilotPromptPage> => {
        const scope = await requireBehavioral(input.assessmentId);
        const prompts = await listWorkbenchPromptViews({
          assessmentId: scope.assessmentId,
          database,
        });
        const limit = clampLimit(
          input.limit,
          COPILOT_LIST_LIMIT_DEFAULT,
          COPILOT_LIST_LIMIT_MAX,
        );
        const offset =
          input.cursor === null
            ? 0
            : Math.max(0, Number.parseInt(input.cursor, 10) || 0);
        const page = prompts.slice(offset, offset + limit);
        const consumed = offset + page.length;
        return {
          prompts: page.map((prompt) => ({
            key: toReasoningEvidenceKey({
              kind: ReasoningEvidenceKind.SessionEvent,
              eventId: prompt.sessionEventId,
            }),
            prompt,
          })),
          nextCursor: consumed < prompts.length ? String(consumed) : null,
          totalCount: prompts.length,
        };
      },
    }),
    defineTool({
      name: CopilotToolName.ListAgentSessions,
      description:
        "List the agent sessions and sub-agents, each with its `S:` key, provider, sub-agent type, the turn that launched it, turn count, tokens and times. `transcriptSessions` lists the older workbench sessions whose ids get_transcript_window takes.",
      inputSchema: copilotAssessmentInputSchema,
      execute: async (input): Promise<CopilotAgentSessions> => {
        const { scope, capture } = await requireCaptureView(input.assessmentId);
        return {
          sessions:
            capture.kind === CaptureQueryResultKind.Available
              ? toCopilotCaptureSessions(capture.value)
              : capture,
          transcriptSessions: await listAgentSessions({
            assessmentId: scope.assessmentId,
            database,
          }),
        };
      },
    }),
    defineTool({
      name: CopilotToolName.GetTranscriptWindow,
      description: `Read a bounded, compacted window of one agent session's transcript by ordinal range. Each row carries its \`M:<sessionId>#<ordinal>\` key; edit bodies and successful tool output are collapsed. Get the session id from list_agent_sessions' transcriptSessions first. ${LEGACY_TOOL_NOTE}`,
      inputSchema: getTranscriptWindowInputSchema,
      execute: async (input) =>
        loadAssessmentTranscriptWindow({
          scope: await requireBehavioral(input.assessmentId),
          agentSessionId: input.agentSessionId,
          fromOrdinal: input.fromOrdinal,
          toOrdinal: input.toOrdinal,
          maxRows: COPILOT_TRANSCRIPT_WINDOW_MAX_ROWS,
          database,
        }),
    }),
    defineTool({
      name: CopilotToolName.ListTerminalCommands,
      description: `List the terminal commands the candidate's workbench ran, newest first, paged by cursor. Each carries its \`E:<eventId>\` key, exit code, and duration. Commands are secret-redacted at capture. ${LEGACY_TOOL_NOTE}`,
      inputSchema: copilotPageInputSchema,
      execute: async (input) => {
        const { assessmentId } = await requireBehavioral(input.assessmentId);
        const requestedPage =
          input.cursor === null
            ? 1
            : Math.max(1, Number.parseInt(input.cursor, 10) || 1);
        const result = await listBusinessWorkbenchTerminalCommands({
          organizationId,
          actorUserId,
          assessmentId,
          page: requestedPage,
          database,
        });
        return {
          commands: result.commands.map((command) => ({
            key: toReasoningEvidenceKey({
              kind: ReasoningEvidenceKind.SessionEvent,
              eventId: command.id,
            }),
            command: command.command,
            worktreeName: command.worktreeName,
            exitCode: command.exitCode,
            durationMs: command.durationMs,
            occurredAt: command.occurredAt.toISOString(),
          })),
          nextCursor:
            result.page < result.pageCount ? String(result.page + 1) : null,
          totalCount: result.totalCount,
        };
      },
    }),
    defineTool({
      name: CopilotToolName.ResolveEvidence,
      description:
        "Resolve a batch of evidence keys (`S:`, `E:`, `D:`, `R:`, `O:`, `C:`, `P:`, `T:`, or `M:` on older attempts) to compact one-line summaries of what each points at. Use this to confirm a key before citing it.",
      inputSchema: resolveEvidenceInputSchema,
      execute: async (input): Promise<CopilotEvidenceResolution[]> => {
        const { scope, capture } = await requireCaptureView(input.assessmentId);
        if (capture.kind === CaptureQueryResultKind.Available) {
          const resolved = await resolveEvidence({
            view: capture.value,
            keys: input.keys,
            database,
          });
          return resolved.map(summarizeResolvedEvidence);
        }
        const resolutions = await resolveAssessmentEvidence({
          assessmentId: scope.assessmentId,
          keys: input.keys,
          database,
        });
        return resolutions.map(summarizeAssessmentEvidence);
      },
    }),
    defineTool({
      name: CopilotToolName.SearchActivity,
      description:
        "Case-insensitively search the candidate's prompts, plans, agent replies, commands, commit messages and what the screen recording shows for a term. Each hit carries a citable key, the field it matched, its time and a snippet. Read around a hit with get_window.",
      inputSchema: searchActivityInputSchema,
      execute: async (input): Promise<CopilotSearchResults> => {
        const { scope, capture } = await requireCaptureView(input.assessmentId);
        if (capture.kind === CaptureQueryResultKind.Available) {
          const view = capture.value;
          const bodies = await loadCaptureBodies({
            scopeId: view.scopeId,
            sha256s: view.rows.turns.flatMap((turn) =>
              [
                turn.promptSha256,
                turn.planSha256,
                turn.finalReplySha256,
              ].filter((sha256): sha256 is string => sha256 !== null),
            ),
            database,
          });
          const results = searchCapture({
            view,
            bodies,
            query: input.query,
            limit: clampLimit(
              input.limit,
              CAPTURE_QUERY_SEARCH_LIMIT_DEFAULT,
              CAPTURE_QUERY_SEARCH_LIMIT_MAX,
            ),
          });
          const hits = results.hits.map(({ key, field, at, snippet }) => ({
            key,
            kind: COPILOT_CAPTURE_SEARCH_HIT_KINDS[field],
            field,
            at: at.toISOString(),
            snippet,
          }));
          // Hits carry no cursor, so ones past the budget are only reported as more.
          const fitted = fitCaptureQueryPage({
            items: hits,
            cursors: [],
            nextCursor: null,
            budgetChars: CAPTURE_TOOL_BUDGET_CHARS,
          });
          return {
            hits: fitted.items,
            truncated: results.truncated || fitted.items.length < hits.length,
          };
        }
        const [prompts, terminalPage] = await Promise.all([
          listWorkbenchPromptViews({
            assessmentId: scope.assessmentId,
            database,
          }),
          listBusinessWorkbenchTerminalCommands({
            organizationId,
            actorUserId,
            assessmentId: scope.assessmentId,
            page: 1,
            database,
          }),
        ]);
        return searchAssessmentActivity({
          scope,
          query: input.query,
          limit: clampLimit(
            input.limit,
            COPILOT_SEARCH_LIMIT_DEFAULT,
            COPILOT_SEARCH_LIMIT_MAX,
          ),
          prompts,
          terminalCommands: terminalPage.commands,
          database,
        });
      },
    }),
  ];
}
