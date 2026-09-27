import { ASSESSMENT_TERMINAL_STATUSES } from "@/lib/constants/assessments";
import type {
  CountRoleBriefProgressInput,
  RoleBriefProgress,
} from "@/lib/types/roles";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Counted off each candidate's latest assessment of the brief, the same one
// their card shows, so the counts always add up to what is on screen.
/** How many of a role's candidates were sent a brief, are still on it, and have handed it in. */
export function countRoleBriefProgress({
  candidates,
  briefId,
}: CountRoleBriefProgressInput): RoleBriefProgress {
  const latest = candidates.flatMap((entry) => {
    const cell = entry.cells.find((candidateCell) => candidateCell.briefId === briefId);
    return cell?.assessment ? [cell.assessment] : [];
  });

  return {
    sentCount: latest.length,
    openCount: latest.filter(
      (entry) =>
        entry.milestones.submittedAt === null &&
        !ASSESSMENT_TERMINAL_STATUSES.includes(entry.status),
    ).length,
    submittedCount: latest.filter((entry) => entry.milestones.submittedAt !== null).length,
  };
}
