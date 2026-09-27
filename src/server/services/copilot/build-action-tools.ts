import { and, count, eq, notInArray } from "drizzle-orm";
import {
  ASSESSMENT_BRIEF_EDITOR_NOTES,
  ASSESSMENT_BRIEF_STATUS_LABELS,
  ASSESSMENT_INVITATION_DEFAULT_EXPIRY_DAYS,
  ASSESSMENT_STATUS_LABELS,
  ASSESSMENT_TERMINAL_STATUSES,
  ROLE_ASSESSMENT_DEFAULT_SETTINGS,
} from "@/lib/constants/assessments";
import { COPILOT_BRIEF_BODY_MAX_CHARS } from "@/lib/constants/copilot";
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
  BriefNotOnRoleError,
} from "@/lib/errors/assessments";
import {
  CopilotActionNoChangeError,
  CopilotBriefEditError,
  CopilotEntityNotFoundError,
} from "@/lib/errors/copilot";
import {
  LeadAlreadyInRoleError,
  LeadCandidateNotSearchableError,
  LeadNotFoundError,
} from "@/lib/errors/leads";
import {
  BriefAlreadyOnRoleError,
  RoleAssessmentNotFoundError,
  RoleClosedError,
  RoleNotFoundError,
} from "@/lib/errors/roles";
import { assertTimedBriefIssuable } from "@/lib/helpers/assessments/assert-timed-brief-issuable";
import { describeAssessmentTimeBudget } from "@/lib/helpers/assessments/describe-assessment-settings";
import { normalizeRoleAssessmentSettings } from "@/lib/helpers/assessments/normalize-role-assessment-settings";
import { toAssessmentBriefStatus } from "@/lib/helpers/assessments/to-assessment-brief-status";
import { toAssessmentFormat } from "@/lib/helpers/assessments/to-assessment-format";
import { pluralize } from "@/lib/helpers/common/pluralize";
import { applyBriefBodyEdits } from "@/lib/helpers/copilot/apply-brief-body-edits";
import { defineTool } from "@/lib/helpers/copilot/define-tool";
import { describeRoleAssessmentChanges } from "@/lib/helpers/copilot/describe-role-assessment-changes";
import { toLeadStatus } from "@/lib/helpers/leads/to-lead-status";
import { guessRoleCategory } from "@/lib/helpers/roles/guess-role-category";
import {
  addLeadNoteInputSchema,
  addRoleAssessmentInputSchema,
  copilotAssessmentInputSchema,
  copilotRoleAssessmentInputSchema,
  createBriefInputSchema,
  createRoleInputSchema,
  issueAssessmentInputSchema,
  setBriefStatusInputSchema,
  setLeadStatusInputSchema,
  shortlistCandidateInputSchema,
  updateBriefInputSchema,
  updateRoleAssessmentInputSchema,
  updateRoleInputSchema,
  type AddRoleAssessmentToolInput,
  type CopilotActionInput,
  type CopilotActionPreview,
  type RoleAssessmentSettings,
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
import type { AssessmentBrief, Lead, Role } from "@/server/db/types";
import { findBriefForOrganization } from "@/server/services/assessment-briefs/helpers";
import { validateTemplateRepository } from "@/server/services/assessment-briefs/validate-template-repository";
import { loadBusinessAssessment } from "@/server/services/assessments/load-assessment";
import { proposeCopilotAction } from "@/server/services/copilot/propose-copilot-action";
import { assertOrganizationRole } from "@/server/services/organizations/assert-organization-role";
import {
  findActiveRoleAssessment,
  findRoleForOrganization,
  toRoleAssessmentSummary,
} from "@/server/services/roles/helpers";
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

type ReadRoleBriefTargetInput = {
  organizationId: string;
  roleId: string;
  briefId: string;
  database: DbOrTransaction;
};

// The role and brief a role-assessment card adds, changes or removes.
type RoleBriefTarget = {
  role: Role;
  brief: AssessmentBrief;
};

// The delivery fields a proposal names, each null for the default.
type RoleAssessmentSettingsRequest = Pick<
  AddRoleAssessmentToolInput,
  "format" | "expectedHours" | "timeLimitMinutes" | "deadlineDays"
>;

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

/** One role and one brief of a workspace, or the not-found error for whichever is missing. */
async function readRoleBriefTarget({
  organizationId,
  roleId,
  briefId,
  database,
}: ReadRoleBriefTargetInput): Promise<RoleBriefTarget> {
  const [roleRow, brief] = await Promise.all([
    findRoleForOrganization({ organizationId, roleId, database }),
    findBriefForOrganization({ organizationId, briefId, database }),
  ]);
  if (roleRow === null) throw new RoleNotFoundError();
  if (brief === null) throw new BriefNotFoundError();
  return { role: roleRow, brief };
}

// Environment and evals are not asked for up front; the recruiter changes them
// afterwards with update_role_assessment or on the role's settings page.
/** The settings a proposal gives a role assessment, defaults filled and normalised. */
function toRequestedRoleAssessmentSettings(
  request: RoleAssessmentSettingsRequest,
): RoleAssessmentSettings {
  return normalizeRoleAssessmentSettings({
    ...ROLE_ASSESSMENT_DEFAULT_SETTINGS,
    format: request.format,
    expectedHours:
      request.expectedHours ?? ROLE_ASSESSMENT_DEFAULT_SETTINGS.expectedHours,
    timeLimitMinutes: request.timeLimitMinutes,
    deadlineDays:
      request.deadlineDays ?? ROLE_ASSESSMENT_DEFAULT_SETTINGS.deadlineDays,
  });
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
  const assertManager = async (): Promise<void> => {
    await assertOrganizationRole({
      organizationId,
      userId: actorUserId,
      allowedRoles: ORGANIZATION_MANAGER_ROLES,
      database,
    });
  };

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
        "Propose sending a lead one of its role's assessments, from an active brief; get_role lists them. It goes out with the role's settings for that brief (format, time budget, environment, evals). Only an Owner or Admin can. Deadlines are in days from confirmation: expiresInDays is how long the invitation stays open (null for the default), dueInDays when the work is due (null to set it from the role's deadline when the candidate accepts; always null for a timed one). No email is sent. Nothing is issued until the recruiter confirms the card.",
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
        const hosted = await findActiveRoleAssessment({
          roleId: target.lead.roleId,
          briefId: brief.id,
          database,
        });
        if (hosted === null) throw new BriefNotOnRoleError();
        const format = toAssessmentFormat(hosted.format);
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
            expectedHours: hosted.expectedHours,
            expiresInDays,
            dueInDays: input.dueInDays,
            briefDeadlineDays: hosted.deadlineDays,
            briefTimeLimitMinutes:
              format === AssessmentFormat.Timed ? hosted.timeLimitMinutes : null,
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
        const { role: current } = await loadRoleSettings({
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
    defineTool({
      name: CopilotToolName.CreateBrief,
      description: `Propose writing a new assessment brief. Write the whole brief yourself in Markdown: what to build, the constraints, what to hand in and what the reviewer will look at. ${ASSESSMENT_BRIEF_EDITOR_NOTES.join(" ")} Pass roleId to put it straight on a role as one of its assessments, with the format, time budget and deadline that role gives it out with; without roleId those are ignored. It is saved as a draft; set activate only when the recruiter asked to send it or make it live, since only an active brief can be sent. Only an Owner or Admin can. Nothing is created until the recruiter confirms the card.`,
      inputSchema: createBriefInputSchema,
      execute: async (input, context) => {
        await assertManager();
        const roleRow =
          input.roleId === null
            ? null
            : await findRoleForOrganization({
                organizationId,
                roleId: input.roleId,
                database,
              });
        if (input.roleId !== null && roleRow === null) {
          throw new RoleNotFoundError();
        }
        const settings = toRequestedRoleAssessmentSettings(input);
        const brief = {
          title: input.title,
          body: input.body,
          stackTags: input.stackTags,
        };

        return propose({
          callId: context.callId,
          input: {
            kind: CopilotActionKind.CreateBrief,
            ...brief,
            role: roleRow === null ? null : { roleId: roleRow.id, settings },
            activate: input.activate,
          },
          preview: {
            kind: CopilotActionKind.CreateBrief,
            ...brief,
            role:
              roleRow === null ? null : { roleName: roleRow.name, settings },
            activate: input.activate,
          },
          summary: `${input.activate ? "Create and activate" : "Create the draft"} brief ${input.title}${roleRow === null ? "" : ` on ${roleRow.name}`}`,
        });
      },
    }),
    defineTool({
      name: CopilotToolName.UpdateBrief,
      description:
        "Propose editing an assessment brief's title, body, stack tags or template repository. Pass only what changes; null leaves a field as it is. To change the body prefer bodyEdits, each find copied exactly from get_brief's body and appearing there once; pass a whole body only when get_brief showed all of it. How a role gives the brief out is not part of the brief; use update_role_assessment for that. If the brief has been sent, saving makes a new version and sent assessments keep theirs. Only an Owner or Admin can. Nothing changes until the recruiter confirms the card.",
      inputSchema: updateBriefInputSchema,
      execute: async (input, context) => {
        await assertManager();
        const current = await findBriefForOrganization({
          organizationId,
          briefId: input.briefId,
          database,
        });
        if (current === null) throw new BriefNotFoundError();
        if (
          input.body !== null &&
          current.body.length > COPILOT_BRIEF_BODY_MAX_CHARS
        ) {
          throw new CopilotBriefEditError(
            "This brief is longer than get_brief shows, so change it with bodyEdits rather than a whole body.",
          );
        }

        const nextBody =
          input.bodyEdits === null
            ? (input.body ?? current.body)
            : applyBriefBodyEdits({ body: current.body, edits: input.bodyEdits });

        // Undefined marks a field left alone, as update_role does.
        const title =
          input.title !== null && input.title !== current.title
            ? input.title
            : undefined;
        const body = nextBody !== current.body ? nextBody : undefined;
        const stackTags =
          input.stackTags !== null &&
          input.stackTags.join("\n") !== current.stackTags.join("\n")
            ? input.stackTags
            : undefined;
        // Checked now rather than at confirm, so a typo reaches the model while it
        // can still fix it; GitHub's own casing is what gets stored.
        const requestedTemplate =
          input.templateRepositoryFullName === null
            ? undefined
            : input.templateRepositoryFullName.trim() || null;
        const checkedTemplate =
          requestedTemplate === undefined || requestedTemplate === null
            ? requestedTemplate
            : (
                await validateTemplateRepository({
                  organizationId,
                  actorUserId,
                  templateRepositoryFullName: requestedTemplate,
                  database,
                })
              ).fullName;
        const templateRepositoryFullName =
          checkedTemplate !== current.templateRepositoryFullName
            ? checkedTemplate
            : undefined;
        if (
          title === undefined &&
          body === undefined &&
          stackTags === undefined &&
          templateRepositoryFullName === undefined
        ) {
          throw new CopilotActionNoChangeError(
            `${current.title} already reads that way`,
          );
        }

        const changes = [
          title === undefined ? null : `retitle it ${title}`,
          body === undefined ? null : "edit its body",
          stackTags === undefined ? null : "retag its stack",
          templateRepositoryFullName === undefined
            ? null
            : "change its starting repository",
        ].filter((change) => change !== null);
        return propose({
          callId: context.callId,
          input: {
            kind: CopilotActionKind.UpdateBrief,
            briefId: current.id,
            title,
            body,
            stackTags,
            templateRepositoryFullName,
          },
          preview: {
            kind: CopilotActionKind.UpdateBrief,
            briefTitle: current.title,
            version: current.version,
            bumpsVersion: current.firstIssuedAt !== null,
            title: title === undefined ? null : { from: current.title, to: title },
            body: body === undefined ? null : { from: current.body, to: body },
            stackTags:
              stackTags === undefined
                ? null
                : { from: current.stackTags, to: stackTags },
            templateRepository:
              templateRepositoryFullName === undefined
                ? null
                : {
                    from: current.templateRepositoryFullName,
                    to: templateRepositoryFullName,
                  },
          },
          summary: `On ${current.title}: ${changes.join(", ")}`,
        });
      },
    }),
    defineTool({
      name: CopilotToolName.SetBriefStatus,
      description:
        "Propose publishing an assessment brief (active) so roles can send it, taking it back to draft, or archiving it. Save any edits first with update_brief; an empty brief cannot be published. Only an Owner or Admin can. Nothing changes until the recruiter confirms the card.",
      inputSchema: setBriefStatusInputSchema,
      execute: async (input, context) => {
        await assertManager();
        const current = await findBriefForOrganization({
          organizationId,
          briefId: input.briefId,
          database,
        });
        if (current === null) throw new BriefNotFoundError();
        const from = toAssessmentBriefStatus(current.status);
        if (from === input.status) {
          throw new CopilotActionNoChangeError(
            `${current.title} is already ${ASSESSMENT_BRIEF_STATUS_LABELS[from].toLowerCase()}`,
          );
        }
        if (
          input.status === AssessmentBriefStatus.Active &&
          current.body.trim() === ""
        ) {
          throw new BriefNotActiveError("Write the brief before publishing it");
        }

        return propose({
          callId: context.callId,
          input: {
            kind: CopilotActionKind.SetBriefStatus,
            briefId: current.id,
            status: input.status,
          },
          preview: {
            kind: CopilotActionKind.SetBriefStatus,
            briefTitle: current.title,
            from,
            to: input.status,
          },
          summary:
            input.status === AssessmentBriefStatus.Active
              ? `Publish ${current.title}`
              : `Move ${current.title} to ${ASSESSMENT_BRIEF_STATUS_LABELS[input.status].toLowerCase()}`,
        });
      },
    }),
    defineTool({
      name: CopilotToolName.AddRoleAssessment,
      description:
        "Propose a role giving out a brief as one of its assessments, so it can send it to its candidates, and how: take-home or timed, the time budget and the days to submit. Environment and evals start at the defaults; change them afterwards with update_role_assessment. A draft brief may go on but can only be sent once it is active; an archived brief cannot. Only an Owner or Admin can. Nothing changes until the recruiter confirms the card.",
      inputSchema: addRoleAssessmentInputSchema,
      execute: async (input, context) => {
        await assertManager();
        const target = await readRoleBriefTarget({
          organizationId,
          roleId: input.roleId,
          briefId: input.briefId,
          database,
        });
        const briefStatus = toAssessmentBriefStatus(target.brief.status);
        if (briefStatus === AssessmentBriefStatus.Archived) {
          throw new BriefNotActiveError("An archived brief can't be added to a role");
        }
        const existing = await findActiveRoleAssessment({
          roleId: target.role.id,
          briefId: target.brief.id,
          database,
        });
        if (existing !== null) throw new BriefAlreadyOnRoleError();
        const settings = toRequestedRoleAssessmentSettings(input);

        return propose({
          callId: context.callId,
          input: {
            kind: CopilotActionKind.AddRoleAssessment,
            roleId: target.role.id,
            briefId: target.brief.id,
            settings,
          },
          preview: {
            kind: CopilotActionKind.AddRoleAssessment,
            roleName: target.role.name,
            briefTitle: target.brief.title,
            briefStatus,
            settings,
          },
          summary: `Add ${target.brief.title} to ${target.role.name} as ${describeAssessmentTimeBudget(settings).join(", ")}`,
        });
      },
    }),
    defineTool({
      name: CopilotToolName.UpdateRoleAssessment,
      description:
        "Propose changing how a role gives out one of its assessments: format, expected hours, time limit, days to submit, start window, environment or evals. Pass only what changes; null leaves a setting as it is. Assessments already sent keep the settings they went out with. Only an Owner or Admin can. Nothing changes until the recruiter confirms the card.",
      inputSchema: updateRoleAssessmentInputSchema,
      execute: async (input, context) => {
        await assertManager();
        const target = await readRoleBriefTarget({
          organizationId,
          roleId: input.roleId,
          briefId: input.briefId,
          database,
        });
        const row = await findActiveRoleAssessment({
          roleId: target.role.id,
          briefId: target.brief.id,
          database,
        });
        if (row === null) throw new RoleAssessmentNotFoundError();

        const current = toRoleAssessmentSummary({ row, brief: target.brief })
          .settings;
        const format = input.format ?? current.format;
        const timeLimitMinutes =
          input.timeLimitMinutes ?? current.timeLimitMinutes;
        if (format === AssessmentFormat.Timed && timeLimitMinutes === null) {
          throw new CopilotBriefEditError(
            "A timed assessment needs a time limit; pass timeLimitMinutes.",
          );
        }
        const next = normalizeRoleAssessmentSettings({
          format,
          expectedHours: input.expectedHours ?? current.expectedHours,
          deadlineDays: input.deadlineDays ?? current.deadlineDays,
          timeLimitMinutes,
          startWindowHours: input.startWindowHours ?? current.startWindowHours,
          environment: input.environment ?? current.environment,
          enabledEvals:
            input.enabledEvals === null
              ? current.enabledEvals
              : [...new Set(input.enabledEvals)],
        });
        const changes = describeRoleAssessmentChanges({
          from: current,
          to: next,
        });
        if (changes.length === 0) {
          throw new CopilotActionNoChangeError(
            `${target.role.name} already gives out ${target.brief.title} that way`,
          );
        }

        return propose({
          callId: context.callId,
          input: {
            kind: CopilotActionKind.UpdateRoleAssessment,
            roleAssessmentId: row.id,
            settings: next,
          },
          preview: {
            kind: CopilotActionKind.UpdateRoleAssessment,
            roleName: target.role.name,
            briefTitle: target.brief.title,
            settings: { from: current, to: next },
          },
          summary: `On ${target.role.name}'s ${target.brief.title} assessment: ${changes.join(", ")}`,
        });
      },
    }),
    defineTool({
      name: CopilotToolName.RemoveRoleAssessment,
      description:
        "Propose taking an assessment off a role, so the role stops sending that brief. If any were already sent from it they are kept and it is archived rather than deleted. Only an Owner or Admin can. Nothing changes until the recruiter confirms the card.",
      inputSchema: copilotRoleAssessmentInputSchema,
      execute: async (input, context) => {
        await assertManager();
        const target = await readRoleBriefTarget({
          organizationId,
          roleId: input.roleId,
          briefId: input.briefId,
          database,
        });
        const row = await findActiveRoleAssessment({
          roleId: target.role.id,
          briefId: target.brief.id,
          database,
        });
        if (row === null) throw new BriefNotOnRoleError();

        const [sent] = await database
          .select({ total: count() })
          .from(assessment)
          .where(eq(assessment.roleAssessmentId, row.id));
        const sentCount = sent?.total ?? 0;

        return propose({
          callId: context.callId,
          input: {
            kind: CopilotActionKind.RemoveRoleAssessment,
            roleId: target.role.id,
            briefId: target.brief.id,
          },
          preview: {
            kind: CopilotActionKind.RemoveRoleAssessment,
            roleName: target.role.name,
            briefTitle: target.brief.title,
            sentCount,
          },
          summary: `Take ${target.brief.title} off ${target.role.name}${sentCount === 0 ? "" : `, keeping the ${pluralize(sentCount, "assessment")} already sent`}`,
        });
      },
    }),
  ];
}
