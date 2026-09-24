import { AssessmentDisclosureVersion } from "@/lib/enums/assessments";
import { WorkbenchDisclosureKind } from "@/lib/enums/workbench";
import type { AssessmentDashboard } from "@/lib/types/assessments";
import type { AvailableWorkbenchDisclosure } from "@/lib/types/workbench";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

/** The dashboard's workbench mirror when it has signal to show, or null under V1 or before any lands. */
export function pickAvailableWorkbench(
  dashboard: AssessmentDashboard,
): AvailableWorkbenchDisclosure | null {
  if (dashboard.disclosureVersion === AssessmentDisclosureVersion.V1)
    return null;
  return dashboard.workbench.kind === WorkbenchDisclosureKind.Available
    ? dashboard.workbench
    : null;
}
