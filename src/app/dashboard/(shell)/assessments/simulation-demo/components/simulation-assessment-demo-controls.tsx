import { SlidersHorizontal } from "@phosphor-icons/react/ssr";
import Link from "next/link";
import {
  SIMULATION_ASSESSMENT_DEMO_CALL_LABELS,
  SIMULATION_ASSESSMENT_DEMO_STAGE_LABELS,
} from "@/lib/constants/simulation-assessment-demo";
import {
  SimulationAssessmentDemoCall,
  SimulationAssessmentDemoStage,
} from "@/lib/enums/simulation-assessment-demo";
import { cn } from "@/lib/helpers/common/cn";
import { buildSimulationAssessmentDemoHref } from "@/lib/helpers/simulation-assessment-demo/build-simulation-assessment-demo-href";
import type {
  SimulationAssessmentDemoOption,
  SimulationAssessmentDemoScenario,
} from "@/lib/types/simulation-assessment-demo";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type SimulationAssessmentDemoControlsProps = {
  scenario: SimulationAssessmentDemoScenario;
};

type DemoControlRowProps = {
  label: string;
  options: readonly SimulationAssessmentDemoOption[];
};

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

/** One labelled row of option chips, each a link to the scenario it picks. */
function DemoControlRow({ label, options }: DemoControlRowProps) {
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-muted-foreground text-xs font-medium">{label}</span>
      <div className="flex flex-wrap gap-1.5">
        {options.map((option) => (
          <Link
            key={option.label}
            href={buildSimulationAssessmentDemoHref(option.scenario)}
            aria-current={option.isSelected ? "page" : undefined}
            className={cn(
              "cursor-pointer rounded-full border px-2.5 py-1 text-xs transition-colors",
              option.isSelected
                ? "border-primary bg-primary text-primary-foreground"
                : "border-border text-muted-foreground hover:bg-muted hover:text-foreground",
            )}
          >
            {option.label}
          </Link>
        ))}
      </div>
    </div>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Closed by default so it never covers the call panel; a <details> needs no
// client state, and keeps whatever the user last chose across navigations.
/** The dev simulation demo's floating panel for jumping to any stage or call state. */
export function SimulationAssessmentDemoControls({
  scenario,
}: SimulationAssessmentDemoControlsProps) {
  const stageOptions = Object.values(SimulationAssessmentDemoStage).map(
    (stage) => ({
      label: SIMULATION_ASSESSMENT_DEMO_STAGE_LABELS[stage],
      scenario: { ...scenario, stage },
      isSelected: stage === scenario.stage,
    }),
  );
  const callOptions = Object.values(SimulationAssessmentDemoCall).map(
    (call) => ({
      label: SIMULATION_ASSESSMENT_DEMO_CALL_LABELS[call],
      scenario: { ...scenario, call },
      isSelected: call === scenario.call,
    }),
  );

  return (
    <details className="group bg-popover text-popover-foreground fixed right-4 bottom-4 z-50 flex max-w-sm flex-col rounded-xl border shadow-lg">
      <summary className="flex cursor-pointer list-none items-center gap-2 px-3 py-2 text-sm font-medium">
        <SlidersHorizontal aria-hidden className="size-4" />
        Demo · {SIMULATION_ASSESSMENT_DEMO_STAGE_LABELS[scenario.stage]}
      </summary>
      <div className="flex max-h-[70vh] flex-col gap-3 overflow-y-auto border-t px-3 pt-2 pb-3">
        <DemoControlRow label="Stage" options={stageOptions} />
        {scenario.stage === SimulationAssessmentDemoStage.InProgress ? (
          <DemoControlRow label="Call" options={callOptions} />
        ) : null}
        <p className="text-muted-foreground text-xs">
          Nothing is saved and no call is placed: the caller is a script with
          canned captions. The pre-flight opens from Set up the call and asks
          for your real microphone.
        </p>
      </div>
    </details>
  );
}
