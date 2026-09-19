import {
  RECRUITER_CHAT_LIST_LIMIT_DEFAULT,
  RECRUITER_CHAT_LIST_LIMIT_MAX,
  RECRUITER_CHAT_SEARCH_LIMIT_DEFAULT,
  RECRUITER_CHAT_SEARCH_LIMIT_MAX,
  RECRUITER_CHAT_TRANSCRIPT_WINDOW_MAX_ROWS,
} from "@/lib/constants/recruiter-chat";
import type { AssessmentStatus } from "@/lib/enums/assessments";
import {
  AssessmentDisclosureVersion,
  DashboardAudience,
} from "@/lib/enums/assessments";
import { RecruiterChatToolName } from "@/lib/enums/recruiter-chat";
import {
  ReasoningEvidenceKind,
  WorkbenchDisclosureKind,
} from "@/lib/enums/workbench";
import { hasBehavioralDisclosure } from "@/lib/helpers/assessments/has-behavioral-disclosure";
import { defineTool } from "@/lib/helpers/recruiter-chat/define-tool";
import { toReasoningEvidenceKey } from "@/lib/helpers/workbench/to-reasoning-evidence-key";
import {
  getAssessmentOverviewInputSchema,
  getHumanReviewInputSchema,
  getPullRequestsInputSchema,
  getReasoningGraphInputSchema,
  getTranscriptWindowInputSchema,
  listAgentSessionsInputSchema,
  recruiterChatPageInputSchema,
  resolveEvidenceInputSchema,
  searchActivityInputSchema,
} from "@/lib/schemas";
import type { ToolDefinition } from "@/lib/types/ai";
import type {
  AssessmentChatOverview,
  AssessmentChatPromptPage,
  AssessmentChatReasoningGraph,
} from "@/lib/types/recruiter-chat";
import type { WorkbenchPromptView } from "@/lib/types/workbench";
import { dbRead, type DbOrTransaction } from "@/server/db/client";
import { loadAssessmentHumanReview } from "@/server/services/assessments/load-human-review";
import { loadBusinessAssessment } from "@/server/services/assessments/load-assessment";
import { loadBusinessAssessmentDashboard } from "@/server/services/assessment-activity/load-assessment-dashboard";
import { listAssessmentPullRequestViews } from "@/server/services/assessment-activity/list-pull-requests";
import {
  listAssessmentCommitPage,
  loadAssessmentTranscriptWindow,
  resolveAssessmentEvidence,
  searchAssessmentActivity,
} from "@/server/services/recruiter-chat/helpers";
import { listAgentSessions } from "@/server/services/workbench/list-agent-sessions";
import { listBusinessWorkbenchTerminalCommands } from "@/server/services/workbench/list-business-workbench-terminal-commands";
import { loadLatestReasoningSnapshot } from "@/server/services/workbench/load-latest-reasoning-snapshot";
import { loadWorkbenchDisclosure } from "@/server/services/workbench/load-workbench-disclosure";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

// The closure carries the assessment, org, and actor, so no tool takes an id as
// input and the model can never address another record. Disclosure gates which
// tools exist at all: the V2 workbench tools are absent on a V1 assessment.
type BuildAssessmentToolsInput = {
  organizationId: string;
  actorUserId: string;
  assessmentId: string;
  assessmentStatus: AssessmentStatus;
  disclosureVersion: AssessmentDisclosureVersion;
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
  assessmentId: string,
  assessmentStatus: AssessmentStatus,
  database: DbOrTransaction,
): Promise<WorkbenchPromptView[]> {
  const disclosure = await loadWorkbenchDisclosure({
    assessmentId,
    audience: DashboardAudience.Business,
    status: assessmentStatus,
    database,
  });
  return disclosure.kind === WorkbenchDisclosureKind.Available
    ? disclosure.prompts
    : [];
}

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

/** The read-only tools the chat model may call over one assessment, gated by disclosure. */
export function buildAssessmentTools({
  organizationId,
  actorUserId,
  assessmentId,
  assessmentStatus,
  disclosureVersion,
  database = dbRead,
}: BuildAssessmentToolsInput): ToolDefinition[] {
  const baseTools: ToolDefinition[] = [
    defineTool({
      name: RecruiterChatToolName.GetAssessmentOverview,
      description:
        "Get the assessment's headline facts: brief title and version, status, candidate, due date, milestone timestamps, activity metrics, and counts of commits, pull requests, prompts, and agent sessions. Call this first to orient before drilling in.",
      inputSchema: getAssessmentOverviewInputSchema,
      execute: async (): Promise<AssessmentChatOverview> => {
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
          (dashboard.disclosureVersion === AssessmentDisclosureVersion.V2 ||
            dashboard.disclosureVersion === AssessmentDisclosureVersion.V3) &&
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
      name: RecruiterChatToolName.ListCommits,
      description:
        "List the assessment repository's commits, newest first, paged by cursor. Each carries its `C:<sha>` key, one-line summary, additions and deletions, and whether it was candidate-authored or baseline (template) rather than real work.",
      inputSchema: recruiterChatPageInputSchema,
      execute: (input) =>
        listAssessmentCommitPage({
          assessmentId,
          cursor: input.cursor,
          limit: clampLimit(
            input.limit,
            RECRUITER_CHAT_LIST_LIMIT_DEFAULT,
            RECRUITER_CHAT_LIST_LIMIT_MAX,
          ),
          database,
        }),
    }),
    defineTool({
      name: RecruiterChatToolName.GetPullRequests,
      description:
        "List every pull request on the assessment with its title, state, size, review tallies, and CI verdict. Use this to ground claims about what was submitted and how it fared in review.",
      inputSchema: getPullRequestsInputSchema,
      execute: () =>
        listAssessmentPullRequestViews({
          organizationId,
          actorUserId,
          assessmentId,
          database,
        }),
    }),
    defineTool({
      name: RecruiterChatToolName.GetHumanReview,
      description:
        "Get the pinned rubric and every reviewer's scores and comments for the assessment, plus the weighted means. Cite this verbatim when asked what the human review says; never invent a score.",
      inputSchema: getHumanReviewInputSchema,
      execute: () =>
        loadAssessmentHumanReview({
          organizationId,
          actorUserId,
          assessmentId,
          database,
        }),
    }),
  ];

  if (!hasBehavioralDisclosure(disclosureVersion)) return baseTools;

  const workbenchTools: ToolDefinition[] = [
    defineTool({
      name: RecruiterChatToolName.ListPrompts,
      description:
        "List the candidate's prompts to the agent, oldest first, paged by cursor. Each carries its `E:<eventId>` key, timing gaps, and any advisory quality score. Use this to trace how the candidate directed the agent over time.",
      inputSchema: recruiterChatPageInputSchema,
      execute: async (input): Promise<AssessmentChatPromptPage> => {
        const prompts = await loadDisclosedPrompts(
          assessmentId,
          assessmentStatus,
          database,
        );
        const limit = clampLimit(
          input.limit,
          RECRUITER_CHAT_LIST_LIMIT_DEFAULT,
          RECRUITER_CHAT_LIST_LIMIT_MAX,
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
      name: RecruiterChatToolName.ListAgentSessions,
      description:
        "List the assessment's agent sessions with their titles, turn counts, token totals, and timestamps. Use a session's id to fetch a transcript window with get_transcript_window.",
      inputSchema: listAgentSessionsInputSchema,
      execute: () => listAgentSessions({ assessmentId, database }),
    }),
    defineTool({
      name: RecruiterChatToolName.GetTranscriptWindow,
      description:
        "Read a bounded, compacted window of one agent session's transcript by ordinal range. Each row carries its `M:<sessionId>#<ordinal>` key; edit bodies and successful tool output are collapsed. Get the session id from list_agent_sessions first.",
      inputSchema: getTranscriptWindowInputSchema,
      execute: (input) =>
        loadAssessmentTranscriptWindow({
          assessmentId,
          agentSessionId: input.agentSessionId,
          fromOrdinal: input.fromOrdinal,
          toOrdinal: input.toOrdinal,
          maxRows: RECRUITER_CHAT_TRANSCRIPT_WINDOW_MAX_ROWS,
          database,
        }),
    }),
    defineTool({
      name: RecruiterChatToolName.ListTerminalCommands,
      description:
        "List the terminal commands the candidate's workbench ran, newest first, paged by cursor. Each carries its `E:<eventId>` key, exit code, and duration. Commands are secret-redacted at capture.",
      inputSchema: recruiterChatPageInputSchema,
      execute: async (input) => {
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
      name: RecruiterChatToolName.GetReasoningGraph,
      description:
        "Get the latest reasoning-graph snapshot: nodes (each with an intent, confidence, and cited evidence keys), edges, and open threads. Pass includeNarrative to also get the prose summary. Returns a note when no graph has been computed yet.",
      inputSchema: getReasoningGraphInputSchema,
      execute: async (
        input,
      ): Promise<AssessmentChatReasoningGraph | { message: string }> => {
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
      name: RecruiterChatToolName.ResolveEvidence,
      description:
        "Resolve a batch of `E:`, `M:`, or `C:` evidence keys to compact one-line summaries of what each points at. Use this to confirm a key before citing it.",
      inputSchema: resolveEvidenceInputSchema,
      execute: (input) =>
        resolveAssessmentEvidence({
          assessmentId,
          keys: input.keys,
          database,
        }),
    }),
    defineTool({
      name: RecruiterChatToolName.SearchActivity,
      description:
        "Case-insensitively search the assessment's commit messages, prompts, terminal commands, and reasoning nodes for a term. Each hit carries a resolvable key and a snippet. Use this to locate where something happened before reading it in detail.",
      inputSchema: searchActivityInputSchema,
      execute: async (input) => {
        const [prompts, snapshot, terminalPage] = await Promise.all([
          loadDisclosedPrompts(assessmentId, assessmentStatus, database),
          loadLatestReasoningSnapshot({ assessmentId, database }),
          listBusinessWorkbenchTerminalCommands({
            organizationId,
            actorUserId,
            assessmentId,
            page: 1,
            database,
          }),
        ]);
        return searchAssessmentActivity({
          assessmentId,
          query: input.query,
          limit: clampLimit(
            input.limit,
            RECRUITER_CHAT_SEARCH_LIMIT_DEFAULT,
            RECRUITER_CHAT_SEARCH_LIMIT_MAX,
          ),
          prompts,
          reasoningNodes: snapshot?.nodes ?? [],
          terminalCommands: terminalPage.commands,
          database,
        });
      },
    }),
  ];

  return [...baseTools, ...workbenchTools];
}
