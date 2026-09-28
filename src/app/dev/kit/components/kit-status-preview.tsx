import { CheckCircle } from "@phosphor-icons/react/ssr";
import {
  ROLE_ASSESSMENT_STATUS_LABELS,
  ROLE_ASSESSMENT_STATUS_TONES,
  ASSESSMENT_STATUS_LABELS_BY_AUDIENCE,
  ASSESSMENT_STATUS_TONES,
  CHECK_RUN_CONCLUSION_LABELS,
  CHECK_RUN_CONCLUSION_TONES,
  PULL_REQUEST_CI_VERDICT_LABELS,
  PULL_REQUEST_CI_VERDICT_TONES,
  PULL_REQUEST_STATE_LABELS,
  PULL_REQUEST_STATE_TONES,
} from "@/lib/constants/assessments";
import { CLAIM_VERDICT_LABELS, CLAIM_VERDICT_TONES } from "@/lib/constants/claims";
import { GITHUB_SYNC_STATUS_LABELS, GITHUB_SYNC_STATUS_TONES } from "@/lib/constants/github";
import {
  GITHUB_INSTALLATION_STATUS_LABELS,
  GITHUB_INSTALLATION_STATUS_TONES,
} from "@/lib/constants/github-app";
import { ROLE_CANDIDATE_STATUS_LABELS, ROLE_CANDIDATE_STATUS_TONES } from "@/lib/constants/role-candidates";
import { ROLE_STATUS_LABELS, ROLE_STATUS_TONES } from "@/lib/constants/roles";
import { RESUME_PARSE_STATUS_LABELS, RESUME_PARSE_STATUS_TONES } from "@/lib/constants/resume";
import {
  RESUME_SUGGESTION_SEVERITY_LABELS,
  RESUME_SUGGESTION_SEVERITY_TONES,
} from "@/lib/constants/resume-revision";
import {
  RoleAssessmentStatus,
  AssessmentStatus,
  CheckRunConclusion,
  DashboardAudience,
  PullRequestCiVerdict,
  PullRequestState,
} from "@/lib/enums/assessments";
import { ClaimVerdict } from "@/lib/enums/claims";
import { GithubInstallationStatus } from "@/lib/enums/github-app";
import { GithubSyncStatus } from "@/lib/enums/github";
import { RoleCandidateStatus } from "@/lib/enums/role-candidates";
import { RoleStatus } from "@/lib/enums/roles";
import { ResumeParseStatus } from "@/lib/enums/resume";
import { ResumeSuggestionSeverity } from "@/lib/enums/resume-revision";
import { StatusTone } from "@/lib/enums/status";
import { cn } from "@/lib/helpers/common/cn";
import { AssessmentStatusLabel } from "@/shared-components/assessment-status-label";
import { StatePill } from "@/shared-components/state-pill";
import { StatusLabel } from "@/shared-components/status-label";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type StatusDomainRowProps<TValue extends string> = {
  domainName: string;
  values: readonly TValue[];
  tones: Record<TValue, StatusTone>;
  labels: Record<TValue, string>;
};

type StatusTokenSwatch = {
  tokenName: string;
  className: string;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const COLOR_RULE_EXAMPLES: readonly { tone: StatusTone; label: string }[] = [
  { tone: StatusTone.Green, label: "Live" },
  { tone: StatusTone.Amber, label: "Waiting on you" },
  { tone: StatusTone.Purple, label: "Finished well" },
  { tone: StatusTone.Red, label: "Ended badly" },
  { tone: StatusTone.Gray, label: "Not started" },
];

const STATUS_TOKEN_SWATCHES: readonly StatusTokenSwatch[] = [
  { tokenName: "status-green", className: "bg-status-green" },
  { tokenName: "status-green-muted", className: "bg-status-green-muted" },
  { tokenName: "status-amber", className: "bg-status-amber" },
  { tokenName: "status-amber-muted", className: "bg-status-amber-muted" },
  { tokenName: "status-purple", className: "bg-status-purple" },
  { tokenName: "status-purple-muted", className: "bg-status-purple-muted" },
  { tokenName: "status-purple-emphasis", className: "bg-status-purple-emphasis" },
  { tokenName: "status-red", className: "bg-status-red" },
  { tokenName: "status-red-muted", className: "bg-status-red-muted" },
  { tokenName: "status-red-emphasis", className: "bg-status-red-emphasis" },
  { tokenName: "status-emphasis-foreground", className: "bg-status-emphasis-foreground" },
];

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

/** One status domain's values, rendered as a row of StatusLabels from its tone and label tables. */
function StatusDomainRow<TValue extends string>({
  domainName,
  values,
  tones,
  labels,
}: StatusDomainRowProps<TValue>) {
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-xs font-semibold text-muted-foreground">{domainName}</span>
      <div className="flex flex-wrap gap-1.5">
        {values.map((value) => (
          <StatusLabel key={value} tone={tones[value]} label={labels[value]} />
        ))}
      </div>
    </div>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** The colour rule's five cells, plus a swatch for every `--status-*` token. */
export function KitColorRuleSection() {
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap gap-2">
        {COLOR_RULE_EXAMPLES.map(({ tone, label }) => (
          <StatusLabel key={label} tone={tone} label={label} />
        ))}
      </div>
      <div className="flex flex-wrap gap-4">
        {STATUS_TOKEN_SWATCHES.map(({ tokenName, className }) => (
          <div key={tokenName} className="flex flex-col items-center gap-1.5">
            <span aria-hidden className={cn("size-8 rounded-md border border-border", className)} />
            <span className="font-mono text-xs text-muted-foreground">{tokenName}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

/** Every status domain's values, rendered with the tone and label tables from the doc. */
export function KitStatusLabelsSection() {
  return (
    <div className="flex flex-col gap-4">
      <StatusDomainRow
        domainName="Assessment (Candidate)"
        values={Object.values(AssessmentStatus)}
        tones={ASSESSMENT_STATUS_TONES[DashboardAudience.Candidate]}
        labels={ASSESSMENT_STATUS_LABELS_BY_AUDIENCE[DashboardAudience.Candidate]}
      />
      <StatusDomainRow
        domainName="Assessment (Business)"
        values={Object.values(AssessmentStatus)}
        tones={ASSESSMENT_STATUS_TONES[DashboardAudience.Business]}
        labels={ASSESSMENT_STATUS_LABELS_BY_AUDIENCE[DashboardAudience.Business]}
      />
      <div className="flex flex-col gap-1.5">
        <span className="text-xs font-semibold text-muted-foreground">Assessment, overdue</span>
        <div className="flex flex-wrap gap-4">
          <AssessmentStatusLabel status={AssessmentStatus.Invited} isOverdue audience={DashboardAudience.Candidate} />
          <AssessmentStatusLabel status={AssessmentStatus.Submitted} isOverdue audience={DashboardAudience.Business} />
        </div>
      </div>
      <StatusDomainRow
        domainName="Candidate"
        values={Object.values(RoleCandidateStatus)}
        tones={ROLE_CANDIDATE_STATUS_TONES}
        labels={ROLE_CANDIDATE_STATUS_LABELS}
      />
      <StatusDomainRow
        domainName="Role"
        values={Object.values(RoleStatus)}
        tones={ROLE_STATUS_TONES}
        labels={ROLE_STATUS_LABELS}
      />
      <StatusDomainRow
        domainName="Claim verdict (candidate)"
        values={Object.values(ClaimVerdict)}
        tones={CLAIM_VERDICT_TONES}
        labels={CLAIM_VERDICT_LABELS}
      />
      <StatusDomainRow
        domainName="GitHub sync"
        values={Object.values(GithubSyncStatus)}
        tones={GITHUB_SYNC_STATUS_TONES}
        labels={GITHUB_SYNC_STATUS_LABELS}
      />
      <StatusDomainRow
        domainName="Resume parse"
        values={Object.values(ResumeParseStatus)}
        tones={RESUME_PARSE_STATUS_TONES}
        labels={RESUME_PARSE_STATUS_LABELS}
      />
      <StatusDomainRow
        domainName="Assessment brief"
        values={Object.values(RoleAssessmentStatus)}
        tones={ROLE_ASSESSMENT_STATUS_TONES}
        labels={ROLE_ASSESSMENT_STATUS_LABELS}
      />
      <div className="flex flex-col gap-1.5">
        <span className="text-xs font-semibold text-muted-foreground">Pull request state</span>
        <div className="flex flex-wrap gap-1.5">
          {Object.values(PullRequestState).map((value) => (
            <StatusLabel key={value} tone={PULL_REQUEST_STATE_TONES[value]} label={PULL_REQUEST_STATE_LABELS[value]} />
          ))}
          <StatusLabel tone={StatusTone.Gray} label="Draft" />
        </div>
      </div>
      <StatusDomainRow
        domainName="Pull request CI verdict"
        values={Object.values(PullRequestCiVerdict)}
        tones={PULL_REQUEST_CI_VERDICT_TONES}
        labels={PULL_REQUEST_CI_VERDICT_LABELS}
      />
      <StatusDomainRow
        domainName="Check run conclusion"
        values={Object.values(CheckRunConclusion)}
        tones={CHECK_RUN_CONCLUSION_TONES}
        labels={CHECK_RUN_CONCLUSION_LABELS}
      />
      <StatusDomainRow
        domainName="GitHub installation"
        values={Object.values(GithubInstallationStatus)}
        tones={GITHUB_INSTALLATION_STATUS_TONES}
        labels={GITHUB_INSTALLATION_STATUS_LABELS}
      />
      <StatusDomainRow
        domainName="Resume suggestion severity"
        values={Object.values(ResumeSuggestionSeverity)}
        tones={RESUME_SUGGESTION_SEVERITY_TONES}
        labels={RESUME_SUGGESTION_SEVERITY_LABELS}
      />
    </div>
  );
}

/** StatePill in each of its four tones, one with a leading icon. */
export function KitStatePillsSection() {
  return (
    <div className="flex flex-wrap gap-2">
      <StatePill tone={StatusTone.Green} label="Active" />
      <StatePill tone={StatusTone.Purple} label="Hired" icon={CheckCircle} />
      <StatePill tone={StatusTone.Red} label="Rejected" />
      <StatePill tone={StatusTone.Gray} label="Withdrawn" />
    </div>
  );
}
