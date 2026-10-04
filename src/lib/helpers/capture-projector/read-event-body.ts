import type { CaptureBodyField } from "@/lib/enums/capture";
import type {
  CaptureBodyContents,
  ProjectedCaptureEvent,
} from "@/lib/types/capture";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ReadEventBodyInput = {
  event: Pick<ProjectedCaptureEvent, "bodyRefs">;
  field: CaptureBodyField;
  bodies: CaptureBodyContents;
};

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// The load throws on a referenced body it can't find, so null here only ever
// means the event carried no text for the field.
/** The text one capture event holds for a body field, or null when it has none. */
export function readEventBody({
  event,
  field,
  bodies,
}: ReadEventBodyInput): string | null {
  const sha256 = event.bodyRefs[field];
  return sha256 === undefined ? null : (bodies.get(sha256) ?? null);
}
