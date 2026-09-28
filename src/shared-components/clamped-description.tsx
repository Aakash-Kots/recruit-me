"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { cn } from "@/lib/helpers/common/cn";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ClampedDescriptionProps = {
  text: string;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** Free text capped at three lines, with Show more once it actually overflows. */
export function ClampedDescription({ text }: ClampedDescriptionProps) {
  const textRef = useRef<HTMLParagraphElement>(null);
  const [isExpanded, setIsExpanded] = useState(false);
  const [canExpand, setCanExpand] = useState(false);

  // The clamp is applied by the browser, not React, so whether the text actually
  // overflows can only be read back from the layout engine once it has painted.
  useLayoutEffect(() => {
    const element = textRef.current;
    if (element === null || isExpanded) return;

    const sync = () => setCanExpand(element.scrollHeight > element.clientHeight);

    sync();
    const observer = new ResizeObserver(sync);
    observer.observe(element);
    return () => observer.disconnect();
  }, [isExpanded, text]);

  return (
    <div className="flex flex-col items-start gap-1">
      <p
        ref={textRef}
        className={cn(
          "text-muted-foreground text-sm text-pretty whitespace-pre-line",
          !isExpanded && "line-clamp-3",
        )}
      >
        {text}
      </p>
      {canExpand ? (
        <button
          type="button"
          className="text-muted-foreground hover:text-foreground cursor-pointer text-xs font-medium"
          onClick={() => setIsExpanded((current) => !current)}
        >
          {isExpanded ? "Show less" : "Show more"}
        </button>
      ) : null}
    </div>
  );
}
