"use client";

import { ROLE_CATEGORY_LABELS } from "@/lib/constants/roles";
import { AvatarSize } from "@/lib/enums/avatar";
import { RoleCategory } from "@/lib/enums/roles";
import { ToggleGroup, ToggleGroupItem } from "@/shadcn-components/toggle-group";
import { RoleAvatar } from "@/shared-components/role-avatar";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type RoleCategoryPickerProps = {
  value: RoleCategory;
  onValueChange: (category: RoleCategory) => void;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// A single toggle group lets its selected item be clicked off, which would leave
// no category; an empty or unknown value is ignored so one avatar is always chosen.
/** A row of category avatars to pick one from, with the chosen category named beneath. */
export function RoleCategoryPicker({
  value,
  onValueChange,
}: RoleCategoryPickerProps) {
  function handleValueChange(nextValue: string) {
    const nextCategory = Object.values(RoleCategory).find(
      (category) => category === nextValue,
    );
    if (nextCategory !== undefined) onValueChange(nextCategory);
  }

  return (
    <div className="flex flex-col gap-2">
      <ToggleGroup
        type="single"
        spacing={2}
        value={value}
        onValueChange={handleValueChange}
        aria-label="Role avatar"
        className="w-full flex-wrap"
      >
        {Object.values(RoleCategory).map((category) => (
          <ToggleGroupItem
            key={category}
            value={category}
            aria-label={ROLE_CATEGORY_LABELS[category]}
            title={ROLE_CATEGORY_LABELS[category]}
            className="data-[state=on]:ring-primary h-auto cursor-pointer rounded-full p-0.5 px-0.5 hover:bg-transparent data-[state=on]:bg-transparent data-[state=on]:ring-2"
          >
            <RoleAvatar category={category} size={AvatarSize.Md} />
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
      <span className="text-muted-foreground text-sm">
        {ROLE_CATEGORY_LABELS[value]}
      </span>
    </div>
  );
}
