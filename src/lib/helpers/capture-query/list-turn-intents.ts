import { CaptureAnnotationKind } from "@/lib/enums/capture";
import { CaptureEvidenceKeyKind } from "@/lib/enums/capture-query";
import { parseCaptureKey } from "@/lib/helpers/capture-query/capture-evidence-key";
import { promptIntentLabelSchema } from "@/lib/schemas";
import type { PromptIntentLabel } from "@/lib/types/capture";
import type { CaptureView } from "@/lib/types/capture-query";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Null and an empty map differ: no run means the prompts aren't labelled yet,
// while a run that labelled nothing means none of them carried an intent.
/** Each labelled turn's intent by turn id, or null when the view has no `prompt_intent` run. */
export function listTurnIntents(
  view: CaptureView,
): ReadonlyMap<string, PromptIntentLabel> | null {
  if (
    !view.annotationRuns.some(
      ({ kind }) => kind === CaptureAnnotationKind.PromptIntent,
    )
  ) {
    return null;
  }
  return new Map(
    view.annotations.flatMap((annotation): [string, PromptIntentLabel][] => {
      if (annotation.kind !== CaptureAnnotationKind.PromptIntent) return [];
      const subject =
        annotation.subjectKey === null
          ? null
          : parseCaptureKey(annotation.subjectKey);
      const label = promptIntentLabelSchema.safeParse(annotation.value);
      return subject?.kind === CaptureEvidenceKeyKind.Event && label.success
        ? [[subject.id, label.data]]
        : [];
    }),
  );
}
