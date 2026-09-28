import type { ReactNode } from "react";
import { cn } from "@/lib/helpers/common/cn";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type AnimatedCollapseProps = {
  isCollapsed: boolean;
  children: ReactNode;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Animates by grid row height, since `height: auto` cannot be transitioned.
/** Folds its children away to nothing, and back, with a height-and-fade transition. */
export function AnimatedCollapse({ isCollapsed, children }: AnimatedCollapseProps) {
  return (
    <div
      aria-hidden={isCollapsed}
      className={cn(
        "grid transition-[grid-template-rows,opacity] duration-300 ease-out motion-reduce:transition-none",
        isCollapsed ? "grid-rows-[0fr] opacity-0" : "grid-rows-[1fr] opacity-100",
      )}
    >
      <div className="min-h-0 overflow-hidden">{children}</div>
    </div>
  );
}
