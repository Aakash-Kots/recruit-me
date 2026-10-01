"use client";

import { Code, Headset, type Icon } from "@phosphor-icons/react";
import { ASSESSMENT_KIND_POLICIES } from "@/lib/constants/assessment-kinds";
import { AssessmentKind } from "@/lib/enums/assessments";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type AssessmentTypeStepProps = {
  onPick: (kind: AssessmentKind) => void;
};

type KindCardProps = {
  kind: AssessmentKind;
  onPick: (kind: AssessmentKind) => void;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const KIND_ICONS: Record<AssessmentKind, Icon> = {
  [AssessmentKind.Code]: Code,
  [AssessmentKind.Simulation]: Headset,
};

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

function KindCard({ kind, onPick }: KindCardProps) {
  const KindIcon = KIND_ICONS[kind];
  const { label, description } = ASSESSMENT_KIND_POLICIES[kind];

  return (
    <button
      type="button"
      onClick={() => onPick(kind)}
      className="border-border hover:border-primary focus-visible:border-ring focus-visible:ring-ring/50 flex cursor-pointer flex-col gap-4 rounded-xl border p-5 text-left transition-colors outline-none focus-visible:ring-[3px]"
    >
      <span className="bg-accent text-accent-foreground flex size-9 items-center justify-center rounded-lg">
        <KindIcon aria-hidden className="size-5" />
      </span>
      <span className="flex flex-col gap-1">
        <span className="text-base font-medium">{label}</span>
        <span className="text-muted-foreground text-sm text-pretty">
          {description}
        </span>
      </span>
    </button>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** The type step of assessment setup: a coding task or a job simulation, where picking one moves on. */
export function AssessmentTypeStep({ onPick }: AssessmentTypeStepProps) {
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {Object.values(AssessmentKind).map((kind) => (
        <KindCard key={kind} kind={kind} onPick={onPick} />
      ))}
    </div>
  );
}
