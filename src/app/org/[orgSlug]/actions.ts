"use server";
import { cookies, headers } from "next/headers";
import { env } from "@/env";
import {
  GITHUB_APPS_BASE_URL,
  GITHUB_INSTALL_STATE_COOKIE,
  GITHUB_INSTALL_STATE_TTL_SECONDS,
} from "@/lib/constants/github-app";
import { COPILOT_HISTORY_PAGE_SIZE } from "@/lib/constants/copilot";
import { ORGANIZATION_MANAGER_ROLES } from "@/lib/constants/organizations";
import { RESUME_SIGNED_URL_TTL_SECONDS } from "@/lib/constants/resume";
import { LeadSource } from "@/lib/enums/leads";
import { OrganizationRoleRequiredError } from "@/lib/errors/organizations";
import { toGrantableRoles } from "@/lib/helpers/organizations/to-grantable-roles";
import { toOrganizationRole } from "@/lib/helpers/organizations/to-organization-role";
import {
  addLeadNoteSchema,
  callIdSchema,
  callLinkIdSchema,
  cancelAssessmentSchema,
  candidateResumeUrlSchema,
  completeAssessmentSchema,
  completeCallSchema,
  createBriefSchema,
  createJoinLinkSchema,
  createRoleSchema,
  invitationIdSchema,
  inviteMemberSchema,
  issueAssessmentSchema,
  joinLinkIdSchema,
  leadNoteIdSchema,
  listBusinessWorkbenchTerminalCommandsSchema,
  listCopilotThreadsSchema,
  loadCopilotThreadSchema,
  loadBusinessAgentTranscriptPageSchema,
  mintCopilotAccessSchema,
  moveLeadSchema,
  organizationIdSchema,
  organizationMemberSchema,
  saveHumanReviewSchema,
  scheduleCallSchema,
  searchCopilotMentionsSchema,
  setBriefStatusSchema,
  setLeadStatusSchema,
  shortlistCandidateSchema,
  updateBriefEvalsSchema,
  updateBriefSchema,
  updateCallSchema,
  updateLeadNoteSchema,
  updateMemberRoleSchema,
  updateOrganizationSchema,
  updateRoleSchema,
  updateRoleStagesSchema,
  updateRubricSchema,
  upsertCallLinkSchema,
  validateTemplateRepositorySchema,
} from "@/lib/schemas";
import type { GithubInstallStart } from "@/lib/types/github-app";
import type { PendingInvitationSummary } from "@/lib/types/organizations";
import type { ResumeDocumentUrlResult } from "@/lib/types/resume";
import { createAuthenticatedAction } from "@/server/action-helpers";
import { auth } from "@/server/auth-config";
import { cancelAssessment } from "@/server/services/assessments/cancel-assessment";
import { completeAssessment } from "@/server/services/assessments/complete-assessment";
import { issueAssessment } from "@/server/services/assessments/issue-assessment";
import { saveHumanReview } from "@/server/services/assessments/save-human-review";
import { createBrief } from "@/server/services/assessment-briefs/create-brief";
import { setBriefStatus } from "@/server/services/assessment-briefs/set-brief-status";
import { updateBrief } from "@/server/services/assessment-briefs/update-brief";
import { updateBriefEvals } from "@/server/services/assessment-briefs/update-brief-evals";
import { updateRubric } from "@/server/services/assessment-briefs/update-rubric";
import { validateTemplateRepository } from "@/server/services/assessment-briefs/validate-template-repository";
import { signGithubInstallState } from "@/server/github/install-state";
import { cancelCall } from "@/server/services/calls/cancel-call";
import { completeCall } from "@/server/services/calls/complete-call";
import { deleteCallLink } from "@/server/services/calls/delete-call-link";
import { scheduleCall } from "@/server/services/calls/schedule-call";
import { setDefaultCallLink } from "@/server/services/calls/set-default-call-link";
import { updateCall } from "@/server/services/calls/update-call";
import { upsertCallLink } from "@/server/services/calls/upsert-call-link";
import { listCopilotThreads } from "@/server/services/copilot/list-copilot-threads";
import { loadCopilotThread } from "@/server/services/copilot/load-copilot-thread";
import { mintCopilotAccess } from "@/server/services/copilot/mint-copilot-access";
import { searchCopilotMentions } from "@/server/services/copilot/search-copilot-mentions";
import { disconnectGithubInstallation } from "@/server/services/github-app/disconnect-installation";
import { addLeadNote } from "@/server/services/leads/add-lead-note";
import { createLead } from "@/server/services/leads/create-lead";
import { deleteLeadNote } from "@/server/services/leads/delete-lead-note";
import { moveLead } from "@/server/services/leads/move-lead";
import { setLeadStatus } from "@/server/services/leads/set-lead-status";
import { updateLeadNote } from "@/server/services/leads/update-lead-note";
import { assertOrganizationMember } from "@/server/services/organizations/assert-organization-member";
import { assertOrganizationRole } from "@/server/services/organizations/assert-organization-role";
import { createJoinLink } from "@/server/services/organizations/create-join-link";
import { translateInvitationError } from "@/server/services/organizations/helpers";
import { listPendingInvitations } from "@/server/services/organizations/list-pending-invitations";
import { removeMember } from "@/server/services/organizations/remove-member";
import { revokeJoinLink } from "@/server/services/organizations/revoke-join-link";
import { updateMemberRole } from "@/server/services/organizations/update-member-role";
import { updateOrganization } from "@/server/services/organizations/update-organization";
import { createRole } from "@/server/services/roles/create-role";
import { updateRole } from "@/server/services/roles/update-role";
import { updateRoleStages } from "@/server/services/roles/update-role-stages";
import { findCandidateResumeForOrganization } from "@/server/services/resume/find-candidate-resume-for-organization";
import { listBusinessWorkbenchTerminalCommands } from "@/server/services/workbench/list-business-workbench-terminal-commands";
import { loadBusinessAgentTranscript } from "@/server/services/workbench/load-business-agent-transcript";
import { createSignedUrl } from "@/server/storage";

// /////////////////////////////////////////////
/* Actions */
// /////////////////////////////////////////////

/** Rename the workspace; the slug is fixed for life. */
export const updateWorkspace = createAuthenticatedAction({
  schema: updateOrganizationSchema,
  handler: ({ input, user }) =>
    updateOrganization({
      organizationId: input.organizationId,
      actorUserId: user.id,
      name: input.name,
    }),
});

// The plugin checks that the actor may invite, not which role they hand out,
// so the owner-only rule for granting ownership has to be enforced here.
/** Send an email-bound invitation and return the refreshed pending list. */
export const inviteMember = createAuthenticatedAction({
  schema: inviteMemberSchema,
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
  handler: ({ input, user }) =>
    revokeJoinLink({
      organizationId: input.organizationId,
      actorUserId: user.id,
      joinLinkId: input.joinLinkId,
    }),
});

/** Open a new role, already carrying the default stages. */
export const createWorkspaceRole = createAuthenticatedAction({
  schema: createRoleSchema,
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

/** Save a role's whole stage list: adds, renames, reorders and deletes. */
export const saveWorkspaceRoleStages = createAuthenticatedAction({
  schema: updateRoleStagesSchema,
  handler: ({ input, user }) =>
    updateRoleStages({
      organizationId: input.organizationId,
      actorUserId: user.id,
      roleId: input.roleId,
      stages: input.stages,
      reassignments: input.reassignments,
    }),
});

/** Put a candidate found in search into a role as a new lead. */
export const shortlistCandidate = createAuthenticatedAction({
  schema: shortlistCandidateSchema,
  handler: ({ input, user }) =>
    createLead({
      organizationId: input.organizationId,
      actorUserId: user.id,
      roleId: input.roleId,
      candidateProfileId: input.candidateProfileId,
      source: LeadSource.Search,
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
      signedUrl: await createSignedUrl(storageKey, RESUME_SIGNED_URL_TTL_SECONDS),
    };
  },
});

/** Move a lead to another stage of its own role. */
export const moveWorkspaceLead = createAuthenticatedAction({
  schema: moveLeadSchema,
  handler: ({ input, user }) =>
    moveLead({
      organizationId: input.organizationId,
      actorUserId: user.id,
      leadId: input.leadId,
      toStageId: input.toStageId,
    }),
});

/** Record a lead's outcome, or reopen it. */
export const setWorkspaceLeadStatus = createAuthenticatedAction({
  schema: setLeadStatusSchema,
  handler: ({ input, user }) =>
    setLeadStatus({
      organizationId: input.organizationId,
      actorUserId: user.id,
      leadId: input.leadId,
      status: input.status,
    }),
});

/** Write a note on a lead. */
export const addWorkspaceLeadNote = createAuthenticatedAction({
  schema: addLeadNoteSchema,
  handler: ({ input, user }) =>
    addLeadNote({
      organizationId: input.organizationId,
      actorUserId: user.id,
      leadId: input.leadId,
      body: input.body,
    }),
});

/** Rewrite one of your own notes. */
export const editWorkspaceLeadNote = createAuthenticatedAction({
  schema: updateLeadNoteSchema,
  handler: ({ input, user }) =>
    updateLeadNote({
      organizationId: input.organizationId,
      actorUserId: user.id,
      noteId: input.noteId,
      body: input.body,
    }),
});

/** Delete one of your own notes. */
export const removeWorkspaceLeadNote = createAuthenticatedAction({
  schema: leadNoteIdSchema,
  handler: ({ input, user }) =>
    deleteLeadNote({
      organizationId: input.organizationId,
      actorUserId: user.id,
      noteId: input.noteId,
    }),
});

/** Save a workspace meeting link, or rewrite one that already exists. */
export const saveCallLink = createAuthenticatedAction({
  schema: upsertCallLinkSchema,
  handler: ({ input, user }) =>
    upsertCallLink({
      organizationId: input.organizationId,
      actorUserId: user.id,
      callLinkId: input.callLinkId,
      label: input.label,
      url: input.url,
      kind: input.kind,
    }),
});

/** Forget a saved meeting link; calls already booked on it keep their URL. */
export const removeCallLink = createAuthenticatedAction({
  schema: callLinkIdSchema,
  handler: ({ input, user }) =>
    deleteCallLink({
      organizationId: input.organizationId,
      actorUserId: user.id,
      callLinkId: input.callLinkId,
    }),
});

/** Make one saved link the one the schedule form preselects. */
export const makeCallLinkDefault = createAuthenticatedAction({
  schema: callLinkIdSchema,
  handler: ({ input, user }) =>
    setDefaultCallLink({
      organizationId: input.organizationId,
      actorUserId: user.id,
      callLinkId: input.callLinkId,
    }),
});

// The instant crosses the wire as ISO and becomes a Date here, so the service
// never has to know which zone the form was filled in.
/** Book a call against a lead, which is what tells the candidate about it. */
export const scheduleLeadCall = createAuthenticatedAction({
  schema: scheduleCallSchema,
  handler: ({ input, user }) =>
    scheduleCall({
      organizationId: input.organizationId,
      actorUserId: user.id,
      leadId: input.leadId,
      kind: input.kind,
      scheduledAt: new Date(input.scheduledAtIso),
      durationMinutes: input.durationMinutes,
      callLinkId: input.callLinkId,
      meetingUrl: input.meetingUrl,
      participantUserIds: input.participantUserIds,
    }),
});

/** Move a scheduled call, re-link it, or change who is on it. */
export const rescheduleLeadCall = createAuthenticatedAction({
  schema: updateCallSchema,
  handler: ({ input, user }) =>
    updateCall({
      organizationId: input.organizationId,
      actorUserId: user.id,
      callId: input.callId,
      kind: input.kind,
      scheduledAt: new Date(input.scheduledAtIso),
      durationMinutes: input.durationMinutes,
      callLinkId: input.callLinkId,
      meetingUrl: input.meetingUrl,
      participantUserIds: input.participantUserIds,
    }),
});

/** Close out a call that happened, and optionally move the lead with it. */
export const completeLeadCall = createAuthenticatedAction({
  schema: completeCallSchema,
  handler: ({ input, user }) =>
    completeCall({
      organizationId: input.organizationId,
      actorUserId: user.id,
      callId: input.callId,
      status: input.status,
      summary: input.summary,
      toStageId: input.toStageId,
    }),
});

/** Call off a scheduled call; it stays on the timeline as cancelled. */
export const closeLeadCall = createAuthenticatedAction({
  schema: callIdSchema,
  handler: ({ input, user }) =>
    cancelCall({
      organizationId: input.organizationId,
      actorUserId: user.id,
      callId: input.callId,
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
  handler: ({ input, user }) =>
    disconnectGithubInstallation({
      organizationId: input.organizationId,
      actorUserId: user.id,
    }),
});

/** Start a brief in this workspace, already carrying the default rubric. */
export const createWorkspaceBrief = createAuthenticatedAction({
  schema: createBriefSchema,
  handler: ({ input, user }) =>
    createBrief({
      organizationId: input.organizationId,
      actorUserId: user.id,
      title: input.title,
    }),
});

/** Save a brief's prose and expectations. */
export const saveWorkspaceBrief = createAuthenticatedAction({
  schema: updateBriefSchema,
  handler: ({ input, user }) =>
    updateBrief({
      organizationId: input.organizationId,
      actorUserId: user.id,
      briefId: input.briefId,
      title: input.title,
      body: input.body,
      expectedHours: input.expectedHours,
      deadlineDays: input.deadlineDays,
      stackTags: input.stackTags,
      templateRepositoryFullName: input.templateRepositoryFullName,
      environment: input.environment,
      format: input.format,
      timeLimitMinutes: input.timeLimitMinutes,
      startWindowHours: input.startWindowHours,
    }),
});

/** Save a brief's whole rubric: adds, renames, reorders and deletes. */
export const saveWorkspaceBriefRubric = createAuthenticatedAction({
  schema: updateRubricSchema,
  handler: ({ input, user }) =>
    updateRubric({
      organizationId: input.organizationId,
      actorUserId: user.id,
      briefId: input.briefId,
      criteria: input.criteria,
    }),
});

/** Publish, un-publish, or archive a brief. */
export const setWorkspaceBriefStatus = createAuthenticatedAction({
  schema: setBriefStatusSchema,
  handler: ({ input, user }) =>
    setBriefStatus({
      organizationId: input.organizationId,
      actorUserId: user.id,
      briefId: input.briefId,
      status: input.status,
    }),
});

/** Choose which platform evals a brief's future assessments are judged by. */
export const saveWorkspaceBriefEvals = createAuthenticatedAction({
  schema: updateBriefEvalsSchema,
  handler: ({ input, user }) =>
    updateBriefEvals({
      organizationId: input.organizationId,
      actorUserId: user.id,
      briefId: input.briefId,
      enabledEvals: input.enabledEvals,
    }),
});

// Fired on blur rather than on save so a typo is caught while the author is
// still looking at the field, and so each check is one deliberate round trip.
/** Check a template repository against the workspace's App installation. */
export const checkBriefTemplateRepository = createAuthenticatedAction({
  schema: validateTemplateRepositorySchema,
  handler: ({ input, user }) =>
    validateTemplateRepository({
      organizationId: input.organizationId,
      actorUserId: user.id,
      templateRepositoryFullName: input.templateRepositoryFullName,
    }),
});

// The ISO due date crosses the wire as a string and becomes a Date here; left
// null, provisioning derives the deadline from the brief at acceptance.
/** Issue an active brief to a lead as a new assessment invitation. */
export const issueLeadAssessment = createAuthenticatedAction({
  schema: issueAssessmentSchema,
  handler: ({ input, user }) =>
    issueAssessment({
      organizationId: input.organizationId,
      actorUserId: user.id,
      leadId: input.leadId,
      briefId: input.briefId,
      dueAt: input.dueAt === null ? null : new Date(input.dueAt),
      invitationExpiresAt: new Date(input.invitationExpiresAt),
      timeZone: input.timeZone,
    }),
});

/** Cancel an assessment the workspace issued, freezing it if work had begun. */
export const cancelWorkspaceAssessment = createAuthenticatedAction({
  schema: cancelAssessmentSchema,
  handler: ({ input, user }) =>
    cancelAssessment({
      organizationId: input.organizationId,
      actorUserId: user.id,
      assessmentId: input.assessmentId,
    }),
});

/** Write one reviewer's scores against the rubric the assessment was issued at. */
export const saveAssessmentHumanReview = createAuthenticatedAction({
  schema: saveHumanReviewSchema,
  handler: ({ input, user }) =>
    saveHumanReview({
      organizationId: input.organizationId,
      actorUserId: user.id,
      assessmentId: input.assessmentId,
      scores: input.scores,
    }),
});

// The stage move rides along because the decision about the candidate usually is
// the outcome of the review, so the two are one submit.
/** Close a reviewed assessment and, when the review decided one, move the lead. */
export const completeWorkspaceAssessment = createAuthenticatedAction({
  schema: completeAssessmentSchema,
  handler: ({ input, user }) =>
    completeAssessment({
      organizationId: input.organizationId,
      actorUserId: user.id,
      assessmentId: input.assessmentId,
      toStageId: input.toStageId,
    }),
});

/** Load one newest-first page of a candidate's agent session transcript for the workspace. */
export const loadBusinessAgentTranscriptPage = createAuthenticatedAction({
  schema: loadBusinessAgentTranscriptPageSchema,
  handler: ({ input, user }) =>
    loadBusinessAgentTranscript({
      organizationId: input.organizationId,
      actorUserId: user.id,
      assessmentId: input.assessmentId,
      agentSessionId: input.agentSessionId,
      beforeOrdinal: input.beforeOrdinal,
    }),
});

/** Load one newest-first page of a candidate's terminal commands for the workspace. */
export const listWorkspaceWorkbenchTerminalCommands = createAuthenticatedAction(
  {
    schema: listBusinessWorkbenchTerminalCommandsSchema,
    handler: ({ input, user }) =>
      listBusinessWorkbenchTerminalCommands({
        organizationId: input.organizationId,
        actorUserId: user.id,
        assessmentId: input.assessmentId,
        page: input.page,
      }),
  },
);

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
