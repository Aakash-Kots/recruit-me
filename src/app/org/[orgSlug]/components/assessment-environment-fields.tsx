"use client";

import { Browser, GitBranch, type Icon, Laptop } from "@phosphor-icons/react";
import { useId } from "react";
import {
  ASSESSMENT_ENVIRONMENT_LABELS,
  ASSESSMENT_ENVIRONMENTS_AVAILABLE,
} from "@/lib/constants/assessments";
import { AssessmentEnvironment } from "@/lib/enums/assessments";
import { toAssessmentEnvironment } from "@/lib/helpers/assessments/to-assessment-environment";
import { cn } from "@/lib/helpers/common/cn";
import type { RoleAssessmentSettingsDraft } from "@/lib/types/assessments";
import { Badge } from "@/shadcn-components/badge";
import { Label } from "@/shadcn-components/label";
import { RadioGroup, RadioGroupItem } from "@/shadcn-components/radio-group";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type AssessmentEnvironmentFieldsProps = {
  value: RoleAssessmentSettingsDraft;
  onChange: (next: RoleAssessmentSettingsDraft) => void;
};

type EnvironmentOption = {
  environment: AssessmentEnvironment;
  icon: Icon;
  description: string;
};

type EnvironmentCardProps = {
  idPrefix: string;
  option: EnvironmentOption;
  isAvailable: boolean;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const ENVIRONMENT_OPTIONS: readonly EnvironmentOption[] = [
  {
    environment: AssessmentEnvironment.OwnHarness,
    icon: Laptop,
    description: "Their own editor and AI tools. A hook records their AI activity.",
  },
  {
    environment: AssessmentEnvironment.Workbench,
    icon: Browser,
    description: "A sandbox in the browser, using their own Claude subscription.",
  },
  {
    environment: AssessmentEnvironment.Local,
    icon: GitBranch,
    description: "They clone the repository and work in their editor. Nothing is recorded.",
  },
];

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

function EnvironmentCard({ idPrefix, option, isAvailable }: EnvironmentCardProps) {
  const itemId = `${idPrefix}-environment-${option.environment}`;
  const EnvironmentIcon = option.icon;

  return (
    <Label
      htmlFor={itemId}
      className={cn(
        "border-border has-data-[state=checked]:border-primary has-data-[state=checked]:bg-accent/40 flex flex-col items-stretch gap-3 rounded-xl border p-4 font-normal transition-colors",
        isAvailable ? "hover:border-primary cursor-pointer" : "cursor-not-allowed",
      )}
    >
      <span className="flex items-center justify-between gap-2">
        <span
          className={cn(
            "bg-accent text-accent-foreground flex size-9 items-center justify-center rounded-lg",
            !isAvailable && "opacity-60",
          )}
        >
          <EnvironmentIcon aria-hidden className="size-5" />
        </span>
        {isAvailable ? (
          <RadioGroupItem id={itemId} value={option.environment} className="cursor-pointer" />
        ) : (
          <span className="flex items-center gap-2">
            <Badge variant="outline">Coming soon</Badge>
            <RadioGroupItem id={itemId} value={option.environment} disabled />
          </span>
        )}
      </span>
      <span className={cn("flex flex-col gap-1", !isAvailable && "opacity-60")}>
        <span className="text-sm font-medium">
          {ASSESSMENT_ENVIRONMENT_LABELS[option.environment]}
        </span>
        <span className="text-muted-foreground text-xs text-pretty">{option.description}</span>
      </span>
    </Label>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** Where the candidate works, as a row of cards; environments not yet offered are shown as coming soon. */
export function AssessmentEnvironmentFields({ value, onChange }: AssessmentEnvironmentFieldsProps) {
  const idPrefix = useId();

  return (
    <RadioGroup
      aria-label="Where do they work?"
      value={value.environment}
      className="grid gap-3 sm:grid-cols-3"
      onValueChange={(selected) =>
        onChange({ ...value, environment: toAssessmentEnvironment(selected) })
      }
    >
      {ENVIRONMENT_OPTIONS.map((option) => (
        <EnvironmentCard
          key={option.environment}
          idPrefix={idPrefix}
          option={option}
          isAvailable={ASSESSMENT_ENVIRONMENTS_AVAILABLE.includes(option.environment)}
        />
      ))}
    </RadioGroup>
  );
}
