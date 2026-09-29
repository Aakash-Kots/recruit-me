"use client";

import { useEffect, useEffectEvent, useState } from "react";
import { useReducedMotion } from "motion/react";
import { advanceRevealLength } from "@/lib/helpers/copilot/advance-reveal-length";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type UseSmoothRevealInput = {
  /** Everything that has arrived so far; only ever grows while streaming. */
  text: string;
  isStreaming: boolean;
};

// /////////////////////////////////////////////
/* Hook */
// /////////////////////////////////////////////

// Starts from whatever text is there on mount, so history and a reloaded answer
// show at once and only text arriving from then on types out.
/** The prefix of a streamed answer to show now, eased toward the text that has arrived. */
export function useSmoothReveal({
  text,
  isStreaming,
}: UseSmoothRevealInput): string {
  const [revealedLength, setRevealedLength] = useState(text.length);
  const isStatic = useReducedMotion() === true;
  const visibleLength = isStatic
    ? text.length
    : Math.min(Math.floor(revealedLength), text.length);
  const isCaughtUp = visibleLength >= text.length;

  const advance = useEffectEvent((elapsedMs: number) => {
    setRevealedLength((current) =>
      advanceRevealLength({
        revealedLength: current,
        targetLength: text.length,
        elapsedMs,
        isStreaming,
      }),
    );
  });

  // The external system is the display's frame clock, ticked only while behind.
  useEffect(() => {
    if (isStatic || isCaughtUp) return;
    let lastFrameAt = performance.now();
    let frameHandle = requestAnimationFrame(function tick(now: number) {
      advance(now - lastFrameAt);
      lastFrameAt = now;
      frameHandle = requestAnimationFrame(tick);
    });
    return () => cancelAnimationFrame(frameHandle);
  }, [isStatic, isCaughtUp]);

  return text.slice(0, visibleLength);
}
