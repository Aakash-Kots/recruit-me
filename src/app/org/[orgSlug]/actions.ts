"use server";
import { cookies, headers } from "next/headers";
import {
  RateLimiterMemory,
  RateLimiterRedis,
  RateLimiterRes,
} from "rate-limiter-flexible";
import { env } from "@/env";
import {
  GITHUB_APPS_BASE_URL,
  GITHUB_INSTALL_STATE_COOKIE,
  GITHUB_INSTALL_STATE_TTL_SECONDS,
} from "@/lib/constants/github-app";
import {
  COMPANY_DOCUMENT_UPLOAD_RATE_LIMIT,
  COMPANY_DOCUMENT_UPLOAD_RATE_LIMIT_WINDOW_SECONDS,
} from "@/lib/constants/company-context";
import { COPILOT_HISTORY_PAGE_SIZE } from "@/lib/constants/copilot";
import { ORGANIZATION_MANAGER_ROLES } from "@/lib/constants/organizations";
import { RESUME_SIGNED_URL_TTL_SECONDS } from "@/lib/constants/resume";
import {
  SUCCESS_CRITERIA_SUGGESTION_RATE_LIMIT,
  SUCCESS_CRITERIA_SUGGESTION_RATE_LIMIT_WINDOW_SECONDS,
} from "@/lib/constants/success-criteria";
import { SuccessCriteriaSuggestionRateLimitError } from "@/lib/errors/assessments";
import { CompanyDocumentUploadRateLimitError } from "@/lib/errors/company-context";
import { OrganizationRoleRequiredError } from "@/lib/errors/organizations";
import { toGrantableRoles } from "@/lib/helpers/organizations/to-grantable-roles";
import { toOrganizationRole } from "@/lib/helpers/organizations/to-organization-role";
import {
  addRoleCandidateNoteSchema,
  addRoleAssessmentSchema,
  cancelAssessmentSchema,
  candidateResumeUrlSchema,
  companyDocumentIdSchema,
  companyDocumentTypeUpdateSchema,
  companyDocumentUploadRequestSchema,
  companySourceIdSchema,
  completeAssessmentSchema,
  createJoinLinkSchema,
  createUrlCompanySourceSchema,
  createRoleSchema,
  invitationIdSchema,
  inviteMemberSchema,
  issueAssessmentSchema,
  joinLinkIdSchema,
  roleCandidateNoteIdSchema,
  listCopilotThreadsSchema,
  loadCopilotThreadSchema,
  mintCopilotAccessSchema,
  organizationIdSchema,
  organizationMemberSchema,
  removeOrganizationAiKeySchema,
  rerunAssessmentEvalSchema,
  saveOrganizationAiKeySchema,
  saveRoleAssessmentSchema,
  searchCopilotMentionsSchema,
  setCopilotThreadDeletedSchema,
  setRoleAssessmentRankingPresetSchema,
  setRoleAssessmentStatusSchema,
  sendSearchAssessmentSchema,
  signRecordingSegmentUrlsSchema,
  startSimulationPreviewCallSchema,
  suggestSuccessCriteriaSchema,
  setRoleCandidateStatusSchema,
  setRoleAssessmentOrderSchema,
  updateRoleCandidateNoteSchema,
  updateMemberRoleSchema,
  updateOrganizationSchema,
  updateRoleSchema,
  validateTemplateRepositorySchema,
  workspaceMcpConnectionIdSchema,
} from "@/lib/schemas";
import type { CompanyDocumentUploadTicket } from "@/lib/types/company-context";
import type { GithubInstallStart } from "@/lib/types/github-app";
import type { PendingInvitationSummary } from "@/lib/types/organizations";
import type { ResumeDocumentUrlResult } from "@/lib/types/resume";
import { createAuthenticatedAction } from "@/server/action-helpers";
import { auth } from "@/server/auth-config";
import { signRecordingSegmentUrls } from "@/server/services/assessment-recordings/sign-recording-segment-urls";
import { cancelAssessment } from "@/server/services/assessments/cancel-assessment";
import { completeAssessment } from "@/server/services/assessments/complete-assessment";
import { issueAssessment } from "@/server/services/assessments/issue-assessment";
import { sendAssessmentFromSearch } from "@/server/services/assessments/send-assessment-from-search";
import { requestAssessmentEvalRerun } from "@/server/services/assessment-evals/request-eval-rerun";
import { validateTemplateRepository } from "@/server/services/roles/validate-template-repository";
import { createCompanyDocumentUpload } from "@/server/services/company-context/create-company-document-upload";
import { deleteCompanyDocument } from "@/server/services/company-context/delete-company-document";
import { deleteCompanySource } from "@/server/services/company-context/delete-company-source";
import { startCompanyDocumentIngest } from "@/server/services/company-context/start-company-document-ingest";
import { createUrlCompanySource } from "@/server/services/company-context/sync/create-url-company-source";
import { requestCompanySourceSync } from "@/server/services/company-context/sync/request-company-source-sync";
import { updateCompanyDocumentType } from "@/server/services/company-context/update-company-document-type";
import { signGithubInstallState } from "@/server/github/install-state";
import { listCopilotThreads } from "@/server/services/copilot/list-copilot-threads";
import { loadCopilotThread } from "@/server/services/copilot/load-copilot-thread";
import { mintCopilotAccess } from "@/server/services/copilot/mint-copilot-access";
import { searchCopilotMentions } from "@/server/services/copilot/search-copilot-mentions";
import { setCopilotThreadDeleted } from "@/server/services/copilot/set-copilot-thread-deleted";
import { mintSimulationPreviewCallAccess } from "@/server/services/simulations/mint-simulation-preview-call-access";
import { disconnectGithubInstallation } from "@/server/services/github-app/disconnect-installation";
import { addRoleCandidateNote } from "@/server/services/role-candidates/add-role-candidate-note";
import { deleteRoleCandidateNote } from "@/server/services/role-candidates/delete-role-candidate-note";
import { setRoleCandidateStatus } from "@/server/services/role-candidates/set-role-candidate-status";
import { updateRoleCandidateNote } from "@/server/services/role-candidates/update-role-candidate-note";
import { assertOrganizationMember } from "@/server/services/organizations/assert-organization-member";
import { assertOrganizationRole } from "@/server/services/organizations/assert-organization-role";
import { createJoinLink } from "@/server/services/organizations/create-join-link";
import { translateInvitationError } from "@/server/services/organizations/helpers";
import { listPendingInvitations } from "@/server/services/organizations/list-pending-invitations";
import { removeMember } from "@/server/services/organizations/remove-member";
import { revokeJoinLink } from "@/server/services/organizations/revoke-join-link";
import { updateMemberRole } from "@/server/services/organizations/update-member-role";
import { removeOrganizationAiKey } from "@/server/services/organizations/remove-organization-ai-key";
import { saveOrganizationAiKey } from "@/server/services/organizations/save-organization-ai-key";
import { updateOrganization } from "@/server/services/organizations/update-organization";
import { createRole } from "@/server/services/roles/create-role";
import { addRoleAssessment } from "@/server/services/roles/add-role-assessment";
import { saveRoleAssessment } from "@/server/services/roles/save-role-assessment";
import { setRoleAssessmentOrder } from "@/server/services/roles/set-role-assessment-order";
import { setRoleAssessmentRankingPreset } from "@/server/services/roles/set-role-assessment-ranking-preset";
import { setRoleAssessmentStatus } from "@/server/services/roles/set-role-assessment-status";
import { updateRole } from "@/server/services/roles/update-role";
import { suggestSuccessCriteria } from "@/server/services/success-criteria/suggest-success-criteria";
import { findCandidateResumeForOrganization } from "@/server/services/resume/find-candidate-resume-for-organization";
import { redis } from "@/server/redis";
import { revokeWorkspaceMcpConnection } from "@/server/services/workspace-mcp/revoke-workspace-mcp-connection";
import { createSignedUrl } from "@/server/storage";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// Keyed per workspace, since documents belong to the org rather than whoever
// uploaded them; every accepted upload becomes an ingest run.
const companyDocumentUploadRateLimiter = new RateLimiterRedis({
  storeClient: redis,
  keyPrefix: "company-document-upload",
  points: COMPANY_DOCUMENT_UPLOAD_RATE_LIMIT,
  duration: COMPANY_DOCUMENT_UPLOAD_RATE_LIMIT_WINDOW_SECONDS,
  // A Redis outage degrades to per-instance counting rather than blocking uploads.
  insuranceLimiter: new RateLimiterMemory({
    points: COMPANY_DOCUMENT_UPLOAD_RATE_LIMIT,
    duration: COMPANY_DOCUMENT_UPLOAD_RATE_LIMIT_WINDOW_SECONDS,
  }),
});

// Keyed per user rather than per workspace: each Suggest is a paid model call
// one author fires, and a busy workspace must not spend a quiet author's budget.
const successCriteriaSuggestionRateLimiter = new RateLimiterRedis({
  storeClient: redis,
  keyPrefix: "success-criteria-suggestion",
  points: SUCCESS_CRITERIA_SUGGESTION_RATE_LIMIT,
  duration: SUCCESS_CRITERIA_SUGGESTION_RATE_LIMIT_WINDOW_SECONDS,
  // A Redis outage degrades to per-instance counting rather than blocking Suggest.
  insuranceLimiter: new RateLimiterMemory({
    points: SUCCESS_CRITERIA_SUGGESTION_RATE_LIMIT,
    duration: SUCCESS_CRITERIA_SUGGESTION_RATE_LIMIT_WINDOW_SECONDS,
  }),
});

// /////////////////////////////////////////////
/* Actions */
// /////////////////////////////////////////////

/** Rename the workspace; the slug is fixed for life. */
export const updateWorkspace = createAuthenticatedAction({
  schema: updateOrganizationSchema,
  refreshRouter: true,
  handler: ({ input, user }) =>
    updateOrganization({
      organizationId: input.organizationId,
      actorUserId: user.id,
      name: input.name,
    }),
});

/** Check and store the workspace's key for one AI provider, replacing any it held. */
export const saveWorkspaceAiKey = createAuthenticatedAction({
  schema: saveOrganizationAiKeySchema,
  refreshRouter: true,
  handler: ({ input, user }) =>
    saveOrganizationAiKey({
      organizationId: input.organizationId,
      actorUserId: user.id,
      provider: input.provider,
      key: input.key,
    }),
});

/** Remove the workspace's key for one AI provider. */
export const removeWorkspaceAiKey = createAuthenticatedAction({
  schema: removeOrganizationAiKeySchema,
  refreshRouter: true,
  handler: ({ input, user }) =>
    removeOrganizationAiKey({
      organizationId: input.organizationId,
      actorUserId: user.id,
      provider: input.provider,
    }),
});

// The plugin checks that the actor may invite, not which role they hand out,
// so the owner-only rule for granting ownership has to be enforced here.
/** Send an email-bound invitation and return the refreshed pending list. */
export const inviteMember = createAuthenticatedAction({
  schema: inviteMemberSchema,
  refreshRouter: true,
  handler: async ({ input, user }): Promise<PendingInvitationSummary[]> => {
    const actor = await assertOrganizationRole({
      organizationId: input.organizationId,
      userId: user.id,
      allowedRoles: ORGANIZATION_MANAGER_ROLES,
    });
    const grantableRoles = toGrantableRoles(toOrganizationRole(actor.role));
    if (!grantableRoles.includes(input.role)) {
      throw new OrganizationRoleRequiredError();
    }

    await translateInvitationError(async () => {
      await auth.api.createInvitation({
        body: {
          email: input.email,
          role: input.role,
          organizationId: input.organizationId,
        },
        headers: await headers(),
      });
    });

    return listPendingInvitations({
      organizationId: input.organizationId,
      actorUserId: user.id,
    });
  },
});

/** Withdraw an invitation that has not been answered. */
export const cancelInvitation = createAuthenticatedAction({
  schema: invitationIdSchema,
  refreshRouter: true,
  handler: async ({ input }): Promise<void> => {
    await translateInvitationError(async () => {
      await auth.api.cancelInvitation({
        body: { invitationId: input.invitationId },
        headers: await headers(),
      });
    });
  },
});

/** Change a member's role. */
export const changeMemberRole = createAuthenticatedAction({
  schema: updateMemberRoleSchema,
  refreshRouter: true,
  handler: async ({ input, user }) => {
    const updated = await updateMemberRole({
      organizationId: input.organizationId,
      actorUserId: user.id,
      memberId: input.memberId,
      role: input.role,
    });
    return toOrganizationRole(updated.role);
  },
});

/** Remove someone else from the workspace. */
export const removeWorkspaceMember = createAuthenticatedAction({
  schema: organizationMemberSchema,
  refreshRouter: true,
  handler: ({ input, user }) =>
    removeMember({
      organizationId: input.organizationId,
      actorUserId: user.id,
      memberId: input.memberId,
    }),
});

/** Leave the workspace, unless that would leave it without an owner. */
export const leaveWorkspace = createAuthenticatedAction({
  schema: organizationIdSchema,
  handler: async ({ input, user }): Promise<void> => {
    const membership = await assertOrganizationMember({
      organizationId: input.organizationId,
      userId: user.id,
    });
    await removeMember({
      organizationId: input.organizationId,
      actorUserId: user.id,
      memberId: membership.id,
    });
  },
});

/** Mint an open join link for the workspace. */
export const createWorkspaceJoinLink = createAuthenticatedAction({
  schema: createJoinLinkSchema,
  handler: ({ input, user }) =>
    createJoinLink({
      organizationId: input.organizationId,
      actorUserId: user.id,
      role: input.role,
      expiresInSeconds: input.expiresInSeconds,
    }),
});

/** Stop a join link admitting anyone else. */
export const revokeWorkspaceJoinLink = createAuthenticatedAction({
  schema: joinLinkIdSchema,
  refreshRouter: true,
  handler: ({ input, user }) =>
    revokeJoinLink({
      organizationId: input.organizationId,
      actorUserId: user.id,
      joinLinkId: input.joinLinkId,
    }),
});

/** Revoke a connected app's access to the workspace: your own, or anyone's as a manager. */
export const revokeWorkspaceConnectedApp = createAuthenticatedAction({
  schema: workspaceMcpConnectionIdSchema,
  refreshRouter: true,
  handler: ({ input, user }) =>
    revokeWorkspaceMcpConnection({
      organizationId: input.organizationId,
      actorUserId: user.id,
      consentId: input.consentId,
    }),
});

/** Open a new role. */
export const createWorkspaceRole = createAuthenticatedAction({
  schema: createRoleSchema,
  refreshRouter: true,
  handler: ({ input, user }) =>
    createRole({
      organizationId: input.organizationId,
      actorUserId: user.id,
      name: input.name,
      description: input.description,
      category: input.category,
    }),
});

/** Rename a role, rewrite its description, change its category, or open and close it. */
export const updateWorkspaceRole = createAuthenticatedAction({
  schema: updateRoleSchema,
  refreshRouter: true,
  handler: ({ input, user }) =>
    updateRole({
      organizationId: input.organizationId,
      actorUserId: user.id,
      roleId: input.roleId,
      name: input.name,
      description: input.description,
      status: input.status,
      category: input.category,
    }),
});

/** Save which assessments a role keeps and their order. */
export const saveWorkspaceRoleAssessmentOrder = createAuthenticatedAction({
  schema: setRoleAssessmentOrderSchema,
  refreshRouter: true,
  handler: ({ input, user }) =>
    setRoleAssessmentOrder({
      organizationId: input.organizationId,
      actorUserId: user.id,
      roleId: input.roleId,
      roleAssessmentIds: input.roleAssessmentIds,
    }),
});

/** Add an assessment to the end of a role's assessments with its brief, as a draft or published. */
export const addWorkspaceRoleAssessment = createAuthenticatedAction({
  schema: addRoleAssessmentSchema,
  refreshRouter: true,
  handler: ({ input, user }) =>
    addRoleAssessment({
      organizationId: input.organizationId,
      actorUserId: user.id,
      roleId: input.roleId,
      title: input.title,
      settings: input.settings,
      exercises: input.exercises,
      body: input.body,
      stackTags: input.stackTags,
      templateRepositoryFullName: input.templateRepositoryFullName,
      successCriteria: input.successCriteria,
      codeTaskReference: input.codeTaskReference,
      intent: input.intent,
    }),
});

/** Save everything about a role assessment at once, publishing a draft when asked. */
export const saveWorkspaceRoleAssessment = createAuthenticatedAction({
  schema: saveRoleAssessmentSchema,
  refreshRouter: true,
  handler: ({ input, user }) =>
    saveRoleAssessment({
      organizationId: input.organizationId,
      actorUserId: user.id,
      roleAssessmentId: input.roleAssessmentId,
      title: input.title,
      body: input.body,
      stackTags: input.stackTags,
      templateRepositoryFullName: input.templateRepositoryFullName,
      exercises: input.exercises,
      successCriteria: input.successCriteria,
      codeTaskReference: input.codeTaskReference,
      settings: input.settings,
      publish: input.publish,
    }),
});

// Minted on open rather than on page load, so the short-lived URL starts its
// clock when someone actually looks; the viewer calls back when it lapses.
/** Sign a short-lived URL for a tracked candidate's active resume. */
export const signCandidateResumeUrl = createAuthenticatedAction({
  schema: candidateResumeUrlSchema,
  handler: async ({ input, user }): Promise<ResumeDocumentUrlResult> => {
    const storageKey = await findCandidateResumeForOrganization({
      organizationId: input.organizationId,
      actorUserId: user.id,
      candidateProfileId: input.candidateProfileId,
    });
    return {
      signedUrl: await createSignedUrl(
        storageKey,
        RESUME_SIGNED_URL_TTL_SECONDS,
      ),
    };
  },
});

// The player calls back before its batch lapses, since a long recording outlives
// the URLs it was loaded with.
/** Re-sign playback URLs for every uploaded segment of an assessment's recording. */
export const signAssessmentRecordingSegmentUrls = createAuthenticatedAction({
  schema: signRecordingSegmentUrlsSchema,
  handler: ({ input, user, receivedAt }) =>
    signRecordingSegmentUrls({
      organizationId: input.organizationId,
      actorUserId: user.id,
      assessmentId: input.assessmentId,
      kind: input.kind,
      now: receivedAt,
    }),
});

/** Record a role candidate's outcome, or reopen it. */
export const setWorkspaceRoleCandidateStatus = createAuthenticatedAction({
  schema: setRoleCandidateStatusSchema,
  refreshRouter: true,
  handler: ({ input, user }) =>
    setRoleCandidateStatus({
      organizationId: input.organizationId,
      actorUserId: user.id,
      roleCandidateId: input.roleCandidateId,
      status: input.status,
    }),
});

/** Write a note on a role candidate. */
export const addWorkspaceRoleCandidateNote = createAuthenticatedAction({
  schema: addRoleCandidateNoteSchema,
  refreshRouter: true,
  handler: ({ input, user }) =>
    addRoleCandidateNote({
      organizationId: input.organizationId,
      actorUserId: user.id,
      roleCandidateId: input.roleCandidateId,
      body: input.body,
    }),
});

/** Rewrite one of your own notes. */
export const editWorkspaceRoleCandidateNote = createAuthenticatedAction({
  schema: updateRoleCandidateNoteSchema,
  refreshRouter: true,
  handler: ({ input, user }) =>
    updateRoleCandidateNote({
      organizationId: input.organizationId,
      actorUserId: user.id,
      noteId: input.noteId,
      body: input.body,
    }),
});

/** Delete one of your own notes. */
export const removeWorkspaceRoleCandidateNote = createAuthenticatedAction({
  schema: roleCandidateNoteIdSchema,
  refreshRouter: true,
  handler: ({ input, user }) =>
    deleteRoleCandidateNote({
      organizationId: input.organizationId,
      actorUserId: user.id,
      noteId: input.noteId,
    }),
});

// The install URL is built here rather than in the browser because the same call
// has to sign the state and set the nonce cookie that makes it single-use, and
// because the App slug never belongs in the client bundle.
/** Start an App installation bound to this workspace, and say where to send the browser. */
export const beginGithubInstallation = createAuthenticatedAction({
  schema: organizationIdSchema,
  handler: async ({ input, user }): Promise<GithubInstallStart> => {
    await assertOrganizationRole({
      organizationId: input.organizationId,
      userId: user.id,
      allowedRoles: ORGANIZATION_MANAGER_ROLES,
    });

    const { state, nonce } = signGithubInstallState({
      organizationId: input.organizationId,
      userId: user.id,
    });

    const cookieStore = await cookies();
    cookieStore.set(GITHUB_INSTALL_STATE_COOKIE, nonce, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      maxAge: GITHUB_INSTALL_STATE_TTL_SECONDS,
      path: "/",
    });

    return {
      installUrl: `${GITHUB_APPS_BASE_URL}/${env.GITHUB_APP_SLUG}/installations/new?state=${encodeURIComponent(state)}`,
    };
  },
});

/** Uninstall the App from GitHub and mark the workspace disconnected. */
export const disconnectGithub = createAuthenticatedAction({
  schema: organizationIdSchema,
  refreshRouter: true,
  handler: ({ input, user }) =>
    disconnectGithubInstallation({
      organizationId: input.organizationId,
      actorUserId: user.id,
    }),
});

/** Publish, un-publish, archive, or restore a role assessment. */
export const setWorkspaceRoleAssessmentStatus = createAuthenticatedAction({
  schema: setRoleAssessmentStatusSchema,
  refreshRouter: true,
  handler: ({ input, user }) =>
    setRoleAssessmentStatus({
      organizationId: input.organizationId,
      actorUserId: user.id,
      roleAssessmentId: input.roleAssessmentId,
      status: input.status,
    }),
});

/** Change how a role assessment's submitted candidates are weighed when ranked. */
export const setWorkspaceRoleAssessmentRankingPreset = createAuthenticatedAction({
  schema: setRoleAssessmentRankingPresetSchema,
  refreshRouter: true,
  handler: ({ input, user }) =>
    setRoleAssessmentRankingPreset({
      organizationId: input.organizationId,
      actorUserId: user.id,
      roleAssessmentId: input.roleAssessmentId,
      rankingWeightPreset: input.rankingWeightPreset,
    }),
});

// Fired on blur rather than on save so a typo is caught while the author is
// still looking at the field, and so each check is one deliberate round trip.
/** Check a template repository against the workspace's App installation. */
export const checkTemplateRepository = createAuthenticatedAction({
  schema: validateTemplateRepositorySchema,
  handler: ({ input, user }) =>
    validateTemplateRepository({
      organizationId: input.organizationId,
      actorUserId: user.id,
      templateRepositoryFullName: input.templateRepositoryFullName,
    }),
});

// Nothing is written, so no refresh: suggestions and flags live in the step
// until the author adds one, and it saves with the rest of the wizard.
/** Draft success criteria from the brief and flag weak existing ones. */
export const suggestSuccessCriteriaAction = createAuthenticatedAction({
  schema: suggestSuccessCriteriaSchema,
  handler: async ({ input, user }) => {
    try {
      await successCriteriaSuggestionRateLimiter.consume(user.id);
    } catch (error) {
      // Only a spent budget is a rate limit; a Redis outage must not read as one.
      if (error instanceof RateLimiterRes) {
        throw new SuccessCriteriaSuggestionRateLimitError();
      }
      throw error;
    }

    return suggestSuccessCriteria({
      organizationId: input.organizationId,
      actorUserId: user.id,
      roleId: input.roleId,
      title: input.title,
      body: input.body,
      stackTags: input.stackTags,
      criteria: input.criteria,
      codeTaskType: input.codeTaskType,
      codeTaskReference: input.codeTaskReference,
    });
  },
});

// The ISO due date crosses the wire as a string and becomes a Date here; left
// null, provisioning derives the deadline from the role assessment at acceptance.
/** Issue an active role assessment to a role candidate as a new assessment invitation. */
export const issueRoleCandidateAssessment = createAuthenticatedAction({
  schema: issueAssessmentSchema,
  refreshRouter: true,
  handler: ({ input, user }) =>
    issueAssessment({
      organizationId: input.organizationId,
      actorUserId: user.id,
      roleCandidateId: input.roleCandidateId,
      roleAssessmentId: input.roleAssessmentId,
      dueAt: input.dueAt === null ? null : new Date(input.dueAt),
      invitationExpiresAt: new Date(input.invitationExpiresAt),
      timeZone: input.timeZone,
    }),
});

/** Send a role assessment to a candidate found in search, adding them to its role if needed. */
export const sendSearchAssessment = createAuthenticatedAction({
  schema: sendSearchAssessmentSchema,
  refreshRouter: true,
  handler: ({ input, user }) =>
    sendAssessmentFromSearch({
      organizationId: input.organizationId,
      actorUserId: user.id,
      candidateProfileId: input.candidateProfileId,
      roleAssessmentId: input.roleAssessmentId,
      dueAt: input.dueAt === null ? null : new Date(input.dueAt),
      invitationExpiresAt: new Date(input.invitationExpiresAt),
      timeZone: input.timeZone,
    }),
});

/** Cancel an assessment the workspace issued, freezing it if work had begun. */
export const cancelWorkspaceAssessment = createAuthenticatedAction({
  schema: cancelAssessmentSchema,
  refreshRouter: true,
  handler: ({ input, user }) =>
    cancelAssessment({
      organizationId: input.organizationId,
      actorUserId: user.id,
      assessmentId: input.assessmentId,
    }),
});

/** Re-run one eval on an assessment's submitted head, for a workspace manager. */
export const rerunWorkspaceAssessmentEval = createAuthenticatedAction({
  schema: rerunAssessmentEvalSchema,
  handler: ({ input, user }) =>
    requestAssessmentEvalRerun({
      organizationId: input.organizationId,
      actorUserId: user.id,
      assessmentId: input.assessmentId,
      eval: input.eval,
    }),
});

/** Close a submitted assessment. */
export const completeWorkspaceAssessment = createAuthenticatedAction({
  schema: completeAssessmentSchema,
  refreshRouter: true,
  handler: ({ input, user }) =>
    completeAssessment({
      organizationId: input.organizationId,
      actorUserId: user.id,
      assessmentId: input.assessmentId,
    }),
});

// `threadId` null creates the thread, which the client asks for only on the first
// send; every reconnect re-mints for the thread it already has.
/** Authorize a member and mint a socket token for one copilot thread. */
export const mintCopilotAccessAction = createAuthenticatedAction({
  schema: mintCopilotAccessSchema,
  handler: ({ input, user }) =>
    mintCopilotAccess({
      userId: user.id,
      organizationId: input.organizationId,
      threadId: input.threadId,
    }),
});

// Not refreshing: a re-render mid-call would reset the editor around the open
// sheet; the sheet marks the readiness item itself from the hash it dialled.
/** Open a manager's Test call against the scenario in the editor and mint its socket token. */
export const startSimulationPreviewCall = createAuthenticatedAction({
  schema: startSimulationPreviewCallSchema,
  handler: ({ input, user, receivedAt }) =>
    mintSimulationPreviewCallAccess({
      organizationId: input.organizationId,
      userId: user.id,
      roleAssessmentId: input.roleAssessmentId,
      exercise: input.exercise,
      now: receivedAt,
    }),
});

/** Reload one copilot thread's full history after the socket's replay ring ran out. */
export const loadCopilotThreadAction = createAuthenticatedAction({
  schema: loadCopilotThreadSchema,
  handler: ({ input, user }) =>
    loadCopilotThread({
      userId: user.id,
      organizationId: input.organizationId,
      threadId: input.threadId,
    }),
});

/** One page of the History popover: the viewer's threads, or every member's for a manager. */
export const listCopilotThreadsAction = createAuthenticatedAction({
  schema: listCopilotThreadsSchema,
  handler: ({ input, user }) =>
    listCopilotThreads({
      organizationId: input.organizationId,
      userId: user.id,
      scope: input.scope,
      cursor: input.cursor,
      limit: COPILOT_HISTORY_PAGE_SIZE,
    }),
});

/** Move one of the viewer's copilot threads to Deleted, or restore it from there. */
export const setCopilotThreadDeletedAction = createAuthenticatedAction({
  schema: setCopilotThreadDeletedSchema,
  refreshRouter: true,
  handler: ({ input, user }) =>
    setCopilotThreadDeleted({
      organizationId: input.organizationId,
      userId: user.id,
      threadId: input.threadId,
      isDeleted: input.isDeleted,
    }),
});

/** The composer's @ picker matches for a query, grouped by mentionable kind. */
export const searchCopilotMentionsAction = createAuthenticatedAction({
  schema: searchCopilotMentionsSchema,
  handler: ({ input, user }) =>
    searchCopilotMentions({
      organizationId: input.organizationId,
      userId: user.id,
      query: input.query,
    }),
});

// The role check runs before the limiter, so a non-manager cannot spend the budget.
/** Authorize a company document upload and return a URL the browser may PUT it to. */
export const requestCompanyDocumentUpload = createAuthenticatedAction({
  schema: companyDocumentUploadRequestSchema,
  handler: async ({ input, user }): Promise<CompanyDocumentUploadTicket> => {
    await assertOrganizationRole({
      organizationId: input.organizationId,
      userId: user.id,
      allowedRoles: ORGANIZATION_MANAGER_ROLES,
    });
    try {
      await companyDocumentUploadRateLimiter.consume(input.organizationId);
    } catch (error) {
      // Only a spent budget is a rate limit; a Redis outage must not read as one.
      if (error instanceof RateLimiterRes) {
        throw new CompanyDocumentUploadRateLimitError();
      }
      throw error;
    }

    return createCompanyDocumentUpload({
      organizationId: input.organizationId,
      userId: user.id,
      originalFilename: input.originalFilename,
      contentType: input.contentType,
      byteSize: input.byteSize,
    });
  },
});

/** Confirm a company document finished uploading and queue it to be read. */
export const confirmCompanyDocumentUpload = createAuthenticatedAction({
  schema: companyDocumentIdSchema,
  refreshRouter: true,
  handler: async ({ input, user }): Promise<void> => {
    await assertOrganizationRole({
      organizationId: input.organizationId,
      userId: user.id,
      allowedRoles: ORGANIZATION_MANAGER_ROLES,
    });
    await startCompanyDocumentIngest({
      organizationId: input.organizationId,
      documentId: input.documentId,
    });
  },
});

/** Delete one company document and its stored file. */
export const deleteCompanyDocumentAction = createAuthenticatedAction({
  schema: companyDocumentIdSchema,
  refreshRouter: true,
  handler: async ({ input, user }): Promise<void> => {
    await assertOrganizationRole({
      organizationId: input.organizationId,
      userId: user.id,
      allowedRoles: ORGANIZATION_MANAGER_ROLES,
    });
    await deleteCompanyDocument({
      organizationId: input.organizationId,
      documentId: input.documentId,
    });
  },
});

/** Delete a company context source and every document in it. */
export const deleteCompanySourceAction = createAuthenticatedAction({
  schema: companySourceIdSchema,
  refreshRouter: true,
  handler: async ({ input, user }): Promise<void> => {
    await assertOrganizationRole({
      organizationId: input.organizationId,
      userId: user.id,
      allowedRoles: ORGANIZATION_MANAGER_ROLES,
    });
    await deleteCompanySource({
      organizationId: input.organizationId,
      sourceId: input.sourceId,
    });
  },
});

/** Add a website to a workspace's company context and start reading it. */
export const addCompanyUrlSourceAction = createAuthenticatedAction({
  schema: createUrlCompanySourceSchema,
  refreshRouter: true,
  handler: async ({ input, user }): Promise<string> => {
    await assertOrganizationRole({
      organizationId: input.organizationId,
      userId: user.id,
      allowedRoles: ORGANIZATION_MANAGER_ROLES,
    });
    return createUrlCompanySource({ userId: user.id, input });
  },
});

/** Re-read a pulled company context source now instead of waiting for its schedule. */
export const syncCompanySourceNowAction = createAuthenticatedAction({
  schema: companySourceIdSchema,
  refreshRouter: true,
  handler: async ({ input, user }): Promise<void> => {
    await assertOrganizationRole({
      organizationId: input.organizationId,
      userId: user.id,
      allowedRoles: ORGANIZATION_MANAGER_ROLES,
    });
    await requestCompanySourceSync({
      organizationId: input.organizationId,
      sourceId: input.sourceId,
    });
  },
});

/** Re-label a company document's type. */
export const updateCompanyDocumentTypeAction = createAuthenticatedAction({
  schema: companyDocumentTypeUpdateSchema,
  refreshRouter: true,
  handler: async ({ input, user }): Promise<void> => {
    await assertOrganizationRole({
      organizationId: input.organizationId,
      userId: user.id,
      allowedRoles: ORGANIZATION_MANAGER_ROLES,
    });
    await updateCompanyDocumentType({
      organizationId: input.organizationId,
      documentId: input.documentId,
      documentType: input.documentType,
    });
  },
});
