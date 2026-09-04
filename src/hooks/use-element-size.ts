"use client";

import { type RefObject, useLayoutEffect, useState } from "react";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ElementSize = {
  width: number;
  height: number;
};

// /////////////////////////////////////////////
/* Hook */
// /////////////////////////////////////////////

/**
 * Track an element's border box. ResizeObserver reports in the element's own
 * layout coordinates, so a `zoom`ed ancestor does not distort the reading —
 * which is what lets the resume sheet be measured in document points.
 */
export function useElementSize(
  ref: RefObject<HTMLElement | null>,
): ElementSize | null {
  const [size, setSize] = useState<ElementSize | null>(null);

  // The external system is the browser's layout engine, read through an observer.
  useLayoutEffect(() => {
    const element = ref.current;
    if (element === null) return;

    const observer = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (entry === undefined) return;
      const next = {
        width: entry.contentRect.width,
        height: entry.contentRect.height,
      };
      setSize((current) =>
        current !== null &&
        current.width === next.width &&
        current.height === next.height
          ? current
          : next,
      );
    });

    observer.observe(element);
    return () => observer.disconnect();
  }, [ref]);

  return size;
}
