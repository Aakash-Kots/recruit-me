"use client";

import { ArrowDown } from "@phosphor-icons/react";
import { useInView } from "motion/react";
import type { RefObject } from "react";
import { cn } from "@/lib/helpers/common/cn";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ScrollMoreHintProps = {
  /** An element at the very end of the content; the hint hides once it is on screen. */
  endRef: RefObject<Element | null>;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Starts hidden, so content that already fits never flashes the hint. It hangs
// off the top of its positioned parent, so it rides above a sticky bottom bar.
/** A faded strip with a bouncing arrow saying there is more below, until the end is reached. */
export function ScrollMoreHint({ endRef }: ScrollMoreHintProps) {
  const isEndInView = useInView(endRef, { initial: true });

  return (
    <div
      aria-hidden
      className={cn(
        "from-background via-background/80 pointer-events-none absolute inset-x-0 bottom-full flex h-24 items-end justify-center bg-linear-to-t to-transparent pb-2 transition-opacity duration-300 motion-reduce:transition-none",
        isEndInView ? "opacity-0" : "opacity-100",
      )}
    >
      <span className="text-muted-foreground flex items-center gap-1.5 text-xs font-medium">
        <ArrowDown className="size-3.5 animate-bounce motion-reduce:animate-none" />
        Scroll down to see more
      </span>
    </div>
  );
}
