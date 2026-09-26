import { ASSESSMENT_TERMINAL_STATUSES } from "@/lib/constants/assessments";
import {
  COPILOT_BRIEF_BODY_MAX_CHARS,
  COPILOT_LEAD_NOTE_SNIPPET_MAX_CHARS,
} from "@/lib/constants/copilot";
import { LEAD_STATUS_LABELS } from "@/lib/constants/leads";
import { CopilotToolName } from "@/lib/enums/copilot";
import { LeadTimelineEntryKind } from "@/lib/enums/leads";
import { defineTool } from "@/lib/helpers/copilot/define-tool";
import {
  copilotBriefInputSchema,
  copilotLeadInputSchema,
  getRolePipelineInputSchema,
  listBriefsInputSchema,
  listRolesInputSchema,
} from "@/lib/schemas";
import type { ToolDefinition } from "@/lib/types/ai";
import type {
  CopilotBriefDetail,
  CopilotBriefRow,
  CopilotLeadDetail,
  CopilotLeadTimelineRow,
  CopilotRolePipeline,
  CopilotRoleRow,
} from "@/lib/types/copilot";
import type { LeadTimelineEntry } from "@/lib/types/leads";
import { dbRead, type DbOrTransaction } from "@/server/db/client";
import { listBriefs } from "@/server/services/assessment-briefs/list-briefs";
import { loadBrief } from "@/server/services/assessment-briefs/load-brief";
import { listLeadAssessments } from "@/server/services/assessments/list-lead-assessments";
import { loadLeadDetail } from "@/server/services/leads/load-lead-detail";
import { listRoles } from "@/server/services/roles/list-roles";
import { loadRoleBoard } from "@/server/services/roles/load-role-board";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

// `now` is the turn's one clock, so days-in-stage agrees across every read in a turn.
type BuildWorkspaceToolsInput = {
  organizationId: string;
  actorUserId: string;
  now: Date;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Calls are left out: a call is a scheduling record, not a move the model needs to
// reason about, and its controls have no sentence form.
/** One lead-history entry as a line of text, or null when it has none. */
function toTimelineRow(entry: LeadTimelineEntry): CopilotLeadTimelineRow | null {
  const base = {
    occurredAt: entry.occurredAt.toISOString(),
    actorName: entry.actorName,
  };
  switch (entry.kind) {
    case LeadTimelineEntryKind.Created:
      return { ...base, text: `Added at ${entry.stageName ?? "a deleted stage"}` };
    case LeadTimelineEntryKind.StageChanged:
      return {
        ...base,
        text: `Moved from ${entry.fromStageName ?? "a deleted stage"} to ${entry.toStageName ?? "a deleted stage"}`,
      };
    case LeadTimelineEntryKind.StatusChanged:
      return {
        ...base,
        text: `Marked ${LEAD_STATUS_LABELS[entry.status]} at ${entry.stageName ?? "a deleted stage"}`,
      };
    case LeadTimelineEntryKind.Call:
      return null;
  }
}

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// These reads exist to find a proposal's target ids; each projects the page's payload
// down to what the model needs, since the pages carry far more than a tool result fits.
/** The read-only tools over the workspace's roles, leads and briefs. */
export function buildWorkspaceTools({
  organizationId,
  actorUserId,
  now,
  database = dbRead,
}: BuildWorkspaceToolsInput): ToolDefinition<CopilotToolName>[] {
  return [
    defineTool({
      name: CopilotToolName.ListRoles,
      description:
        "List this workspace's roles with their status, category, stage count and active lead count, newest first. Pass a status to see only open or closed roles.",
      inputSchema: listRolesInputSchema,
      execute: async (input): Promise<CopilotRoleRow[]> => {
        const roles = await listRoles({ organizationId, actorUserId, database });
        return roles
          .filter((entry) => input.status === null || entry.status === input.status)
          .map((entry) => ({
            roleId: entry.id,
            name: entry.name,
            category: entry.category,
            status: entry.status,
            stageCount: entry.stageCount,
            activeLeadCount: entry.activeLeadCount,
            createdAt: entry.createdAt.toISOString(),
          }));
      },
    }),
    defineTool({
      name: CopilotToolName.GetRolePipeline,
      description:
        "Read one role's stages in board order, each with its id and the active leads standing in it and how many days they have been there. Use it to find a lead's id or a stage's id before proposing a move. Pass stalledForDays to see only leads stuck at least that long.",
      inputSchema: getRolePipelineInputSchema,
      execute: async (input): Promise<CopilotRolePipeline> => {
        const board = await loadRoleBoard({
          organizationId,
          actorUserId,
          roleId: input.roleId,
          now,
          database,
        });
        return {
          roleId: board.role.id,
          name: board.role.name,
          status: board.role.status,
          stages: board.stages.map((stage) => ({
            stageId: stage.id,
            name: stage.name,
            kind: stage.kind,
            leads: stage.leads
              .filter(
                (entry) =>
                  input.stalledForDays === null ||
                  entry.daysInStage >= input.stalledForDays,
              )
              .map((entry) => ({
                leadId: entry.leadId,
                candidateProfileId: entry.candidate.candidateProfileId,
                candidateName: entry.candidate.name,
                daysInStage: entry.daysInStage,
              })),
          })),
        };
      },
    }),
    defineTool({
      name: CopilotToolName.GetLead,
      description:
        "Read one lead, a candidate in one role: its stage and status, every stage of the role with ids, its history, recent notes, and assessments still in progress.",
      inputSchema: copilotLeadInputSchema,
      execute: async (input): Promise<CopilotLeadDetail> => {
        const [detail, assessments] = await Promise.all([
          loadLeadDetail({
            organizationId,
            actorUserId,
            leadId: input.leadId,
            now,
            database,
          }),
          listLeadAssessments({
            organizationId,
            actorUserId,
            leadId: input.leadId,
            database,
          }),
        ]);
        return {
          leadId: detail.lead.leadId,
          roleId: detail.lead.roleId,
          roleName: detail.lead.roleName,
          candidateProfileId: detail.candidate.candidateProfileId,
          candidateName: detail.candidate.name,
          headline: detail.candidate.headline,
          status: detail.lead.status,
          currentStage: {
            stageId: detail.lead.currentStage.id,
            name: detail.lead.currentStage.name,
          },
          stages: detail.stages.map((stage) => ({
            stageId: stage.id,
            name: stage.name,
          })),
          daysInStage: detail.lead.daysInStage,
          timeline: detail.timeline.flatMap((entry) => toTimelineRow(entry) ?? []),
          notes: detail.notes.map((note) => ({
            authorName: note.authorName,
            createdAt: note.createdAt.toISOString(),
            body: note.body.slice(0, COPILOT_LEAD_NOTE_SNIPPET_MAX_CHARS),
          })),
          openAssessments: assessments
            .filter((entry) => !ASSESSMENT_TERMINAL_STATUSES.includes(entry.status))
            .map((entry) => ({
              assessmentId: entry.id,
              briefTitle: entry.briefTitle,
              status: entry.status,
              dueAt: entry.dueAt?.toISOString() ?? null,
            })),
        };
      },
    }),
    defineTool({
      name: CopilotToolName.ListBriefs,
      description:
        "List this workspace's assessment briefs with their status, time budget, deadline and how many times each has been issued. Only an active brief can be issued. Pass a status to filter.",
      inputSchema: listBriefsInputSchema,
      execute: async (input): Promise<CopilotBriefRow[]> => {
        const briefs = await listBriefs({ organizationId, actorUserId, database });
        return briefs
          .filter((entry) => input.status === null || entry.status === input.status)
          .map((entry) => ({
            briefId: entry.id,
            title: entry.title,
            status: entry.status,
            expectedHours: entry.expectedHours,
            deadlineDays: entry.deadlineDays,
            issuedCount: entry.issuedCount,
            liveCount: entry.liveCount,
          }));
      },
    }),
    defineTool({
      name: CopilotToolName.GetBrief,
      description:
        "Read one assessment brief: its status, time budget, deadline, the start of its body and its rubric headings.",
      inputSchema: copilotBriefInputSchema,
      execute: async (input): Promise<CopilotBriefDetail> => {
        const detail = await loadBrief({
          organizationId,
          actorUserId,
          briefId: input.briefId,
          database,
        });
        return {
          briefId: detail.brief.id,
          title: detail.brief.title,
          status: detail.brief.status,
          expectedHours: detail.brief.expectedHours,
          deadlineDays: detail.brief.deadlineDays,
          body: detail.body.slice(0, COPILOT_BRIEF_BODY_MAX_CHARS),
          bodyTruncated: detail.body.length > COPILOT_BRIEF_BODY_MAX_CHARS,
          rubricHeadings: detail.criteria.map((criterion) => criterion.title),
        };
      },
    }),
  ];
}
