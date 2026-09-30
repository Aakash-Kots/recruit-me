"use client";

import { ArrowRight } from "@phosphor-icons/react";
import type { ReactNode } from "react";
import { useAssessmentDetailUrlState } from "@/hooks/use-assessment-detail-url-state";
import { useEvalReportUrlState } from "@/hooks/use-eval-report-url-state";
import type { AssessmentEval } from "@/lib/enums/assessment-evals";
import type { AssessmentDetailSection } from "@/lib/enums/assessments";
import type { TourTarget } from "@/lib/enums/onboarding";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type SectionDetailsLinkProps = {
  section: AssessmentDetailSection;
  /** Names the section for screen readers, since every card's link reads "Details". */
  label: string;
};

type EvalTileButtonProps = {
  eval: AssessmentEval;
  /** The tile's full spoken name, since its visible text is split across a meter and lines. */
  accessibleName: string;
  /** Marks the tile a guided tour spotlights. */
  tourTarget?: TourTarget;
  children: ReactNode;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** The quiet "Details →" link in an answer card's footer that opens its side sheet. */
export function SectionDetailsLink({
  section,
  label,
}: SectionDetailsLinkProps) {
  const { showSection } = useAssessmentDetailUrlState();

  return (
    <button
      type="button"
      onClick={() => showSection(section)}
      className="text-muted-foreground hover:text-foreground group/details inline-flex cursor-pointer items-center gap-1 text-xs font-medium transition-colors"
    >
      Details
      <span className="sr-only"> for {label}</span>
      <ArrowRight
        aria-hidden
        className="size-3 transition-transform group-hover/details:translate-x-0.5"
      />
    </button>
  );
}

// The whole tile is one button so it never nests a second action; its content
// stays server-rendered and is passed through as children.
/** An eval tile on the overview, opening the inspector on that eval's report. */
export function EvalTileButton({
  eval: assessmentEval,
  accessibleName,
  tourTarget,
  children,
}: EvalTileButtonProps) {
  const { showEval } = useEvalReportUrlState();

  return (
    <button
      type="button"
      aria-label={accessibleName}
      data-tour={tourTarget}
      onClick={() => showEval(assessmentEval)}
      className="group/tile relative hover:border-foreground/20 hover:bg-muted/40 focus-visible:ring-ring/50 flex h-full w-full cursor-pointer flex-col gap-3 rounded-xl border p-4 text-left transition-colors outline-none focus-visible:ring-[3px]"
    >
      {children}
    </button>
  );
}
