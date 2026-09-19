import {
  AssessmentEnvironment,
  AssessmentStatus,
} from "@/lib/enums/assessments";
import { AssessmentNotFoundError } from "@/lib/errors/assessments";
import { HarnessNotConnectableError } from "@/lib/errors/harness";
import { toAssessmentEnvironment } from "@/lib/helpers/assessments/to-assessment-environment";
import { toAssessmentStatus } from "@/lib/helpers/assessments/to-assessment-status";
import type { HarnessConnection } from "@/lib/types/harness";
import { env } from "@/env";
import { db, type DbOrTransaction } from "@/server/db/client";
import { findAssessmentForCandidate } from "@/server/services/assessments/helpers";
import { mintHarnessTokens } from "@/server/services/harness/mint-harness-tokens";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type MintHarnessConnectionInput = {
  userId: string;
  assessmentId: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Minting again is idempotent: the derived secret is stable, so a candidate who
// reinstalls on a second machine keeps the tokens the first one is still using.
/** Mint the push and setup tokens a candidate's own harness connects with, plus the ingest origin. */
export async function mintHarnessConnection({
  userId,
  assessmentId,
  database = db,
}: MintHarnessConnectionInput): Promise<HarnessConnection> {
  const assessment = await findAssessmentForCandidate({
    userId,
    assessmentId,
    database,
  });
  if (!assessment) throw new AssessmentNotFoundError();

  if (
    toAssessmentEnvironment(assessment.environment) !==
    AssessmentEnvironment.OwnHarness
  ) {
    throw new HarnessNotConnectableError(
      "This assessment is not worked on in your own harness",
    );
  }
  if (toAssessmentStatus(assessment.status) !== AssessmentStatus.InProgress) {
    throw new HarnessNotConnectableError(
      "A harness can only connect while the assessment is in progress",
    );
  }

  // The public origin is where the hook posts; without it a minted token has
  // nowhere to reach, so connecting is refused rather than half-configured.
  const apiOrigin = env.WORKBENCH_API_PUBLIC_URL;
  if (!apiOrigin) {
    throw new HarnessNotConnectableError(
      "The harness ingest origin is not configured",
    );
  }

  const tokens = await mintHarnessTokens({ assessmentId });

  return { ...tokens, apiOrigin };
}
