import { Gear, MagnifyingGlass } from "@phosphor-icons/react/ssr";
import { notFound } from "next/navigation";
import Link from "next/link";
import { PipelineLeads } from "@/app/org/[orgSlug]/pipelines/[pipelineId]/components/pipeline-leads";
import {
  PIPELINE_STATUS_LABELS,
  PIPELINE_STATUS_TONES,
} from "@/lib/constants/pipelines";
import { OrgCandidatesTab, OrgSection } from "@/lib/enums/organizations";
import { PipelineStatus, PipelineView } from "@/lib/enums/pipelines";
import { PipelineNotFoundError } from "@/lib/errors/pipelines";
import { formatCalendarDate } from "@/lib/helpers/common/format-calendar-date";
import { pluralize } from "@/lib/helpers/common/pluralize";
import { readPipelineLeadsUrlState } from "@/lib/helpers/pipelines/read-pipeline-leads-url-state";
import {
  buildOrgPipelineRoute,
  buildOrgRoute,
  buildOrgTabRoute,
} from "@/lib/helpers/routes/build-org-route";
import type { PipelineLeadsRawSearchParams } from "@/lib/types/pipelines";
import { Button } from "@/shadcn-components/button";
import { BreadcrumbTrailSetter } from "@/shared-components/breadcrumb-trail-setter";
import { PageHeader } from "@/shared-components/page-header";
import { StatePill } from "@/shared-components/state-pill";
import { requireWorkspace } from "@/server/organizations";
import { loadPipelineBoard } from "@/server/services/pipelines/load-pipeline-board";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type PipelineBoardPanelProps = {
  orgSlug: string;
  pipelineId: string;
  rawSearchParams: PipelineLeadsRawSearchParams;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** Gates access, reads the board, and frames its List and Board views with the pipeline header. */
export async function PipelineBoardPanel({
  orgSlug,
  pipelineId,
  rawSearchParams,
}: PipelineBoardPanelProps) {
  const workspace = await requireWorkspace(orgSlug);

  // A pipeline of another workspace and one that never existed are the same
  // answer here, which is what keeps an id from leaking a workspace's contents.
  const board = await loadPipelineBoard({
    organizationId: workspace.organizationId,
    actorUserId: workspace.userId,
    pipelineId,
    now: new Date(),
  }).catch((error: unknown) => {
    if (error instanceof PipelineNotFoundError) notFound();
    throw error;
  });

  const { pipeline } = board;
  const pipelinesHref = buildOrgRoute({ slug: orgSlug, section: OrgSection.Pipelines });
  const searchHref = buildOrgTabRoute({
    slug: orgSlug,
    section: OrgSection.Candidates,
    tab: OrgCandidatesTab.Search,
  });
  const isOpen = pipeline.status === PipelineStatus.Open;
  const meta = [
    pipeline.description,
    `created ${formatCalendarDate(pipeline.createdAt)}`,
    pluralize(pipeline.activeLeadCount, "active lead"),
    pluralize(pipeline.stageCount, "stage"),
  ].filter((part): part is string => part !== null && part.length > 0);

  return (
    <div className="flex w-full flex-col gap-6">
      <BreadcrumbTrailSetter
        items={[
          { label: "Pipelines", href: pipelinesHref },
          { label: pipeline.name, href: null },
        ]}
      />

      <PageHeader
        title={pipeline.name}
        state={
          <StatePill
            tone={PIPELINE_STATUS_TONES[pipeline.status]}
            label={PIPELINE_STATUS_LABELS[pipeline.status]}
          />
        }
        meta={meta.join(" · ")}
        actions={
          <>
            <Button asChild variant="outline" size="sm" className="cursor-pointer">
              <Link
                href={buildOrgPipelineRoute({
                  slug: orgSlug,
                  pipelineId,
                  view: PipelineView.Settings,
                })}
              >
                <Gear aria-hidden />
                Pipeline settings
              </Link>
            </Button>
            {/* A closed pipeline takes no new leads, so there is nobody to go and find. */}
            {isOpen ? (
              <Button asChild size="sm" className="cursor-pointer">
                <Link href={searchHref}>
                  <MagnifyingGlass aria-hidden />
                  Find candidates
                </Link>
              </Button>
            ) : null}
          </>
        }
      />

      <PipelineLeads
        organizationId={workspace.organizationId}
        orgSlug={orgSlug}
        pipelineStatus={pipeline.status}
        stages={board.stages}
        initialUrlState={readPipelineLeadsUrlState(rawSearchParams)}
        searchHref={searchHref}
        closedHref={buildOrgPipelineRoute({
          slug: orgSlug,
          pipelineId,
          view: PipelineView.Closed,
        })}
      />
    </div>
  );
}
