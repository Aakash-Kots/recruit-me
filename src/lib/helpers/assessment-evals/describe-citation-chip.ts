import { ASSESSMENT_EVAL_MILESTONE_LABELS } from "@/lib/constants/assessment-evals";
import { SHORT_SHA_LENGTH } from "@/lib/constants/github";
import { EvalCitationKind } from "@/lib/enums/assessment-evals";
import { formatRecordingOffset } from "@/lib/helpers/assessment-recordings/format-recording-offset";
import { formatDateTime } from "@/lib/helpers/common/format-date-time";
import { formatTimeOfDay } from "@/lib/helpers/common/format-time-of-day";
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
  /** Where the recording clock starts, so a moment reads as an offset; null for evals without a recording. */
  clockStartedAt: Date | null;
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
  clockStartedAt,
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
      return { label: `${fileName}:${lines}`, fullLabel: `${citation.path}:${lines}` };
    }
    case EvalCitationKind.Prompt: {
      const label = `Prompt · ${formatTimeOfDay({ value: citation.occurredAt, timeZone: displayTimeZone })}`;
      return { label, fullLabel: `${label}: ${citation.text}` };
    }
    case EvalCitationKind.Event: {
      const label = `${citation.eventKind} · ${formatTimeOfDay({ value: citation.occurredAt, timeZone: displayTimeZone })}`;
      return { label, fullLabel: label };
    }
    case EvalCitationKind.Message:
      return { label: "Transcript", fullLabel: `Transcript: ${citation.snippet}` };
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
    case EvalCitationKind.RecordingMoment: {
      const at =
        clockStartedAt === null
          ? formatTimeOfDay({ value: citation.at, timeZone: displayTimeZone })
          : formatRecordingOffset({ at: citation.at, clockStartedAt });
      const label = `${at} ${citation.label}`;
      return { label, fullLabel: label };
    }
    case EvalCitationKind.Unresolved: {
      const label = `${citation.key} · not found`;
      return { label, fullLabel: label };
    }
  }
}
