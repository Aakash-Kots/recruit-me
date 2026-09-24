// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ScrollToElementWhenRenderedInput = {
  elementId: string;
  /** How many animation frames to keep looking before giving up. */
  maxFrames: number;
};

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// A URL change re-renders on React's schedule, not the caller's, so the target
// may not exist yet; checking once a frame catches it as soon as it commits.
/** Smoothly scroll to an element by id, waiting up to a number of frames for it to render. */
export function scrollToElementWhenRendered({
  elementId,
  maxFrames,
}: ScrollToElementWhenRenderedInput): void {
  const target = document.getElementById(elementId);
  if (target !== null) {
    target.scrollIntoView({ behavior: "smooth", block: "start" });
    return;
  }
  if (maxFrames <= 0) return;
  window.requestAnimationFrame(() =>
    scrollToElementWhenRendered({ elementId, maxFrames: maxFrames - 1 }),
  );
}
