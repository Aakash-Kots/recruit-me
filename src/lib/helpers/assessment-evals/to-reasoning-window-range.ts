import type {
  AiCollaborationSessionWatermark,
  ReasoningWindowPlacement,
  ReasoningWindowRange,
} from "@/lib/types/assessment-evals";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// Postgres keeps microseconds where a Date keeps milliseconds, so an exclusive
// end one millisecond late reads the whole millisecond it names.
const MILLISECOND_MARGIN_MS = 1;

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** The exclusive time past which a row was recorded too late to read under a watermark. */
export function toRecordedBefore(watermark: AiCollaborationSessionWatermark): Date {
  return new Date(Date.parse(watermark.recordedThroughAt) + MILLISECOND_MARGIN_MS);
}

// Every millisecond from the window's first line through the next window's first
// line is read whole, so the rows read are one unbroken stretch of the session's order.
/** The times one window's rows are read between, and the watermark past which a row is ignored. */
export function toReasoningWindowRange({
  watermark,
  bounds,
}: ReasoningWindowPlacement): ReasoningWindowRange {
  return {
    from: new Date(bounds.startAt),
    to: new Date(Date.parse(bounds.endAt ?? watermark.spanEndAt) + MILLISECOND_MARGIN_MS),
    spanStart: new Date(watermark.spanStartAt),
    spanEnd: new Date(watermark.spanEndAt),
    recordedBefore: toRecordedBefore(watermark),
  };
}
