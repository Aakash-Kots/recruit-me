import { AssessmentView } from "@/lib/enums/assessments";
import { buildOrgAssessmentRoute } from "@/lib/helpers/routes/build-org-route";
import type { SessionEventLogFilter } from "@/lib/types/workbench";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type BuildSessionEventLogHrefInput = {
  orgSlug: string;
  assessmentId: string;
  filter: SessionEventLogFilter;
  page: number;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// The first page carries no `page` param, so every filter link lands on it.
/** The events page URL for one filter and page of an assessment's session event log. */
export function buildSessionEventLogHref({
  orgSlug,
  assessmentId,
  filter,
  page,
}: BuildSessionEventLogHrefInput): string {
  const base = buildOrgAssessmentRoute({
    slug: orgSlug,
    assessmentId,
    view: AssessmentView.Events,
  });
  const query = new URLSearchParams({
    ...(filter.source === null ? {} : { source: filter.source }),
    ...(filter.kind === null ? {} : { kind: filter.kind }),
    ...(page === 1 ? {} : { page: String(page) }),
  }).toString();
  return query === "" ? base : `${base}?${query}`;
}
