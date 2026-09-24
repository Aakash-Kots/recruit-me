import { Gear, MagnifyingGlass } from "@phosphor-icons/react/ssr";
import { notFound } from "next/navigation";
import Link from "next/link";
import { RoleLeads } from "@/app/org/[orgSlug]/roles/[roleId]/components/role-leads";
import {
  ROLE_STATUS_LABELS,
  ROLE_STATUS_TONES,
} from "@/lib/constants/roles";
import { OrgCandidatesTab, OrgSection } from "@/lib/enums/organizations";
import { RoleStatus, RoleView } from "@/lib/enums/roles";
import { RoleNotFoundError } from "@/lib/errors/roles";
import { formatCalendarDate } from "@/lib/helpers/common/format-calendar-date";
import { pluralize } from "@/lib/helpers/common/pluralize";
import { readRoleLeadsUrlState } from "@/lib/helpers/roles/read-role-leads-url-state";
import {
  buildOrgRoleRoute,
  buildOrgRoute,
  buildOrgTabRoute,
} from "@/lib/helpers/routes/build-org-route";
import type { RoleLeadsRawSearchParams } from "@/lib/types/roles";
import { Button } from "@/shadcn-components/button";
import { BreadcrumbTrailSetter } from "@/shared-components/breadcrumb-trail-setter";
import { PageHeader } from "@/shared-components/page-header";
import { StatePill } from "@/shared-components/state-pill";
import { requireWorkspace } from "@/server/organizations";
import { loadRoleBoard } from "@/server/services/roles/load-role-board";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type RoleBoardPanelProps = {
  orgSlug: string;
  roleId: string;
  rawSearchParams: RoleLeadsRawSearchParams;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** Gates access, reads the board, and frames its List and Board views with the role header. */
export async function RoleBoardPanel({
  orgSlug,
  roleId,
  rawSearchParams,
}: RoleBoardPanelProps) {
  const workspace = await requireWorkspace(orgSlug);

  // A role of another workspace and one that never existed are the same
  // answer here, which is what keeps an id from leaking a workspace's contents.
  const board = await loadRoleBoard({
    organizationId: workspace.organizationId,
    actorUserId: workspace.userId,
    roleId,
    now: new Date(),
  }).catch((error: unknown) => {
    if (error instanceof RoleNotFoundError) notFound();
    throw error;
  });

  const { role } = board;
  const rolesHref = buildOrgRoute({ slug: orgSlug, section: OrgSection.Roles });
  const searchHref = buildOrgTabRoute({
    slug: orgSlug,
    section: OrgSection.Candidates,
    tab: OrgCandidatesTab.Search,
  });
  const isOpen = role.status === RoleStatus.Open;
  const meta = [
    role.description,
    `created ${formatCalendarDate(role.createdAt)}`,
    pluralize(role.activeLeadCount, "active lead"),
    pluralize(role.stageCount, "stage"),
  ].filter((part): part is string => part !== null && part.length > 0);

  return (
    <div className="flex w-full flex-col gap-6">
      <BreadcrumbTrailSetter
        items={[
          { label: "Roles", href: rolesHref },
          { label: role.name, href: null },
        ]}
      />

      <PageHeader
        title={role.name}
        state={
          <StatePill
            tone={ROLE_STATUS_TONES[role.status]}
            label={ROLE_STATUS_LABELS[role.status]}
          />
        }
        meta={meta.join(" · ")}
        actions={
          <>
            <Button asChild variant="outline" size="sm" className="cursor-pointer">
              <Link
                href={buildOrgRoleRoute({
                  slug: orgSlug,
                  roleId,
                  view: RoleView.Settings,
                })}
              >
                <Gear aria-hidden />
                Role settings
              </Link>
            </Button>
            {/* A closed role takes no new leads, so there is nobody to go and find. */}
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

      <RoleLeads
        organizationId={workspace.organizationId}
        orgSlug={orgSlug}
        roleStatus={role.status}
        stages={board.stages}
        initialUrlState={readRoleLeadsUrlState(rawSearchParams)}
        searchHref={searchHref}
        closedHref={buildOrgRoleRoute({
          slug: orgSlug,
          roleId,
          view: RoleView.Closed,
        })}
      />
    </div>
  );
}
