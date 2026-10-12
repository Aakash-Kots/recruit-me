import { dequal } from "dequal";
import { and, count, eq, notInArray } from "drizzle-orm";
import {
  ASSESSMENT_BRIEF_EDITOR_NOTES,
  ASSESSMENT_INVITATION_DEFAULT_EXPIRY_DAYS,
  ASSESSMENT_STATUS_LABELS,
  ASSESSMENT_TERMINAL_STATUSES,
  ROLE_ASSESSMENT_DEFAULT_SETTINGS,
  ROLE_ASSESSMENT_STATUS_LABELS,
} from "@/lib/constants/assessments";
import {
  CODE_TASK_TYPE_POLICIES,
  CODE_TASK_TYPES_AVAILABLE,
} from "@/lib/constants/code-task-types";
import { COPILOT_BRIEF_BODY_MAX_CHARS } from "@/lib/constants/copilot";
import { ROLE_CANDIDATE_STATUS_LABELS } from "@/lib/constants/role-candidates";
import { ORGANIZATION_MANAGER_ROLES } from "@/lib/constants/organizations";
import { ROLE_CATEGORY_LABELS } from "@/lib/constants/roles";
import {
  AssessmentFormat,
  AssessmentKind,
  AssessmentStatus,
  CodeTaskType,
  RoleAssessmentStatus,
} from "@/lib/enums/assessments";
import { CopilotActionKind, CopilotToolName } from "@/lib/enums/copilot";
import { RoleCandidateStatus } from "@/lib/enums/role-candidates";
import { RoleStatus } from "@/lib/enums/roles";
import {
  AssessmentAlreadyOpenError,
  AssessmentDueBeforeInvitationExpiryError,
  AssessmentInvalidTransitionError,
  CodeTaskTypeUnavailableError,
  RoleAssessmentNotActiveError,
  RoleAssessmentNotOnRoleError,
} from "@/lib/errors/assessments";
import {
  CopilotActionNoChangeError,
  CopilotBriefEditError,
  CopilotEntityNotFoundError,
} from "@/lib/errors/copilot";
import {
  CandidateAlreadyInRoleError,
  CandidateNotSearchableError,
  RoleCandidateNotFoundError,
} from "@/lib/errors/role-candidates";
import {
  RoleAssessmentNotFoundError,
  RoleClosedError,
  RoleNotFoundError,
} from "@/lib/errors/roles";
import { areFollowUpQuestionsEqual } from "@/lib/helpers/assessments/are-follow-up-questions-equal";
import { assertCodeTaskReferenceMatches } from "@/lib/helpers/assessments/assert-code-task-reference-matches";
import { assertTimedBriefIssuable } from "@/lib/helpers/assessments/assert-timed-brief-issuable";
import { describeAssessmentTimeBudget } from "@/lib/helpers/assessments/describe-assessment-settings";
import { findRoleAssessmentContentPublishBlocker } from "@/lib/helpers/assessments/find-role-assessment-content-publish-blocker";
import { normalizeRoleAssessmentSettings } from "@/lib/helpers/assessments/normalize-role-assessment-settings";
import { resolveCodeTaskType } from "@/lib/helpers/assessments/resolve-code-task-type";
import { toCodeTaskType } from "@/lib/helpers/assessments/to-code-task-type";
import { toRoleAssessmentStatus } from "@/lib/helpers/assessments/to-role-assessment-status";
import { pluralize } from "@/lib/helpers/common/pluralize";
import { applyBriefBodyEdits } from "@/lib/helpers/copilot/apply-brief-body-edits";
import { defineTool } from "@/lib/helpers/copilot/define-tool";
import { describeRoleAssessmentChanges } from "@/lib/helpers/copilot/describe-role-assessment-changes";
import { toRoleCandidateStatus } from "@/lib/helpers/role-candidates/to-role-candidate-status";
import { guessRoleCategory } from "@/lib/helpers/roles/guess-role-category";
import {
  addRoleCandidateNoteInputSchema,
  addRoleAssessmentInputSchema,
  copilotAssessmentInputSchema,
  copilotRoleAssessmentInputSchema,
  createRoleInputSchema,
  issueAssessmentInputSchema,
  setRoleCandidateStatusInputSchema,
  setRoleAssessmentStatusInputSchema,
  shortlistCandidateInputSchema,
  updateRoleAssessmentInputSchema,
  updateRoleInputSchema,
  type AddRoleAssessmentToolInput,
  type CodeTaskReference,
  type CopilotActionInput,
  type CopilotActionPreview,
  type RoleAssessmentSettings,
  type RoleAssessmentSuccessCriterion,
  type UpdateRoleAssessmentToolInput,
} from "@/lib/schemas";
import type { ToolDefinition } from "@/lib/types/ai";
import type { CopilotProposalResult } from "@/lib/types/copilot";
import type { RoleAssessmentSummary } from "@/lib/types/roles";
import { db, type DbOrTransaction } from "@/server/db/client";
import {
  assessment,
  candidateProfile,
  roleCandidate,
  role,
  roleAssessment,
  user,
} from "@/server/db/schema";
import type { RoleCandidate, RoleAssessment } from "@/server/db/types";
import { loadBusinessAssessment } from "@/server/services/assessments/load-assessment";
import { proposeCopilotAction } from "@/server/services/copilot/propose-copilot-action";
import { assertOrganizationRole } from "@/server/services/organizations/assert-organization-role";
import {
  findRoleForOrganization,
  toRoleAssessmentSummary,
} from "@/server/services/roles/helpers";
import { loadRoleSettings } from "@/server/services/roles/load-role-settings";
import { validateTemplateRepository } from "@/server/services/roles/validate-template-repository";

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

type ReadRoleCandidateTargetInput = {
  organizationId: string;
  roleCandidateId: string;
  database: DbOrTransaction;
};

// A role candidate with the names every role candidate card is labelled with.
type RoleCandidateTarget = {
  roleCandidate: RoleCandidate;
  candidateName: string;
  roleName: string;
  roleStatus: string;
};

type ReadRoleAssessmentTargetInput = {
  organizationId: string;
  roleAssessmentId: string;
  database: DbOrTransaction;
};

// The row a role-assessment card changes, with the role name it is labelled with.
type RoleAssessmentTarget = {
  roleAssessment: RoleAssessment;
  roleName: string;
};

// The delivery fields a proposal names, each null for the default.
type RoleAssessmentSettingsRequest = Pick<
  AddRoleAssessmentToolInput,
  | "codeTaskType"
  | "format"
  | "expectedHours"
  | "timeLimitMinutes"
  | "deadlineDays"
  | "followUpQuestions"
  | "followUpWindowHours"
>;

type ResolveContentEditInput = {
  organizationId: string;
  actorUserId: string;
  current: RoleAssessment;
  request: UpdateRoleAssessmentToolInput;
  database: DbOrTransaction;
};

// Undefined marks a field left alone, as update_role does: null is a blank repository.
type RoleAssessmentContentEdit = {
  title: string | undefined;
  body: string | undefined;
  stackTags: string[] | undefined;
  templateRepositoryFullName: string | null | undefined;
  successCriteria: RoleAssessmentSuccessCriterion[] | undefined;
  codeTaskReference: CodeTaskReference | undefined;
};

type ResolveSettingsEditInput = {
  current: RoleAssessmentSummary;
  request: UpdateRoleAssessmentToolInput;
};

// The whole next settings and the clauses naming what differs; no clauses means no change.
type RoleAssessmentSettingsEdit = {
  next: RoleAssessmentSettings;
  changes: string[];
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** One role candidate of a workspace with its candidate and role names, or a not-found error. */
async function readRoleCandidateTarget({
  organizationId,
  roleCandidateId,
  database,
}: ReadRoleCandidateTargetInput): Promise<RoleCandidateTarget> {
  const [row] = await database
    .select({
      roleCandidate,
      candidateName: user.name,
      roleName: role.name,
      roleStatus: role.status,
    })
    .from(roleCandidate)
    .innerJoin(
      candidateProfile,
      eq(candidateProfile.id, roleCandidate.candidateProfileId),
    )
    .innerJoin(user, eq(user.id, candidateProfile.userId))
    .innerJoin(role, eq(role.id, roleCandidate.roleId))
    .where(
      and(
        eq(roleCandidate.id, roleCandidateId),
        eq(roleCandidate.organizationId, organizationId),
      ),
    )
    .limit(1);
  if (row === undefined) throw new RoleCandidateNotFoundError();
  return row;
}

/** One role assessment of a workspace with its role's name, or a not-found error. */
async function readRoleAssessmentTarget({
  organizationId,
  roleAssessmentId,
  database,
}: ReadRoleAssessmentTargetInput): Promise<RoleAssessmentTarget> {
  const [row] = await database
    .select({ roleAssessment, roleName: role.name })
    .from(roleAssessment)
    .innerJoin(role, eq(role.id, roleAssessment.roleId))
    .where(
      and(
        eq(roleAssessment.id, roleAssessmentId),
        eq(roleAssessment.organizationId, organizationId),
      ),
    )
    .limit(1);
  if (row === undefined) throw new RoleAssessmentNotFoundError();
  return row;
}

// Environment and evals are not asked for up front; the recruiter changes them
// afterwards with update_role_assessment or on the role's settings page. Naming
// any follow-up questions is what turns the follow-up on.
/** The settings a proposal gives a new role assessment, defaults filled and normalised. */
function toRequestedRoleAssessmentSettings(
  request: RoleAssessmentSettingsRequest,
): RoleAssessmentSettings {
  return normalizeRoleAssessmentSettings({
    ...ROLE_ASSESSMENT_DEFAULT_SETTINGS,
    codeTaskType: request.codeTaskType ?? CodeTaskType.General,
    format: request.format,
    expectedHours:
      request.expectedHours ?? ROLE_ASSESSMENT_DEFAULT_SETTINGS.expectedHours,
    timeLimitMinutes: request.timeLimitMinutes,
    deadlineDays:
      request.deadlineDays ?? ROLE_ASSESSMENT_DEFAULT_SETTINGS.deadlineDays,
    followUp: {
      enabled: (request.followUpQuestions ?? []).length > 0,
      windowHours:
        request.followUpWindowHours ??
        ROLE_ASSESSMENT_DEFAULT_SETTINGS.followUp.windowHours,
      questions: request.followUpQuestions ?? [],
    },
  });
}

// The template is checked now rather than at confirm, so a typo reaches the model
// while it can still fix it; GitHub's own casing is what gets stored.
/** The title, body, stack, template, success criteria and reference fields an edit actually changes. */
async function resolveContentEdit({
  organizationId,
  actorUserId,
  current,
  request,
  database,
}: ResolveContentEditInput): Promise<RoleAssessmentContentEdit> {
  if (
    request.body !== null &&
    current.body.length > COPILOT_BRIEF_BODY_MAX_CHARS
  ) {
    throw new CopilotBriefEditError(
      "This brief is longer than get_role_assessment shows, so change it with bodyEdits rather than a whole body.",
    );
  }
  const nextBody =
    request.bodyEdits === null
      ? (request.body ?? current.body)
      : applyBriefBodyEdits({ body: current.body, edits: request.bodyEdits });

  const requestedTemplate =
    request.templateRepositoryFullName === null
      ? undefined
      : request.templateRepositoryFullName.trim() || null;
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

  return {
    title:
      request.title !== null && request.title !== current.title
        ? request.title
        : undefined,
    body: nextBody !== current.body ? nextBody : undefined,
    stackTags:
      request.stackTags !== null &&
      request.stackTags.join("\n") !== current.stackTags.join("\n")
        ? request.stackTags
        : undefined,
    templateRepositoryFullName:
      checkedTemplate !== current.templateRepositoryFullName
        ? checkedTemplate
        : undefined,
    successCriteria:
      request.successCriteria !== null &&
      !dequal(request.successCriteria, current.successCriteria)
        ? request.successCriteria
        : undefined,
    codeTaskReference:
      request.codeTaskReference !== null &&
      !dequal(request.codeTaskReference, current.codeTaskReference)
        ? request.codeTaskReference
        : undefined,
  };
}

/** The whole settings an edit leaves a role assessment with, and what it changes. */
function resolveSettingsEdit({
  current,
  request,
}: ResolveSettingsEditInput): RoleAssessmentSettingsEdit {
  const format = request.format ?? current.settings.format;
  const timeLimitMinutes =
    request.timeLimitMinutes ?? current.settings.timeLimitMinutes;
  if (format === AssessmentFormat.Timed && timeLimitMinutes === null) {
    throw new CopilotBriefEditError(
      "A timed assessment needs a time limit; pass timeLimitMinutes.",
    );
  }
  const followUp = {
    enabled: request.followUpEnabled ?? current.settings.followUp.enabled,
    windowHours:
      request.followUpWindowHours ?? current.settings.followUp.windowHours,
    questions: request.followUpQuestions ?? current.settings.followUp.questions,
  };
  if (followUp.enabled && followUp.questions.length === 0) {
    throw new CopilotBriefEditError(
      "A recorded follow-up needs at least one question; pass followUpQuestions.",
    );
  }
  const next = normalizeRoleAssessmentSettings({
    kind: current.settings.kind,
    codeTaskType: current.settings.codeTaskType,
    format,
    expectedHours: request.expectedHours ?? current.settings.expectedHours,
    deadlineDays: request.deadlineDays ?? current.settings.deadlineDays,
    timeLimitMinutes,
    startWindowHours:
      request.startWindowHours ?? current.settings.startWindowHours,
    environment: request.environment ?? current.settings.environment,
    enabledEvals:
      request.enabledEvals === null
        ? current.settings.enabledEvals
        : [...new Set(request.enabledEvals)],
    aiKeyProviders: current.settings.aiKeyProviders,
    aiBudgetUsd: current.settings.aiBudgetUsd,
    followUp,
    rankingWeightPreset: current.settings.rankingWeightPreset,
  });
  return {
    next,
    changes: describeRoleAssessmentChanges({
      from: current.settings,
      to: next,
    }),
  };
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
  const readRoleCandidate = (
    roleCandidateId: string,
  ): Promise<RoleCandidateTarget> =>
    readRoleCandidateTarget({ organizationId, roleCandidateId, database });
  const readRoleAssessment = (
    roleAssessmentId: string,
  ): Promise<RoleAssessmentTarget> =>
    readRoleAssessmentTarget({ organizationId, roleAssessmentId, database });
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
      name: CopilotToolName.SetRoleCandidateStatus,
      description:
        "Propose recording a role candidate's outcome (hired, rejected, withdrawn) or reopening it as active. Nothing changes until the recruiter confirms the card.",
      inputSchema: setRoleCandidateStatusInputSchema,
      execute: async (input, context) => {
        const target = await readRoleCandidate(input.roleCandidateId);
        const fromStatus = toRoleCandidateStatus(target.roleCandidate.status);
        if (fromStatus === input.status) {
          throw new CopilotActionNoChangeError(
            `${target.candidateName} is already ${ROLE_CANDIDATE_STATUS_LABELS[input.status].toLowerCase()}`,
          );
        }
        return propose({
          callId: context.callId,
          input: {
            kind: CopilotActionKind.SetRoleCandidateStatus,
            roleCandidateId: input.roleCandidateId,
            status: input.status,
          },
          preview: {
            kind: CopilotActionKind.SetRoleCandidateStatus,
            candidateName: target.candidateName,
            roleName: target.roleName,
            fromStatus,
            toStatus: input.status,
          },
          summary:
            input.status === RoleCandidateStatus.Active
              ? `Reopen ${target.candidateName} on ${target.roleName}`
              : `Mark ${target.candidateName} as ${ROLE_CANDIDATE_STATUS_LABELS[input.status].toLowerCase()} on ${target.roleName}`,
        });
      },
    }),
    defineTool({
      name: CopilotToolName.AddRoleCandidateNote,
      description:
        "Propose writing a note on a role candidate, in the recruiter's name. Nothing is written until the recruiter confirms the card.",
      inputSchema: addRoleCandidateNoteInputSchema,
      execute: async (input, context) => {
        const target = await readRoleCandidate(input.roleCandidateId);
        return propose({
          callId: context.callId,
          input: {
            kind: CopilotActionKind.AddRoleCandidateNote,
            roleCandidateId: input.roleCandidateId,
            body: input.body,
          },
          preview: {
            kind: CopilotActionKind.AddRoleCandidateNote,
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
        "Propose putting a candidate into an open role as a new role candidate. The role must already exist. Nothing is created until the recruiter confirms the card.",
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
        if (!candidate.isSearchable) throw new CandidateNotSearchableError();

        const existingRoleCandidates = await database
          .select({
            roleId: roleCandidate.roleId,
            roleName: role.name,
            status: roleCandidate.status,
          })
          .from(roleCandidate)
          .innerJoin(role, eq(role.id, roleCandidate.roleId))
          .where(
            and(
              eq(roleCandidate.organizationId, organizationId),
              eq(roleCandidate.candidateProfileId, input.candidateProfileId),
            ),
          );
        if (
          existingRoleCandidates.some((entry) => entry.roleId === roleRow.id)
        ) {
          throw new CandidateAlreadyInRoleError();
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
            otherRoleCandidates: existingRoleCandidates.map((entry) => ({
              roleName: entry.roleName,
              status: toRoleCandidateStatus(entry.status),
            })),
          },
          summary: `Shortlist ${candidate.name} into ${roleRow.name}`,
        });
      },
    }),
    defineTool({
      name: CopilotToolName.IssueAssessment,
      description:
        "Propose sending a role candidate one of its role's active assessments; get_role lists them. It goes out with that assessment's settings (format, time budget, environment, evals). Only an Owner or Admin can. Deadlines are in days from confirmation: expiresInDays is how long the invitation stays open (null for the default), dueInDays when the work is due (null to set it from the assessment's deadline when the candidate accepts; always null for a timed one). No email is sent. Nothing is issued until the recruiter confirms the card.",
      inputSchema: issueAssessmentInputSchema,
      execute: async (input, context) => {
        await assertManager();
        const target = await readRoleCandidate(input.roleCandidateId);
        if (target.roleStatus !== RoleStatus.Open) throw new RoleClosedError();

        const { roleAssessment: hosted } = await readRoleAssessment(
          input.roleAssessmentId,
        );
        if (hosted.roleId !== target.roleCandidate.roleId) {
          throw new RoleAssessmentNotOnRoleError();
        }
        if (hosted.status !== RoleAssessmentStatus.Active) {
          throw new RoleAssessmentNotActiveError(
            "Only an active assessment can be sent",
          );
        }
        const { settings } = toRoleAssessmentSummary(hosted);
        // Refused here too, so the recruiter never sees a card bound to fail.
        assertTimedBriefIssuable({
          format: settings.format,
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
              eq(
                assessment.candidateProfileId,
                target.roleCandidate.candidateProfileId,
              ),
              eq(assessment.roleAssessmentId, hosted.id),
              notInArray(assessment.status, [...ASSESSMENT_TERMINAL_STATUSES]),
            ),
          )
          .limit(1);
        if (open !== undefined) throw new AssessmentAlreadyOpenError();

        return propose({
          callId: context.callId,
          input: {
            kind: CopilotActionKind.IssueAssessment,
            roleCandidateId: input.roleCandidateId,
            roleAssessmentId: hosted.id,
            expiresInDays,
            dueInDays: input.dueInDays,
          },
          preview: {
            kind: CopilotActionKind.IssueAssessment,
            candidateName: target.candidateName,
            roleName: target.roleName,
            assessmentTitle: hosted.title,
            expectedHours: settings.expectedHours,
            expiresInDays,
            dueInDays: input.dueInDays,
            deadlineDays: settings.deadlineDays,
            timeLimitMinutes:
              settings.format === AssessmentFormat.Timed
                ? settings.timeLimitMinutes
                : null,
          },
          summary: `Issue the ${hosted.title} assessment to ${target.candidateName} for ${target.roleName}, the invitation open for ${expiresInDays} days`,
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
              status === undefined
                ? null
                : { from: current.status, to: status },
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
            assessmentTitle: detail.briefTitle,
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
            assessmentTitle: detail.briefTitle,
          },
          summary: `Complete ${detail.candidateName}'s ${detail.briefTitle} assessment for ${detail.roleName}`,
        });
      },
    }),
    defineTool({
      name: CopilotToolName.AddRoleAssessment,
      description: `Propose a new assessment on a role: its brief, and how the role gives it out (take-home or timed, the time budget and the days to submit), and optionally a recorded follow-up: questions the candidate answers on camera, on their own code and without an AI agent, after submitting, and success criteria: outcomes the code reviewer judges met, partly met or missed, which the candidate also sees. Write each criterion as an outcome ("Adds rate limiting to the login route"), not a quality ("Code is clean"). Write the whole brief yourself in Markdown: what to build, the constraints, what to hand in and what the reviewer will look at. ${ASSESSMENT_BRIEF_EDITOR_NOTES.join(" ")} Pick a codeTaskType when the task is clearly one (fixing planted bugs, a refactor, a speed-up, extending an existing codebase, or building from scratch); leave it null for General. Bug fix, refactor, performance and extend-codebase tasks start from a templateRepositoryFullName (owner/name) the workspace's GitHub App can read. For bug fix, refactor and performance, also write the codeTaskReference: the grader-only answer key (the planted bugs' symptom, root cause and location; the behaviour to preserve and what to improve; the metric, baseline and target), which the candidate never sees, so never repeat it in the brief or the success criteria. Environment and evals start at the defaults; change them afterwards with update_role_assessment. It is saved as a draft; set activate only when the recruiter asked to send it or make it live, since only an active assessment can be sent. Only an Owner or Admin can. Nothing is created until the recruiter confirms the card.`,
      inputSchema: addRoleAssessmentInputSchema,
      execute: async (input, context) => {
        await assertManager();
        const roleRow = await findRoleForOrganization({
          organizationId,
          roleId: input.roleId,
          database,
        });
        if (roleRow === null) throw new RoleNotFoundError();
        const settings = toRequestedRoleAssessmentSettings(input);
        if (
          !CODE_TASK_TYPES_AVAILABLE.includes(
            resolveCodeTaskType(settings.codeTaskType),
          )
        ) {
          throw new CodeTaskTypeUnavailableError();
        }
        assertCodeTaskReferenceMatches({
          kind: settings.kind,
          codeTaskType: settings.codeTaskType,
          codeTaskReference: input.codeTaskReference,
        });
        const requestedTemplate =
          input.templateRepositoryFullName?.trim() || null;
        const content = {
          title: input.title,
          body: input.body,
          stackTags: input.stackTags,
          settings,
          successCriteria: input.successCriteria ?? [],
          templateRepositoryFullName:
            requestedTemplate === null
              ? null
              : (
                  await validateTemplateRepository({
                    organizationId,
                    actorUserId,
                    templateRepositoryFullName: requestedTemplate,
                    database,
                  })
                ).fullName,
          codeTaskReference: input.codeTaskReference,
          activate: input.activate,
        };
        const publishBlocker = input.activate
          ? findRoleAssessmentContentPublishBlocker({
              kind: settings.kind,
              body: content.body,
              exercises: null,
              timeLimitMinutes: settings.timeLimitMinutes,
              codeTaskType: settings.codeTaskType,
              codeTaskReference: content.codeTaskReference,
              templateRepositoryFullName: content.templateRepositoryFullName,
            })
          : null;
        if (publishBlocker !== null) {
          throw new RoleAssessmentNotActiveError(publishBlocker);
        }

        return propose({
          callId: context.callId,
          input: {
            kind: CopilotActionKind.AddRoleAssessment,
            roleId: roleRow.id,
            ...content,
          },
          preview: {
            kind: CopilotActionKind.AddRoleAssessment,
            roleName: roleRow.name,
            ...content,
          },
          summary: `${input.activate ? "Add and activate" : "Add the draft"} ${input.title} on ${roleRow.name} as ${describeAssessmentTimeBudget(settings).join(", ")}${settings.codeTaskType === null || settings.codeTaskType === CodeTaskType.General ? "" : `, with task type ${CODE_TASK_TYPE_POLICIES[settings.codeTaskType].label}`}${settings.followUp.enabled ? `, with a recorded follow-up of ${pluralize(settings.followUp.questions.length, "question")}` : ""}${content.successCriteria.length === 0 ? "" : `, with ${content.successCriteria.length === 1 ? "1 success criterion" : `${content.successCriteria.length} success criteria`}`}`,
        });
      },
    }),
    defineTool({
      name: CopilotToolName.UpdateRoleAssessment,
      description:
        "Propose editing one of a role's assessments: its title, brief body, stack tags, template repository, success criteria (outcomes, not qualities; pass the full new list) or grader reference (the whole new codeTaskReference, for the task type it already has), and how the role gives it out (format, expected hours, time limit, days to submit, start window, environment, evals, and the recorded follow-up: on or off, its window and its questions). Pass only what changes; null leaves a field as it is. To change the body prefer bodyEdits, each find copied exactly from get_role_assessment's body and appearing there once; pass a whole body only when get_role_assessment showed all of it. If it has been sent, a content change, including the success criteria, or a change to the follow-up questions makes a new version; assessments already sent keep the content and settings they went out with. Only an Owner or Admin can. Nothing changes until the recruiter confirms the card.",
      inputSchema: updateRoleAssessmentInputSchema,
      execute: async (input, context) => {
        await assertManager();
        const { roleAssessment: current, roleName } = await readRoleAssessment(
          input.roleAssessmentId,
        );
        if (current.status === RoleAssessmentStatus.Archived) {
          throw new RoleAssessmentNotActiveError(
            "An archived assessment can't be edited; restore it first",
          );
        }
        if (current.kind === AssessmentKind.Simulation) {
          throw new CopilotBriefEditError(
            "A job simulation's scenario and settings are edited on its setup page; the copilot can't change them.",
          );
        }
        assertCodeTaskReferenceMatches({
          kind: AssessmentKind.Code,
          codeTaskType: toCodeTaskType(current.codeTaskType),
          codeTaskReference: input.codeTaskReference,
        });
        const content = await resolveContentEdit({
          organizationId,
          actorUserId,
          current,
          request: input,
          database,
        });
        const summary = toRoleAssessmentSummary(current);
        const settings = resolveSettingsEdit({
          current: summary,
          request: input,
        });
        const changesSettings = settings.changes.length > 0;
        const changesFollowUpQuestions = !areFollowUpQuestionsEqual(
          summary.settings.followUp.questions,
          settings.next.followUp.questions,
        );
        const changesContent =
          content.title !== undefined ||
          content.body !== undefined ||
          content.stackTags !== undefined ||
          content.templateRepositoryFullName !== undefined ||
          content.successCriteria !== undefined ||
          content.codeTaskReference !== undefined;
        if (!changesContent && !changesSettings) {
          throw new CopilotActionNoChangeError(
            `${current.title} already reads that way`,
          );
        }

        const changes = [
          content.title === undefined ? null : `retitle it ${content.title}`,
          content.body === undefined ? null : "edit its brief",
          content.stackTags === undefined ? null : "retag its stack",
          content.templateRepositoryFullName === undefined
            ? null
            : "change its starting repository",
          content.successCriteria === undefined
            ? null
            : "rewrite its success criteria",
          content.codeTaskReference === undefined
            ? null
            : "rewrite its grader reference",
          ...settings.changes,
        ].filter((change) => change !== null);
        return propose({
          callId: context.callId,
          input: {
            kind: CopilotActionKind.UpdateRoleAssessment,
            roleAssessmentId: current.id,
            ...content,
            settings: changesSettings ? settings.next : undefined,
          },
          preview: {
            kind: CopilotActionKind.UpdateRoleAssessment,
            roleName,
            assessmentTitle: current.title,
            version: current.version,
            bumpsVersion:
              (changesContent || changesFollowUpQuestions) &&
              current.firstIssuedAt !== null,
            title:
              content.title === undefined
                ? null
                : { from: current.title, to: content.title },
            body:
              content.body === undefined
                ? null
                : { from: current.body, to: content.body },
            stackTags:
              content.stackTags === undefined
                ? null
                : { from: current.stackTags, to: content.stackTags },
            templateRepository:
              content.templateRepositoryFullName === undefined
                ? null
                : {
                    from: current.templateRepositoryFullName,
                    to: content.templateRepositoryFullName,
                  },
            settings: changesSettings
              ? { from: summary.settings, to: settings.next }
              : null,
            successCriteria:
              content.successCriteria === undefined
                ? null
                : {
                    from: current.successCriteria,
                    to: content.successCriteria,
                  },
            codeTaskReference:
              content.codeTaskReference === undefined
                ? null
                : {
                    from: current.codeTaskReference,
                    to: content.codeTaskReference,
                  },
          },
          summary: `On ${roleName}'s ${current.title} assessment: ${changes.join(", ")}`,
        });
      },
    }),
    defineTool({
      name: CopilotToolName.SetRoleAssessmentStatus,
      description:
        "Propose publishing one of a role's assessments (active) so the role can send it, taking it back to draft, archiving it, or restoring an archived one. Save any edits first with update_role_assessment; an empty brief cannot be published. Only an Owner or Admin can. Nothing changes until the recruiter confirms the card.",
      inputSchema: setRoleAssessmentStatusInputSchema,
      execute: async (input, context) => {
        await assertManager();
        const { roleAssessment: current, roleName } = await readRoleAssessment(
          input.roleAssessmentId,
        );
        const from = toRoleAssessmentStatus(current.status);
        if (from === input.status) {
          throw new CopilotActionNoChangeError(
            `${current.title} is already ${ROLE_ASSESSMENT_STATUS_LABELS[from].toLowerCase()}`,
          );
        }
        if (
          input.status === RoleAssessmentStatus.Active &&
          current.body.trim() === ""
        ) {
          throw new RoleAssessmentNotActiveError(
            "Write the brief before making it active",
          );
        }

        return propose({
          callId: context.callId,
          input: {
            kind: CopilotActionKind.SetRoleAssessmentStatus,
            roleAssessmentId: current.id,
            status: input.status,
          },
          preview: {
            kind: CopilotActionKind.SetRoleAssessmentStatus,
            roleName,
            assessmentTitle: current.title,
            from,
            to: input.status,
          },
          summary:
            input.status === RoleAssessmentStatus.Active
              ? `Publish ${current.title} on ${roleName}`
              : `Move ${current.title} on ${roleName} to ${ROLE_ASSESSMENT_STATUS_LABELS[input.status].toLowerCase()}`,
        });
      },
    }),
    defineTool({
      name: CopilotToolName.RemoveRoleAssessment,
      description:
        "Propose taking an assessment off its role, so the role stops sending it. If any were already sent from it they are kept and it is archived rather than deleted. Only an Owner or Admin can. Nothing changes until the recruiter confirms the card.",
      inputSchema: copilotRoleAssessmentInputSchema,
      execute: async (input, context) => {
        await assertManager();
        const { roleAssessment: current, roleName } = await readRoleAssessment(
          input.roleAssessmentId,
        );
        if (current.status === RoleAssessmentStatus.Archived) {
          throw new CopilotActionNoChangeError(
            `${current.title} is already archived`,
          );
        }

        const [sent] = await database
          .select({ total: count() })
          .from(assessment)
          .where(eq(assessment.roleAssessmentId, current.id));
        const sentCount = sent?.total ?? 0;

        return propose({
          callId: context.callId,
          input: {
            kind: CopilotActionKind.RemoveRoleAssessment,
            roleAssessmentId: current.id,
          },
          preview: {
            kind: CopilotActionKind.RemoveRoleAssessment,
            roleName,
            assessmentTitle: current.title,
            sentCount,
          },
          summary: `Take ${current.title} off ${roleName}${sentCount === 0 ? "" : `, keeping the ${pluralize(sentCount, "assessment")} already sent`}`,
        });
      },
    }),
  ];
}
