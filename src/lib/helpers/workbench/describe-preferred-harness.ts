import { ASSESSMENT_ENVIRONMENT_SHORT_LABELS } from "@/lib/constants/assessments";
import { AGENT_PROVIDER_LABELS } from "@/lib/constants/workbench";
import { AgentProviderKind } from "@/lib/enums/workbench";
import { pluralize } from "@/lib/helpers/common/pluralize";
import type {
  DescribePreferredHarnessInput,
  PreferredHarnessReading,
} from "@/lib/types/workbench";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Weighted by turns rather than sessions: one long session says more about how
// someone works than three they opened and abandoned. A tie goes to the enum's
// first provider, so the answer never flips between renders.
/** Where a candidate worked and the coding agent that took most of their turns. */
export function describePreferredHarness({
  environment,
  sessions,
}: DescribePreferredHarnessInput): PreferredHarnessReading {
  const environmentLabel = ASSESSMENT_ENVIRONMENT_SHORT_LABELS[environment];
  const turnsByProvider = Object.values(AgentProviderKind).map((provider) => ({
    provider,
    turnCount: sessions
      .filter((session) => session.provider === provider)
      .reduce((total, session) => total + session.turnCount, 0),
  }));
  const totalTurnCount = turnsByProvider.reduce(
    (total, entry) => total + entry.turnCount,
    0,
  );
  const preferred = turnsByProvider.reduce((best, entry) =>
    entry.turnCount > best.turnCount ? entry : best,
  );

  if (totalTurnCount === 0) {
    return { value: environmentLabel, detail: "No agent turns recorded" };
  }

  return {
    value: `${environmentLabel} · ${AGENT_PROVIDER_LABELS[preferred.provider]}`,
    detail:
      preferred.turnCount === totalTurnCount
        ? pluralize(totalTurnCount, "agent turn")
        : `${preferred.turnCount} of ${pluralize(totalTurnCount, "agent turn")}`,
  };
}
