"use client";

import { ArrowLeft } from "@phosphor-icons/react";
import {
  type KeyboardEvent,
  type ReactNode,
  useEffect,
  useLayoutEffect,
  useRef,
} from "react";
import { useEvalReportUrlState } from "@/hooks/use-eval-report-url-state";
import {
  type AssessmentEval,
  EvalLevelMeterSize,
} from "@/lib/enums/assessment-evals";
import { TourTarget } from "@/lib/enums/onboarding";
import { cn } from "@/lib/helpers/common/cn";
import { findScrollParent } from "@/lib/helpers/common/find-scroll-parent";
import { Button } from "@/shadcn-components/button";
import { EvalLevelMeter } from "@/shared-components/eval-level-meter";
import { ThemeToggle } from "@/shared-components/theme-toggle";
import { useGuidedTourStore } from "@/stores/guided-tour-store";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

/** One eval's already-rendered report, with what its tab in the inspector shows. */
type EvalInspectorPanel = {
  eval: AssessmentEval;
  label: string;
  /** The completed run's level for the tab's meter, or null when there is none. */
  level: number | null;
  /** True when the level belongs to an eval still in calibration, shown nowhere else. */
  isCalibrationOnly: boolean;
  content: ReactNode;
};

type EvalInspectorProps = {
  /** In board order, which is the order J and K step through; empty when there is nothing to inspect. */
  panels: EvalInspectorPanel[];
  /** The assessment page the inspector stands in for while an eval is open. */
  overview: ReactNode;
};

type KeyHintProps = {
  keys: readonly string[];
  action: string;
};

type EvalInspectorTabsProps = {
  panels: EvalInspectorPanel[];
  activeEval: AssessmentEval;
  onSelect: (assessmentEval: AssessmentEval) => void;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const NEXT_EVAL_KEYS: readonly string[] = ["j", "ArrowRight"];

const CALIBRATION_ONLY_LABEL = "Calibration only";

const PREVIOUS_EVAL_KEYS: readonly string[] = ["k", "ArrowLeft"];

// Keys pressed in these belong to them: typing, or seeking a playing recording.
const KEY_OWNING_TAGS: readonly string[] = [
  "INPUT",
  "TEXTAREA",
  "SELECT",
  "VIDEO",
  "AUDIO",
];

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function isKeyOwnedByTarget(event: KeyboardEvent): boolean {
  const target = event.target;
  return (
    target instanceof HTMLElement &&
    (KEY_OWNING_TAGS.includes(target.tagName) || target.isContentEditable)
  );
}

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

function EvalInspectorTabs({
  panels,
  activeEval,
  onSelect,
}: EvalInspectorTabsProps) {
  return (
    <nav
      aria-label="Evals"
      data-tour={TourTarget.EvalInspectorTabs}
      className="flex min-w-0 flex-1 gap-1 overflow-x-auto"
    >
      {panels.map((panel) => {
        const isActive = panel.eval === activeEval;
        return (
          <button
            key={panel.eval}
            type="button"
            aria-current={isActive ? "true" : undefined}
            onClick={() => onSelect(panel.eval)}
            className={cn(
              "focus-visible:bg-muted focus-visible:text-foreground flex shrink-0 cursor-pointer items-center gap-2 rounded-full px-3 py-1.5 text-sm whitespace-nowrap transition-colors outline-none",
              isActive
                ? "bg-muted text-foreground font-medium"
                : "text-muted-foreground hover:text-foreground hover:bg-muted/50",
            )}
          >
            {panel.label}
            <EvalLevelMeter
              level={panel.level}
              size={EvalLevelMeterSize.Compact}
            />
            {panel.isCalibrationOnly ? (
              <span className="text-muted-foreground text-xs font-normal">
                {CALIBRATION_ONLY_LABEL}
              </span>
            ) : null}
          </button>
        );
      })}
    </nav>
  );
}

function KeyHint({ keys, action }: KeyHintProps) {
  return (
    <span className="inline-flex items-center gap-1">
      {keys.map((key) => (
        <kbd key={key} className="bg-muted rounded border px-1.5 font-mono">
          {key}
        </kbd>
      ))}
      {action}
    </span>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// An in-page view rather than a dialog, taken full screen by the same shell
// markers `FullScreenFrame` sets: the overview stays mounted but hidden, so
// closing returns to it at the scroll position it was left at. Opening
// focuses the page itself, not its first tab, so J and K reach it and no tab
// lights up unasked; the tabs mark keyboard focus with a fill, since the
// strip's scroll would clip a ring.
/** The eval inspector: one eval's report shown full screen in place of the assessment page, opened by the eval search param. */
export function EvalInspector({ panels, overview }: EvalInspectorProps) {
  const { openEval, showEval, closeEval } = useEvalReportUrlState();
  const position = panels.findIndex((panel) => panel.eval === openEval);
  const shown = panels[position];
  const shownEval = shown?.eval ?? null;
  const overviewRef = useRef<HTMLDivElement>(null);
  const pageRef = useRef<HTMLElement>(null);
  const overviewScrollTop = useRef(0);
  const lastShownEval = useRef(shownEval);
  // A running tour owns ← and →, and switching evals would pull its targets away.
  const isTourRunning = useGuidedTourStore(
    (store) => store.runningTourId !== null,
  );

  // Tracks the overview's scroll as it happens: by the time an eval opens the
  // overview is already hidden and its scroll clamped away.
  useEffect(() => {
    const overviewElement = overviewRef.current;
    if (overviewElement === null) return;
    const scroller = findScrollParent(overviewElement);
    const scrollTarget =
      scroller === document.scrollingElement ? window : scroller;
    const handleScroll = () => {
      if (!overviewElement.hidden)
        overviewScrollTop.current = scroller.scrollTop;
    };
    scrollTarget.addEventListener("scroll", handleScroll, { passive: true });
    return () => scrollTarget.removeEventListener("scroll", handleScroll);
  }, []);

  // Before paint, so neither the report nor the returning overview flashes at the old offset.
  useLayoutEffect(() => {
    const overviewElement = overviewRef.current;
    if (overviewElement === null || shownEval === lastShownEval.current) return;
    const wasOpen = lastShownEval.current !== null;
    lastShownEval.current = shownEval;
    const scroller = findScrollParent(overviewElement);
    if (shownEval === null) {
      scroller.scrollTop = overviewScrollTop.current;
      return;
    }
    scroller.scrollTop = 0;
    if (!wasOpen) pageRef.current?.focus({ preventScroll: true });
  }, [shownEval]);

  // Keys from a sheet or menu portalled out of the page still bubble here
  // through React; those belong to the layer on top.
  function handleKeyDown(event: KeyboardEvent<HTMLElement>) {
    if (
      !(event.target instanceof Node) ||
      !event.currentTarget.contains(event.target) ||
      isTourRunning ||
      event.metaKey ||
      event.ctrlKey ||
      event.altKey ||
      isKeyOwnedByTarget(event)
    )
      return;
    if (event.key === "Escape") {
      event.preventDefault();
      closeEval();
      return;
    }
    const step = NEXT_EVAL_KEYS.includes(event.key)
      ? 1
      : PREVIOUS_EVAL_KEYS.includes(event.key)
        ? -1
        : 0;
    const next = panels[position + step];
    if (step === 0 || next === undefined) return;
    event.preventDefault();
    showEval(next.eval);
  }

  return (
    <>
      <div ref={overviewRef} hidden={shown !== undefined}>
        {overview}
      </div>
      {shown === undefined ? null : (
        <section
          ref={pageRef}
          tabIndex={-1}
          aria-labelledby="eval-inspector-heading"
          data-shell-sidebar="hidden"
          data-shell-header="hidden"
          data-layout="full-bleed"
          onKeyDown={handleKeyDown}
          className="bg-background motion-safe:animate-in motion-safe:fade-in flex min-h-svh flex-col outline-none motion-safe:duration-200"
        >
          <h1 id="eval-inspector-heading" className="sr-only">
            {shown.label} report
          </h1>
          <header className="bg-background after:from-background sticky top-0 z-20 flex h-16 shrink-0 items-center gap-3 px-6 after:pointer-events-none after:absolute after:inset-x-0 after:top-full after:h-8 after:bg-linear-to-b after:to-transparent">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label="Back to the assessment"
              title="Back to the assessment"
              onClick={closeEval}
              className="cursor-pointer"
            >
              <ArrowLeft aria-hidden />
            </Button>
            <EvalInspectorTabs
              panels={panels}
              activeEval={shown.eval}
              onSelect={showEval}
            />
            <span className="text-muted-foreground hidden shrink-0 items-center gap-3 text-xs lg:inline-flex">
              <KeyHint keys={["J", "K"]} action="to switch" />
              <KeyHint keys={["Esc"]} action="to close" />
            </span>
            <ThemeToggle />
          </header>
          <div
            key={shown.eval}
            className="mx-auto w-full max-w-[120rem] flex-1 px-6 pt-8 pb-16"
          >
            {shown.content}
          </div>
        </section>
      )}
    </>
  );
}
