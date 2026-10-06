import { CodeTaskType } from "@/lib/enums/assessments";
import { pluralize } from "@/lib/helpers/common/pluralize";
import type { CodeTaskReference } from "@/lib/schemas";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

/** A one-line summary of a grader reference, for the setup review and the copilot's card. */
export function describeCodeTaskReference(
  reference: CodeTaskReference,
): string {
  switch (reference.type) {
    case CodeTaskType.BugFix:
      return pluralize(reference.bugs.length, "planted bug");
    case CodeTaskType.Refactor:
      return reference.smell.trim() === ""
        ? "What to improve isn't written yet"
        : reference.smell.trim();
    case CodeTaskType.Performance:
      return reference.metric.trim() === ""
        ? "The metric isn't written yet"
        : `${reference.metric.trim()}: ${reference.baseline.trim() || "?"} → ${reference.target.trim() || "?"}`;
    case CodeTaskType.ExtendCodebase:
      return pluralize(reference.expectedAreas.length, "expected area");
    case CodeTaskType.Greenfield:
      return pluralize(reference.designPoints.length, "design point");
  }
}
