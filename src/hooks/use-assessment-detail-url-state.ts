"use client";

import { useSearchParams } from "next/navigation";
import {
  ASSESSMENT_DETAIL_SECTION_PARAM,
  ASSESSMENT_EVIDENCE_ANCHOR_WAIT_FRAMES,
  ASSESSMENT_EVIDENCE_TAB_PARAM,
} from "@/lib/constants/assessments";
import {
  AssessmentDetailSection,
  AssessmentEvidenceTab,
} from "@/lib/enums/assessments";
import { scrollToElementWhenRendered } from "@/lib/helpers/common/scroll-to-element-when-rendered";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

/** Where "show evidence" lands: a tab to open, and an element in it to scroll to. */
type ShowEvidenceInput = {
  tab: AssessmentEvidenceTab;
  anchor: string;
};

/** The URL a change writes: the open evidence tab and side sheet, and a fragment to land on. */
type DetailLocation = {
  tab: AssessmentEvidenceTab | null;
  section: AssessmentDetailSection | null;
  anchor: string | null;
};

type UseAssessmentDetailUrlStateResult = {
  /** The tab the URL names, or null to open the first one. */
  evidenceTab: AssessmentEvidenceTab | null;
  /** The answer card open in the side sheet, or null when it is closed. */
  openSection: AssessmentDetailSection | null;
  /** Closes any sheet, opens the tab, and scrolls to the anchor once it renders. */
  showEvidence: (input: ShowEvidenceInput) => void;
  selectEvidenceTab: (tab: AssessmentEvidenceTab) => void;
  showSection: (section: AssessmentDetailSection) => void;
  closeSection: () => void;
};

// /////////////////////////////////////////////
/* Hook */
// /////////////////////////////////////////////

// Native history calls keep useSearchParams in sync without a server round trip,
// so deep links work and Back closes a sheet it opened.
/** Read and change the assessment detail page's open evidence tab and side sheet. */
export function useAssessmentDetailUrlState(): UseAssessmentDetailUrlStateResult {
  const searchParams = useSearchParams();
  const tabParam = searchParams.get(ASSESSMENT_EVIDENCE_TAB_PARAM);
  const evidenceTab =
    Object.values(AssessmentEvidenceTab).find((tab) => tab === tabParam) ??
    null;
  const sectionParam = searchParams.get(ASSESSMENT_DETAIL_SECTION_PARAM);
  const openSection =
    Object.values(AssessmentDetailSection).find(
      (section) => section === sectionParam,
    ) ?? null;

  // Only this page's own params change; anything else on the URL rides along.
  function buildHref({ tab, section, anchor }: DetailLocation) {
    const keptEntries = [...searchParams.entries()].filter(
      ([key]) =>
        key !== ASSESSMENT_EVIDENCE_TAB_PARAM &&
        key !== ASSESSMENT_DETAIL_SECTION_PARAM,
    );
    const query = new URLSearchParams([
      ...keptEntries,
      ...(tab === null ? [] : [[ASSESSMENT_EVIDENCE_TAB_PARAM, tab]]),
      ...(section === null ? [] : [[ASSESSMENT_DETAIL_SECTION_PARAM, section]]),
    ]).toString();
    return `${window.location.pathname}${query === "" ? "" : `?${query}`}${anchor === null ? "" : `#${anchor}`}`;
  }

  // Opening a sheet pushes, so Back closes it; everything else replaces, so Back
  // after a close or a tab change does not replay it.
  return {
    evidenceTab,
    openSection,
    showEvidence: ({ tab, anchor }) => {
      window.history.replaceState(
        null,
        "",
        buildHref({ tab, section: null, anchor }),
      );
      scrollToElementWhenRendered({
        elementId: anchor,
        maxFrames: ASSESSMENT_EVIDENCE_ANCHOR_WAIT_FRAMES,
      });
    },
    selectEvidenceTab: (tab) =>
      window.history.replaceState(
        null,
        "",
        buildHref({ tab, section: openSection, anchor: null }),
      ),
    showSection: (section) =>
      window.history.pushState(
        null,
        "",
        buildHref({ tab: evidenceTab, section, anchor: null }),
      ),
    closeSection: () =>
      window.history.replaceState(
        null,
        "",
        buildHref({ tab: evidenceTab, section: null, anchor: null }),
      ),
  };
}
