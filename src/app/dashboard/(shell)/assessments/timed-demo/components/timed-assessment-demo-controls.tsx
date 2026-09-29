import { SlidersHorizontal } from "@phosphor-icons/react/ssr";
import Link from "next/link";
import {
  TIMED_ASSESSMENT_DEMO_ENVIRONMENT_LABELS,
  TIMED_ASSESSMENT_DEMO_ENVIRONMENTS,
  TIMED_ASSESSMENT_DEMO_STAGE_LABELS,
  TIMED_ASSESSMENT_DEMO_TIME_LEFT_LABELS,
} from "@/lib/constants/timed-assessment-demo";
import {
  TimedAssessmentDemoStage,
  TimedAssessmentDemoTimeLeft,
} from "@/lib/enums/timed-assessment-demo";
import { cn } from "@/lib/helpers/common/cn";
import { buildTimedAssessmentDemoHref } from "@/lib/helpers/timed-assessment-demo/build-timed-assessment-demo-href";
import type {
  TimedAssessmentDemoOption,
  TimedAssessmentDemoScenario,
} from "@/lib/types/timed-assessment-demo";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type TimedAssessmentDemoControlsProps = {
  scenario: TimedAssessmentDemoScenario;
};

type DemoControlRowProps = {
  label: string;
  options: readonly TimedAssessmentDemoOption[];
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
            href={buildTimedAssessmentDemoHref(option.scenario)}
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

// Closed by default so it never covers the submit footer; a <details> needs no
// client state, and keeps whatever the user last chose across navigations.
/** The dev demo's floating panel for jumping to any stage or changing the attempt's settings. */
export function TimedAssessmentDemoControls({
  scenario,
}: TimedAssessmentDemoControlsProps) {
  const stageOptions = Object.values(TimedAssessmentDemoStage).map((stage) => ({
    label: TIMED_ASSESSMENT_DEMO_STAGE_LABELS[stage],
    scenario: { ...scenario, stage },
    isSelected: stage === scenario.stage,
  }));
  const timeLeftOptions = Object.values(TimedAssessmentDemoTimeLeft).map(
    (timeLeft) => ({
      label: TIMED_ASSESSMENT_DEMO_TIME_LEFT_LABELS[timeLeft],
      scenario: { ...scenario, timeLeft },
      isSelected: timeLeft === scenario.timeLeft,
    }),
  );
  const environmentOptions = TIMED_ASSESSMENT_DEMO_ENVIRONMENTS.map(
    (environment) => ({
      label: TIMED_ASSESSMENT_DEMO_ENVIRONMENT_LABELS[environment],
      scenario: { ...scenario, environment },
      isSelected: environment === scenario.environment,
    }),
  );
  const settingOptions = [
    {
      label: "Screen recording",
      scenario: { ...scenario, isRecorded: !scenario.isRecorded },
      isSelected: scenario.isRecorded,
    },
    {
      label: "Follow-up",
      scenario: { ...scenario, hasFollowUp: !scenario.hasFollowUp },
      isSelected: scenario.hasFollowUp,
    },
    {
      label: "AI key",
      scenario: { ...scenario, hasAiKey: !scenario.hasAiKey },
      isSelected: scenario.hasAiKey,
    },
  ];

  return (
    <details className="group bg-popover text-popover-foreground fixed right-4 bottom-4 z-50 flex max-w-sm flex-col rounded-xl border shadow-lg">
      <summary className="flex cursor-pointer list-none items-center gap-2 px-3 py-2 text-sm font-medium">
        <SlidersHorizontal aria-hidden className="size-4" />
        Demo · {TIMED_ASSESSMENT_DEMO_STAGE_LABELS[scenario.stage]}
      </summary>
      <div className="flex max-h-[70vh] flex-col gap-3 overflow-y-auto border-t px-3 pt-2 pb-3">
        <DemoControlRow label="Stage" options={stageOptions} />
        {scenario.stage === TimedAssessmentDemoStage.InProgress ? (
          <DemoControlRow label="Time left" options={timeLeftOptions} />
        ) : null}
        <DemoControlRow label="Environment" options={environmentOptions} />
        <DemoControlRow label="Settings" options={settingOptions} />
        <p className="text-muted-foreground text-xs">
          Nothing is saved. Screen recording captures but uploads nothing; the
          harness token mint and follow-up consent still call the server and
          fail.
        </p>
      </div>
    </details>
  );
}
