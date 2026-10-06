import { ASSESSMENT_TERMINAL_STATUSES } from "@/lib/constants/assessments";
import {
  CLAIM_VERIFICATION_NOTE,
  COPILOT_BRIEF_BODY_MAX_CHARS,
  COPILOT_ROLE_CANDIDATE_NOTE_SNIPPET_MAX_CHARS,
  COPILOT_LIST_LIMIT_DEFAULT,
  COPILOT_RESUME_DESCRIPTION_MAX_CHARS,
  COPILOT_RESUME_MAX_CHARS,
} from "@/lib/constants/copilot";
import {
  ROLE_CANDIDATE_ASSESSMENT_MILESTONE_LABELS,
  ROLE_CANDIDATE_STATUS_LABELS,
} from "@/lib/constants/role-candidates";
import { RoleAssessmentStatus } from "@/lib/enums/assessments";
import { CopilotToolName } from "@/lib/enums/copilot";
import { RoleCandidateTimelineEntryKind } from "@/lib/enums/role-candidates";
import { toComparableText } from "@/lib/helpers/common/to-comparable-text";
import { defineTool } from "@/lib/helpers/copilot/define-tool";
import { toCandidateSimulationExercise } from "@/lib/helpers/simulations/to-candidate-simulation-exercise";
import {
  compareInputSchema,
  copilotCandidateInputSchema,
  copilotRoleCandidateInputSchema,
  copilotRoleAssessmentInputSchema,
  getRoleInputSchema,
  listAssessmentsInputSchema,
  listCandidatesInputSchema,
  listRoleAssessmentsInputSchema,
  listRolesInputSchema,
} from "@/lib/schemas";
import type { ToolDefinition } from "@/lib/types/ai";
import type { AssessmentSummary } from "@/lib/types/assessments";
import type { WorkspaceCandidateRole } from "@/lib/types/candidates";
import type {
  CopilotAssessmentList,
  CopilotCandidateAssessment,
  CopilotCandidateDetail,
  CopilotCandidateRole,
  CopilotCandidatePage,
  CopilotCandidateResume,
  CopilotComparison,
  CopilotRoleCandidateDetail,
  CopilotRoleCandidateTimelineRow,
  CopilotRoleAssessmentDetail,
  CopilotRoleAssessmentRow,
  CopilotRoleDetail,
  CopilotRoleRow,
} from "@/lib/types/copilot";
import type { RoleCandidateTimelineEntry } from "@/lib/types/role-candidates";
import { dbRead, type DbOrTransaction } from "@/server/db/client";
import { listRoleCandidateAssessments } from "@/server/services/assessments/list-role-candidate-assessments";
import { listOrganizationAssessments } from "@/server/services/assessments/list-organization-assessments";
import { listWorkspaceCandidates } from "@/server/services/candidates/list-workspace-candidates";
import { loadCandidatePerson } from "@/server/services/candidates/load-candidate-person";
import { compareCopilotSubjects } from "@/server/services/copilot/compare-copilot-subjects";
import { loadRoleCandidateDetail } from "@/server/services/role-candidates/load-role-candidate-detail";
import {
  loadCandidateResumeForOrganization,
  type OrganizationCandidateResume,
} from "@/server/services/resume/load-candidate-resume-for-organization";
import { readRoleAssessments } from "@/server/services/roles/helpers";
import { listRoleAssessments } from "@/server/services/roles/list-role-assessments";
import { listRoles } from "@/server/services/roles/list-roles";
import { loadRoleAssessment } from "@/server/services/roles/load-role-assessment";
import { loadRoleCandidates } from "@/server/services/roles/load-role-candidates";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

// `now` is the turn's one clock, so every read in a turn agrees on the time.
type BuildWorkspaceToolsInput = {
  organizationId: string;
  actorUserId: string;
  now: Date;
  database?: DbOrTransaction;
};

// What a greedy fill kept of one resume section and the characters it spent.
type BudgetedEntries<T> = {
  kept: T[];
  spent: number;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const MS_PER_DAY = 24 * 60 * 60 * 1_000;

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** One role candidate as the candidate tools list it. */
function toCandidateRole(entry: WorkspaceCandidateRole): CopilotCandidateRole {
  return {
    roleCandidateId: entry.roleCandidateId,
    roleId: entry.roleId,
    roleName: entry.roleName,
    status: entry.status,
    latestAssessmentStatus: entry.latestAssessmentStatus,
    updatedAt: entry.updatedAt.toISOString(),
  };
}

/** One assessment as the candidate tools summarise it. */
function toCandidateAssessment(
  entry: AssessmentSummary,
): CopilotCandidateAssessment {
  return {
    assessmentId: entry.id,
    roleCandidateId: entry.roleCandidateId,
    title: entry.briefTitle,
    status: entry.status,
    dueAt: entry.dueAt?.toISOString() ?? null,
    isOverdue: entry.isOverdue,
    submittedAt: entry.milestones.submittedAt?.toISOString() ?? null,
  };
}

/** A resume description clipped to what one entry may spend. */
function clipDescription(description: string | null): string | null {
  return description?.slice(0, COPILOT_RESUME_DESCRIPTION_MAX_CHARS) ?? null;
}

// A prefix, never a sample: entries stay in the resume's own order, so a clipped
// section loses its oldest or least prominent tail, not a hole in the middle.
/** The leading entries whose serialised size fits the remaining budget. */
function takeWithinBudget<T>(entries: T[], budget: number): BudgetedEntries<T> {
  const running = entries.reduce<number[]>(
    (totals, entry) => [
      ...totals,
      (totals.at(-1) ?? 0) + JSON.stringify(entry).length,
    ],
    [],
  );
  const overflowAt = running.findIndex((total) => total > budget);
  const count = overflowAt === -1 ? entries.length : overflowAt;
  return { kept: entries.slice(0, count), spent: running[count - 1] ?? 0 };
}

// Sections fill in the order a recruiter reads for fit, so the budget runs out on
// links and certifications before it touches work history.
/** A parsed resume projected for the model and bounded to the resume budget. */
function toCopilotResume(
  resume: OrganizationCandidateResume,
): CopilotCandidateResume {
  const summary = clipDescription(resume.summaryText);
  const experiences = takeWithinBudget(
    resume.experiences.map((entry) => ({
      title: entry.title,
      company: entry.companyName,
      startedOn: entry.startedOn?.toISOString() ?? null,
      endedOn: entry.endedOn?.toISOString() ?? null,
      isCurrent: entry.isCurrent,
      description: clipDescription(entry.description),
    })),
    COPILOT_RESUME_MAX_CHARS - (summary?.length ?? 0),
  );
  const afterExperiences =
    COPILOT_RESUME_MAX_CHARS - (summary?.length ?? 0) - experiences.spent;
  const skills = takeWithinBudget(
    resume.skills.map((entry) => entry.name),
    afterExperiences,
  );
  const education = takeWithinBudget(
    resume.education.map((entry) => ({
      institution: entry.institution,
      credential: entry.credential,
      fieldOfStudy: entry.fieldOfStudy,
      startedOn: entry.startedOn?.toISOString() ?? null,
      endedOn: entry.endedOn?.toISOString() ?? null,
    })),
    afterExperiences - skills.spent,
  );
  const projects = takeWithinBudget(
    resume.projects.map((entry) => ({
      name: entry.name,
      description: clipDescription(entry.description),
      url: entry.url,
    })),
    afterExperiences - skills.spent - education.spent,
  );
  const certifications = takeWithinBudget(
    resume.certifications.map((entry) => ({
      name: entry.name,
      issuer: entry.issuer,
      issuedOn: entry.issuedOn?.toISOString() ?? null,
    })),
    afterExperiences - skills.spent - education.spent - projects.spent,
  );
  const links = takeWithinBudget(
    resume.links.map((entry) => ({ label: entry.label, url: entry.url })),
    afterExperiences -
      skills.spent -
      education.spent -
      projects.spent -
      certifications.spent,
  );

  return {
    filename: resume.originalFilename,
    summary,
    experiences: experiences.kept,
    education: education.kept,
    skills: skills.kept,
    projects: projects.kept,
    certifications: certifications.kept,
    links: links.kept,
    truncated:
      summary !== resume.summaryText ||
      experiences.kept.length < resume.experiences.length ||
      skills.kept.length < resume.skills.length ||
      education.kept.length < resume.education.length ||
      projects.kept.length < resume.projects.length ||
      certifications.kept.length < resume.certifications.length ||
      links.kept.length < resume.links.length ||
      resume.experiences.some(
        (entry) =>
          (entry.description?.length ?? 0) >
          COPILOT_RESUME_DESCRIPTION_MAX_CHARS,
      ) ||
      resume.projects.some(
        (entry) =>
          (entry.description?.length ?? 0) >
          COPILOT_RESUME_DESCRIPTION_MAX_CHARS,
      ),
  };
}

/** One role-candidate-history entry as a line of text. */
function toTimelineRow(
  entry: RoleCandidateTimelineEntry,
): CopilotRoleCandidateTimelineRow {
  const occurredAt = entry.occurredAt.toISOString();
  switch (entry.kind) {
    case RoleCandidateTimelineEntryKind.Created:
      return {
        occurredAt,
        actorName: entry.actorName,
        text: "Added to the role",
      };
    case RoleCandidateTimelineEntryKind.Assessment:
      return {
        occurredAt,
        actorName: null,
        text: `${entry.briefTitle} assessment ${ROLE_CANDIDATE_ASSESSMENT_MILESTONE_LABELS[entry.milestone]}`,
      };
    case RoleCandidateTimelineEntryKind.StatusChanged:
      return {
        occurredAt,
        actorName: null,
        text: `Marked ${ROLE_CANDIDATE_STATUS_LABELS[entry.status]}`,
      };
  }
}

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Each read projects its page's payload down to what the model needs, since the pages
// carry far more than a tool result fits; they also yield a proposal's target ids.
/** The read-only tools over the workspace's roles, role assessments, role candidates, candidates and assessments. */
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
        "List this workspace's roles with their status, category, active role candidate count and the draft and active assessments each hosts (with their roleAssessmentId), newest first. Pass a status to see only open or closed roles.",
      inputSchema: listRolesInputSchema,
      execute: async (input): Promise<CopilotRoleRow[]> => {
        const roles = (
          await listRoles({ organizationId, actorUserId, database })
        ).filter(
          (entry) => input.status === null || entry.status === input.status,
        );
        const hosted = await listRoleAssessments({
          organizationId,
          actorUserId,
          roleIds: roles.map((entry) => entry.id),
          database,
        });
        const byRoleId = new Map(
          hosted.map((entry) => [entry.roleId, entry.roleAssessments]),
        );
        return roles.map((entry) => ({
          roleId: entry.id,
          name: entry.name,
          category: entry.category,
          status: entry.status,
          activeCandidateCount: entry.activeCandidateCount,
          assessments: (byRoleId.get(entry.id) ?? []).map((summary) => ({
            roleAssessmentId: summary.id,
            title: summary.title,
            status: summary.status,
          })),
          createdAt: entry.createdAt.toISOString(),
        }));
      },
    }),
    defineTool({
      name: CopilotToolName.GetRole,
      description:
        "Read one role: the assessments it hosts, each with its roleAssessmentId, status and how the role sends it (format, time budget, days to submit, environment, evals; only its active ones can be issued to its role candidates, archived ones just keep what was already sent), and its candidates, most recently added first, each with their roleCandidateId, decision (active, hired, rejected, withdrawn) and every assessment issued to them with its status. Use it to find a role candidate's id before proposing a change. Pass a status to see only candidates with that decision.",
      inputSchema: getRoleInputSchema,
      execute: async (input): Promise<CopilotRoleDetail> => {
        const { role, roleAssessments, candidates } = await loadRoleCandidates({
          organizationId,
          actorUserId,
          roleId: input.roleId,
          database,
        });
        return {
          roleId: role.id,
          name: role.name,
          status: role.status,
          assessments: roleAssessments.map((entry) => ({
            roleAssessmentId: entry.id,
            title: entry.title,
            status: entry.status,
            settings: entry.settings,
          })),
          candidates: candidates
            .filter(
              (entry) => input.status === null || entry.status === input.status,
            )
            .map((entry) => ({
              roleCandidateId: entry.roleCandidateId,
              candidateProfileId: entry.candidate.candidateProfileId,
              candidateName: entry.candidate.name,
              status: entry.status,
              assessments: entry.assessments.map((summary) => ({
                assessmentId: summary.id,
                title: summary.briefTitle,
                status: summary.status,
              })),
              addedAt: entry.createdAt.toISOString(),
            })),
        };
      },
    }),
    defineTool({
      name: CopilotToolName.GetRoleCandidate,
      description:
        "Read one role candidate, a candidate in one role: its decision, its history, recent notes, and assessments still in progress.",
      inputSchema: copilotRoleCandidateInputSchema,
      execute: async (input): Promise<CopilotRoleCandidateDetail> => {
        const [detail, assessments] = await Promise.all([
          loadRoleCandidateDetail({
            organizationId,
            actorUserId,
            roleCandidateId: input.roleCandidateId,
            database,
          }),
          listRoleCandidateAssessments({
            organizationId,
            actorUserId,
            roleCandidateId: input.roleCandidateId,
            database,
          }),
        ]);
        return {
          roleCandidateId: detail.roleCandidate.roleCandidateId,
          roleId: detail.roleCandidate.roleId,
          roleName: detail.roleCandidate.roleName,
          candidateProfileId: detail.candidate.candidateProfileId,
          candidateName: detail.candidate.name,
          headline: detail.candidate.headline,
          status: detail.roleCandidate.status,
          timeline: detail.timeline.map(toTimelineRow),
          notes: detail.notes.map((note) => ({
            authorName: note.authorName,
            createdAt: note.createdAt.toISOString(),
            body: note.body.slice(
              0,
              COPILOT_ROLE_CANDIDATE_NOTE_SNIPPET_MAX_CHARS,
            ),
          })),
          openAssessments: assessments
            .filter(
              (entry) => !ASSESSMENT_TERMINAL_STATUSES.includes(entry.status),
            )
            .map((entry) => ({
              assessmentId: entry.id,
              title: entry.briefTitle,
              status: entry.status,
              dueAt: entry.dueAt?.toISOString() ?? null,
            })),
        };
      },
    }),
    defineTool({
      name: CopilotToolName.ListRoleAssessments,
      description:
        "List the assessments one role hosts, or every role's, with their role, kind (code or job simulation), status, version and stack. Each belongs to exactly one role, and only an active one can be issued to that role's roleCandidates. Archived ones are left out unless you ask for them by status.",
      inputSchema: listRoleAssessmentsInputSchema,
      execute: async (input): Promise<CopilotRoleAssessmentRow[]> => {
        const roles = (
          await listRoles({ organizationId, actorUserId, database })
        ).filter((entry) => input.roleId === null || entry.id === input.roleId);
        const roleNames = new Map(roles.map((entry) => [entry.id, entry.name]));
        const rows = await readRoleAssessments({
          organizationId,
          roleIds: [...roleNames.keys()],
          includeArchived: input.status === RoleAssessmentStatus.Archived,
          database,
        });
        return rows
          .filter(
            (entry) => input.status === null || entry.status === input.status,
          )
          .map((entry) => ({
            roleAssessmentId: entry.id,
            roleId: entry.roleId,
            roleName: roleNames.get(entry.roleId) ?? "",
            title: entry.title,
            kind: entry.settings.kind,
            status: entry.status,
            version: entry.version,
            stackTags: entry.stackTags,
          }));
      },
    }),
    defineTool({
      name: CopilotToolName.GetRoleAssessment,
      description:
        "Read one role assessment: its role, status, stack, template repository, how the role sends it (format, time budget, days to submit, environment, evals, and the recorded follow-up with its window and ordered questions), whether it has been sent (so a content or follow-up question edit makes a new version), its brief body or, for a job simulation, the case notes the candidate reads, and for a code assessment its task type (in settings), its success criteria (each an outcome with a priority, in judging order) and its grader-only reference.",
      inputSchema: copilotRoleAssessmentInputSchema,
      execute: async (input): Promise<CopilotRoleAssessmentDetail> => {
        const detail = await loadRoleAssessment({
          organizationId,
          actorUserId,
          roleAssessmentId: input.roleAssessmentId,
          database,
        });
        return {
          roleAssessmentId: detail.roleAssessment.id,
          roleId: detail.roleAssessment.roleId,
          roleName: detail.roleName,
          title: detail.roleAssessment.title,
          status: detail.roleAssessment.status,
          stackTags: detail.roleAssessment.stackTags,
          templateRepositoryFullName:
            detail.roleAssessment.templateRepositoryFullName,
          version: detail.roleAssessment.version,
          isIssued: detail.roleAssessment.firstIssuedAt !== null,
          settings: detail.roleAssessment.settings,
          body: detail.body.slice(0, COPILOT_BRIEF_BODY_MAX_CHARS),
          bodyTruncated: detail.body.length > COPILOT_BRIEF_BODY_MAX_CHARS,
          exercises:
            detail.roleAssessment.exercises?.map(
              toCandidateSimulationExercise,
            ) ?? null,
          successCriteria: detail.roleAssessment.successCriteria,
          codeTaskReference: detail.roleAssessment.codeTaskReference,
        };
      },
    }),
    defineTool({
      name: CopilotToolName.ListCandidates,
      description:
        "List the candidates this workspace tracks, most recently active first, each with every role they are in (decision and latest assessment status) and their latest assessment, paged by cursor. Filter by text in their name or headline, by role, or by role candidate status.",
      inputSchema: listCandidatesInputSchema,
      execute: async (input): Promise<CopilotCandidatePage> => {
        const candidates = await listWorkspaceCandidates({
          organizationId,
          actorUserId,
          database,
        });
        const query =
          input.query === null ? null : toComparableText(input.query);
        const matching = candidates.filter(
          (entry) =>
            (query === null ||
              toComparableText(
                `${entry.candidate.name} ${entry.candidate.headline ?? ""}`,
              ).includes(query)) &&
            (input.roleId === null ||
              entry.roleCandidates.some(
                (roleCandidate) => roleCandidate.roleId === input.roleId,
              )) &&
            (input.roleCandidateStatus === null ||
              entry.roleCandidates.some(
                (roleCandidate) =>
                  roleCandidate.status === input.roleCandidateStatus,
              )),
        );
        const limit = input.limit ?? COPILOT_LIST_LIMIT_DEFAULT;
        const offset =
          input.cursor === null
            ? 0
            : Math.max(0, Number.parseInt(input.cursor, 10) || 0);
        const page = matching.slice(offset, offset + limit);
        const consumed = offset + page.length;
        return {
          candidates: page.map((entry) => ({
            candidateProfileId: entry.candidate.candidateProfileId,
            name: entry.candidate.name,
            headline: entry.candidate.headline,
            location: entry.candidate.location,
            roleCandidates: entry.roleCandidates.map(toCandidateRole),
            latestAssessment:
              entry.latestAssessment === null
                ? null
                : toCandidateAssessment(entry.latestAssessment),
          })),
          nextCursor: consumed < matching.length ? String(consumed) : null,
          totalCount: matching.length,
        };
      },
    }),
    defineTool({
      name: CopilotToolName.GetCandidate,
      description:
        "Read one tracked candidate: every role candidate on them (role, decision, latest assessment status, owner, newest note), every assessment this workspace issued them, their GitHub login, whether a resume is on file, and the claim verdicts search reached about their resume.",
      inputSchema: copilotCandidateInputSchema,
      execute: async (input): Promise<CopilotCandidateDetail> => {
        const person = await loadCandidatePerson({
          organizationId,
          actorUserId,
          candidateProfileId: input.candidateProfileId,
          database,
        });
        return {
          candidateProfileId: person.candidate.candidateProfileId,
          name: person.candidate.name,
          headline: person.candidate.headline,
          location: person.candidate.location,
          yearsExperience: person.candidate.yearsExperience,
          githubLogin: person.githubLogin,
          roleCandidates: person.roleCandidates.map((entry) => ({
            ...toCandidateRole(entry),
            ownerName: entry.ownerName,
            noteCount: entry.noteCount,
            latestNote:
              entry.latestNote === null
                ? null
                : {
                    createdAt: entry.latestNote.createdAt.toISOString(),
                    body: entry.latestNote.body.slice(
                      0,
                      COPILOT_ROLE_CANDIDATE_NOTE_SNIPPET_MAX_CHARS,
                    ),
                  },
          })),
          assessments: person.assessments.map(toCandidateAssessment),
          resumeFilename: person.resume?.filename ?? null,
          claimVerification: {
            note: CLAIM_VERIFICATION_NOTE,
            claims: person.evidence.verdicts.map((entry) => ({
              statement: entry.statement,
              verdict: entry.verdict,
            })),
          },
        };
      },
    }),
    defineTool({
      name: CopilotToolName.GetCandidateResume,
      description:
        "Read a tracked candidate's parsed resume: summary, work history, education, skills, projects, certifications and links, in the resume's own order. Long descriptions are clipped and `truncated` says when anything was left out.",
      inputSchema: copilotCandidateInputSchema,
      execute: async (input): Promise<CopilotCandidateResume> =>
        toCopilotResume(
          await loadCandidateResumeForOrganization({
            organizationId,
            actorUserId,
            candidateProfileId: input.candidateProfileId,
            database,
          }),
        ),
    }),
    defineTool({
      name: CopilotToolName.ListAssessments,
      description:
        "List this workspace's assessments, most recent activity first, each with its candidate, title, status, kind (coding task or job simulation), environment (null for a simulation), due date and submission time. Filter by status, role assessment, or activity in the last N days.",
      inputSchema: listAssessmentsInputSchema,
      execute: async (input): Promise<CopilotAssessmentList> => {
        const assessments = await listOrganizationAssessments({
          organizationId,
          actorUserId,
          status: input.status ?? undefined,
          roleAssessmentId: input.roleAssessmentId ?? undefined,
          updatedSince:
            input.updatedWithinDays === null
              ? undefined
              : new Date(now.getTime() - input.updatedWithinDays * MS_PER_DAY),
          database,
        });
        const page = assessments.slice(
          0,
          input.limit ?? COPILOT_LIST_LIMIT_DEFAULT,
        );
        return {
          assessments: page.map((entry) => ({
            assessmentId: entry.id,
            roleCandidateId: entry.roleCandidateId,
            candidateName: entry.candidateName,
            title: entry.briefTitle,
            status: entry.status,
            kind: entry.kind,
            environment: entry.environment,
            dueAt: entry.dueAt?.toISOString() ?? null,
            isOverdue: entry.isOverdue,
            submittedAt: entry.milestones.submittedAt?.toISOString() ?? null,
            updatedAt: entry.updatedAt.toISOString(),
          })),
          totalCount: assessments.length,
        };
      },
    }),
    defineTool({
      name: CopilotToolName.Compare,
      description:
        "Lay two to four assessments, or two to four tracked candidates, side by side: one row per recorded fact, one cell per subject, in the order the ids are given. It returns only facts the dashboards show, never a score or a winner. A cell the record cannot fill is null with a note saying why.",
      inputSchema: compareInputSchema,
      execute: (input): Promise<CopilotComparison> =>
        compareCopilotSubjects({
          organizationId,
          actorUserId,
          kind: input.kind,
          ids: input.ids,
          fields: input.fields,
          database,
        }),
    }),
  ];
}
