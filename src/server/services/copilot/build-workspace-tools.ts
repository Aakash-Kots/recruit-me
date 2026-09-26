import { ASSESSMENT_TERMINAL_STATUSES } from "@/lib/constants/assessments";
import {
  COPILOT_BRIEF_BODY_MAX_CHARS,
  COPILOT_LEAD_NOTE_SNIPPET_MAX_CHARS,
  COPILOT_LIST_LIMIT_DEFAULT,
  COPILOT_RESUME_DESCRIPTION_MAX_CHARS,
  COPILOT_RESUME_MAX_CHARS,
} from "@/lib/constants/copilot";
import { LEAD_STATUS_LABELS } from "@/lib/constants/leads";
import { CopilotToolName } from "@/lib/enums/copilot";
import { LeadTimelineEntryKind } from "@/lib/enums/leads";
import { toComparableText } from "@/lib/helpers/common/to-comparable-text";
import { defineTool } from "@/lib/helpers/copilot/define-tool";
import {
  compareInputSchema,
  copilotBriefInputSchema,
  copilotCandidateInputSchema,
  copilotLeadInputSchema,
  getRolePipelineInputSchema,
  listAssessmentsInputSchema,
  listBriefsInputSchema,
  listCandidatesInputSchema,
  listRolesInputSchema,
} from "@/lib/schemas";
import type { ToolDefinition } from "@/lib/types/ai";
import type { AssessmentSummary } from "@/lib/types/assessments";
import type {
  WorkspaceCandidateCall,
  WorkspaceCandidateLead,
} from "@/lib/types/candidates";
import type {
  CopilotAssessmentList,
  CopilotBriefDetail,
  CopilotBriefRow,
  CopilotCandidateAssessment,
  CopilotCandidateCall,
  CopilotCandidateDetail,
  CopilotCandidateLead,
  CopilotCandidatePage,
  CopilotCandidateResume,
  CopilotComparison,
  CopilotLeadDetail,
  CopilotLeadTimelineRow,
  CopilotRolePipeline,
  CopilotRoleRow,
} from "@/lib/types/copilot";
import type { LeadTimelineEntry } from "@/lib/types/leads";
import { dbRead, type DbOrTransaction } from "@/server/db/client";
import { listBriefs } from "@/server/services/assessment-briefs/list-briefs";
import { loadBrief } from "@/server/services/assessment-briefs/load-brief";
import { findHumanReviewedAssessmentIds } from "@/server/services/assessments/helpers";
import { listLeadAssessments } from "@/server/services/assessments/list-lead-assessments";
import { listOrganizationAssessments } from "@/server/services/assessments/list-organization-assessments";
import { listWorkspaceCandidates } from "@/server/services/candidates/list-workspace-candidates";
import { loadCandidatePerson } from "@/server/services/candidates/load-candidate-person";
import { compareCopilotSubjects } from "@/server/services/copilot/compare-copilot-subjects";
import { loadLeadDetail } from "@/server/services/leads/load-lead-detail";
import {
  loadCandidateResumeForOrganization,
  type OrganizationCandidateResume,
} from "@/server/services/resume/load-candidate-resume-for-organization";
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

// What a greedy fill kept of one resume section and the characters it spent.
type BudgetedEntries<T> = {
  kept: T[];
  spent: number;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const MS_PER_DAY = 24 * 60 * 60 * 1_000;

const CLAIM_VERIFICATION_NOTE =
  "Model-adjudicated readings of the candidate's public GitHub against their resume claims. Not a score; unverified means no evidence either way, never a penalty.";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** One lead as the candidate tools list it. */
function toCandidateLead(entry: WorkspaceCandidateLead): CopilotCandidateLead {
  return {
    leadId: entry.leadId,
    roleId: entry.roleId,
    roleName: entry.roleName,
    stageName: entry.stageName,
    stageIndex: entry.stageIndex,
    stageCount: entry.stageCount,
    status: entry.status,
    updatedAt: entry.updatedAt.toISOString(),
  };
}

/** One assessment as the candidate tools summarise it. */
function toCandidateAssessment(
  entry: AssessmentSummary,
): CopilotCandidateAssessment {
  return {
    assessmentId: entry.id,
    leadId: entry.leadId,
    briefTitle: entry.briefTitle,
    status: entry.status,
    dueAt: entry.dueAt?.toISOString() ?? null,
    isOverdue: entry.isOverdue,
    submittedAt: entry.milestones.submittedAt?.toISOString() ?? null,
  };
}

/** The next call with a candidate, or null when none is booked. */
function toCandidateCall(
  call: WorkspaceCandidateCall | null,
): CopilotCandidateCall | null {
  if (call === null) return null;
  return {
    leadId: call.leadId,
    kind: call.kind,
    scheduledAt: call.scheduledAt.toISOString(),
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
          (entry.description?.length ?? 0) > COPILOT_RESUME_DESCRIPTION_MAX_CHARS,
      ) ||
      resume.projects.some(
        (entry) =>
          (entry.description?.length ?? 0) > COPILOT_RESUME_DESCRIPTION_MAX_CHARS,
      ),
  };
}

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

// Each read projects its page's payload down to what the model needs, since the pages
// carry far more than a tool result fits; they also yield a proposal's target ids.
/** The read-only tools over the workspace's roles, leads, briefs, candidates and assessments. */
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
        "List this workspace's assessment briefs with their status, format (take-home or timed), time budget, deadline and how many times each has been issued. Only an active brief can be issued. Pass a status to filter.",
      inputSchema: listBriefsInputSchema,
      execute: async (input): Promise<CopilotBriefRow[]> => {
        const briefs = await listBriefs({ organizationId, actorUserId, database });
        return briefs
          .filter((entry) => input.status === null || entry.status === input.status)
          .map((entry) => ({
            briefId: entry.id,
            title: entry.title,
            status: entry.status,
            format: entry.format,
            timeLimitMinutes: entry.timeLimitMinutes,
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
        "Read one assessment brief: its status, format (take-home or timed), time budget, deadline, the start of its body and its rubric headings.",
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
          format: detail.brief.format,
          timeLimitMinutes: detail.brief.timeLimitMinutes,
          expectedHours: detail.brief.expectedHours,
          deadlineDays: detail.brief.deadlineDays,
          body: detail.body.slice(0, COPILOT_BRIEF_BODY_MAX_CHARS),
          bodyTruncated: detail.body.length > COPILOT_BRIEF_BODY_MAX_CHARS,
          rubricHeadings: detail.criteria.map((criterion) => criterion.title),
        };
      },
    }),
    defineTool({
      name: CopilotToolName.ListCandidates,
      description:
        "List the candidates this workspace tracks, most recently active first, each with every role they are in (stage i of n and status), their latest assessment and their next call, paged by cursor. Filter by text in their name or headline, by role, or by lead status.",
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
              entry.leads.some((lead) => lead.roleId === input.roleId)) &&
            (input.leadStatus === null ||
              entry.leads.some((lead) => lead.status === input.leadStatus)),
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
            leads: entry.leads.map(toCandidateLead),
            latestAssessment:
              entry.latestAssessment === null
                ? null
                : toCandidateAssessment(entry.latestAssessment),
            nextCall: toCandidateCall(entry.nextCall),
          })),
          nextCursor: consumed < matching.length ? String(consumed) : null,
          totalCount: matching.length,
        };
      },
    }),
    defineTool({
      name: CopilotToolName.GetCandidate,
      description:
        "Read one tracked candidate: every lead on them (role, stage, days there, owner, newest note), every assessment this workspace issued them, their next call, their GitHub login, whether a resume is on file, and the claim verdicts search reached about their resume.",
      inputSchema: copilotCandidateInputSchema,
      execute: async (input): Promise<CopilotCandidateDetail> => {
        const person = await loadCandidatePerson({
          organizationId,
          actorUserId,
          candidateProfileId: input.candidateProfileId,
          now,
          database,
        });
        return {
          candidateProfileId: person.candidate.candidateProfileId,
          name: person.candidate.name,
          headline: person.candidate.headline,
          location: person.candidate.location,
          yearsExperience: person.candidate.yearsExperience,
          githubLogin: person.githubLogin,
          leads: person.leads.map((entry) => ({
            ...toCandidateLead(entry),
            ownerName: entry.ownerName,
            daysInStage: entry.daysInStage,
            noteCount: entry.noteCount,
            latestNote:
              entry.latestNote === null
                ? null
                : {
                    createdAt: entry.latestNote.createdAt.toISOString(),
                    body: entry.latestNote.body.slice(
                      0,
                      COPILOT_LEAD_NOTE_SNIPPET_MAX_CHARS,
                    ),
                  },
          })),
          assessments: person.assessments.map(toCandidateAssessment),
          nextCall: toCandidateCall(person.nextCall),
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
        "List this workspace's assessments, most recent activity first, each with its candidate, brief, status, environment, due date and whether a reviewer has scored it. Filter by status, brief, activity in the last N days, or needsHumanReview for submitted work nobody has scored yet.",
      inputSchema: listAssessmentsInputSchema,
      execute: async (input): Promise<CopilotAssessmentList> => {
        const assessments = await listOrganizationAssessments({
          organizationId,
          actorUserId,
          status: input.status ?? undefined,
          briefId: input.briefId ?? undefined,
          updatedSince:
            input.updatedWithinDays === null
              ? undefined
              : new Date(now.getTime() - input.updatedWithinDays * MS_PER_DAY),
          needsHumanReview: input.needsHumanReview ?? false,
          database,
        });
        const page = assessments.slice(
          0,
          input.limit ?? COPILOT_LIST_LIMIT_DEFAULT,
        );
        const reviewedIds = await findHumanReviewedAssessmentIds({
          assessmentIds: page.map((entry) => entry.id),
          database,
        });
        return {
          assessments: page.map((entry) => ({
            assessmentId: entry.id,
            leadId: entry.leadId,
            candidateName: entry.candidateName,
            briefTitle: entry.briefTitle,
            status: entry.status,
            environment: entry.environment,
            dueAt: entry.dueAt?.toISOString() ?? null,
            isOverdue: entry.isOverdue,
            submittedAt: entry.milestones.submittedAt?.toISOString() ?? null,
            hasHumanReview: reviewedIds.has(entry.id),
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
          now,
          database,
        }),
    }),
  ];
}
