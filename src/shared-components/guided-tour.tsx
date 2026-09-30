"use client";

import { HandTap } from "@phosphor-icons/react";
import { driver, type PopoverDOM } from "driver.js";
import { useEffect, useEffectEvent, useState } from "react";
import { createPortal } from "react-dom";
import {
  GLASS_PRIMARY_CLASSES,
  GLASS_SURFACE_CLASSES,
} from "@/lib/constants/glass";
import {
  GUIDED_TOUR_SCROLL_STILL_MS,
  GUIDED_TOUR_SCROLL_WAIT_MS,
  GUIDED_TOUR_SETTLE_MS,
  GUIDED_TOUR_TARGET_WAIT_MS,
  GUIDED_TOUR_TRANSITION_MS,
} from "@/lib/constants/guided-tour";
import {
  GuidedTourAdvance,
  GuidedTourEndReason,
  TourPlacement,
} from "@/lib/enums/guided-tour";
import { cn } from "@/lib/helpers/common/cn";
import { toDriverSteps } from "@/lib/helpers/guided-tour/to-driver-steps";
import type {
  GuidedTourDriverStep,
  GuidedTourStep,
} from "@/lib/types/guided-tour";
import { buttonVariants } from "@/shadcn-components/button";
import { useGuidedTourStore } from "@/stores/guided-tour-store";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type GuidedTourProps = {
  /** Identifies this run of steps; a new id starts a new tour. */
  tourId: string;
  steps: readonly GuidedTourStep[];
  /** Called once per tour id, however the tour ended. */
  onEnd: (reason: GuidedTourEndReason) => void;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

/** Set on `<body>` while the tour fades out after its last step. */
const EXITING_ATTRIBUTE = "data-guided-tour-exiting";

/** Set on `<body>` while the tour steps aside after a click-to-advance target. */
const PAUSED_ATTRIBUTE = "data-guided-tour-paused";

const POPOVER_SURFACE_CLASSES =
  "rounded-xl border border-border bg-card p-4 font-sans text-card-foreground shadow-lg";

const POPOVER_CLASSES = cn(POPOVER_SURFACE_CLASSES, "w-80 max-w-80");

// Beside a target taller than the screen, whose middle may be out of sight, the
// popover centres on the viewport; the importants beat driver.js's inline top.
const VIEWPORT_CENTRED_POPOVER_CLASSES = cn(
  POPOVER_CLASSES,
  "top-1/2! bottom-auto! -translate-y-1/2",
);

// A Left popover is narrow enough to sit in the app sidebar beside a spotlit page.
const POPOVER_CLASSES_BY_PLACEMENT: Record<TourPlacement, string> = {
  [TourPlacement.Right]: POPOVER_CLASSES,
  [TourPlacement.Left]: cn(VIEWPORT_CENTRED_POPOVER_CLASSES, "w-60 max-w-60"),
  [TourPlacement.RightCentred]: VIEWPORT_CENTRED_POPOVER_CLASSES,
  [TourPlacement.Bottom]: POPOVER_CLASSES,
  [TourPlacement.BottomStart]: POPOVER_CLASSES,
  [TourPlacement.BottomEnd]: POPOVER_CLASSES,
};

// driver.js routes clicks by these marker classes, so they must survive restyling.
const BACK_BUTTON_CLASSES = cn(
  "driver-popover-prev-btn",
  buttonVariants({ variant: "ghost", size: "sm" }),
  "mr-auto",
);

const NEXT_BUTTON_CLASSES = cn(
  "driver-popover-next-btn",
  buttonVariants({ size: "sm" }),
  GLASS_SURFACE_CLASSES,
  GLASS_PRIMARY_CLASSES,
  "active:scale-[0.98]",
);

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// driver.js builds a fresh popover per step with inline displays and innerHTML;
// this restyles it with the app's card and buttons, and writes copy as text.
/** Dresses driver.js's popover for one step in the project's own look. */
function renderPopover(popover: PopoverDOM, step: GuidedTourDriverStep) {
  const isProgressShown = popover.progress.style.display !== "none";
  popover.title.before(popover.progress);
  popover.progress.className = "text-xs text-muted-foreground";
  popover.title.className = cn(
    "text-sm leading-snug font-semibold",
    isProgressShown && "mt-1",
  );
  popover.title.textContent = step.title;
  popover.title.style.display = "block";
  popover.description.className = "mt-2 text-xs text-muted-foreground";
  popover.description.textContent = step.body;
  popover.description.style.display = "block";
  popover.footer.className = "mt-4 flex items-center";
  popover.footerButtons.className = "flex grow items-center justify-end gap-2";
  popover.previousButton.className = BACK_BUTTON_CLASSES;
  popover.previousButton.textContent = "Back";
  popover.previousButton.style.display = step.showBack ? "" : "none";
  popover.nextButton.className = NEXT_BUTTON_CLASSES;
  popover.nextButton.textContent = step.isLast ? "Got it" : "Next";
  popover.nextButton.style.display = step.showNext ? "" : "none";
  popover.footer.style.display =
    step.showBack || step.showNext ? "flex" : "none";
}

// Watches the element rather than a scroll container, since any ancestor may
// be the one scrolling, and `scrollend` isn't everywhere yet.
/** Calls `onSettle` once `element` has held still on screen, or after a cap; returns a cancel function. */
function waitForScrollToSettle(
  element: Element,
  onSettle: () => void,
): () => void {
  const startedAt = performance.now();
  let lastTop = element.getBoundingClientRect().top;
  let stillSince = startedAt;
  let frame = window.requestAnimationFrame(check);
  function check(now: number) {
    const { top } = element.getBoundingClientRect();
    if (top !== lastTop) {
      lastTop = top;
      stillSince = now;
    }
    if (
      now - stillSince >= GUIDED_TOUR_SCROLL_STILL_MS ||
      now - startedAt >= GUIDED_TOUR_SCROLL_WAIT_MS
    ) {
      onSettle();
      return;
    }
    frame = window.requestAnimationFrame(check);
  }
  return () => window.cancelAnimationFrame(frame);
}

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

// driver.js turns pointer events back on for everything inside the spotlit
// target, this hint included; a click landing on it would reach the portal,
// not the target's own handler, so every descendant opts out too.
/** A pulsing tap mark over a click-to-continue target, so the viewer knows the next move is theirs. */
function GuidedTourClickHint() {
  return (
    <span
      aria-hidden
      className="animate-in fade-in zoom-in-90 pointer-events-none absolute inset-0 grid place-items-center duration-300 **:pointer-events-none"
    >
      <span className="relative grid size-12 place-items-center">
        <span className="bg-primary/25 absolute inset-0 rounded-full motion-safe:animate-ping" />
        <span className="bg-primary/15 border-primary/40 relative grid size-12 place-items-center rounded-full border backdrop-blur-sm">
          <HandTap weight="duotone" className="text-primary size-6" />
        </span>
      </span>
    </span>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Clicking the spotlit target of a Next step ends the tour, because the control
// usually opens something the overlay would cover. A TargetClick step instead
// fades the tour out until what the click opened has mounted and settled, then
// moves on; its target must be positioned, since the click hint is portalled
// inside it.
/** The project's one guided-tour primitive: a driver.js spotlight that glides between steps and fades out at the end. */
export function GuidedTour({ tourId, steps, onEnd }: GuidedTourProps) {
  const [endedTourId, setEndedTourId] = useState<string | null>(null);
  const [clickHintTarget, setClickHintTarget] = useState<HTMLElement | null>(
    null,
  );
  const runningTourId = useGuidedTourStore((store) => store.runningTourId);
  const isRunning = endedTourId !== tourId;
  const isSlotFree = runningTourId === null || runningTourId === tourId;
  const stepsKey = steps
    .map(({ selector, advance }) => `${selector}:${advance}`)
    .join(",");

  const readSteps = useEffectEvent(() => steps);
  const reportEnd = useEffectEvent((reason: GuidedTourEndReason) => {
    setEndedTourId(tourId);
    onEnd(reason);
  });

  useEffect(() => {
    if (!isRunning || !isSlotFree || stepsKey === "") return;
    const { tryClaim, release } = useGuidedTourStore.getState();
    if (!tryClaim(tourId)) return;

    const plan = toDriverSteps(readSteps());
    const prefersReducedMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    let hasEnded = false;
    let isExiting = false;
    let isPaused = false;
    let isScrolling = false;
    let isGliding = false;
    let exitTimeout: number | undefined;
    let pauseFrame: number | undefined;
    let cancelScrollWait: (() => void) | undefined;

    const clearPending = () => {
      if (pauseFrame !== undefined) window.cancelAnimationFrame(pauseFrame);
      cancelScrollWait?.();
      document.body.removeAttribute(EXITING_ATTRIBUTE);
      document.body.removeAttribute(PAUSED_ATTRIBUTE);
    };
    const endTour = (reason: GuidedTourEndReason) => {
      if (hasEnded) return;
      hasEnded = true;
      tour.destroy();
      clearPending();
      setClickHintTarget(null);
      release(tourId);
      reportEnd(reason);
    };
    const exitTour = () => {
      if (prefersReducedMotion) {
        endTour(GuidedTourEndReason.Finished);
        return;
      }
      isExiting = true;
      document.body.setAttribute(EXITING_ATTRIBUTE, "");
      exitTimeout = window.setTimeout(
        () => endTour(GuidedTourEndReason.Finished),
        GUIDED_TOUR_TRANSITION_MS,
      );
    };
    const pauseThenMoveNext = (index: number) => {
      isPaused = true;
      setClickHintTarget(null);
      document.body.setAttribute(PAUSED_ATTRIBUTE, "");
      const nextSelector = plan[index + 1]?.selector;
      const pausedAt = performance.now();
      const resumeOnceSettled = (now: number) => {
        const waited = now - pausedAt;
        const isNextTargetMounted =
          nextSelector === undefined ||
          document.querySelector(nextSelector) !== null;
        if (
          waited < GUIDED_TOUR_TARGET_WAIT_MS &&
          (waited < GUIDED_TOUR_SETTLE_MS || !isNextTargetMounted)
        ) {
          pauseFrame = window.requestAnimationFrame(resumeOnceSettled);
          return;
        }
        isPaused = false;
        // The tour is invisible here, so the spotlight lands on the next target
        // outright instead of gliding in from the clicked one's old place.
        tour.setConfig({ ...tour.getConfig(), animate: false });
        tour.moveNext();
        document.body.removeAttribute(PAUSED_ATTRIBUTE);
      };
      pauseFrame = window.requestAnimationFrame(resumeOnceSettled);
    };
    // driver.js scrolls and glides at once, so the spotlight chases a target
    // still in motion; scrolling first carries the current spotlight along.
    const scrollThenMoveTo = (index: number) => {
      const nextStep = plan[index];
      const target =
        nextStep === undefined
          ? null
          : document.querySelector(nextStep.selector);
      if (target === null || prefersReducedMotion) {
        tour.moveTo(index);
        return;
      }
      // The same on-screen test driver.js makes before it scrolls.
      const bounds = target.getBoundingClientRect();
      if (
        bounds.top >= 0 &&
        bounds.left >= 0 &&
        bounds.bottom <= window.innerHeight &&
        bounds.right <= window.innerWidth
      ) {
        tour.moveTo(index);
        return;
      }
      isScrolling = true;
      target.scrollIntoView({
        behavior: "smooth",
        block: bounds.height > window.innerHeight ? "start" : "center",
        inline: "center",
      });
      cancelScrollWait = waitForScrollToSettle(target, () => {
        isScrolling = false;
        tour.moveTo(index);
      });
    };

    const tour = driver({
      steps: plan.map((step) => ({
        element: step.selector,
        popover: {
          side: step.side,
          align: step.align,
          popoverClass: POPOVER_CLASSES_BY_PLACEMENT[step.placement],
        },
      })),
      animate: !prefersReducedMotion,
      duration: GUIDED_TOUR_TRANSITION_MS,
      overlayColor: "color-mix(in oklch, var(--background) 85%, transparent)",
      overlayOpacity: 1,
      // The app's --radius, so the spotlight hugs cards the way their borders do.
      stageRadius: 12,
      allowClose: true,
      skipMissingElement: true,
      waitForElement: GUIDED_TOUR_TARGET_WAIT_MS,
      showButtons: ["next", "previous"],
      showProgress: plan.length > 1,
      progressText: "Step {{current}} of {{total}}",
      onHighlightStarted: () => {
        isGliding = true;
      },
      // Once the spotlight has settled, so the hint never trails it in.
      onHighlighted: (element, _step, { index }) => {
        isGliding = false;
        if (!prefersReducedMotion && !tour.getConfig().animate) {
          tour.setConfig({ ...tour.getConfig(), animate: true });
        }
        const step = index === undefined ? undefined : plan[index];
        setClickHintTarget(
          step?.advance === GuidedTourAdvance.TargetClick &&
            element instanceof HTMLElement
            ? element
            : null,
        );
      },
      onDeselected: () => setClickHintTarget(null),
      onPopoverRender: (popover, { index }) => {
        const step = index === undefined ? undefined : plan[index];
        if (step !== undefined) renderPopover(popover, step);
      },
      // Also bound to →, so on a TargetClick step the keyboard takes the same
      // path as a pointer: a real click on the target.
      onNextClick: (element, _step, { index }) => {
        if (index === undefined || isExiting || isPaused || isScrolling) return;
        const step = plan[index];
        if (step === undefined) return;
        if (step.advance === GuidedTourAdvance.TargetClick) {
          if (element instanceof HTMLElement) element.click();
          return;
        }
        if (step.isLast) exitTour();
        else scrollThenMoveTo(index + 1);
      },
      onPrevClick: (_element, _step, { index }) => {
        if (index === undefined || isScrolling) return;
        if (plan[index]?.showBack) scrollThenMoveTo(index - 1);
      },
      // Esc, a click on the dimmed page, or running out of steps.
      onDestroyStarted: () => {
        if (!isExiting) endTour(GuidedTourEndReason.Dismissed);
      },
    });

    const handleTargetClick = (event: MouseEvent) => {
      const index = tour.getActiveIndex();
      if (index === undefined || isExiting || isPaused) return;
      const step = plan[index];
      if (step === undefined) return;
      if (
        !(event.target instanceof Element) ||
        event.target.closest(step.selector) === null
      ) {
        return;
      }
      if (step.advance === GuidedTourAdvance.TargetClick) {
        pauseThenMoveNext(index);
      } else {
        endTour(GuidedTourEndReason.TargetClicked);
      }
    };
    // driver.js follows only window scrolls, but the shell scrolls its own
    // container. Never mid-glide or paused: that refresh snaps to the old target.
    const handleScroll = () => {
      if (!isGliding && !isPaused) tour.refresh();
    };

    document.addEventListener("click", handleTargetClick, { capture: true });
    document.addEventListener("scroll", handleScroll, {
      capture: true,
      passive: true,
    });
    tour.drive();

    return () => {
      document.removeEventListener("click", handleTargetClick, {
        capture: true,
      });
      document.removeEventListener("scroll", handleScroll, { capture: true });
      window.clearTimeout(exitTimeout);
      if (hasEnded) return;
      hasEnded = true;
      tour.destroy();
      clearPending();
      setClickHintTarget(null);
      release(tourId);
    };
  }, [tourId, stepsKey, isRunning, isSlotFree]);

  return clickHintTarget === null
    ? null
    : createPortal(<GuidedTourClickHint />, clickHintTarget);
}
