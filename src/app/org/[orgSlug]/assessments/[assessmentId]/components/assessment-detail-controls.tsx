"use client";

import { ArrowRight } from "@phosphor-icons/react";
import type { ReactNode } from "react";
import { useAssessmentDetailUrlState } from "@/hooks/use-assessment-detail-url-state";
import type { AssessmentEval } from "@/lib/enums/assessment-evals";
import type {
  AssessmentDetailSection,
  AssessmentEvidenceTab,
} from "@/lib/enums/assessments";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type EvidenceLinkProps = {
  tab: AssessmentEvidenceTab;
  /** An element id inside that tab to scroll to once it shows, or null for the tab itself. */
  anchor: string | null;
  children: ReactNode;
};

type SectionDetailsLinkProps = {
  section: AssessmentDetailSection;
  /** Names the section for screen readers, since every card's link reads "Details". */
  label: string;
};

type EvalTileButtonProps = {
  eval: AssessmentEval;
  /** The tile's full spoken name, since its visible text is split across a meter and lines. */
  accessibleName: string;
  children: ReactNode;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** An inline link from a side sheet down into one tab of the evidence, optionally to a row in it. */
export function EvidenceLink({ tab, anchor, children }: EvidenceLinkProps) {
  const { showEvidence } = useAssessmentDetailUrlState();

  return (
    <button
      type="button"
      onClick={() => showEvidence({ tab, anchor })}
      className="text-muted-foreground hover:text-foreground w-fit cursor-pointer text-left transition-colors"
    >
      {children}
    </button>
  );
}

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
/** An eval tile in the band, opening that eval's side sheet. */
export function EvalTileButton({
  eval: assessmentEval,
  accessibleName,
  children,
}: EvalTileButtonProps) {
  const { showEval } = useAssessmentDetailUrlState();

  return (
    <button
      type="button"
      aria-label={accessibleName}
      onClick={() => showEval(assessmentEval)}
      className="hover:border-foreground/20 focus-visible:ring-ring/50 flex h-full w-full cursor-pointer flex-col gap-3 rounded-xl border p-4 text-left transition-colors focus-visible:ring-[3px] focus-visible:outline-none"
    >
      {children}
    </button>
  );
}
