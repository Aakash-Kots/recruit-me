"use client";

import { useRouter } from "next/navigation";
import { type ReactNode, useEffect } from "react";
import { CandidateAssessmentActionsContext } from "@/hooks/use-candidate-assessment-actions";
import { SimulationCallControllerContext } from "@/hooks/use-simulation-call-controller";
import { useSimulationDemoCallController } from "@/hooks/use-simulation-demo-call-controller";
import { SIMULATION_ASSESSMENT_DEMO_ACTION_LATENCY_MS } from "@/lib/constants/simulation-assessment-demo";
import {
  SimulationAssessmentDemoCall,
  SimulationAssessmentDemoStage,
} from "@/lib/enums/simulation-assessment-demo";
import { buildSimulationAssessmentDemoHref } from "@/lib/helpers/simulation-assessment-demo/build-simulation-assessment-demo-href";
import type { ActionResult } from "@/lib/types/api";
import type { CandidateAssessmentActions } from "@/lib/types/assessments";
import type { SimulationAssessmentDemoScenario } from "@/lib/types/simulation-assessment-demo";
import { useAssessmentRecordingStore } from "@/stores/assessment-recording-store";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type SimulationAssessmentDemoSessionProps = {
  scenario: SimulationAssessmentDemoScenario;
  children: ReactNode;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const CAPTURING_STAGES: readonly SimulationAssessmentDemoStage[] = [
  SimulationAssessmentDemoStage.Ready,
  SimulationAssessmentDemoStage.InProgress,
];

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Keyed by the page on its scenario, so a picked call state opens a fresh script.
/** Stands fake actions and a scripted call in for the server's, so the demo's own buttons walk the flow. */
export function SimulationAssessmentDemoSession({
  scenario,
  children,
}: SimulationAssessmentDemoSessionProps) {
  const router = useRouter();
  const controller = useSimulationDemoCallController({ call: scenario.call });
  const isCapturing = CAPTURING_STAGES.includes(scenario.stage);

  // The external system is the capture: the demo has no recorder host to let the
  // screen and camera go, so a stage past the call does it instead.
  useEffect(() => {
    if (!isCapturing) useAssessmentRecordingStore.getState().releaseStreams();
  }, [isCapturing]);

  // The callers refresh the route on success; the push has already queued ahead
  // of that refresh, so it renders the next stage's fixture.
  async function moveToStage<T>(
    stage: SimulationAssessmentDemoStage,
    data: T,
  ): Promise<ActionResult<T>> {
    await new Promise((resolve) =>
      window.setTimeout(resolve, SIMULATION_ASSESSMENT_DEMO_ACTION_LATENCY_MS),
    );
    router.push(
      buildSimulationAssessmentDemoHref({
        stage,
        call:
          stage === SimulationAssessmentDemoStage.InProgress
            ? SimulationAssessmentDemoCall.Ringing
            : scenario.call,
      }),
    );
    return { ok: true, data };
  }

  // A simulation never provisions a repository, so the two repository actions
  // only exist to satisfy the context and land on the start screen.
  const actions: CandidateAssessmentActions = {
    acceptInvitation: () =>
      moveToStage(SimulationAssessmentDemoStage.Ready, null),
    declineInvitation: () =>
      moveToStage(SimulationAssessmentDemoStage.Declined, null),
    retryProvisioning: () =>
      moveToStage(SimulationAssessmentDemoStage.Ready, null),
    confirmGithubInvite: () =>
      moveToStage(SimulationAssessmentDemoStage.Ready, true),
    startTimed: () =>
      moveToStage(SimulationAssessmentDemoStage.InProgress, null),
    submitWork: () =>
      moveToStage(SimulationAssessmentDemoStage.Submitted, null),
  };

  return (
    <CandidateAssessmentActionsContext value={actions}>
      <SimulationCallControllerContext
        value={
          scenario.call === SimulationAssessmentDemoCall.NoController
            ? null
            : controller
        }
      >
        {children}
      </SimulationCallControllerContext>
    </CandidateAssessmentActionsContext>
  );
}
