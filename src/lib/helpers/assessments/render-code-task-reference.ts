import { CodeTaskType } from "@/lib/enums/assessments";
import { escapeTagDelimiters } from "@/lib/helpers/common/escape-tag-delimiters";
import type { CodeTaskReferenceSnapshot } from "@/lib/schemas";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** A `Label: value` line, or nothing when the value is blank. */
function renderField(label: string, value: string): string[] {
  return value === "" ? [] : [`${label}: ${escapeTagDelimiters(value)}`];
}

/** A labelled bullet list, or nothing when the list is empty. */
function renderList(label: string, items: readonly string[]): string[] {
  return items.length === 0
    ? []
    : [`${label}:`, ...items.map((item) => `- ${escapeTagDelimiters(item)}`)];
}

// Commands are marked as not run so a reader never takes them as results.
/** The reference's facts as lines, with blank fields left out. */
function renderReferenceLines(reference: CodeTaskReferenceSnapshot): string[] {
  switch (reference.type) {
    case CodeTaskType.BugFix:
      return reference.bugs.flatMap((bug) => [
        `[${bug.id}]`,
        ...renderField("Symptom", bug.symptom),
        ...renderField("Root cause", bug.rootCause),
        ...renderField("Location", bug.location),
        ...renderField("Reproduce with (not run)", bug.reproCommand),
      ]);
    case CodeTaskType.Refactor:
      return [
        ...renderField("Behaviour to preserve", reference.preserve),
        ...renderField("What to improve", reference.smell),
        ...renderField("Tests (not run)", reference.testCommand),
      ];
    case CodeTaskType.Performance:
      return [
        ...renderField("Metric", reference.metric),
        ...renderField("Baseline", reference.baseline),
        ...renderField("Target", reference.target),
        ...renderField("Benchmark (not run)", reference.benchmarkCommand),
      ];
    case CodeTaskType.ExtendCodebase:
      return [
        ...renderField("Conventions to follow", reference.conventions),
        ...renderList("Where the change should land", reference.expectedAreas),
      ];
    case CodeTaskType.Greenfield:
      return renderList("Design points to look for", reference.designPoints);
    default: {
      const unhandled: never = reference;
      throw new Error(`Unhandled code task reference: ${String(unhandled)}`);
    }
  }
}

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// The author's text is escaped, so nothing in it can close the block early.
/** The grader reference as a `<reference>` block for a prompt, or null when it says nothing. */
export function renderCodeTaskReference(
  reference: CodeTaskReferenceSnapshot,
): string | null {
  const lines = renderReferenceLines(reference);
  if (lines.length === 0) return null;
  return ["<reference>", ...lines, "</reference>"].join("\n");
}
