import {
  CaptureEvidenceResolutionKind,
  ResolvedEvidenceKind,
} from "@/lib/enums/capture-query";
import { summarizeAssessmentEvidence } from "@/lib/helpers/assessment-evals/summarize-assessment-evidence";
import type {
  CaptureCodeChangeEvidence,
  CaptureEvidenceResolution,
  CaptureRowEvidence,
  ResolvedEvidence,
} from "@/lib/types/capture-query";
import type { CopilotEvidenceResolution } from "@/lib/types/copilot";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const ROW_LABELS: Readonly<
  Record<CaptureRowEvidence["kind"] | CaptureCodeChangeEvidence["kind"], string>
> = {
  [CaptureEvidenceResolutionKind.Turn]: "turn",
  [CaptureEvidenceResolutionKind.Span]: "agent step",
  [CaptureEvidenceResolutionKind.HumanAction]: "candidate action",
  [CaptureEvidenceResolutionKind.Media]: "recording coverage",
  [CaptureEvidenceResolutionKind.CodeChange]: "file change",
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** One capture resolution as its one-line summary, or null when nothing was found. */
function toCaptureSummary(
  resolution: CaptureEvidenceResolution,
): string | null {
  switch (resolution.kind) {
    case CaptureEvidenceResolutionKind.Missing:
      return null;
    case CaptureEvidenceResolutionKind.Session: {
      const agent =
        resolution.subagentType === null
          ? `${resolution.provider} session`
          : `${resolution.provider} sub-agent ${resolution.subagentType}`;
      const parent =
        resolution.parentTurnKey === null
          ? ""
          : `, launched by ${resolution.parentTurnKey}`;
      return `${agent} at ${resolution.startedAt.toISOString()}: ${resolution.turnCount} turns${parent}`;
    }
    case CaptureEvidenceResolutionKind.CodeChange: {
      const turn =
        resolution.turnKey === null ? "" : ` · by ${resolution.turnKey}`;
      return `${ROW_LABELS[resolution.kind]} at ${resolution.startedAt.toISOString()}: ${resolution.line}${turn}`;
    }
    case CaptureEvidenceResolutionKind.Observation: {
      const watch =
        resolution.watchAt === null
          ? ""
          : ` · watch at ${resolution.watchAt.toISOString()}`;
      return `screen observation at ${resolution.startedAt.toISOString()}: ${resolution.line}${watch}`;
    }
    case CaptureEvidenceResolutionKind.Turn:
    case CaptureEvidenceResolutionKind.Span:
    case CaptureEvidenceResolutionKind.HumanAction:
    case CaptureEvidenceResolutionKind.Media:
      return `${ROW_LABELS[resolution.kind]} at ${resolution.startedAt.toISOString()}: ${resolution.line}`;
  }
}

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

/** Collapse one resolved evidence key, capture or legacy, to the one-line summary `resolve_evidence` returns. */
export function summarizeResolvedEvidence(
  resolved: ResolvedEvidence,
): CopilotEvidenceResolution {
  if (resolved.kind === ResolvedEvidenceKind.Legacy) {
    return summarizeAssessmentEvidence(resolved.resolution);
  }
  const summary = toCaptureSummary(resolved.resolution);
  return { key: resolved.resolution.key, found: summary !== null, summary };
}
