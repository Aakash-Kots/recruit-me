import {
  AssessmentEvalMilestone,
  EvalEvidenceKind,
} from "@/lib/enums/assessment-evals";
import {
  parseReasoningEvidenceKey,
  toReasoningEvidenceKey,
} from "@/lib/helpers/workbench/to-reasoning-evidence-key";
import type { EvalEvidenceRef } from "@/lib/types/assessment-evals";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// The reasoning kinds delegate, so `C:`, `E:` and `M:` keys are spelled one way
// across evals, the reasoning graph and copilot.
/** The stable key for one eval evidence ref, such as `C:<sha>`, `P:<number>`, `T:<milestone>` or `O:<window>.<index>`. */
export function toEvalEvidenceKey(ref: EvalEvidenceRef): string {
  switch (ref.kind) {
    case EvalEvidenceKind.PullRequest:
      return `P:${ref.number}`;
    case EvalEvidenceKind.Milestone:
      return `T:${ref.milestone}`;
    case EvalEvidenceKind.RecordingMoment:
      return `O:${ref.windowOrdinal}.${ref.index}`;
    default:
      return toReasoningEvidenceKey(ref);
  }
}

/** Parse an eval evidence key back into a ref, or null when it is malformed. */
export function parseEvalEvidenceKey(key: string): EvalEvidenceRef | null {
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
  if (key.startsWith("O:")) {
    const match = /^O:([1-9]\d*)\.([1-9]\d*)$/.exec(key);
    return match === null
      ? null
      : {
          kind: EvalEvidenceKind.RecordingMoment,
          windowOrdinal: Number(match[1]),
          index: Number(match[2]),
        };
  }
  return parseReasoningEvidenceKey(key);
}
