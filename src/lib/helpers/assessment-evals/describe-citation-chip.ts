import { ASSESSMENT_EVAL_MILESTONE_LABELS } from "@/lib/constants/assessment-evals";
import { EVAL_INCIDENT_KIND_LABELS } from "@/lib/constants/eval-incidents";
import { SHORT_SHA_LENGTH } from "@/lib/constants/github";
import { EvalCitationKind } from "@/lib/enums/assessment-evals";
import { formatDateTime } from "@/lib/helpers/common/format-date-time";
import type {
  AssessmentEvalCitationView,
  EvalCitationChip,
} from "@/lib/types/assessment-evals";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type DescribeCitationChipInput = {
  citation: AssessmentEvalCitationView;
  displayTimeZone: string;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// The label is what fits in a pill, so a file drops its directories; the full
// label keeps them for the tooltip and screen readers.
/** A citation's short evidence-chip label and the full text behind it. */
export function describeCitationChip({
  citation,
  displayTimeZone,
}: DescribeCitationChipInput): EvalCitationChip {
  switch (citation.kind) {
    case EvalCitationKind.Code:
    case EvalCitationKind.CodeLines: {
      const fileName = citation.path.split("/").at(-1) ?? citation.path;
      if (citation.kind === EvalCitationKind.Code) {
        return { label: fileName, fullLabel: citation.path };
      }
      const lines =
        citation.startLine === citation.endLine
          ? `${citation.startLine}`
          : `${citation.startLine}–${citation.endLine}`;
      return {
        label: `${fileName}:${lines}`,
        fullLabel: `${citation.path}:${lines}`,
      };
    }
    case EvalCitationKind.Commit: {
      const label = `${citation.sha.slice(0, SHORT_SHA_LENGTH)} ${citation.subject}`;
      return { label, fullLabel: label };
    }
    case EvalCitationKind.PullRequest: {
      const label = `#${citation.number} ${citation.title}`;
      return { label, fullLabel: label };
    }
    case EvalCitationKind.Milestone: {
      const label = `${ASSESSMENT_EVAL_MILESTONE_LABELS[citation.milestone]} · ${formatDateTime({ value: citation.at, timeZone: displayTimeZone })}`;
      return { label, fullLabel: label };
    }
    case EvalCitationKind.Incident: {
      const label = `${citation.key} ${EVAL_INCIDENT_KIND_LABELS[citation.incidentKind]}`;
      return {
        label,
        fullLabel: `${label} · ${formatDateTime({ value: citation.startedAt, timeZone: displayTimeZone })}`,
      };
    }
    case EvalCitationKind.Moment: {
      const label = `${citation.incidentKey} · ${formatDateTime({ value: citation.at, timeZone: displayTimeZone })}`;
      return {
        label,
        fullLabel: `${EVAL_INCIDENT_KIND_LABELS[citation.incidentKind]} ${label}`,
      };
    }
    case EvalCitationKind.Unresolved: {
      const label = `${citation.key} · not found`;
      return { label, fullLabel: label };
    }
  }
}
