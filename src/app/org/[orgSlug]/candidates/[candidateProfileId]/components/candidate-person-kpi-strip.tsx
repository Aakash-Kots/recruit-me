import { ASSESSMENT_STATUS_LABELS_BY_AUDIENCE } from "@/lib/constants/assessments";
import { ROLE_CANDIDATE_STATUS_LABELS } from "@/lib/constants/role-candidates";
import {
  AssessmentDisclosureVersion,
  AssessmentStatus,
  DashboardAudience,
} from "@/lib/enums/assessments";
import { ClaimVerdict } from "@/lib/enums/claims";
import { GlassmorphicCardVariant } from "@/lib/enums/glassmorphic-card";
import { RoleCandidateStatus } from "@/lib/enums/role-candidates";
import { StatusTone } from "@/lib/enums/status";
import { CaptureMetricName } from "@/lib/enums/capture";
import { WorkingWithAiKind } from "@/lib/enums/capture-query";
import { pickHeadlineRoleCandidate } from "@/lib/helpers/candidates/pick-headline-role-candidate";
import { countClaimVerdicts } from "@/lib/helpers/claims/count-claim-verdicts";
import { formatTimeDistance } from "@/lib/helpers/common/format-time-distance";
import { pluralize } from "@/lib/helpers/common/pluralize";
import type { SearchTerminalVerdict } from "@/lib/schemas";
import type {
  AssessmentDashboard,
  AssessmentSummary,
} from "@/lib/types/assessments";
import type {
  CandidateAssessmentReads,
  CandidatePersonDetail,
  CandidatePersonRoleCandidate,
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

// An active role candidate is waiting on its assessment, so that is what the tile names;
// a decided one is summed up by the decision.
function describeStatusTile(
  roleCandidates: readonly CandidatePersonRoleCandidate[],
): KpiTileContent {
  const roleCandidate = pickHeadlineRoleCandidate(roleCandidates);
  if (roleCandidate === null) return { value: EMPTY_TILE_VALUE, detail: null };

  const otherRoleCount = roleCandidates.length - 1;
  const detail = [
    roleCandidate.roleName,
    otherRoleCount === 0 ? null : pluralize(otherRoleCount, "more role"),
  ].filter((part): part is string => part !== null);

  if (roleCandidate.status !== RoleCandidateStatus.Active) {
    return {
      value: ROLE_CANDIDATE_STATUS_LABELS[roleCandidate.status],
      detail: detail.join(" · "),
    };
  }
  return {
    value:
      roleCandidate.latestAssessmentStatus === null
        ? "Not assessed yet"
        : ASSESSMENT_STATUS_LABELS_BY_AUDIENCE[DashboardAudience.Business][
            roleCandidate.latestAssessmentStatus
          ],
    detail: detail.join(" · "),
  };
}

// The value answers "what is it waiting on", so it changes shape with the status
// rather than always naming it; the brief title fills the detail when nothing else does.
function describeAssessmentTile({
  assessment,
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
        return {
          value: "Never started",
          detail: briefTitle,
          tone: StatusTone.Red,
        };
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
        : {
            value: `Due in ${formatTimeDistance({ from: now, to: dueAt })}`,
            detail: briefTitle,
          };
    case AssessmentStatus.Submitted:
      return { value: "Awaiting review", detail: briefTitle };
    default:
      return {
        value:
          ASSESSMENT_STATUS_LABELS_BY_AUDIENCE[DashboardAudience.Business][
            assessment.status
          ],
        detail: briefTitle,
      };
  }
}

// A live assessment with nothing captured is waiting on the candidate, not missing data.
function describeAiWorkflowTile({
  assessment,
  dashboard,
}: DescribeAiWorkflowTileInput): KpiTileContent {
  if (dashboard.disclosureVersion === AssessmentDisclosureVersion.V1) {
    return {
      value: EMPTY_TILE_VALUE,
      detail: "Not captured on this assessment",
    };
  }

  const { workingWithAi } = dashboard;
  if (workingWithAi.kind === WorkingWithAiKind.Available) {
    const sessionCount =
      workingWithAi.metrics[CaptureMetricName.SessionCount] ?? null;
    return {
      value: pluralize(
        workingWithAi.metrics[CaptureMetricName.PromptCount] ?? 0,
        "prompt",
      ),
      detail:
        sessionCount === null
          ? "Sessions not captured"
          : pluralize(sessionCount, "agent session"),
    };
  }
  if (workingWithAi.kind === WorkingWithAiKind.InProgress) {
    return {
      value: pluralize(workingWithAi.promptCount, "prompt"),
      detail: "So far, still working",
    };
  }
  if (workingWithAi.kind === WorkingWithAiKind.Processing) {
    return { value: EMPTY_TILE_VALUE, detail: "Summarising the session" };
  }

  if (
    assessment.status === AssessmentStatus.Accepted ||
    assessment.status === AssessmentStatus.Ready ||
    assessment.status === AssessmentStatus.InProgress
  ) {
    return { value: EMPTY_TILE_VALUE, detail: "Waiting for activity" };
  }
  return { value: EMPTY_TILE_VALUE, detail: "No activity captured" };
}

// Never coloured, like every verdict a recruiter sees: a conflict is named in the
// detail as something to ask about, and the claims that couldn't be checked stay neutral.
function describeProfileTile(
  verdicts: readonly SearchTerminalVerdict[],
): KpiTileContent {
  if (verdicts.length === 0)
    return { value: EMPTY_TILE_VALUE, detail: "Not assessed yet" };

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
/** Where the person stands: headline role candidate status, headline assessment, AI workflow and profile signal. */
export async function CandidatePersonKpiStrip({
  person,
  headline,
  now,
}: CandidatePersonKpiStripProps) {
  const dashboard = headline === null ? null : await headline.dashboard;

  const status = describeStatusTile(person.roleCandidates);
  const assessmentTile =
    headline === null
      ? { value: EMPTY_TILE_VALUE, detail: "None issued" }
      : describeAssessmentTile({ assessment: headline.assessment, now });
  const aiWorkflow =
    headline === null || dashboard === null
      ? { value: EMPTY_TILE_VALUE, detail: "No assessment yet" }
      : describeAiWorkflowTile({ assessment: headline.assessment, dashboard });
  const profile = describeProfileTile(person.evidence.verdicts);

  return (
    <GlassmorphicCardGrid columns={4}>
      <GlassmorphicCard
        variant={GlassmorphicCardVariant.Metric}
        label="Status"
        {...status}
      />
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
      <GlassmorphicCard
        variant={GlassmorphicCardVariant.Metric}
        label="Profile"
        {...profile}
      />
    </GlassmorphicCardGrid>
  );
}
