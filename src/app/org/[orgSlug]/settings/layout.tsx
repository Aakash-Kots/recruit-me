import type { ReactNode } from "react";
import { ORGANIZATION_MANAGER_ROLES } from "@/lib/constants/organizations";
import { OrgSection, OrgSettingsTab } from "@/lib/enums/organizations";
import { buildOrgRoute, buildOrgTabRoute } from "@/lib/helpers/routes/build-org-route";
import type { SectionTabItem } from "@/lib/types/app-shell";
import { requireWorkspace } from "@/server/organizations";
import { PageHeader } from "@/shared-components/page-header";
import { SectionTabs } from "@/shared-components/section-tabs";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type SettingsLayoutProps = {
  children: ReactNode;
  params: Promise<{ orgSlug: string }>;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Members can only see the Members tab, and a strip of one tab is noise, so
// they get the header alone.
/** The Settings header and its General · Members · GitHub · Company context tabs. */
export default async function SettingsLayout({
  children,
  params,
}: SettingsLayoutProps) {
  const { orgSlug } = await params;
  const workspace = await requireWorkspace(orgSlug);
  const slug = workspace.organizationSlug;
  const membersTab: SectionTabItem = {
    label: "Members",
    href: buildOrgTabRoute({
      slug,
      section: OrgSection.Settings,
      tab: OrgSettingsTab.Members,
    }),
    count: null,
  };
  const tabs: SectionTabItem[] = ORGANIZATION_MANAGER_ROLES.includes(
    workspace.role,
  )
    ? [
        {
          label: "General",
          href: buildOrgRoute({ slug, section: OrgSection.Settings }),
          count: null,
        },
        membersTab,
        {
          label: "GitHub",
          href: buildOrgTabRoute({
            slug,
            section: OrgSection.Settings,
            tab: OrgSettingsTab.Github,
          }),
          count: null,
        },
        {
          label: "Company context",
          href: buildOrgTabRoute({
            slug,
            section: OrgSection.Settings,
            tab: OrgSettingsTab.CompanyContext,
          }),
          count: null,
        },
      ]
    : [membersTab];

  return (
    <div className="flex w-full flex-col gap-6">
      <PageHeader
        title="Settings"
        tabs={
          tabs.length > 1 ? (
            <SectionTabs label="Settings sections" items={tabs} />
          ) : undefined
        }
      />
      {children}
    </div>
  );
}
