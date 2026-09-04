import Link from "next/link";
import { Gear, MagnifyingGlass, Users } from "@phosphor-icons/react/ssr";
import {
  ORGANIZATION_MANAGER_ROLES,
  ORGANIZATION_ROLE_LABELS,
} from "@/lib/constants/organizations";
import { OrgSection } from "@/lib/enums/organizations";
import { buildOrgRoute } from "@/lib/helpers/routes/build-org-route";
import { requireWorkspace } from "@/server/organizations";
import {
  Card,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/shadcn-components/card";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type WorkspaceOverviewProps = {
  orgSlug: string;
};

type OverviewLinkProps = {
  href: string;
  Icon: React.ElementType;
  title: string;
  description: string;
};

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

function OverviewLink({ href, Icon, title, description }: OverviewLinkProps) {
  return (
    <Link href={href} className="cursor-pointer">
      <Card className="hover:border-primary/40 h-full transition-colors">
        <CardHeader>
          <Icon className="text-primary size-6" />
          <CardTitle className="mt-2">{title}</CardTitle>
          <CardDescription>{description}</CardDescription>
        </CardHeader>
      </Card>
    </Link>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** The workspace's name, the viewer's role, and where to go from here. */
export async function WorkspaceOverview({ orgSlug }: WorkspaceOverviewProps) {
  const workspace = await requireWorkspace(orgSlug);
  const isManager = ORGANIZATION_MANAGER_ROLES.includes(workspace.role);

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold tracking-tight">
          {workspace.organizationName}
        </h1>
        <p className="text-muted-foreground text-sm">
          You are {ORGANIZATION_ROLE_LABELS[workspace.role].toLowerCase()} here.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <OverviewLink
          href={buildOrgRoute({ slug: orgSlug, section: OrgSection.Search })}
          Icon={MagnifyingGlass}
          title="Search candidates"
          description="Describe who you need and get ranked matches with evidence."
        />
        <OverviewLink
          href={buildOrgRoute({ slug: orgSlug, section: OrgSection.Members })}
          Icon={Users}
          title="Members"
          description="See who is here and bring in the rest of the team."
        />
        {isManager ? (
          <OverviewLink
            href={buildOrgRoute({ slug: orgSlug, section: OrgSection.Settings })}
            Icon={Gear}
            title="Settings"
            description="Rename the workspace."
          />
        ) : null}
      </div>
    </div>
  );
}
