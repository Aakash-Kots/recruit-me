import { and, eq, notInArray } from "drizzle-orm";
import {
  ASSESSMENT_INVITATION_DEFAULT_EXPIRY_DAYS,
  ASSESSMENT_STATUS_LABELS,
  ASSESSMENT_TERMINAL_STATUSES,
} from "@/lib/constants/assessments";
import { LEAD_STATUS_LABELS } from "@/lib/constants/leads";
import { ORGANIZATION_MANAGER_ROLES } from "@/lib/constants/organizations";
import { ROLE_CATEGORY_LABELS } from "@/lib/constants/roles";
import {
  AssessmentBriefStatus,
  AssessmentFormat,
  AssessmentStatus,
} from "@/lib/enums/assessments";
import { CopilotActionKind, CopilotToolName } from "@/lib/enums/copilot";
import { LeadStatus } from "@/lib/enums/leads";
import { RoleStatus } from "@/lib/enums/roles";
import {
  AssessmentAlreadyOpenError,
  AssessmentDueBeforeInvitationExpiryError,
  AssessmentInvalidTransitionError,
  BriefNotActiveError,
  BriefNotFoundError,
} from "@/lib/errors/assessments";
import {
  CopilotActionNoChangeError,
  CopilotEntityNotFoundError,
} from "@/lib/errors/copilot";
import {
  LeadAlreadyInRoleError,
  LeadCandidateNotSearchableError,
  LeadNotFoundError,
} from "@/lib/errors/leads";
import { RoleClosedError, RoleNotFoundError } from "@/lib/errors/roles";
import { assertTimedBriefIssuable } from "@/lib/helpers/assessments/assert-timed-brief-issuable";
import { toAssessmentFormat } from "@/lib/helpers/assessments/to-assessment-format";
import { defineTool } from "@/lib/helpers/copilot/define-tool";
import { toLeadStatus } from "@/lib/helpers/leads/to-lead-status";
import { guessRoleCategory } from "@/lib/helpers/roles/guess-role-category";
import {
  addLeadNoteInputSchema,
  copilotAssessmentInputSchema,
  createRoleInputSchema,
  issueAssessmentInputSchema,
  setLeadStatusInputSchema,
  shortlistCandidateInputSchema,
  updateRoleInputSchema,
  type CopilotActionInput,
  type CopilotActionPreview,
} from "@/lib/schemas";
import type { ToolDefinition } from "@/lib/types/ai";
import type { CopilotProposalResult } from "@/lib/types/copilot";
import { db, type DbOrTransaction } from "@/server/db/client";
import {
  assessment,
  candidateProfile,
  lead,
  role,
  user,
} from "@/server/db/schema";
import type { Lead } from "@/server/db/types";
import { findBriefForOrganization } from "@/server/services/assessment-briefs/helpers";
import { loadBusinessAssessment } from "@/server/services/assessments/load-assessment";
import { proposeCopilotAction } from "@/server/services/copilot/propose-copilot-action";
import { assertOrganizationRole } from "@/server/services/organizations/assert-organization-role";
import { findRoleForOrganization } from "@/server/services/roles/helpers";
import { loadRoleSettings } from "@/server/services/roles/load-role-settings";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

// `threadId` and `now` pin every proposal to this turn's tool rows and its clock.
type BuildActionToolsInput = {
  organizationId: string;
  actorUserId: string;
  threadId: string;
  now: Date;
  database?: DbOrTransaction;
};

// What a preflight hands on once the change has been checked.
type ActionDraft = {
  callId: string;
  input: CopilotActionInput;
  preview: CopilotActionPreview;
  summary: string;
};

type ReadLeadTargetInput = {
  organizationId: string;
  leadId: string;
  database: DbOrTransaction;
};

// A lead with the names every lead card is labelled with.
type LeadTarget = {
  lead: Lead;
  candidateName: string;
  roleName: string;
  roleStatus: string;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** One lead of a workspace with its candidate and role names, or a not-found error. */
async function readLeadTarget({
  organizationId,
  leadId,
  database,
}: ReadLeadTargetInput): Promise<LeadTarget> {
  const [row] = await database
    .select({
      lead,
      candidateName: user.name,
      roleName: role.name,
      roleStatus: role.status,
    })
    .from(lead)
    .innerJoin(candidateProfile, eq(candidateProfile.id, lead.candidateProfileId))
    .innerJoin(user, eq(user.id, candidateProfile.userId))
    .innerJoin(role, eq(role.id, lead.roleId))
    .where(and(eq(lead.id, leadId), eq(lead.organizationId, organizationId)))
    .limit(1);
  if (row === undefined) throw new LeadNotFoundError();
  return row;
}

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Each preflight is advice: it refuses what the service would refuse so the model can
// explain it on the spot, but the service re-checks everything on confirm.
/** The proposal tools: each checks a change and stores it pending the recruiter's confirm. */
export function buildActionTools({
  organizationId,
  actorUserId,
  threadId,
  now,
  database = db,
}: BuildActionToolsInput): ToolDefinition<CopilotToolName>[] {
  const propose = (draft: ActionDraft): Promise<CopilotProposalResult> =>
    proposeCopilotAction({
      organizationId,
      actorUserId,
      threadId,
      now,
      database,
      ...draft,
    });
  const readLead = (leadId: string): Promise<LeadTarget> =>
    readLeadTarget({ organizationId, leadId, database });

  return [
    defineTool({
      name: CopilotToolName.SetLeadStatus,
      description:
        "Propose recording a lead's outcome (hired, rejected, withdrawn) or reopening it as active. Nothing changes until the recruiter confirms the card.",
      inputSchema: setLeadStatusInputSchema,
      execute: async (input, context) => {
        const target = await readLead(input.leadId);
        const fromStatus = toLeadStatus(target.lead.status);
        if (fromStatus === input.status) {
          throw new CopilotActionNoChangeError(
            `${target.candidateName} is already ${LEAD_STATUS_LABELS[input.status].toLowerCase()}`,
          );
        }
        return propose({
          callId: context.callId,
          input: {
            kind: CopilotActionKind.SetLeadStatus,
            leadId: input.leadId,
            status: input.status,
          },
          preview: {
            kind: CopilotActionKind.SetLeadStatus,
            candidateName: target.candidateName,
            roleName: target.roleName,
            fromStatus,
            toStatus: input.status,
          },
          summary:
            input.status === LeadStatus.Active
              ? `Reopen ${target.candidateName} on ${target.roleName}`
              : `Mark ${target.candidateName} as ${LEAD_STATUS_LABELS[input.status].toLowerCase()} on ${target.roleName}`,
        });
      },
    }),
    defineTool({
      name: CopilotToolName.AddLeadNote,
      description:
        "Propose writing a note on a lead, in the recruiter's name. Nothing is written until the recruiter confirms the card.",
      inputSchema: addLeadNoteInputSchema,
      execute: async (input, context) => {
        const target = await readLead(input.leadId);
        return propose({
          callId: context.callId,
          input: {
            kind: CopilotActionKind.AddLeadNote,
            leadId: input.leadId,
            body: input.body,
          },
          preview: {
            kind: CopilotActionKind.AddLeadNote,
            candidateName: target.candidateName,
            roleName: target.roleName,
            body: input.body,
          },
          summary: `Add a note on ${target.candidateName} for ${target.roleName}`,
        });
      },
    }),
    defineTool({
      name: CopilotToolName.CreateRole,
      description:
        "Propose opening a new role. Leave category null to have it guessed from the name. Nothing is created until the recruiter confirms the card.",
      inputSchema: createRoleInputSchema,
      execute: async (input, context) => {
        const category = input.category ?? guessRoleCategory(input.name);
        return propose({
          callId: context.callId,
          input: {
            kind: CopilotActionKind.CreateRole,
            name: input.name,
            description: input.description,
            category,
          },
          preview: {
            kind: CopilotActionKind.CreateRole,
            name: input.name,
            description: input.description,
            category,
            categoryGuessed: input.category === null,
          },
          summary: `Create the ${ROLE_CATEGORY_LABELS[category]} role ${input.name}`,
        });
      },
    }),
    defineTool({
      name: CopilotToolName.ShortlistCandidate,
      description:
        "Propose putting a candidate into an open role as a new lead. The role must already exist. Nothing is created until the recruiter confirms the card.",
      inputSchema: shortlistCandidateInputSchema,
      execute: async (input, context) => {
        const roleRow = await findRoleForOrganization({
          organizationId,
          roleId: input.roleId,
          database,
        });
        if (roleRow === null) throw new RoleNotFoundError();
        if (roleRow.status !== RoleStatus.Open) throw new RoleClosedError();

        const [candidate] = await database
          .select({
            name: user.name,
            isSearchable: candidateProfile.isSearchable,
          })
          .from(candidateProfile)
          .innerJoin(user, eq(user.id, candidateProfile.userId))
          .where(eq(candidateProfile.id, input.candidateProfileId))
          .limit(1);
        if (candidate === undefined) throw new CopilotEntityNotFoundError();
        if (!candidate.isSearchable) throw new LeadCandidateNotSearchableError();

        const existingLeads = await database
          .select({
            roleId: lead.roleId,
            roleName: role.name,
            status: lead.status,
          })
          .from(lead)
          .innerJoin(role, eq(role.id, lead.roleId))
          .where(
            and(
              eq(lead.organizationId, organizationId),
              eq(lead.candidateProfileId, input.candidateProfileId),
            ),
          );
        if (existingLeads.some((entry) => entry.roleId === roleRow.id)) {
          throw new LeadAlreadyInRoleError();
        }

        return propose({
          callId: context.callId,
          input: {
            kind: CopilotActionKind.ShortlistCandidate,
            roleId: roleRow.id,
            candidateProfileId: input.candidateProfileId,
          },
          preview: {
            kind: CopilotActionKind.ShortlistCandidate,
            candidateName: candidate.name,
            roleName: roleRow.name,
            otherLeads: existingLeads.map((entry) => ({
              roleName: entry.roleName,
              status: toLeadStatus(entry.status),
            })),
          },
          summary: `Shortlist ${candidate.name} into ${roleRow.name}`,
        });
      },
    }),
    defineTool({
      name: CopilotToolName.IssueAssessment,
      description:
        "Propose sending a lead an assessment from an active brief. Only an Owner or Admin can. Deadlines are in days from confirmation: expiresInDays is how long the invitation stays open (null for the default), dueInDays when the work is due (null to set it from the brief when the candidate accepts). No email is sent. Nothing is issued until the recruiter confirms the card.",
      inputSchema: issueAssessmentInputSchema,
      execute: async (input, context) => {
        await assertOrganizationRole({
          organizationId,
          userId: actorUserId,
          allowedRoles: ORGANIZATION_MANAGER_ROLES,
          database,
        });
        const target = await readLead(input.leadId);
        if (target.roleStatus !== RoleStatus.Open) throw new RoleClosedError();

        const brief = await findBriefForOrganization({
          organizationId,
          briefId: input.briefId,
          database,
        });
        if (brief === null) throw new BriefNotFoundError();
        if (brief.status !== AssessmentBriefStatus.Active) {
          throw new BriefNotActiveError("Only an active brief can be issued");
        }
        const format = toAssessmentFormat(brief.format);
        // Refused here too, so the recruiter never sees a card bound to fail.
        assertTimedBriefIssuable({
          format,
          hasDueAt: input.dueInDays !== null,
        });

        const expiresInDays =
          input.expiresInDays ?? ASSESSMENT_INVITATION_DEFAULT_EXPIRY_DAYS;
        if (input.dueInDays !== null && input.dueInDays < expiresInDays) {
          throw new AssessmentDueBeforeInvitationExpiryError();
        }

        const [open] = await database
          .select({ id: assessment.id })
          .from(assessment)
          .where(
            and(
              eq(assessment.candidateProfileId, target.lead.candidateProfileId),
              eq(assessment.briefId, brief.id),
              notInArray(assessment.status, [...ASSESSMENT_TERMINAL_STATUSES]),
            ),
          )
          .limit(1);
        if (open !== undefined) throw new AssessmentAlreadyOpenError();

        return propose({
          callId: context.callId,
          input: {
            kind: CopilotActionKind.IssueAssessment,
            leadId: input.leadId,
            briefId: brief.id,
            expiresInDays,
            dueInDays: input.dueInDays,
          },
          preview: {
            kind: CopilotActionKind.IssueAssessment,
            candidateName: target.candidateName,
            roleName: target.roleName,
            briefTitle: brief.title,
            expectedHours: brief.expectedHours,
            expiresInDays,
            dueInDays: input.dueInDays,
            briefDeadlineDays: brief.deadlineDays,
            briefTimeLimitMinutes:
              format === AssessmentFormat.Timed ? brief.timeLimitMinutes : null,
          },
          summary: `Issue the ${brief.title} assessment to ${target.candidateName} for ${target.roleName}, the invitation open for ${expiresInDays} days`,
        });
      },
    }),
    defineTool({
      name: CopilotToolName.UpdateRole,
      description:
        "Propose renaming a role, rewriting or clearing its description, changing its category, or closing or reopening it. Pass only what changes; null leaves a field as it is. Nothing changes until the recruiter confirms the card.",
      inputSchema: updateRoleInputSchema,
      execute: async (input, context) => {
        const current = await loadRoleSettings({
          organizationId,
          actorUserId,
          roleId: input.roleId,
          database,
        });
        // Undefined, not null, marks a field left alone: null is a cleared description.
        const name =
          input.name !== null && input.name !== current.name
            ? input.name
            : undefined;
        const requestedDescription =
          input.description === "" ? null : input.description;
        const description =
          input.description !== null &&
          requestedDescription !== current.description
            ? requestedDescription
            : undefined;
        const category =
          input.category !== null && input.category !== current.category
            ? input.category
            : undefined;
        const status =
          input.status !== null && input.status !== current.status
            ? input.status
            : undefined;
        if (
          name === undefined &&
          description === undefined &&
          category === undefined &&
          status === undefined
        ) {
          throw new CopilotActionNoChangeError(
            `${current.name} already reads that way`,
          );
        }

        const changes = [
          name === undefined ? null : `rename it ${name}`,
          description === undefined
            ? null
            : description === null
              ? "clear its description"
              : "rewrite its description",
          category === undefined
            ? null
            : `file it under ${ROLE_CATEGORY_LABELS[category]}`,
          status === undefined
            ? null
            : status === RoleStatus.Closed
              ? "close it"
              : "reopen it",
        ].filter((change) => change !== null);
        return propose({
          callId: context.callId,
          input: {
            kind: CopilotActionKind.UpdateRole,
            roleId: current.id,
            name,
            description,
            category,
            status,
          },
          preview: {
            kind: CopilotActionKind.UpdateRole,
            roleName: current.name,
            name: name === undefined ? null : { from: current.name, to: name },
            description:
              description === undefined
                ? null
                : { from: current.description, to: description },
            category:
              category === undefined
                ? null
                : { from: current.category, to: category },
            status:
              status === undefined ? null : { from: current.status, to: status },
          },
          summary: `On ${current.name}: ${changes.join(", ")}`,
        });
      },
    }),
    defineTool({
      name: CopilotToolName.CancelAssessment,
      description:
        "Propose cancelling an assessment that has not finished. Only an Owner or Admin can. Once the candidate has repository access (ready to start, or in progress) the repository is frozen, so they can no longer push or start. Nothing changes until the recruiter confirms the card.",
      inputSchema: copilotAssessmentInputSchema,
      execute: async (input, context) => {
        await assertOrganizationRole({
          organizationId,
          userId: actorUserId,
          allowedRoles: ORGANIZATION_MANAGER_ROLES,
          database,
        });
        const detail = await loadBusinessAssessment({
          organizationId,
          actorUserId,
          assessmentId: input.assessmentId,
          database,
        });
        if (ASSESSMENT_TERMINAL_STATUSES.includes(detail.status)) {
          throw new AssessmentInvalidTransitionError(
            `This assessment is already ${ASSESSMENT_STATUS_LABELS[detail.status].toLowerCase()}`,
          );
        }
        const freezesRepository =
          detail.status === AssessmentStatus.InProgress ||
          detail.status === AssessmentStatus.Ready;
        return propose({
          callId: context.callId,
          input: {
            kind: CopilotActionKind.CancelAssessment,
            assessmentId: detail.id,
          },
          preview: {
            kind: CopilotActionKind.CancelAssessment,
            candidateName: detail.candidateName,
            roleName: detail.roleName,
            briefTitle: detail.briefTitle,
            fromStatus: detail.status,
            freezesRepository,
          },
          summary: `Cancel ${detail.candidateName}'s ${detail.briefTitle} assessment for ${detail.roleName}${freezesRepository ? ", freezing its repository" : ""}`,
        });
      },
    }),
    defineTool({
      name: CopilotToolName.CompleteAssessment,
      description:
        "Propose closing a submitted assessment. Nothing changes until the recruiter confirms the card.",
      inputSchema: copilotAssessmentInputSchema,
      execute: async (input, context) => {
        const detail = await loadBusinessAssessment({
          organizationId,
          actorUserId,
          assessmentId: input.assessmentId,
          database,
        });
        if (detail.status !== AssessmentStatus.Submitted) {
          throw new AssessmentInvalidTransitionError(
            `Only a submitted assessment can be completed; this one is ${ASSESSMENT_STATUS_LABELS[detail.status].toLowerCase()}`,
          );
        }

        return propose({
          callId: context.callId,
          input: {
            kind: CopilotActionKind.CompleteAssessment,
            assessmentId: detail.id,
          },
          preview: {
            kind: CopilotActionKind.CompleteAssessment,
            candidateName: detail.candidateName,
            roleName: detail.roleName,
            briefTitle: detail.briefTitle,
          },
          summary: `Complete ${detail.candidateName}'s ${detail.briefTitle} assessment for ${detail.roleName}`,
        });
      },
    }),
  ];
}
