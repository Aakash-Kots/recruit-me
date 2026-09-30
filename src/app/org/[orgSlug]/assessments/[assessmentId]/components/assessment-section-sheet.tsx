"use client";

import type { ReactNode } from "react";
import { useAssessmentDetailUrlState } from "@/hooks/use-assessment-detail-url-state";
import { ASSESSMENT_DETAIL_SECTION_LABELS } from "@/lib/constants/assessments";
import type { AssessmentDetailSection } from "@/lib/enums/assessments";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from "@/shadcn-components/sheet";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

/** One answer card's already-rendered detail; evals have their own report page instead. */
type SectionSheetPanel = {
  section: Exclude<AssessmentDetailSection, AssessmentDetailSection.Evals>;
  content: ReactNode;
};

type AssessmentSectionSheetProps = {
  /** Only sections with detail to show; a section missing here never opens. */
  panels: SectionSheetPanel[];
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// One sheet per panel rather than one sheet swapping content, so a closing sheet
// keeps its content through the slide-out instead of emptying mid-animation.
/** The side sheets behind the overview's answer cards, opened by the section search param. */
export function AssessmentSectionSheet({
  panels,
}: AssessmentSectionSheetProps) {
  const { openSection, closeSection } = useAssessmentDetailUrlState();

  return panels.map((panel) => (
    <Sheet
      key={panel.section}
      open={openSection === panel.section}
      onOpenChange={(isOpen) => {
        if (!isOpen) closeSection();
      }}
    >
      <SheetContent
        aria-describedby={undefined}
        className="w-full gap-0 sm:max-w-2xl"
      >
        <SheetHeader className="border-b px-6 py-4">
          <SheetTitle>{ASSESSMENT_DETAIL_SECTION_LABELS[panel.section]}</SheetTitle>
        </SheetHeader>
        <div className="flex flex-1 flex-col gap-7 overflow-y-auto px-6 py-5">
          {panel.content}
        </div>
      </SheetContent>
    </Sheet>
  ));
}
