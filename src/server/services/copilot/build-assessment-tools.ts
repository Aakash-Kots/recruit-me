import {
  COPILOT_LIST_LIMIT_DEFAULT,
  COPILOT_LIST_LIMIT_MAX,
  COPILOT_SEARCH_LIMIT_DEFAULT,
  COPILOT_SEARCH_LIMIT_MAX,
  COPILOT_TRANSCRIPT_WINDOW_MAX_ROWS,
} from "@/lib/constants/copilot";
import {
  AssessmentDisclosureVersion,
  DashboardAudience,
} from "@/lib/enums/assessments";
import { CopilotToolName } from "@/lib/enums/copilot";
import {
  ReasoningEvidenceKind,
  WorkbenchDisclosureKind,
} from "@/lib/enums/workbench";
import { defineTool } from "@/lib/helpers/copilot/define-tool";
import { toReasoningEvidenceKey } from "@/lib/helpers/workbench/to-reasoning-evidence-key";
import {
  copilotAssessmentInputSchema,
  copilotPageInputSchema,
  getReasoningGraphInputSchema,
  getTranscriptWindowInputSchema,
  resolveEvidenceInputSchema,
  searchActivityInputSchema,
} from "@/lib/schemas";
import type { ToolDefinition } from "@/lib/types/ai";
import type {
  CopilotAssessmentScope,
  CopilotOverview,
  CopilotPromptPage,
  CopilotReasoningGraph,
} from "@/lib/types/copilot";
import type { WorkbenchPromptView } from "@/lib/types/workbench";
import { dbRead, type DbOrTransaction } from "@/server/db/client";
import { loadAssessmentHumanReview } from "@/server/services/assessments/load-human-review";
import { loadBusinessAssessment } from "@/server/services/assessments/load-assessment";
import { loadBusinessAssessmentDashboard } from "@/server/services/assessment-activity/load-assessment-dashboard";
import { listAssessmentPullRequestViews } from "@/server/services/assessment-activity/list-pull-requests";
import {
  listAssessmentCommitPage,
  loadAssessmentTranscriptWindow,
  requireBehavioralScope,
  requireCopilotAssessment,
  resolveAssessmentEvidence,
  searchAssessmentActivity,
} from "@/server/services/copilot/helpers";
import { listAgentSessions } from "@/server/services/workbench/list-agent-sessions";
import { listBusinessWorkbenchTerminalCommands } from "@/server/services/workbench/list-business-workbench-terminal-commands";
import { loadLatestReasoningSnapshot } from "@/server/services/workbench/load-latest-reasoning-snapshot";
import { loadWorkbenchDisclosure } from "@/server/services/workbench/load-workbench-disclosure";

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

// The workbench disclosure is a version-tagged union; its prompts, sessions, and
// reasoning are present only on the Available arm, empty otherwise.
/** The disclosed prompts for the assessment, or an empty list when none are available. */
async function loadDisclosedPrompts(
  scope: CopilotAssessmentScope,
  database: DbOrTransaction,
): Promise<WorkbenchPromptView[]> {
  const disclosure = await loadWorkbenchDisclosure({
    assessmentId: scope.assessmentId,
    audience: DashboardAudience.Business,
    status: scope.status,
    database,
  });
  return disclosure.kind === WorkbenchDisclosureKind.Available
    ? disclosure.prompts
    : [];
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
  const requireScope = (assessmentId: string): Promise<CopilotAssessmentScope> =>
    requireCopilotAssessment({ organizationId, assessmentId, database });
  const requireBehavioral = async (
    assessmentId: string,
  ): Promise<CopilotAssessmentScope> => {
    const scope = await requireScope(assessmentId);
    requireBehavioralScope(scope);
    return scope;
  };

  return [
    defineTool({
      name: CopilotToolName.GetAssessmentOverview,
      description:
        "Get the assessment's headline facts: brief title and version, status, candidate, due date, milestone timestamps, activity metrics, and counts of commits, pull requests, prompts, and agent sessions. Call this first to orient before drilling in.",
      inputSchema: copilotAssessmentInputSchema,
      execute: async (input): Promise<CopilotOverview> => {
        const { assessmentId } = await requireScope(input.assessmentId);
        const [detail, dashboard] = await Promise.all([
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
        ]);

        const workbenchMetrics =
          dashboard.disclosureVersion !== AssessmentDisclosureVersion.V1 &&
          dashboard.workbench.kind === WorkbenchDisclosureKind.Available
            ? dashboard.workbench.metrics
            : null;

        return {
          title: detail.briefTitle,
          briefVersion: detail.briefVersion,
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
            prompts: workbenchMetrics?.promptCount ?? 0,
            agentSessions: workbenchMetrics?.sessionCount ?? 0,
          },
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
      name: CopilotToolName.GetHumanReview,
      description:
        "Get the pinned rubric and every reviewer's scores and comments for the assessment, plus the weighted means. Cite this verbatim when asked what the human review says; never invent a score.",
      inputSchema: copilotAssessmentInputSchema,
      execute: async (input) => {
        const { assessmentId } = await requireScope(input.assessmentId);
        return loadAssessmentHumanReview({
          organizationId,
          actorUserId,
          assessmentId,
          database,
        });
      },
    }),
    defineTool({
      name: CopilotToolName.ListPrompts,
      description:
        "List the candidate's prompts to the agent, oldest first, paged by cursor. Each carries its `E:<eventId>` key, timing gaps, and any advisory quality score. Use this to trace how the candidate directed the agent over time.",
      inputSchema: copilotPageInputSchema,
      execute: async (input): Promise<CopilotPromptPage> => {
        const scope = await requireBehavioral(input.assessmentId);
        const prompts = await loadDisclosedPrompts(scope, database);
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
        "List the assessment's agent sessions with their titles, turn counts, token totals, and timestamps. Use a session's id to fetch a transcript window with get_transcript_window.",
      inputSchema: copilotAssessmentInputSchema,
      execute: async (input) => {
        const { assessmentId } = await requireBehavioral(input.assessmentId);
        return listAgentSessions({ assessmentId, database });
      },
    }),
    defineTool({
      name: CopilotToolName.GetTranscriptWindow,
      description:
        "Read a bounded, compacted window of one agent session's transcript by ordinal range. Each row carries its `M:<sessionId>#<ordinal>` key; edit bodies and successful tool output are collapsed. Get the session id from list_agent_sessions first.",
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
      description:
        "List the terminal commands the candidate's workbench ran, newest first, paged by cursor. Each carries its `E:<eventId>` key, exit code, and duration. Commands are secret-redacted at capture.",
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
      name: CopilotToolName.GetReasoningGraph,
      description:
        "Get the latest reasoning-graph snapshot: nodes (each with an intent, confidence, and cited evidence keys), edges, and open threads. Pass includeNarrative to also get the prose summary. Returns a note when no graph has been computed yet.",
      inputSchema: getReasoningGraphInputSchema,
      execute: async (
        input,
      ): Promise<CopilotReasoningGraph | { message: string }> => {
        const { assessmentId } = await requireBehavioral(input.assessmentId);
        const snapshot = await loadLatestReasoningSnapshot({
          assessmentId,
          database,
        });
        if (snapshot === null) {
          return {
            message:
              "No reasoning graph has been computed for this assessment yet.",
          };
        }
        return {
          nodes: snapshot.nodes.map((node) => ({
            id: node.id,
            kind: node.kind,
            title: node.title,
            summary: node.summary,
            startedAt: node.startedAt,
            endedAt: node.endedAt,
            confidence: node.confidence,
            evidenceKeys: node.evidence.map(toReasoningEvidenceKey),
          })),
          edges: snapshot.edges,
          narrative: input.includeNarrative === true ? snapshot.narrative : null,
          openThreads: snapshot.openThreads,
          asOf: snapshot.asOf,
          isFinal: snapshot.isFinal,
        };
      },
    }),
    defineTool({
      name: CopilotToolName.ResolveEvidence,
      description:
        "Resolve a batch of `E:`, `M:`, or `C:` evidence keys to compact one-line summaries of what each points at. Use this to confirm a key before citing it.",
      inputSchema: resolveEvidenceInputSchema,
      execute: async (input) =>
        resolveAssessmentEvidence({
          scope: await requireBehavioral(input.assessmentId),
          keys: input.keys,
          database,
        }),
    }),
    defineTool({
      name: CopilotToolName.SearchActivity,
      description:
        "Case-insensitively search the assessment's commit messages, prompts, terminal commands, and reasoning nodes for a term. Each hit carries a resolvable key and a snippet. Use this to locate where something happened before reading it in detail.",
      inputSchema: searchActivityInputSchema,
      execute: async (input) => {
        const scope = await requireBehavioral(input.assessmentId);
        const [prompts, snapshot, terminalPage] = await Promise.all([
          loadDisclosedPrompts(scope, database),
          loadLatestReasoningSnapshot({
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
          reasoningNodes: snapshot?.nodes ?? [],
          terminalCommands: terminalPage.commands,
          database,
        });
      },
    }),
  ];
}
