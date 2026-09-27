"use client";

import { useSearchParams } from "next/navigation";
import {
  ASSESSMENT_DETAIL_SECTION_PARAM,
  ASSESSMENT_EVAL_PARAM,
  ASSESSMENT_EVIDENCE_ANCHOR_WAIT_FRAMES,
  ASSESSMENT_EVIDENCE_SECTION_ID,
  ASSESSMENT_EVIDENCE_TAB_PARAM,
} from "@/lib/constants/assessments";
import { AssessmentEval } from "@/lib/enums/assessment-evals";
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
  /** A row inside the tab, or null to land on the evidence box itself. */
  anchor: string | null;
};

/** The URL a change writes: the open evidence tab and side sheet, and a fragment to land on. */
type DetailLocation = {
  tab: AssessmentEvidenceTab | null;
  section: AssessmentDetailSection | null;
  /** The eval whose sheet is open; written only beside the evals section. */
  eval: AssessmentEval | null;
  anchor: string | null;
};

type UseAssessmentDetailUrlStateResult = {
  /** The tab the URL names, or null to open the first one. */
  evidenceTab: AssessmentEvidenceTab | null;
  /** The answer card open in the side sheet, or null when it is closed. */
  openSection: AssessmentDetailSection | null;
  /** The eval whose sheet is open, or null unless the evals section is. */
  openEval: AssessmentEval | null;
  /** Closes any sheet, opens the tab, and scrolls to the anchor once it renders. */
  showEvidence: (input: ShowEvidenceInput) => void;
  selectEvidenceTab: (tab: AssessmentEvidenceTab) => void;
  showSection: (section: AssessmentDetailSection) => void;
  showEval: (assessmentEval: AssessmentEval) => void;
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
  const evalParam = searchParams.get(ASSESSMENT_EVAL_PARAM);
  const openEval =
    openSection === AssessmentDetailSection.Evals
      ? (Object.values(AssessmentEval).find((entry) => entry === evalParam) ??
        null)
      : null;

  // Only this page's own params change; anything else on the URL rides along.
  function buildHref({
    tab,
    section,
    eval: assessmentEval,
    anchor,
  }: DetailLocation) {
    const keptEntries = [...searchParams.entries()].filter(
      ([key]) =>
        key !== ASSESSMENT_EVIDENCE_TAB_PARAM &&
        key !== ASSESSMENT_DETAIL_SECTION_PARAM &&
        key !== ASSESSMENT_EVAL_PARAM,
    );
    const query = new URLSearchParams([
      ...keptEntries,
      ...(tab === null ? [] : [[ASSESSMENT_EVIDENCE_TAB_PARAM, tab]]),
      ...(section === null ? [] : [[ASSESSMENT_DETAIL_SECTION_PARAM, section]]),
      ...(assessmentEval === null
        ? []
        : [[ASSESSMENT_EVAL_PARAM, assessmentEval]]),
    ]).toString();
    return `${window.location.pathname}${query === "" ? "" : `?${query}`}${anchor === null ? "" : `#${anchor}`}`;
  }

  // Opening a sheet pushes, so Back closes it; everything else replaces, so Back
  // after a close or a tab change does not replay it.
  return {
    evidenceTab,
    openSection,
    openEval,
    showEvidence: ({ tab, anchor }) => {
      window.history.replaceState(
        null,
        "",
        buildHref({ tab, section: null, eval: null, anchor }),
      );
      scrollToElementWhenRendered({
        elementId: anchor ?? ASSESSMENT_EVIDENCE_SECTION_ID,
        maxFrames: ASSESSMENT_EVIDENCE_ANCHOR_WAIT_FRAMES,
      });
    },
    selectEvidenceTab: (tab) =>
      window.history.replaceState(
        null,
        "",
        buildHref({
          tab,
          section: openSection,
          eval: openEval,
          anchor: null,
        }),
      ),
    showSection: (section) =>
      window.history.pushState(
        null,
        "",
        buildHref({ tab: evidenceTab, section, eval: null, anchor: null }),
      ),
    showEval: (assessmentEval) =>
      window.history.pushState(
        null,
        "",
        buildHref({
          tab: evidenceTab,
          section: AssessmentDetailSection.Evals,
          eval: assessmentEval,
          anchor: null,
        }),
      ),
    closeSection: () =>
      window.history.replaceState(
        null,
        "",
        buildHref({
          tab: evidenceTab,
          section: null,
          eval: null,
          anchor: null,
        }),
      ),
  };
}
