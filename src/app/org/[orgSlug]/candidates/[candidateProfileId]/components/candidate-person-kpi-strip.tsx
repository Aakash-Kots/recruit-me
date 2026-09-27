import {
  ASSESSMENT_HUMAN_REVIEW_MAX_SCORE,
  ASSESSMENT_STATUS_LABELS_BY_AUDIENCE,
} from "@/lib/constants/assessments";
import { LEAD_STATUS_LABELS } from "@/lib/constants/leads";
import {
  PROMPT_QUALITY_DIMENSION_LABELS,
  WORKBENCH_PROMPT_SCORE_MAX,
} from "@/lib/constants/workbench";
import {
  AssessmentDisclosureVersion,
  AssessmentStatus,
  DashboardAudience,
} from "@/lib/enums/assessments";
import { ClaimVerdict } from "@/lib/enums/claims";
import { GlassmorphicCardVariant } from "@/lib/enums/glassmorphic-card";
import { LeadStatus } from "@/lib/enums/leads";
import { StatusTone } from "@/lib/enums/status";
import { WorkbenchDisclosureKind } from "@/lib/enums/workbench";
import { pickHeadlineLead } from "@/lib/helpers/candidates/pick-headline-lead";
import { countClaimVerdicts } from "@/lib/helpers/claims/count-claim-verdicts";
import { formatTimeDistance } from "@/lib/helpers/common/format-time-distance";
import { pluralize } from "@/lib/helpers/common/pluralize";
import { computePromptDimensionMeans } from "@/lib/helpers/workbench/compute-prompt-dimension-means";
import type { SearchTerminalVerdict } from "@/lib/schemas";
import type {
  AssessmentDashboard,
  AssessmentHumanReviewBoard,
  AssessmentSummary,
} from "@/lib/types/assessments";
import type {
  CandidateAssessmentReads,
  CandidatePersonDetail,
  CandidatePersonLead,
} from "@/lib/types/candidates";
import {
  GlassmorphicCard,
  GlassmorphicCardGrid,
} from "@/shared-components/glassmorphic-card";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type CandidatePersonKpiStripProps = {
  person: CandidatePersonDetail;
  /** The headline assessment's reads, or null when none was ever issued. */
  headline: CandidateAssessmentReads | null;
  now: Date;
};

/** What one tile shows, before it is placed under its label. */
type KpiTileContent = {
  value: string;
  detail: string | null;
  tone?: StatusTone;
};

type DescribeAssessmentTileInput = {
  assessment: AssessmentSummary;
  review: AssessmentHumanReviewBoard | null;
  now: Date;
};

type DescribeAiWorkflowTileInput = {
  assessment: AssessmentSummary;
  dashboard: AssessmentDashboard;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const EMPTY_TILE_VALUE = "—";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function describeStageTile(leads: readonly CandidatePersonLead[]): KpiTileContent {
  const lead = pickHeadlineLead(leads);
  if (lead === null) return { value: EMPTY_TILE_VALUE, detail: null };

  const otherRoleCount = leads.length - 1;
  const detail = [
    lead.roleName,
    pluralize(lead.daysInStage, "day"),
    otherRoleCount === 0 ? null : pluralize(otherRoleCount, "more role"),
  ].filter((part): part is string => part !== null);

  return {
    value: lead.status === LeadStatus.Active ? lead.stageName : LEAD_STATUS_LABELS[lead.status],
    detail: detail.join(" · "),
  };
}

// The value answers "what is it waiting on", so it changes shape with the status
// rather than always naming it; the brief title fills the detail when nothing else does.
function describeAssessmentTile({
  assessment,
  review,
  now,
}: DescribeAssessmentTileInput): KpiTileContent {
  const { dueAt, startBy, invitationExpiresAt, briefTitle } = assessment;

  switch (assessment.status) {
    case AssessmentStatus.Invited:
      return {
        value: "Invited",
        detail:
          invitationExpiresAt === null || invitationExpiresAt <= now
            ? briefTitle
            : `expires in ${formatTimeDistance({ from: now, to: invitationExpiresAt })}`,
      };
    case AssessmentStatus.Ready:
      if (assessment.isOverdue) {
        return { value: "Never started", detail: briefTitle, tone: StatusTone.Red };
      }
      return {
        value: "Ready to start",
        detail:
          startBy === null
            ? briefTitle
            : `must start within ${formatTimeDistance({ from: now, to: startBy })}`,
      };
    case AssessmentStatus.Accepted:
    case AssessmentStatus.InProgress:
      if (dueAt === null) return { value: "In progress", detail: briefTitle };
      return assessment.isOverdue
        ? {
            value: `Overdue by ${formatTimeDistance({ from: dueAt, to: now })}`,
            detail: briefTitle,
            tone: StatusTone.Red,
          }
        : { value: `Due in ${formatTimeDistance({ from: now, to: dueAt })}`, detail: briefTitle };
    case AssessmentStatus.Submitted: {
      const reviewerCount = review?.reviewers.length ?? 0;
      const completeCount =
        review?.reviewers.filter((reviewer) => reviewer.isComplete).length ?? 0;
      return {
        value: "Awaiting review",
        detail:
          reviewerCount === 0
            ? "Not scored yet"
            : `${completeCount} of ${pluralize(reviewerCount, "reviewer")} done`,
      };
    }
    case AssessmentStatus.Completed:
      return review?.overallWeightedMean == null
        ? { value: "Completed", detail: "No complete score sheet" }
        : {
            value: `${review.overallWeightedMean.toFixed(1)} / ${ASSESSMENT_HUMAN_REVIEW_MAX_SCORE}`,
            detail: `rubric · ${pluralize(review.reviewers.length, "reviewer")}`,
          };
    default:
      return {
        value: ASSESSMENT_STATUS_LABELS_BY_AUDIENCE[DashboardAudience.Business][assessment.status],
        detail: briefTitle,
      };
  }
}

// Prompts are scored when the candidate submits, so a live assessment with no
// number yet is waiting on that, not missing data.
function describeAiWorkflowTile({
  assessment,
  dashboard,
}: DescribeAiWorkflowTileInput): KpiTileContent {
  if (dashboard.disclosureVersion === AssessmentDisclosureVersion.V1) {
    return { value: EMPTY_TILE_VALUE, detail: "Not captured on this assessment" };
  }

  const workbench =
    dashboard.workbench.kind === WorkbenchDisclosureKind.Available ? dashboard.workbench : null;
  const qualityMean = workbench?.metrics.promptQualityMean ?? null;
  if (workbench !== null && qualityMean !== null) {
    const dimensions = computePromptDimensionMeans(workbench.prompts);
    return {
      value: `${qualityMean.toFixed(1)} / ${WORKBENCH_PROMPT_SCORE_MAX}`,
      detail:
        dimensions === null
          ? "advisory"
          : `weakest: ${PROMPT_QUALITY_DIMENSION_LABELS[dimensions.weakest].toLowerCase()} · advisory`,
    };
  }

  if (
    assessment.status === AssessmentStatus.Accepted ||
    assessment.status === AssessmentStatus.Ready ||
    assessment.status === AssessmentStatus.InProgress
  ) {
    return { value: EMPTY_TILE_VALUE, detail: "Scored at submission" };
  }
  return {
    value: EMPTY_TILE_VALUE,
    detail: workbench === null ? "No activity captured yet" : "No prompts scored",
  };
}

// Never coloured, like every verdict a recruiter sees: a conflict is named in the
// detail as something to ask about, and the claims that couldn't be checked stay neutral.
function describeProfileTile(verdicts: readonly SearchTerminalVerdict[]): KpiTileContent {
  if (verdicts.length === 0) return { value: EMPTY_TILE_VALUE, detail: "Not assessed yet" };

  const counts = countClaimVerdicts(verdicts);
  const conflictCount = counts[ClaimVerdict.Contradicted];
  return {
    value: `${counts[ClaimVerdict.Corroborated]} corroborated`,
    detail: `${conflictCount === 0 ? "no conflicts" : `${conflictCount} in conflict`} · ${pluralize(verdicts.length, "claim")}`,
  };
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Every tile describes the person, reading the headline assessment rather than
// whichever one is focused, so refocusing the card below never moves the strip.
/** Where the person stands: furthest stage, headline assessment, AI workflow and profile signal. */
export async function CandidatePersonKpiStrip({
  person,
  headline,
  now,
}: CandidatePersonKpiStripProps) {
  const [dashboard, review] =
    headline === null ? [null, null] : await Promise.all([headline.dashboard, headline.review]);

  const stage = describeStageTile(person.leads);
  const assessmentTile =
    headline === null
      ? { value: EMPTY_TILE_VALUE, detail: "None issued" }
      : describeAssessmentTile({ assessment: headline.assessment, review, now });
  const aiWorkflow =
    headline === null || dashboard === null
      ? { value: EMPTY_TILE_VALUE, detail: "No assessment yet" }
      : describeAiWorkflowTile({ assessment: headline.assessment, dashboard });
  const profile = describeProfileTile(person.evidence.verdicts);

  return (
    <GlassmorphicCardGrid columns={4}>
      <GlassmorphicCard variant={GlassmorphicCardVariant.Metric} label="Stage" {...stage} />
      <GlassmorphicCard
        variant={GlassmorphicCardVariant.Metric}
        label="Assessment"
        {...assessmentTile}
      />
      <GlassmorphicCard
        variant={GlassmorphicCardVariant.Metric}
        label="AI workflow"
        {...aiWorkflow}
      />
      <GlassmorphicCard variant={GlassmorphicCardVariant.Metric} label="Profile" {...profile} />
    </GlassmorphicCardGrid>
  );
}
