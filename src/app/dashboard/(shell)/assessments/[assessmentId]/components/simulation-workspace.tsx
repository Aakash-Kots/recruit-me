"use client";

import { use } from "react";
import { SimulationCallPanel } from "@/app/dashboard/(shell)/assessments/[assessmentId]/components/simulation-call-panel";
import { useSimulationCall } from "@/hooks/use-simulation-call";
import { SimulationCallControllerContext } from "@/hooks/use-simulation-call-controller";
import { SimulationConversationPurpose } from "@/lib/enums/simulations";
import type { CandidateSimulationExercise } from "@/lib/types/simulations";
import { Card, CardContent } from "@/shadcn-components/card";
import { CameraSelfView } from "@/shared-components/camera-self-view";
import { SimulationCaseNotes } from "@/shared-components/simulation-case-notes";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type SimulationWorkspaceProps = {
  assessmentId: string;
  workspaceName: string;
  exercise: CandidateSimulationExercise;
  dueAt: Date;
  serverNow: Date;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// The notes stay readable through the whole call, so the candidate can check a
// policy mid-conversation without leaving the phone. The self-view shows them
// the face the hiring team sees. The call runs here, above the panel, so the
// panel stays a pure view the dev demo can drive with a scripted controller.
/** A running simulation: the case notes beside the call and the candidate's camera. */
export function SimulationWorkspace({
  assessmentId,
  workspaceName,
  exercise,
  dueAt,
  serverNow,
}: SimulationWorkspaceProps) {
  const providedController = use(SimulationCallControllerContext);
  // Called even under the dev demo's controller, where it stays idle: a hook
  // can't be skipped, and an unanswered call opens nothing.
  const { controller } = useSimulationCall({
    purpose: SimulationConversationPurpose.Assessment,
    assessmentId,
    exerciseId: exercise.id,
  });

  return (
    <div className="grid w-full gap-6 lg:grid-cols-[minmax(0,1fr)_24rem] lg:items-start">
      <div className="flex min-w-0 flex-col gap-4">
        <div className="flex flex-col gap-1">
          <span className="text-muted-foreground text-xs">{workspaceName}</span>
          <h1 className="text-[1.75rem] leading-tight font-semibold tracking-tight">
            {exercise.title}
          </h1>
        </div>
        <Card data-case-notes>
          <CardContent>
            <SimulationCaseNotes exercise={exercise} />
          </CardContent>
        </Card>
      </div>
      <div className="flex flex-col gap-4">
        <CameraSelfView />
        <SimulationCallControllerContext
          value={
            providedController === undefined ? controller : providedController
          }
        >
          <SimulationCallPanel
            assessmentId={assessmentId}
            exercise={exercise}
            dueAt={dueAt}
            serverNow={serverNow}
          />
        </SimulationCallControllerContext>
      </div>
    </div>
  );
}
