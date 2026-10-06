import { CaptureAnnotationKind } from "@/lib/enums/capture";
import { recordingObservationValueSchema } from "@/lib/schemas";
import type {
  CaptureObservationItem,
  CaptureView,
} from "@/lib/types/capture-query";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// A row whose value doesn't parse is dropped, never thrown, so one odd row
// can't take down an answer.
/** A view's recording observation rows, narrowed from their stored jsonb. */
export function listObservationItems(
  view: CaptureView,
): CaptureObservationItem[] {
  return view.annotations.flatMap((annotation): CaptureObservationItem[] => {
    const { rangeStart, rangeEnd } = annotation;
    if (
      annotation.kind !== CaptureAnnotationKind.RecordingObservation ||
      rangeStart === null ||
      rangeEnd === null
    ) {
      return [];
    }
    const parsed = recordingObservationValueSchema.safeParse(annotation.value);
    if (!parsed.success) return [];
    return [
      {
        id: annotation.id,
        itemKey: annotation.itemKey,
        subjectKey: annotation.subjectKey,
        quote: annotation.quote,
        rangeStart,
        rangeEnd,
        ...parsed.data,
      },
    ];
  });
}
