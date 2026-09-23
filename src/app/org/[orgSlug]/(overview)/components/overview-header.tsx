import { UserPlus } from "@phosphor-icons/react/ssr";
import Link from "next/link";
import { CreatePipelineForm } from "@/app/org/[orgSlug]/pipelines/components/create-pipeline-form";
import { ORGANIZATION_MANAGER_ROLES } from "@/lib/constants/organizations";
import { AvatarSize } from "@/lib/enums/avatar";
import { OrgSection, OrgSettingsTab } from "@/lib/enums/organizations";
import { pluralize } from "@/lib/helpers/common/pluralize";
import { buildOrgTabRoute } from "@/lib/helpers/routes/build-org-route";
import type { WorkspaceContext } from "@/lib/types/organizations";
import { Button } from "@/shadcn-components/button";
import { PageHeader } from "@/shared-components/page-header";
import { WorkspaceMark } from "@/shared-components/workspace-mark";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type OverviewHeaderProps = {
  workspace: WorkspaceContext;
  memberCount: number;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** The overview's title band: the workspace's mark and name, its size, and the two things most often started here. */
export function OverviewHeader({ workspace, memberCount }: OverviewHeaderProps) {
  const slug = workspace.organizationSlug;

  return (
    <PageHeader
      title={workspace.organizationName}
      leading={<WorkspaceMark name={workspace.organizationName} size={AvatarSize.Lg} />}
      meta={`${slug} · ${pluralize(memberCount, "member")}`}
      actions={
        <>
          {ORGANIZATION_MANAGER_ROLES.includes(workspace.role) ? (
            <Button asChild variant="outline" className="cursor-pointer">
              <Link
                href={buildOrgTabRoute({
                  slug,
                  section: OrgSection.Settings,
                  tab: OrgSettingsTab.Members,
                })}
              >
                <UserPlus aria-hidden />
                Invite member
              </Link>
            </Button>
          ) : null}
          <CreatePipelineForm
            organizationId={workspace.organizationId}
            orgSlug={slug}
          />
        </>
      }
    />
  );
}
