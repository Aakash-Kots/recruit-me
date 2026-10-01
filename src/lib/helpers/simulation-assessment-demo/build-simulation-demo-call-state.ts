import { subSeconds } from "date-fns";
import {
  SIMULATION_ASSESSMENT_DEMO_CAPTIONS,
  SIMULATION_ASSESSMENT_DEMO_ENDED_DURATION_SECONDS,
  SIMULATION_ASSESSMENT_DEMO_LIVE_ELAPSED_SECONDS,
} from "@/lib/constants/simulation-assessment-demo";
import { SimulationAssessmentDemoCall } from "@/lib/enums/simulation-assessment-demo";
import {
  SimulationCallEndReason,
  SimulationCallFailureCode,
  SimulationCallStatus,
} from "@/lib/enums/simulations";
import type { BuildSimulationDemoCallStateInput } from "@/lib/types/simulation-assessment-demo";
import type { SimulationCallState } from "@/lib/types/simulations";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// The no-controller variant never reaches a controller, so it opens like a ringing call.
/** The call state a dev simulation demo variant opens on. */
export function buildSimulationDemoCallState({
  call,
  now,
}: BuildSimulationDemoCallStateInput): SimulationCallState {
  const elapsedMs = SIMULATION_ASSESSMENT_DEMO_LIVE_ELAPSED_SECONDS * 1000;
  const connectedAt = subSeconds(
    now,
    SIMULATION_ASSESSMENT_DEMO_LIVE_ELAPSED_SECONDS,
  );
  const captions = SIMULATION_ASSESSMENT_DEMO_CAPTIONS.filter(
    (caption) => caption.atMs <= elapsedMs,
  );
  switch (call) {
    case SimulationAssessmentDemoCall.Ringing:
    case SimulationAssessmentDemoCall.AutoAnswerWarning:
    case SimulationAssessmentDemoCall.NoController:
      return { status: SimulationCallStatus.Idle };
    case SimulationAssessmentDemoCall.Connecting:
      return { status: SimulationCallStatus.Connecting };
    case SimulationAssessmentDemoCall.Live:
    case SimulationAssessmentDemoCall.Muted:
      return {
        status: SimulationCallStatus.Live,
        connectedAt,
        isMuted: call === SimulationAssessmentDemoCall.Muted,
        isCallerSpeaking: false,
        captions,
        microphone: null,
      };
    case SimulationAssessmentDemoCall.Reconnecting:
      return {
        status: SimulationCallStatus.Reconnecting,
        connectedAt,
        captions,
      };
    case SimulationAssessmentDemoCall.Ended:
      return {
        status: SimulationCallStatus.Ended,
        reason: SimulationCallEndReason.CallerHungUp,
        durationSeconds: SIMULATION_ASSESSMENT_DEMO_ENDED_DURATION_SECONDS,
      };
    case SimulationAssessmentDemoCall.CallFailed:
      return {
        status: SimulationCallStatus.Failed,
        code: SimulationCallFailureCode.ProviderUnavailable,
        canRetry: true,
      };
    case SimulationAssessmentDemoCall.MicrophoneRevoked:
      return {
        status: SimulationCallStatus.Failed,
        code: SimulationCallFailureCode.MicrophoneUnavailable,
        canRetry: true,
      };
    case SimulationAssessmentDemoCall.ConnectionLost:
      return {
        status: SimulationCallStatus.Failed,
        code: SimulationCallFailureCode.ConnectionLost,
        canRetry: false,
      };
    case SimulationAssessmentDemoCall.Superseded:
      return { status: SimulationCallStatus.Superseded };
    default: {
      const unhandled: never = call;
      throw new Error(`Unhandled demo call: ${String(unhandled)}`);
    }
  }
}
