"use client";

import { ArrowRight } from "@phosphor-icons/react";
import type { ReactNode } from "react";
import { useAssessmentDetailUrlState } from "@/hooks/use-assessment-detail-url-state";
import type {
  AssessmentDetailSection,
  AssessmentEvidenceTab,
} from "@/lib/enums/assessments";
import { Button } from "@/shadcn-components/button";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type EvidenceLinkProps = {
  tab: AssessmentEvidenceTab;
  /** An element id inside that tab to scroll to once it shows. */
  anchor: string;
  children: ReactNode;
};

type SectionSheetButtonProps = {
  section: AssessmentDetailSection;
  children: ReactNode;
};

type SectionDetailsLinkProps = {
  section: AssessmentDetailSection;
  /** Names the section for screen readers, since every card's link reads "Details". */
  label: string;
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

/** A button, such as Score, that opens one answer card's side sheet. */
export function SectionSheetButton({
  section,
  children,
}: SectionSheetButtonProps) {
  const { showSection } = useAssessmentDetailUrlState();

  return (
    <Button
      size="sm"
      className="cursor-pointer"
      onClick={() => showSection(section)}
    >
      {children}
    </Button>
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
