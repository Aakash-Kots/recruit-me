"use client";

import { SimulationCallPanel } from "@/app/dashboard/(shell)/assessments/[assessmentId]/components/simulation-call-panel";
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
// the face the hiring team sees.
/** A running simulation: the case notes beside the call and the candidate's camera. */
export function SimulationWorkspace({
  assessmentId,
  workspaceName,
  exercise,
  dueAt,
  serverNow,
}: SimulationWorkspaceProps) {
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
        <SimulationCallPanel
          assessmentId={assessmentId}
          exercise={exercise}
          dueAt={dueAt}
          serverNow={serverNow}
        />
      </div>
    </div>
  );
}
