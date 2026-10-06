import { createHmac } from "node:crypto";
import { env } from "@/env";

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// The "harness:" prefix guarantees a sandbox secret and a push secret for the
// same id can never coincide, so a follow-up sandbox token can never sign a push token.
/** The per-assessment secret a harness push token is signed and verified under. */
export function deriveAssessmentPushSecret(assessmentId: string): string {
  return createHmac("sha256", env.WORKBENCH_DAEMON_SECRET)
    .update(`harness:${assessmentId}`)
    .digest("hex");
}

// Its own "ai-key:" prefix, so a harness token can never pass as an AI key.
/** The per-assessment secret a candidate AI key is signed and verified under. */
export function deriveAssessmentAiKeySecret(assessmentId: string): string {
  return createHmac("sha256", env.WORKBENCH_DAEMON_SECRET)
    .update(`ai-key:${assessmentId}`)
    .digest("hex");
}
