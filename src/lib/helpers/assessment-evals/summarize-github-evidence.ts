import { EvalCitationKind } from "@/lib/enums/assessment-evals";
import type { AssessmentEvidenceResolution } from "@/lib/types/assessment-evals";
import type { CopilotEvidenceResolution } from "@/lib/types/copilot";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** Collapse one resolved GitHub evidence key to the one-line summary copilot's `resolve_evidence` returns. */
export function summarizeGithubEvidence(
  resolution: AssessmentEvidenceResolution,
): CopilotEvidenceResolution {
  const { key } = resolution;
  switch (resolution.kind) {
    case EvalCitationKind.Commit:
      return {
        key,
        found: true,
        summary: `commit ${resolution.sha.slice(0, 7)}: ${resolution.subject}`,
      };
    case EvalCitationKind.PullRequest:
      return {
        key,
        found: true,
        summary: `pull request #${resolution.number}: ${resolution.title}`,
      };
    case EvalCitationKind.Milestone:
      return {
        key,
        found: true,
        summary: `${resolution.milestone} milestone at ${resolution.at.toISOString()}`,
      };
    case EvalCitationKind.Incident:
      return {
        key,
        found: true,
        summary: `${resolution.incidentKind} incident at ${resolution.startedAt.toISOString()}`,
      };
    case EvalCitationKind.Moment:
      return {
        key,
        found: true,
        summary: `recording moment of ${resolution.incidentKey} at ${resolution.at.toISOString()}`,
      };
    case EvalCitationKind.Unresolved:
      return { key, found: false, summary: null };
  }
}
