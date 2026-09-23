import { TrackedCandidates } from "@/app/org/[orgSlug]/candidates/components/tracked-candidates";
import { OrgCandidatesTab, OrgSection } from "@/lib/enums/organizations";
import { readCandidatesUrlState } from "@/lib/helpers/candidates/read-candidates-url-state";
import { buildOrgTabRoute } from "@/lib/helpers/routes/build-org-route";
import type { CandidatesRawSearchParams } from "@/lib/types/candidates";
import { requireWorkspace } from "@/server/organizations";
import { listWorkspaceCandidates } from "@/server/services/candidates/list-workspace-candidates";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type CandidatesPanelProps = {
  orgSlug: string;
  rawSearchParams: CandidatesRawSearchParams;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** Loads every tracked candidate and hands them to the browser-side filtered list. */
export async function CandidatesPanel({
  orgSlug,
  rawSearchParams,
}: CandidatesPanelProps) {
  const workspace = await requireWorkspace(orgSlug);
  const candidates = await listWorkspaceCandidates({
    organizationId: workspace.organizationId,
    actorUserId: workspace.userId,
  });

  return (
    <TrackedCandidates
      orgSlug={workspace.organizationSlug}
      candidates={candidates}
      initialUrlState={readCandidatesUrlState(rawSearchParams)}
      searchHref={buildOrgTabRoute({
        slug: workspace.organizationSlug,
        section: OrgSection.Candidates,
        tab: OrgCandidatesTab.Search,
      })}
    />
  );
}
