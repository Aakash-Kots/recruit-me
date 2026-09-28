"use client";

import { Files, GitDiff, type Icon } from "@phosphor-icons/react";
import { FollowUpSidebarView } from "@/lib/enums/assessment-follow-ups";
import { cn } from "@/lib/helpers/common/cn";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/shadcn-components/tooltip";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type FollowUpActivityBarProps = {
  /** Null while the sidebar is collapsed. */
  activeView: FollowUpSidebarView | null;
  changeCount: number;
  onSelect: (view: FollowUpSidebarView) => void;
};

type ActivityOption = {
  view: FollowUpSidebarView;
  label: string;
  icon: Icon;
};

type ActivityButtonProps = {
  option: ActivityOption;
  isActive: boolean;
  /** Shown as a badge; zero shows none. */
  count: number;
  onSelect: (view: FollowUpSidebarView) => void;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const ACTIVITY_OPTIONS: readonly ActivityOption[] = [
  { view: FollowUpSidebarView.Explorer, label: "Explorer", icon: Files },
  { view: FollowUpSidebarView.Changes, label: "Changes since submit", icon: GitDiff },
];

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

function ActivityButton({ option, isActive, count, onSelect }: ActivityButtonProps) {
  const OptionIcon = option.icon;

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          type="button"
          aria-label={option.label}
          aria-pressed={isActive}
          onClick={() => onSelect(option.view)}
          className={cn(
            "relative flex size-10 cursor-pointer items-center justify-center border-l-2",
            isActive
              ? "border-primary text-foreground"
              : "text-muted-foreground hover:text-foreground border-transparent",
          )}
        >
          <OptionIcon aria-hidden className="size-5" />
          {count === 0 ? null : (
            <span className="bg-primary text-primary-foreground absolute right-1 bottom-1 min-w-4 rounded-full px-1 text-center text-[10px] leading-4 font-medium tabular-nums">
              {count}
            </span>
          )}
        </button>
      </TooltipTrigger>
      <TooltipContent side="right">{option.label}</TooltipContent>
    </Tooltip>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** The follow-up's left icon strip, switching the sidebar between files and changes. */
export function FollowUpActivityBar({
  activeView,
  changeCount,
  onSelect,
}: FollowUpActivityBarProps) {
  return (
    <nav
      aria-label="Sidebar views"
      className="border-border flex w-10 shrink-0 flex-col border-r"
    >
      {ACTIVITY_OPTIONS.map((option) => (
        <ActivityButton
          key={option.view}
          option={option}
          isActive={activeView === option.view}
          count={option.view === FollowUpSidebarView.Changes ? changeCount : 0}
          onSelect={onSelect}
        />
      ))}
    </nav>
  );
}
