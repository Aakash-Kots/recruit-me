import {
  AssessmentEvalMilestone,
  EvalEvidenceKind,
} from "@/lib/enums/assessment-evals";
import type { EvalEvidenceRef } from "@/lib/types/assessment-evals";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** The stable key for one eval evidence ref: `C:<sha>`, `P:<number>` or `T:<milestone>`. */
export function toEvalEvidenceKey(ref: EvalEvidenceRef): string {
  switch (ref.kind) {
    case EvalEvidenceKind.Commit:
      return `C:${ref.sha}`;
    case EvalEvidenceKind.PullRequest:
      return `P:${ref.number}`;
    case EvalEvidenceKind.Milestone:
      return `T:${ref.milestone}`;
  }
}

/** Parse an eval evidence key back into a ref, or null when it is malformed. */
export function parseEvalEvidenceKey(key: string): EvalEvidenceRef | null {
  if (key.startsWith("C:")) {
    const sha = key.slice(2);
    return sha.length === 0 ? null : { kind: EvalEvidenceKind.Commit, sha };
  }
  if (key.startsWith("P:")) {
    const numberText = key.slice(2);
    return /^[1-9]\d*$/.test(numberText)
      ? { kind: EvalEvidenceKind.PullRequest, number: Number(numberText) }
      : null;
  }
  if (key.startsWith("T:")) {
    const milestone = Object.values(AssessmentEvalMilestone).find(
      (entry) => entry === key.slice(2),
    );
    return milestone === undefined
      ? null
      : { kind: EvalEvidenceKind.Milestone, milestone };
  }
  return null;
}
