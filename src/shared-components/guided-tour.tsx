"use client";

import {
  createContext,
  useContext,
  useEffect,
  useEffectEvent,
  useRef,
  useState,
  type MouseEventHandler,
} from "react";
import {
  ACTIONS,
  EVENTS,
  Joyride,
  type EventData,
  type Placement,
  type TooltipRenderProps,
} from "react-joyride";
import {
  GUIDED_TOUR_TARGET_WAIT_MS,
  GUIDED_TOUR_TRANSITION_MS,
} from "@/lib/constants/guided-tour";
import { GuidedTourEndReason, TourPlacement } from "@/lib/enums/guided-tour";
import { cn } from "@/lib/helpers/common/cn";
import type { GuidedTourStep } from "@/lib/types/guided-tour";
import { Button } from "@/shadcn-components/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/shadcn-components/card";
import { PrimaryCtaButton } from "@/shared-components/primary-cta-button";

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

type GuidedTourMotion = {
  isExiting: boolean;
  /** Fades the tour out, then runs `finish`. */
  exitThen: (finish: () => void) => void;
  /** Glides the tooltip from where it sits now to the next step's. */
  glideToNextStep: () => void;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const JOYRIDE_PLACEMENTS: Record<TourPlacement, Placement> = {
  [TourPlacement.Right]: "right",
  [TourPlacement.Bottom]: "bottom",
  [TourPlacement.BottomStart]: "bottom-start",
  [TourPlacement.BottomEnd]: "bottom-end",
};

const JOYRIDE_FLOATER_SELECTOR = ".react-joyride__floater";

const GuidedTourMotionContext = createContext<GuidedTourMotion>({
  isExiting: false,
  exitThen: (finish) => finish(),
  glideToNextStep: () => undefined,
});

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Joyride unmounts the tooltip between steps and places the new one a frame or
// two later, so this waits for its real transform (observers run before paint).
/** Carries the tooltip from where `current` sits to wherever joyride places the next one; returns a stop function. */
function glideNextTooltipFrom(current: Element): () => void {
  const previous = current.getBoundingClientRect();
  let glide: Animation | null = null;
  let glidedTransform = "";
  const observer = new MutationObserver(() => {
    const floater = document.querySelector<HTMLElement>(
      JOYRIDE_FLOATER_SELECTOR,
    );
    if (floater === null || floater === current) return;
    if (floater.style.transform === "") return;
    if (floater.style.transform === glidedTransform) return;
    glidedTransform = floater.style.transform;
    glide?.cancel();
    const next = floater.getBoundingClientRect();
    glide = floater.animate(
      [
        {
          transform: `translate(${previous.left - next.left}px, ${previous.top - next.top}px)`,
          opacity: 1,
        },
        { transform: "translate(0, 0)", opacity: 1 },
      ],
      {
        duration: GUIDED_TOUR_TRANSITION_MS,
        easing: "cubic-bezier(0.2, 0, 0, 1)",
        composite: "add",
      },
    );
    glide.finished.then(stop, () => undefined);
  });
  const timeout = window.setTimeout(
    () => stop(),
    GUIDED_TOUR_TARGET_WAIT_MS + GUIDED_TOUR_TRANSITION_MS,
  );
  function stop() {
    observer.disconnect();
    window.clearTimeout(timeout);
  }
  observer.observe(document.body, {
    subtree: true,
    childList: true,
    attributes: true,
    attributeFilter: ["style"],
  });
  return stop;
}

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

function GuidedTourTooltip({
  index,
  size,
  isLastStep,
  step,
  primaryProps,
  backProps,
  tooltipProps,
}: TooltipRenderProps) {
  const { isExiting, exitThen, glideToNextStep } = useContext(
    GuidedTourMotionContext,
  );

  const handlePrimaryClick: MouseEventHandler<HTMLElement> = (event) => {
    if (isLastStep) {
      exitThen(() => primaryProps.onClick(event));
      return;
    }
    glideToNextStep();
    primaryProps.onClick(event);
  };
  const handleBackClick: MouseEventHandler<HTMLElement> = (event) => {
    glideToNextStep();
    backProps.onClick(event);
  };

  return (
    <Card
      {...tooltipProps}
      className={cn(
        "w-80 gap-4 py-5 shadow-lg transition-opacity motion-reduce:transition-none",
        isExiting && "opacity-0",
      )}
      style={{ transitionDuration: `${GUIDED_TOUR_TRANSITION_MS}ms` }}
    >
      <CardHeader className="gap-1 px-5">
        {size > 1 ? (
          <CardDescription className="text-xs">
            Step {index + 1} of {size}
          </CardDescription>
        ) : null}
        <CardTitle className="text-base">{step.title}</CardTitle>
      </CardHeader>
      <CardContent className="text-muted-foreground px-5 text-sm">
        {step.content}
      </CardContent>
      <CardFooter className="justify-end gap-2 px-5">
        {index > 0 ? (
          <Button
            {...backProps}
            onClick={handleBackClick}
            variant="ghost"
            size="sm"
            className="mr-auto cursor-pointer"
          >
            {backProps.title}
          </Button>
        ) : null}
        <PrimaryCtaButton
          {...primaryProps}
          onClick={handlePrimaryClick}
          size="sm"
          className="cursor-pointer"
        >
          {primaryProps.title}
        </PrimaryCtaButton>
      </CardFooter>
    </Card>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Clicking a spotlit target ends the tour, because the control usually opens a
// dialog and joyride's overlay would sit over it.
/** The project's one guided-tour primitive: a tooltip that glides between steps and fades out at the end. */
export function GuidedTour({ tourId, steps, onEnd }: GuidedTourProps) {
  const [endedTourId, setEndedTourId] = useState<string | null>(null);
  const [isExiting, setIsExiting] = useState(false);
  const stopGlide = useRef<(() => void) | null>(null);
  const isRunning = endedTourId !== tourId;
  const targetSelector = steps.map(({ selector }) => selector).join(",");

  const endTour = (reason: GuidedTourEndReason) => {
    setIsExiting(false);
    setEndedTourId(tourId);
    onEnd(reason);
  };
  const endTourOnTargetClick = useEffectEvent(() =>
    endTour(GuidedTourEndReason.TargetClicked),
  );

  useEffect(() => {
    if (!isRunning || targetSelector === "") return;
    const handleTargetClick = (event: MouseEvent) => {
      if (
        event.target instanceof Element &&
        event.target.closest(targetSelector)
      ) {
        endTourOnTargetClick();
      }
    };
    document.addEventListener("click", handleTargetClick, { capture: true });
    return () =>
      document.removeEventListener("click", handleTargetClick, {
        capture: true,
      });
  }, [isRunning, targetSelector]);

  useEffect(() => () => stopGlide.current?.(), []);

  if (!isRunning) return null;

  const exitThen = (finish: () => void) => {
    if (isExiting) return;
    setIsExiting(true);
    window.setTimeout(finish, GUIDED_TOUR_TRANSITION_MS);
  };
  const glideToNextStep = () => {
    const current = document.querySelector(JOYRIDE_FLOATER_SELECTOR);
    const prefersReducedMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    if (current === null || prefersReducedMotion) return;
    stopGlide.current?.();
    stopGlide.current = glideNextTooltipFrom(current);
  };

  const handleJoyrideEvent = (data: EventData) => {
    if (data.type === EVENTS.TOUR_END) {
      endTour(GuidedTourEndReason.Finished);
    } else if (
      data.type === EVENTS.STEP_AFTER &&
      data.action === ACTIONS.CLOSE
    ) {
      endTour(GuidedTourEndReason.Dismissed);
    }
  };

  return (
    <GuidedTourMotionContext value={{ isExiting, exitThen, glideToNextStep }}>
      <Joyride
        key={`${tourId}:${targetSelector}`}
        run
        continuous
        steps={steps.map((step) => ({
          target: step.selector,
          placement: JOYRIDE_PLACEMENTS[step.placement],
          title: step.title,
          content: step.body,
        }))}
        tooltipComponent={GuidedTourTooltip}
        onEvent={handleJoyrideEvent}
        locale={{ back: "Back", next: "Next", last: "Got it" }}
        options={{
          skipBeacon: true,
          targetWaitTimeout: GUIDED_TOUR_TARGET_WAIT_MS,
          overlayColor:
            "color-mix(in oklch, var(--background) 60%, transparent)",
          arrowColor: "var(--card)",
          backgroundColor: "var(--card)",
          width: 320,
        }}
        styles={{
          overlay: {
            opacity: isExiting ? 0 : 1,
            transition: `opacity ${GUIDED_TOUR_TRANSITION_MS}ms ease-out`,
          },
        }}
      />
    </GuidedTourMotionContext>
  );
}
