"use client";

import {
  Bug,
  Code,
  GitBranch,
  type Icon,
  Lightning,
  Shapes,
  Wrench,
} from "@phosphor-icons/react";
import {
  CODE_TASK_TYPE_POLICIES,
  CODE_TASK_TYPES_AVAILABLE,
} from "@/lib/constants/code-task-types";
import { CodeTaskType } from "@/lib/enums/assessments";
import { cn } from "@/lib/helpers/common/cn";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type AssessmentTaskTypeStepProps = {
  /** The type picked so far, resolved so a legacy null reads as General. */
  value: CodeTaskType;
  onPick: (codeTaskType: CodeTaskType) => void;
};

type TaskTypeCardProps = {
  codeTaskType: CodeTaskType;
  isSelected: boolean;
  onPick: (codeTaskType: CodeTaskType) => void;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const TASK_TYPE_ICONS: Record<CodeTaskType, Icon> = {
  [CodeTaskType.Greenfield]: Shapes,
  [CodeTaskType.ExtendCodebase]: GitBranch,
  [CodeTaskType.BugFix]: Bug,
  [CodeTaskType.Refactor]: Wrench,
  [CodeTaskType.Performance]: Lightning,
  [CodeTaskType.General]: Code,
};

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

function TaskTypeCard({ codeTaskType, isSelected, onPick }: TaskTypeCardProps) {
  const TypeIcon = TASK_TYPE_ICONS[codeTaskType];
  const { label, description, requirementHint } =
    CODE_TASK_TYPE_POLICIES[codeTaskType];

  return (
    <button
      type="button"
      aria-pressed={isSelected}
      onClick={() => onPick(codeTaskType)}
      className={cn(
        "border-border hover:border-primary focus-visible:border-ring focus-visible:ring-ring/50 flex cursor-pointer flex-col gap-4 rounded-xl border p-5 text-left transition-colors outline-none focus-visible:ring-[3px]",
        isSelected && "border-primary bg-accent/40",
      )}
    >
      <span className="bg-accent text-accent-foreground flex size-9 items-center justify-center rounded-lg">
        <TypeIcon aria-hidden className="size-5" />
      </span>
      <span className="flex flex-col gap-1">
        <span className="text-base font-medium">{label}</span>
        <span className="text-muted-foreground text-sm text-pretty">
          {description}
        </span>
        <span className="text-muted-foreground text-xs">{requirementHint}</span>
      </span>
    </button>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** The task type step of setting up a coding task, where picking a type moves on. */
export function AssessmentTaskTypeStep({
  value,
  onPick,
}: AssessmentTaskTypeStepProps) {
  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {CODE_TASK_TYPES_AVAILABLE.map((codeTaskType) => (
        <TaskTypeCard
          key={codeTaskType}
          codeTaskType={codeTaskType}
          isSelected={codeTaskType === value}
          onPick={onPick}
        />
      ))}
    </div>
  );
}
