import { AssessmentView } from "@/lib/enums/assessments";
import { CaptureEventPageDirection } from "@/lib/enums/capture";
import { buildOrgAssessmentRoute } from "@/lib/helpers/routes/build-org-route";
import type {
  CaptureEventLogFilter,
  CaptureEventPageRequest,
} from "@/lib/types/capture";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type BuildCaptureEventLogHrefInput = {
  orgSlug: string;
  assessmentId: string;
  filter: CaptureEventLogFilter;
  /** Null for the newest page. */
  page: CaptureEventPageRequest | null;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const CURSOR_PARAMS: Record<CaptureEventPageDirection, string> = {
  [CaptureEventPageDirection.Older]: "before",
  [CaptureEventPageDirection.Newer]: "after",
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// The newest page carries no cursor, so every filter link lands on it.
/** The events page URL for one filter and page of an assessment's capture event log. */
export function buildCaptureEventLogHref({
  orgSlug,
  assessmentId,
  filter,
  page,
}: BuildCaptureEventLogHrefInput): string {
  const base = buildOrgAssessmentRoute({
    slug: orgSlug,
    assessmentId,
    view: AssessmentView.Events,
  });
  const query = new URLSearchParams({
    ...(filter.streamId === null ? {} : { stream: filter.streamId }),
    ...(filter.kind === null ? {} : { kind: filter.kind }),
    ...(page === null
      ? {}
      : {
          [CURSOR_PARAMS[page.direction]]:
            `${page.cursor.occurredAt.toISOString()}_${page.cursor.id}`,
        }),
  }).toString();
  return query === "" ? base : `${base}?${query}`;
}
