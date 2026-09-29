import {
  ASSESSMENT_PROVISIONING_PROGRESS_PREFIX,
  ASSESSMENT_PROVISIONING_PROGRESS_TTL_SECONDS,
} from "@/lib/constants/assessments";
import {
  AssessmentProvisioningOutcome,
  type AssessmentProvisioningStep,
} from "@/lib/enums/assessments";
import {
  type AssessmentProvisioningProgress,
  assessmentProvisioningProgressSchema,
} from "@/lib/schemas";
import { redis } from "@/server/redis";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type RecordAssessmentProvisioningStepInput = {
  assessmentId: string;
  steps: AssessmentProvisioningStep[];
  activeStep: AssessmentProvisioningStep;
  attempt: number;
};

type SettleAssessmentProvisioningProgressInput = {
  assessmentId: string;
  outcome:
    | AssessmentProvisioningOutcome.Succeeded
    | AssessmentProvisioningOutcome.Failed;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** The Redis key one assessment's provisioning progress lives under. */
function toProgressKey(assessmentId: string): string {
  return `${ASSESSMENT_PROVISIONING_PROGRESS_PREFIX}:${assessmentId}`;
}

async function writeProgress(
  assessmentId: string,
  progress: AssessmentProvisioningProgress,
): Promise<void> {
  await redis.set(
    toProgressKey(assessmentId),
    JSON.stringify(progress),
    "EX",
    ASSESSMENT_PROVISIONING_PROGRESS_TTL_SECONDS,
  );
}

// /////////////////////////////////////////////
/* Cache */
// /////////////////////////////////////////////

// Progress is a nicety on top of the run, never part of it: every function here
// swallows a Redis failure, and the stream falls back to the assessment row.
/** A provisioning run's live progress, or null when none is recorded or Redis is unreachable. */
export async function readAssessmentProvisioningProgress(
  assessmentId: string,
): Promise<AssessmentProvisioningProgress | null> {
  try {
    const stored = await redis.get(toProgressKey(assessmentId));
    if (stored === null) return null;
    const parsed = assessmentProvisioningProgressSchema.safeParse(
      JSON.parse(stored),
    );
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

// Keeps the first step's start, so a retried step does not reset the elapsed time.
/** Mark a step as the one a provisioning run is working on now. */
export async function recordAssessmentProvisioningStep({
  assessmentId,
  steps,
  activeStep,
  attempt,
}: RecordAssessmentProvisioningStepInput): Promise<void> {
  try {
    const existing = await readAssessmentProvisioningProgress(assessmentId);
    await writeProgress(assessmentId, {
      steps,
      activeStep,
      outcome: AssessmentProvisioningOutcome.Running,
      attempt,
      startedAt: existing?.startedAt ?? new Date().toISOString(),
    });
  } catch {
    return;
  }
}

/** Mark a provisioning run finished or failed, keeping the step it ended on. */
export async function settleAssessmentProvisioningProgress({
  assessmentId,
  outcome,
}: SettleAssessmentProvisioningProgressInput): Promise<void> {
  try {
    const existing = await readAssessmentProvisioningProgress(assessmentId);
    if (existing === null) return;
    await writeProgress(assessmentId, { ...existing, outcome });
  } catch {
    return;
  }
}

// A retry must start from a blank slate: a failed run's progress left behind
// would end the new stream the moment it opened.
/** Forget a provisioning run's progress, ahead of a fresh run. */
export async function clearAssessmentProvisioningProgress(
  assessmentId: string,
): Promise<void> {
  try {
    await redis.del(toProgressKey(assessmentId));
  } catch {
    return;
  }
}
