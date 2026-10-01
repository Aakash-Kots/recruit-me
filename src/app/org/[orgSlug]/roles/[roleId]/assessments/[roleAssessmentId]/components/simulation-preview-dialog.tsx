"use client";

import { Eye } from "@phosphor-icons/react";
import { SIMULATION_CALL_ESSENTIALS } from "@/lib/constants/simulations";
import { GlassIconButtonVariant } from "@/lib/enums/glass-icon-button";
import { describeAssessmentSettings } from "@/lib/helpers/assessments/describe-assessment-settings";
import { toCandidateSimulationExercise } from "@/lib/helpers/simulations/to-candidate-simulation-exercise";
import type { RoleAssessmentSettings, SimulationExercise } from "@/lib/schemas";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/shadcn-components/dialog";
import { GlassIconButton } from "@/shared-components/glass-icon-button";
import { SimulationCaseNotes } from "@/shared-components/simulation-case-notes";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type SimulationPreviewDialogProps = {
  workspaceName: string;
  title: string;
  exercises: readonly SimulationExercise[];
  settings: RoleAssessmentSettings;
};

type PreviewExerciseSectionProps = {
  exercise: SimulationExercise;
};

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

/** One call's heading and case notes, projected exactly as the candidate receives them. */
function PreviewExerciseSection({ exercise }: PreviewExerciseSectionProps) {
  const candidateExercise = toCandidateSimulationExercise(exercise);
  return (
    <section className="border-border flex flex-col gap-4 border-t pt-4">
      <div className="flex flex-col gap-0.5">
        <h3 className="text-base font-semibold">
          {candidateExercise.title.trim() === ""
            ? "Untitled call"
            : candidateExercise.title}
        </h3>
        <p className="text-muted-foreground text-xs">
          A call from{" "}
          {candidateExercise.callerName.trim() === ""
            ? "the customer"
            : candidateExercise.callerName}{" "}
          · up to {candidateExercise.maxCallMinutes} min
        </p>
      </div>
      <SimulationCaseNotes exercise={candidateExercise} />
    </section>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Rendered through the same projection the candidate's browser receives, so the
// preview can never show the author something the candidate wouldn't see.
/** A Preview button that opens a job simulation's case notes, as a candidate reads them, in a modal. */
export function SimulationPreviewDialog({
  workspaceName,
  title,
  exercises,
  settings,
}: SimulationPreviewDialogProps) {
  return (
    <Dialog>
      <DialogTrigger asChild>
        <GlassIconButton
          variant={GlassIconButtonVariant.Secondary}
          label="Preview"
        >
          <Eye aria-hidden />
        </GlassIconButton>
      </DialogTrigger>
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader className="sr-only">
          <DialogTitle>Candidate preview</DialogTitle>
          <DialogDescription>
            The case notes as a candidate reads them.
          </DialogDescription>
        </DialogHeader>
        <article className="flex flex-col gap-4">
          <div className="flex flex-col gap-2">
            <span className="text-muted-foreground text-xs">
              {workspaceName}
            </span>
            <h2 className="text-2xl font-semibold tracking-tight">
              {title.trim() === "" ? "Untitled" : title}
            </h2>
            <p className="text-muted-foreground font-mono text-xs">
              {[
                ...describeAssessmentSettings(settings),
                ...SIMULATION_CALL_ESSENTIALS,
              ].join(" · ")}
            </p>
          </div>
          {exercises.map((exercise) => (
            <PreviewExerciseSection key={exercise.id} exercise={exercise} />
          ))}
        </article>
      </DialogContent>
    </Dialog>
  );
}
