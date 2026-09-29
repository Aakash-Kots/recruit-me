import { EvalCitationKind } from "@/lib/enums/assessment-evals";
import type { AssessmentEvidenceResolution } from "@/lib/types/assessment-evals";
import type { CopilotEvidenceResolution } from "@/lib/types/copilot";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** Collapse one resolved evidence key to the one-line summary copilot's `resolve_evidence` returns. */
export function summarizeAssessmentEvidence(
  resolution: AssessmentEvidenceResolution,
): CopilotEvidenceResolution {
  const { key } = resolution;
  switch (resolution.kind) {
    case EvalCitationKind.Prompt:
      return {
        key,
        found: true,
        summary: `prompt at ${resolution.occurredAt.toISOString()}: ${resolution.text}`,
      };
    case EvalCitationKind.Event:
      return {
        key,
        found: true,
        summary: `${resolution.eventKind} event at ${resolution.occurredAt.toISOString()}`,
      };
    case EvalCitationKind.Message:
      return { key, found: true, summary: resolution.snippet };
    case EvalCitationKind.Commit:
      return {
        key,
        found: true,
        summary: `commit ${resolution.sha.slice(0, 7)}: ${resolution.subject}`,
      };
    case EvalCitationKind.PullRequest:
      return { key, found: true, summary: `pull request #${resolution.number}: ${resolution.title}` };
    case EvalCitationKind.Milestone:
      return {
        key,
        found: true,
        summary: `${resolution.milestone} milestone at ${resolution.at.toISOString()}`,
      };
    case EvalCitationKind.RecordingMoment:
      return {
        key,
        found: true,
        summary: `screen recording at ${resolution.at.toISOString()}: ${resolution.label}`,
      };
    case EvalCitationKind.Unresolved:
      return { key, found: false, summary: null };
  }
}
