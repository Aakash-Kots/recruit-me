"use client";

import { ScenarioSection } from "@/app/org/[orgSlug]/roles/[roleId]/assessments/[roleAssessmentId]/components/scenario-section";
import { SimulationCallLengthSection } from "@/app/org/[orgSlug]/roles/[roleId]/assessments/[roleAssessmentId]/components/simulation-call-length-section";
import { SimulationCandidateBriefSection } from "@/app/org/[orgSlug]/roles/[roleId]/assessments/[roleAssessmentId]/components/simulation-candidate-brief-section";
import { SimulationHiddenFactsSection } from "@/app/org/[orgSlug]/roles/[roleId]/assessments/[roleAssessmentId]/components/simulation-hidden-facts-section";
import { SimulationReactionsSection } from "@/app/org/[orgSlug]/roles/[roleId]/assessments/[roleAssessmentId]/components/simulation-reactions-section";
import { SimulationResolutionSection } from "@/app/org/[orgSlug]/roles/[roleId]/assessments/[roleAssessmentId]/components/simulation-resolution-section";
import { SimulationCallerSection } from "@/app/org/[orgSlug]/components/simulation-caller-section";
import { SimulationExerciseType } from "@/lib/enums/simulations";
import type { SimulationExercise, VoiceCallExercise } from "@/lib/schemas";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type SimulationScenarioEditorProps = {
  exercise: SimulationExercise;
  /** The assessment's time limit, which the call length must leave reading time inside. */
  timeLimitMinutes: number;
  onChange: (next: SimulationExercise) => void;
};

type VoiceCallScenarioEditorProps = {
  exercise: VoiceCallExercise;
  timeLimitMinutes: number;
  onChange: (next: VoiceCallExercise) => void;
};

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

/** Every part of a voice call, in the order the candidate meets it and then what the caller holds back. */
function VoiceCallScenarioEditor({
  exercise,
  timeLimitMinutes,
  onChange,
}: VoiceCallScenarioEditorProps) {
  const { persona } = exercise;

  return (
    <div className="flex flex-col gap-6">
      <SimulationCandidateBriefSection
        title={exercise.title}
        brief={exercise.candidateBrief}
        onTitleChange={(title) => onChange({ ...exercise, title })}
        onBriefChange={(candidateBrief) =>
          onChange({ ...exercise, candidateBrief })
        }
      />
      <ScenarioSection
        title="Caller"
        description="Who calls and how they sound. The candidate sees only their name, as caller ID."
      >
        <SimulationCallerSection
          value={persona}
          onChange={(next) => onChange({ ...exercise, persona: next })}
        />
      </ScenarioSection>
      <SimulationHiddenFactsSection
        hiddenFacts={persona.hiddenFacts}
        onChange={(hiddenFacts) =>
          onChange({ ...exercise, persona: { ...persona, hiddenFacts } })
        }
      />
      <SimulationReactionsSection
        persona={persona}
        onChange={(next) => onChange({ ...exercise, persona: next })}
      />
      <SimulationResolutionSection
        resolution={exercise.resolution}
        mustDos={exercise.mustDos}
        onResolutionChange={(resolution) =>
          onChange({ ...exercise, resolution })
        }
        onMustDosChange={(mustDos) => onChange({ ...exercise, mustDos })}
      />
      <SimulationCallLengthSection
        maxCallMinutes={exercise.maxCallMinutes}
        timeLimitMinutes={timeLimitMinutes}
        onChange={(maxCallMinutes) => onChange({ ...exercise, maxCallMinutes })}
      />
    </div>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** Edits one simulation exercise with the editor its type needs. */
export function SimulationScenarioEditor({
  exercise,
  timeLimitMinutes,
  onChange,
}: SimulationScenarioEditorProps) {
  switch (exercise.type) {
    case SimulationExerciseType.VoiceCall:
      return (
        <VoiceCallScenarioEditor
          exercise={exercise}
          timeLimitMinutes={timeLimitMinutes}
          onChange={onChange}
        />
      );
    default: {
      const unhandled: never = exercise.type;
      throw new Error(`Unhandled exercise type: ${String(unhandled)}`);
    }
  }
}
