"use client";

import { useState } from "react";
import { Lock } from "@phosphor-icons/react";
import { AgenticConnectDialog } from "@/app/dashboard/(shell)/agentic-profile/components/agentic-connect-dialog";
import { AgenticDevicesList } from "@/app/dashboard/(shell)/agentic-profile/components/agentic-devices-list";
import { AgenticPrivacyPanel } from "@/app/dashboard/(shell)/agentic-profile/components/agentic-privacy-panel";
import { AgenticProjectsList } from "@/app/dashboard/(shell)/agentic-profile/components/agentic-projects-list";
import { AgenticStatsStrip } from "@/app/dashboard/(shell)/agentic-profile/components/agentic-stats-strip";
import { AGENTIC_PROFILE_TAB_SEARCH_PARAM } from "@/lib/constants/agentic-profile";
import { AgenticProfileTab } from "@/lib/enums/agentic-profile";
import { toAgenticProfileTab } from "@/lib/helpers/agentic-profile/to-agentic-profile-tab";
import type { SetAgenticProjectStatus } from "@/lib/schemas";
import type {
  AgenticDeviceSummary,
  AgenticProjectSummary,
} from "@/lib/types/agentic-profile";
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@/shadcn-components/tabs";
import { PageHeader } from "@/shared-components/page-header";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type AgenticConnectedViewProps = {
  devices: AgenticDeviceSummary[];
  projects: AgenticProjectSummary[];
  initialTab: AgenticProfileTab;
  activeDevicesKey: string;
  onRevokeDevice: (deviceId: string) => void;
  onSetProjectStatus: (change: SetAgenticProjectStatus) => void;
  onDeleteAll: () => void;
};

type ProfileTabTriggerProps = {
  tab: AgenticProfileTab;
  label: string;
  count: number | null;
};

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

// Styled to match SectionTabs, the route-based strip other pages use.
function ProfileTabTrigger({ tab, label, count }: ProfileTabTriggerProps) {
  return (
    <TabsTrigger
      value={tab}
      className="data-[state=active]:after:bg-primary flex-none cursor-pointer rounded-none px-3 pt-1 pb-2.5 group-data-[orientation=horizontal]/tabs:after:-bottom-px data-[state=active]:font-semibold"
    >
      {label}
      {count === null ? null : (
        <span className="bg-muted text-foreground min-w-5 rounded-full px-1.5 text-center text-xs font-medium">
          {count}
        </span>
      )}
    </TabsTrigger>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// In-page tabs rather than sub-routes: the tabs and the stats read one optimistic
// copy of the devices and projects. The open tab rides in the URL for reloads.
/** A connected candidate's page: header, headline numbers, and Projects · Machines · Privacy & data tabs. */
export function AgenticConnectedView({
  devices,
  projects,
  initialTab,
  activeDevicesKey,
  onRevokeDevice,
  onSetProjectStatus,
  onDeleteAll,
}: AgenticConnectedViewProps) {
  const [tab, setTab] = useState(initialTab);
  const activeDeviceCount = devices.filter(
    (device) => device.revokedAt === null,
  ).length;

  // replaceState rather than router.replace: the page reads its search params,
  // so a router navigation would refetch every list on each tab switch.
  function handleTabChange(value: string) {
    const nextTab = toAgenticProfileTab(value);
    setTab(nextTab);
    const url = new URL(window.location.href);
    if (nextTab === AgenticProfileTab.Projects) {
      url.searchParams.delete(AGENTIC_PROFILE_TAB_SEARCH_PARAM);
    } else {
      url.searchParams.set(AGENTIC_PROFILE_TAB_SEARCH_PARAM, nextTab);
    }
    window.history.replaceState(null, "", url);
  }

  return (
    <Tabs value={tab} onValueChange={handleTabChange} className="w-full gap-6">
      <PageHeader
        title="Agentic profile"
        meta={
          <span className="flex items-center gap-1.5">
            <Lock aria-hidden weight="bold" className="size-3.5" />
            Private to you while we&apos;re only collecting
          </span>
        }
        actions={<AgenticConnectDialog activeDevicesKey={activeDevicesKey} />}
        divider={false}
      />

      <AgenticStatsStrip devices={devices} projects={projects} />

      <div className="flex flex-col gap-4">
        <TabsList
          variant="line"
          className="border-border h-auto w-full justify-start gap-1 overflow-x-auto rounded-none border-b p-0"
        >
          <ProfileTabTrigger
            tab={AgenticProfileTab.Projects}
            label="Projects"
            count={projects.length}
          />
          <ProfileTabTrigger
            tab={AgenticProfileTab.Machines}
            label="Machines"
            count={activeDeviceCount}
          />
          <ProfileTabTrigger
            tab={AgenticProfileTab.Privacy}
            label="Privacy & data"
            count={null}
          />
        </TabsList>

        <TabsContent value={AgenticProfileTab.Projects}>
          <AgenticProjectsList
            projects={projects}
            onSetStatus={onSetProjectStatus}
          />
        </TabsContent>
        <TabsContent value={AgenticProfileTab.Machines}>
          <AgenticDevicesList devices={devices} onRevoke={onRevokeDevice} />
        </TabsContent>
        <TabsContent value={AgenticProfileTab.Privacy}>
          <AgenticPrivacyPanel onDeleteAll={onDeleteAll} />
        </TabsContent>
      </div>
    </Tabs>
  );
}
