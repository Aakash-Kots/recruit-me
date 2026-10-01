"use client";

import { type ReactNode, useEffect, useRef, useState } from "react";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type StickyPageHeaderFrameProps = {
  children: ReactNode;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** The nearest ancestor that scrolls, or null when the window does. */
function findScrollParent(element: HTMLElement): HTMLElement | null {
  const parent = element.parentElement;
  if (parent === null) return null;
  const { overflowY } = getComputedStyle(parent);
  return overflowY === "auto" || overflowY === "scroll"
    ? parent
    : findScrollParent(parent);
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// The negative margins cancel the app shell's padding so the bar spans the card's
// full width; `data-stuck` lets the header inside tighten itself once pinned.
/** Pins a page header under the app shell's top bar, marking when it has stuck. */
export function StickyPageHeaderFrame({
  children,
}: StickyPageHeaderFrameProps) {
  const frameRef = useRef<HTMLDivElement>(null);
  const [isStuck, setIsStuck] = useState(false);

  // Syncs with the scroll position of whichever element scrolls the page: the
  // shell's card on desktop, the window on a phone.
  useEffect(() => {
    const frame = frameRef.current;
    if (frame === null) return;
    const scrollParent = findScrollParent(frame);
    const scrollTarget: HTMLElement | Window = scrollParent ?? window;

    function handleScroll() {
      if (frame === null) return;
      const stickyTop = Number.parseFloat(getComputedStyle(frame).top);
      const containerTop =
        scrollParent === null
          ? 0
          : scrollParent.getBoundingClientRect().top + scrollParent.clientTop;
      setIsStuck(
        frame.getBoundingClientRect().top - containerTop <= stickyTop + 1,
      );
    }

    handleScroll();
    scrollTarget.addEventListener("scroll", handleScroll, { passive: true });
    return () => scrollTarget.removeEventListener("scroll", handleScroll);
  }, []);

  return (
    <div
      ref={frameRef}
      data-stuck={isStuck}
      className="group/page-header bg-background/85 sticky top-13 z-10 -mx-4 px-4 backdrop-blur transition-[padding] duration-200 data-[stuck=true]:pt-3 sm:-mx-6 sm:px-6 motion-reduce:transition-none"
    >
      {children}
    </div>
  );
}
