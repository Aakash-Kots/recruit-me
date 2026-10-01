"use client";

import {
  ArrowCounterClockwise,
  FilePlus,
  Headset,
} from "@phosphor-icons/react";
import { SimulationScenarioEditor } from "@/app/org/[orgSlug]/roles/[roleId]/assessments/[roleAssessmentId]/components/simulation-scenario-editor";
import { SIMULATION_SCENARIO_TEMPLATES } from "@/lib/constants/simulation-templates";
import { buildBlankVoiceCallExercise } from "@/lib/helpers/simulations/build-blank-voice-call-exercise";
import { buildExerciseFromTemplate } from "@/lib/helpers/simulations/build-exercise-from-template";
import type { VoiceCallExercise } from "@/lib/schemas";
import type { SimulationScenarioTemplate } from "@/lib/types/simulations";
import { Button } from "@/shadcn-components/button";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type AssessmentScenarioStepProps = {
  /** The exercise picked so far; null until a template or a blank one is chosen. */
  value: VoiceCallExercise | null;
  /** The time limit set earlier in setup, which the call length must leave reading time inside. */
  timeLimitMinutes: number;
  onChange: (next: VoiceCallExercise | null) => void;
};

type TemplatePickerProps = {
  onPick: (exercise: VoiceCallExercise) => void;
};

type TemplateCardProps = {
  template: SimulationScenarioTemplate;
  onPick: (exercise: VoiceCallExercise) => void;
};

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

function TemplateCard({ template, onPick }: TemplateCardProps) {
  return (
    <button
      type="button"
      onClick={() => onPick(buildExerciseFromTemplate(template))}
      className="border-border hover:border-primary focus-visible:border-ring focus-visible:ring-ring/50 flex cursor-pointer flex-col gap-3 rounded-xl border p-4 text-left transition-colors outline-none focus-visible:ring-[3px]"
    >
      <span className="bg-accent text-accent-foreground flex size-8 items-center justify-center rounded-lg">
        <Headset aria-hidden className="size-4" />
      </span>
      <span className="flex flex-col gap-1">
        <span className="text-sm font-medium">{template.label}</span>
        <span className="text-muted-foreground text-xs text-pretty">
          {template.summary}
        </span>
      </span>
    </button>
  );
}

function TemplatePicker({ onPick }: TemplatePickerProps) {
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {SIMULATION_SCENARIO_TEMPLATES.map((template) => (
        <TemplateCard key={template.key} template={template} onPick={onPick} />
      ))}
      <button
        type="button"
        onClick={() => onPick(buildBlankVoiceCallExercise())}
        className="border-border hover:border-primary focus-visible:border-ring focus-visible:ring-ring/50 text-muted-foreground flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border border-dashed p-4 text-sm transition-colors outline-none focus-visible:ring-[3px]"
      >
        <FilePlus aria-hidden className="size-5" />
        Start blank
      </button>
    </div>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// The whole scenario is written here, so the simulation can be published the
// moment it is created.
/** The scenario step of a job simulation's setup: a starter template, then every part of the call. */
export function AssessmentScenarioStep({
  value,
  timeLimitMinutes,
  onChange,
}: AssessmentScenarioStepProps) {
  if (value === null) return <TemplatePicker onPick={onChange} />;

  return (
    <div className="flex flex-col gap-6">
      <div className="border-border flex items-center justify-between gap-3 rounded-lg border px-4 py-3">
        <div className="flex min-w-0 flex-col gap-0.5">
          <span className="text-muted-foreground text-xs">Starting from</span>
          <span className="truncate text-sm font-medium">
            {value.title.trim() === "" ? "A blank scenario" : value.title}
          </span>
        </div>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="cursor-pointer"
          onClick={() => onChange(null)}
        >
          <ArrowCounterClockwise aria-hidden />
          Pick another
        </Button>
      </div>
      <SimulationScenarioEditor
        exercise={value}
        timeLimitMinutes={timeLimitMinutes}
        onChange={onChange}
      />
    </div>
  );
}
