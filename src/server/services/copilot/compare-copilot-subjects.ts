import {
  COPILOT_COMPARE_FIELD_LABELS,
  COPILOT_COMPARE_FIELDS,
} from "@/lib/constants/copilot";
import { AssessmentDisclosureVersion } from "@/lib/enums/assessments";
import { CopilotCompareField, CopilotCompareKind } from "@/lib/enums/copilot";
import { WorkbenchDisclosureKind } from "@/lib/enums/workbench";
import type { AssessmentSummary } from "@/lib/types/assessments";
import type {
  CopilotCompareCell,
  CopilotCompareSubject,
  CopilotComparison,
} from "@/lib/types/copilot";
import { dbRead, type DbOrTransaction } from "@/server/db/client";
import { loadBusinessAssessmentDashboard } from "@/server/services/assessment-activity/load-assessment-dashboard";
import { findHumanReviewedAssessmentIds } from "@/server/services/assessments/helpers";
import { loadBusinessAssessment } from "@/server/services/assessments/load-assessment";
import { loadCandidatePerson } from "@/server/services/candidates/load-candidate-person";
import { requireCopilotAssessment } from "@/server/services/copilot/helpers";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type CompareCopilotSubjectsInput = {
  organizationId: string;
  actorUserId: string;
  kind: CopilotCompareKind;
  /** In the order the columns should read; never re-sorted. */
  ids: string[];
  /** Null for every field of the kind. */
  fields: CopilotCompareField[] | null;
  now: Date;
  database?: DbOrTransaction;
};

type ReadSubjectsInput = {
  organizationId: string;
  actorUserId: string;
  ids: string[];
  now: Date;
  database: DbOrTransaction;
};

// One column: who it is and its value for each field its kind offers.
type SubjectColumn = {
  subject: CopilotCompareSubject;
  cells: Partial<Record<CopilotCompareField, CopilotCompareCell>>;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const MS_PER_HOUR = 60 * 60 * 1_000;

const V1_NOTE =
  "Taken without behavioral disclosure (V1), so no agent activity is recorded.";

const NO_WORKBENCH_NOTE = "No agent activity was recorded for this assessment.";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** A cell holding a value the record has. */
function known(value: string | number | boolean): CopilotCompareCell {
  return { value, note: null };
}

/** A cell the record cannot fill, with why. */
function missing(note: string): CopilotCompareCell {
  return { value: null, note };
}

// Every id is proven to be this workspace's before anything is read, so one
// foreign id fails the whole call rather than leaving a hole in the table.
/** One column per assessment, from the same reads `get_assessment_overview` makes. */
async function readAssessmentColumns({
  organizationId,
  actorUserId,
  ids,
  database,
}: ReadSubjectsInput): Promise<SubjectColumn[]> {
  await Promise.all(
    ids.map((assessmentId) =>
      requireCopilotAssessment({ organizationId, assessmentId, database }),
    ),
  );
  const [reviewedIds, reads] = await Promise.all([
    findHumanReviewedAssessmentIds({ assessmentIds: ids, database }),
    Promise.all(
      ids.map((assessmentId) =>
        Promise.all([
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
        ]),
      ),
    ),
  ]);

  return reads.map(([detail, dashboard]) => {
    const isV1 = dashboard.disclosureVersion === AssessmentDisclosureVersion.V1;
    const workbench =
      !isV1 && dashboard.workbench.kind === WorkbenchDisclosureKind.Available
        ? dashboard.workbench.metrics
        : null;
    const behavioral = (count: number | null): CopilotCompareCell => {
      if (isV1) return missing(V1_NOTE);
      return count === null ? missing(NO_WORKBENCH_NOTE) : known(count);
    };
    const activeMs = workbench?.activeMs ?? null;

    return {
      subject: {
        id: detail.id,
        label: `${detail.candidateName} — ${detail.briefTitle}`,
      },
      cells: {
        [CopilotCompareField.Status]: known(detail.status),
        [CopilotCompareField.Environment]: known(detail.environment),
        [CopilotCompareField.SubmittedAt]:
          detail.milestones.submittedAt === null
            ? missing("Not submitted.")
            : known(detail.milestones.submittedAt.toISOString()),
        [CopilotCompareField.ActiveHours]: behavioral(
          activeMs === null ? null : Math.round((activeMs / MS_PER_HOUR) * 10) / 10,
        ),
        [CopilotCompareField.ExpectedHours]:
          detail.expectedHours === null
            ? missing("The brief has been deleted.")
            : known(detail.expectedHours),
        [CopilotCompareField.CommitCount]: known(dashboard.metrics.commitCount),
        [CopilotCompareField.PullRequestCount]: known(
          dashboard.metrics.pullRequestCount,
        ),
        [CopilotCompareField.ReviewCount]: known(dashboard.metrics.reviewCount),
        [CopilotCompareField.HasHumanReview]: known(reviewedIds.has(detail.id)),
        [CopilotCompareField.AgentSessionCount]: behavioral(
          workbench?.sessionCount ?? null,
        ),
        [CopilotCompareField.PromptCount]: behavioral(
          workbench?.promptCount ?? null,
        ),
        [CopilotCompareField.TerminalCommandCount]: behavioral(
          workbench?.terminalCommandCount ?? null,
        ),
      },
    };
  });
}

/** The assessment most recently updated, or null when there are none. */
function latestAssessment(
  assessments: AssessmentSummary[],
): AssessmentSummary | null {
  return assessments.reduce<AssessmentSummary | null>(
    (latest, entry) =>
      latest === null || entry.updatedAt > latest.updatedAt ? entry : latest,
    null,
  );
}

/** One column per tracked candidate, from the reads their page makes. */
async function readCandidateColumns({
  organizationId,
  actorUserId,
  ids,
  now,
  database,
}: ReadSubjectsInput): Promise<SubjectColumn[]> {
  const people = await Promise.all(
    ids.map((candidateProfileId) =>
      loadCandidatePerson({
        organizationId,
        actorUserId,
        candidateProfileId,
        now,
        database,
      }),
    ),
  );

  return people.map((person) => {
    const latest = latestAssessment(person.assessments);
    const lastActivityMs = Math.max(
      ...person.leads.map((entry) => entry.updatedAt.getTime()),
      ...person.assessments.map((entry) => entry.updatedAt.getTime()),
    );
    const roles = person.leads
      .map(
        (entry) =>
          `${entry.roleName}: ${entry.stageName} (stage ${entry.stageIndex} of ${entry.stageCount}, ${entry.daysInStage} days), ${entry.status}`,
      )
      .join("; ");

    return {
      subject: {
        id: person.candidate.candidateProfileId,
        label: person.candidate.name,
      },
      cells: {
        [CopilotCompareField.Roles]:
          roles === "" ? missing("In no roles.") : known(roles),
        [CopilotCompareField.AssessmentsIssued]: known(person.assessments.length),
        [CopilotCompareField.AssessmentsSubmitted]: known(
          person.assessments.filter(
            (entry) => entry.milestones.submittedAt !== null,
          ).length,
        ),
        [CopilotCompareField.LatestAssessmentStatus]:
          latest === null
            ? missing("No assessment issued.")
            : known(`${latest.briefTitle}: ${latest.status}`),
        [CopilotCompareField.NextCall]:
          person.nextCall === null
            ? missing("No call booked.")
            : known(person.nextCall.scheduledAt.toISOString()),
        [CopilotCompareField.LastActivity]: Number.isFinite(lastActivityMs)
          ? known(new Date(lastActivityMs).toISOString())
          : missing("No activity recorded."),
      },
    };
  });
}

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Facts only, by construction: every field is a count, a status or a timestamp a
// dashboard already shows, and the columns keep the order the recruiter gave.
/** Lay two to four assessments or candidates side by side, field by field. */
export async function compareCopilotSubjects({
  organizationId,
  actorUserId,
  kind,
  ids,
  fields,
  now,
  database = dbRead,
}: CompareCopilotSubjectsInput): Promise<CopilotComparison> {
  const read = { organizationId, actorUserId, ids, now, database };
  const columns =
    kind === CopilotCompareKind.Assessment
      ? await readAssessmentColumns(read)
      : await readCandidateColumns(read);

  const allowed = COPILOT_COMPARE_FIELDS[kind];
  const chosen =
    fields === null
      ? allowed
      : allowed.filter((field) => fields.includes(field));

  return {
    kind,
    subjects: columns.map((column) => column.subject),
    rows: chosen.map((field) => ({
      field,
      label: COPILOT_COMPARE_FIELD_LABELS[field],
      cells: columns.map(
        (column) => column.cells[field] ?? missing("Not recorded."),
      ),
    })),
  };
}
