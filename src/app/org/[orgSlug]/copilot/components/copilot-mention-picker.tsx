"use client";

import { useRef } from "react";
import { CopilotEntityIcon } from "@/app/org/[orgSlug]/copilot/components/copilot-entity-icon";
import { COPILOT_MENTION_GROUP_LABELS } from "@/lib/constants/copilot";
import { toCopilotEntityKey } from "@/lib/helpers/copilot/to-copilot-entity-key";
import type { CopilotMentionPickerControl } from "@/lib/types/copilot";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandItem,
  CommandList,
} from "@/shadcn-components/command";
import {
  Popover,
  PopoverAnchor,
  PopoverContent,
} from "@/shadcn-components/popover";
import { Skeleton } from "@/shadcn-components/skeleton";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type CopilotMentionPickerProps = {
  control: CopilotMentionPickerControl;
  /** Named in the empty state, so "no matches" says where it looked. */
  workspaceName: string;
  /** The composer box the popover opens above. */
  children: React.ReactNode;
};

type CopilotMentionResultsProps = {
  control: CopilotMentionPickerControl;
  workspaceName: string;
};

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

/** The grouped matches, or why there are none yet. */
function CopilotMentionResults({
  control,
  workspaceName,
}: CopilotMentionResultsProps) {
  if (control.error !== null) {
    return (
      <p className="px-3 py-6 text-center text-sm text-muted-foreground">
        {control.error}
      </p>
    );
  }
  if (control.groups.length === 0 && control.isPending) {
    return (
      <div aria-busy="true" className="flex flex-col gap-2 p-3">
        <Skeleton className="h-4 w-3/4" />
        <Skeleton className="h-4 w-1/2" />
      </div>
    );
  }
  return (
    <>
      <CommandEmpty>No matches in {workspaceName}</CommandEmpty>
      {control.groups.map((group) => (
        <CommandGroup
          key={group.kind}
          heading={COPILOT_MENTION_GROUP_LABELS[group.kind]}
        >
          {group.matches.map((entity) => (
            <CommandItem
              key={entity.id}
              value={toCopilotEntityKey(entity)}
              onSelect={() => control.onPick(entity)}
              className="cursor-pointer"
            >
              <CopilotEntityIcon kind={entity.kind} className="size-4" />
              <span className="truncate">
                {entity.label}
                {entity.sublabel !== null && (
                  <span className="text-muted-foreground">
                    {" "}
                    · {entity.sublabel}
                  </span>
                )}
              </span>
            </CommandItem>
          ))}
        </CommandGroup>
      ))}
    </>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Focus stays in the textarea, which drives the highlight through the controlled
// `value`, so the popover never takes focus and the composer is not outside it.
/** The @ picker: the workspace's mentionable records, grouped by kind, above the composer. */
export function CopilotMentionPicker({
  control,
  workspaceName,
  children,
}: CopilotMentionPickerProps) {
  const anchorRef = useRef<HTMLDivElement | null>(null);

  return (
    <Popover
      open={control.isOpen}
      onOpenChange={(isOpen) => {
        if (!isOpen) control.onClose();
      }}
    >
      <PopoverAnchor asChild>
        <div ref={anchorRef}>{children}</div>
      </PopoverAnchor>
      <PopoverContent
        side="top"
        align="start"
        className="w-(--radix-popover-trigger-width) p-0"
        onOpenAutoFocus={(event) => event.preventDefault()}
        onInteractOutside={(event) => {
          if (
            event.target instanceof Node &&
            anchorRef.current?.contains(event.target)
          ) {
            event.preventDefault();
          }
        }}
        onMouseDown={(event) => event.preventDefault()}
      >
        <Command
          shouldFilter={false}
          value={control.activeKey}
          onValueChange={control.onActiveKeyChange}
        >
          <CommandList>
            <CopilotMentionResults
              control={control}
              workspaceName={workspaceName}
            />
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
