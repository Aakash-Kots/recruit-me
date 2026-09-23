"use client";

import { PIPELINE_ROLE_LABELS } from "@/lib/constants/pipelines";
import { AvatarSize } from "@/lib/enums/avatar";
import { PipelineRole } from "@/lib/enums/pipelines";
import { ToggleGroup, ToggleGroupItem } from "@/shadcn-components/toggle-group";
import { PipelineRoleAvatar } from "@/shared-components/pipeline-role-avatar";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type PipelineRolePickerProps = {
  value: PipelineRole;
  onValueChange: (role: PipelineRole) => void;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// A single toggle group lets its selected item be clicked off, which would leave
// no role; an empty or unknown value is ignored so one avatar is always chosen.
/** A row of role avatars to pick one from, with the chosen role named beneath. */
export function PipelineRolePicker({
  value,
  onValueChange,
}: PipelineRolePickerProps) {
  function handleValueChange(nextValue: string) {
    const nextRole = Object.values(PipelineRole).find(
      (role) => role === nextValue,
    );
    if (nextRole !== undefined) onValueChange(nextRole);
  }

  return (
    <div className="flex flex-col gap-2">
      <ToggleGroup
        type="single"
        spacing={2}
        value={value}
        onValueChange={handleValueChange}
        aria-label="Pipeline avatar"
        className="w-full flex-wrap"
      >
        {Object.values(PipelineRole).map((role) => (
          <ToggleGroupItem
            key={role}
            value={role}
            aria-label={PIPELINE_ROLE_LABELS[role]}
            title={PIPELINE_ROLE_LABELS[role]}
            className="data-[state=on]:ring-primary h-auto cursor-pointer rounded-full p-0.5 px-0.5 hover:bg-transparent data-[state=on]:bg-transparent data-[state=on]:ring-2"
          >
            <PipelineRoleAvatar role={role} size={AvatarSize.Md} />
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
      <span className="text-muted-foreground text-sm">
        {PIPELINE_ROLE_LABELS[value]}
      </span>
    </div>
  );
}
