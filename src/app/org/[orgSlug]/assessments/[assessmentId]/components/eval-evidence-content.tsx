import type { ReactNode } from "react";
import {
  CodeEvidence,
  CodeLinesEvidence,
  GitHubLink,
} from "@/app/org/[orgSlug]/assessments/[assessmentId]/components/code-line-evidence";
import { ASSESSMENT_EVAL_MILESTONE_LABELS } from "@/lib/constants/assessment-evals";
import {
  EVAL_INCIDENT_KIND_DESCRIPTIONS,
  EVAL_INCIDENT_KIND_LABELS,
} from "@/lib/constants/eval-incidents";
import { SHORT_SHA_LENGTH } from "@/lib/constants/github";
import { EvalCitationKind } from "@/lib/enums/assessment-evals";
import { formatDateTime } from "@/lib/helpers/common/format-date-time";
import type {
  AssessmentEvalCitationView,
  EvalReportEvidence,
} from "@/lib/types/assessment-evals";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type EvalEvidenceContentProps = {
  evidence: EvalReportEvidence;
  displayTimeZone: string;
};

type CitationBodyProps = Omit<EvalEvidenceContentProps, "evidence"> & {
  citation: AssessmentEvalCitationView;
};

type EvidenceFactProps = {
  heading: string;
  children: ReactNode;
};

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

function EvidenceFact({ heading, children }: EvidenceFactProps) {
  return (
    <div className="flex flex-col gap-1">
      <p className="text-muted-foreground text-xs">{heading}</p>
      <div className="text-sm text-pretty">{children}</div>
    </div>
  );
}

function CitationBody({ citation, displayTimeZone }: CitationBodyProps) {
  switch (citation.kind) {
    case EvalCitationKind.Code:
      return (
        <CodeEvidence
          href={citation.href}
          path={citation.path}
          locator={citation.hunkHeader}
          quote={citation.quote}
        />
      );
    case EvalCitationKind.CodeLines:
      return <CodeLinesEvidence citation={citation} />;
    case EvalCitationKind.Commit:
      return (
        <EvidenceFact heading="Commit">
          <div className="flex flex-col gap-2">
            <p>
              <span className="font-mono text-xs">
                {citation.sha.slice(0, SHORT_SHA_LENGTH)}
              </span>{" "}
              {citation.subject}
            </p>
            <GitHubLink href={citation.href} label="Open on GitHub" />
          </div>
        </EvidenceFact>
      );
    case EvalCitationKind.PullRequest:
      return (
        <EvidenceFact heading="Pull request">
          <div className="flex flex-col gap-2">
            <p>
              #{citation.number} {citation.title}
            </p>
            <GitHubLink href={citation.href} label="Open on GitHub" />
          </div>
        </EvidenceFact>
      );
    case EvalCitationKind.Milestone:
      return (
        <EvidenceFact heading="Milestone">
          {ASSESSMENT_EVAL_MILESTONE_LABELS[citation.milestone]} ·{" "}
          {formatDateTime({ value: citation.at, timeZone: displayTimeZone })}
        </EvidenceFact>
      );
    case EvalCitationKind.Incident:
      return (
        <EvidenceFact
          heading={`${citation.key} ${EVAL_INCIDENT_KIND_LABELS[citation.incidentKind]}`}
        >
          {EVAL_INCIDENT_KIND_DESCRIPTIONS[citation.incidentKind]} ·{" "}
          {formatDateTime({
            value: citation.startedAt,
            timeZone: displayTimeZone,
          })}
        </EvidenceFact>
      );
    case EvalCitationKind.Moment:
      return (
        <EvidenceFact heading="Moment in the recording">
          During {citation.incidentKey}{" "}
          {EVAL_INCIDENT_KIND_LABELS[citation.incidentKind].toLowerCase()} ·{" "}
          {formatDateTime({ value: citation.at, timeZone: displayTimeZone })}
        </EvidenceFact>
      );
    case EvalCitationKind.Unresolved:
      return (
        <EvidenceFact heading="Not found">
          <span className="text-muted-foreground">
            <span className="font-mono text-xs">{citation.key}</span> no longer
            names anything on this assessment.
          </span>
        </EvidenceFact>
      );
  }
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Drawn on the server, so code arrives highlighted and the pane only swaps nodes.
/** One citation in full for the evidence pane, under the claim or dimension it backs. */
export function EvalEvidenceContent({
  evidence,
  ...context
}: EvalEvidenceContentProps) {
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <p className="text-muted-foreground text-xs">Cited for</p>
        <p className="text-sm font-medium text-pretty">{evidence.context}</p>
      </div>
      <CitationBody citation={evidence.citation} {...context} />
    </div>
  );
}
