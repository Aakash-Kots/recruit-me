import { type GetStepTools, NonRetriableError } from "inngest";
import { INNGEST_EVENT_ASSESSMENT_RECORDING_FINALIZED } from "@/lib/constants/inngest-events";
import { RECORDING_OBSERVATION_FINALIZE_WAIT } from "@/lib/constants/recording-observations";
import type { RecordingEvalStamp } from "@/lib/types/assessment-evals";
import type { inngest } from "../../workflows/inngest-client";
import { executeReadRecordingEvalStampActivity } from "./read-recording-eval-stamp";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type AwaitRecordingEvalStampInput = {
  step: GetStepTools<typeof inngest>;
  assessmentId: string;
  /** Whether a recording never finalized fails the run, or returns its unstamped stamp. */
  isTimeoutFatal: boolean;
};

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Finalize runs minutes after submission. An announcement that lands before
// the wait begins is missed, so the wait times out and the re-read finds it.
/** Wait for an attempt's work-session recording to be finalized, then return its stamp. */
export async function awaitRecordingEvalStamp({
  step,
  assessmentId,
  isTimeoutFatal,
}: AwaitRecordingEvalStampInput): Promise<RecordingEvalStamp> {
  const firstStamp = await step.run("read-recording-stamp", () =>
    executeReadRecordingEvalStampActivity({ assessmentId }),
  );
  if (firstStamp.isStamped) return firstStamp;

  await step.waitForEvent("await-recording-finalized", {
    event: INNGEST_EVENT_ASSESSMENT_RECORDING_FINALIZED,
    if: `async.data.assessmentId == '${assessmentId}'`,
    timeout: RECORDING_OBSERVATION_FINALIZE_WAIT,
  });
  const stamp = await step.run("reread-recording-stamp", () =>
    executeReadRecordingEvalStampActivity({ assessmentId }),
  );
  if (!stamp.isStamped && isTimeoutFatal) {
    throw new NonRetriableError("The screen recording was never finalized");
  }
  return stamp;
}
