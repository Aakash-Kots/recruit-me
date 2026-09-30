import { AgenticCaptureProjectStatus } from "@/lib/enums/agentic-profile";
import { StatusTone } from "@/lib/enums/status";
import { pluralize } from "@/lib/helpers/common/pluralize";
import type {
  AgenticDeviceSummary,
  AgenticProjectSummary,
} from "@/lib/types/agentic-profile";
import { ListBox } from "@/shared-components/list-box";
import { MetricTile } from "@/shared-components/metric-tile";
import { MetricTileGrid } from "@/shared-components/metric-tile-grid";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type AgenticStatsStripProps = {
  devices: AgenticDeviceSummary[];
  projects: AgenticProjectSummary[];
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Reads the optimistic lists, so a Keep, Exclude or Revoke moves these numbers
// in the same frame as the row.
/** Four headline numbers over the tabs: machines, kept projects, sessions, and projects to review. */
export function AgenticStatsStrip({
  devices,
  projects,
}: AgenticStatsStripProps) {
  const activeDeviceCount = devices.filter(
    (device) => device.revokedAt === null,
  ).length;
  const revokedDeviceCount = devices.length - activeDeviceCount;
  const countProjects = (status: AgenticCaptureProjectStatus) =>
    projects.filter((project) => project.status === status).length;
  const keptProjectCount = countProjects(AgenticCaptureProjectStatus.Included);
  const excludedProjectCount = countProjects(
    AgenticCaptureProjectStatus.Excluded,
  );
  const pendingProjectCount = countProjects(
    AgenticCaptureProjectStatus.Pending,
  );
  const sessionCount = projects.reduce(
    (sum, project) => sum + project.sessionCount,
    0,
  );
  const promptCount = projects.reduce(
    (sum, project) => sum + project.promptCount,
    0,
  );

  return (
    <ListBox>
      <MetricTileGrid columns={4}>
        <MetricTile
          label="Machines"
          value={String(activeDeviceCount)}
          detail={
            revokedDeviceCount > 0 ? `${revokedDeviceCount} revoked` : null
          }
        />
        <MetricTile
          label="Projects kept"
          value={String(keptProjectCount)}
          detail={
            excludedProjectCount > 0 ? `${excludedProjectCount} excluded` : null
          }
        />
        <MetricTile
          label="Sessions"
          value={String(sessionCount)}
          detail={pluralize(promptCount, "prompt")}
        />
        <MetricTile
          label="To review"
          value={String(pendingProjectCount)}
          detail={
            pendingProjectCount > 0 ? "Keep or exclude each" : "All caught up"
          }
          tone={pendingProjectCount > 0 ? StatusTone.Amber : undefined}
        />
      </MetricTileGrid>
    </ListBox>
  );
}
