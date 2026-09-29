"use client";

import { useSearchParams } from "next/navigation";
import {
  ASSESSMENT_DETAIL_SECTION_PARAM,
  ASSESSMENT_EVAL_PARAM,
  ASSESSMENT_EVIDENCE_ANCHOR_WAIT_FRAMES,
  ASSESSMENT_EVIDENCE_SECTION_ID,
  ASSESSMENT_EVIDENCE_TAB_PARAM,
  ASSESSMENT_RECORDING_AT_PARAM,
} from "@/lib/constants/assessments";
import { AssessmentEval } from "@/lib/enums/assessment-evals";
import {
  AssessmentDetailSection,
  AssessmentEvidenceTab,
} from "@/lib/enums/assessments";
import { parseRecordingAtParam } from "@/lib/helpers/assessment-recordings/parse-recording-at-param";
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
  /** The instant the Recording sheet opens at; written only beside the recording section. */
  recordingAt: Date | null;
  anchor: string | null;
};

type UseAssessmentDetailUrlStateResult = {
  /** The tab the URL names, or null to open the first one. */
  evidenceTab: AssessmentEvidenceTab | null;
  /** The answer card open in the side sheet, or null when it is closed. */
  openSection: AssessmentDetailSection | null;
  /** The eval whose sheet is open, or null unless the evals section is. */
  openEval: AssessmentEval | null;
  /** The instant the Recording sheet was asked to open at, or null unless it is open. */
  recordingAt: Date | null;
  /** Closes any sheet, opens the tab, and scrolls to the anchor once it renders. */
  showEvidence: (input: ShowEvidenceInput) => void;
  selectEvidenceTab: (tab: AssessmentEvidenceTab) => void;
  showSection: (section: AssessmentDetailSection) => void;
  showEval: (assessmentEval: AssessmentEval) => void;
  /** Swaps any open sheet for the Recording sheet, playing from the instant. */
  showRecordingAt: (at: Date) => void;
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
  const recordingAt =
    openSection === AssessmentDetailSection.Recording
      ? parseRecordingAtParam(searchParams.get(ASSESSMENT_RECORDING_AT_PARAM))
      : null;

  // Only this page's own params change; anything else on the URL rides along.
  function buildHref({
    tab,
    section,
    eval: assessmentEval,
    recordingAt: requestedAt,
    anchor,
  }: DetailLocation) {
    const keptEntries = [...searchParams.entries()].filter(
      ([key]) =>
        key !== ASSESSMENT_EVIDENCE_TAB_PARAM &&
        key !== ASSESSMENT_DETAIL_SECTION_PARAM &&
        key !== ASSESSMENT_EVAL_PARAM &&
        key !== ASSESSMENT_RECORDING_AT_PARAM,
    );
    const query = new URLSearchParams([
      ...keptEntries,
      ...(tab === null ? [] : [[ASSESSMENT_EVIDENCE_TAB_PARAM, tab]]),
      ...(section === null ? [] : [[ASSESSMENT_DETAIL_SECTION_PARAM, section]]),
      ...(assessmentEval === null
        ? []
        : [[ASSESSMENT_EVAL_PARAM, assessmentEval]]),
      ...(requestedAt === null
        ? []
        : [[ASSESSMENT_RECORDING_AT_PARAM, requestedAt.toISOString()]]),
    ]).toString();
    return `${window.location.pathname}${query === "" ? "" : `?${query}`}${anchor === null ? "" : `#${anchor}`}`;
  }

  // Opening a sheet pushes, so Back closes it; everything else replaces, so Back
  // after a close or a tab change does not replay it.
  return {
    evidenceTab,
    openSection,
    openEval,
    recordingAt,
    showEvidence: ({ tab, anchor }) => {
      window.history.replaceState(
        null,
        "",
        buildHref({ tab, section: null, eval: null, recordingAt: null, anchor }),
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
          recordingAt,
          anchor: null,
        }),
      ),
    showSection: (section) =>
      window.history.pushState(
        null,
        "",
        buildHref({
          tab: evidenceTab,
          section,
          eval: null,
          recordingAt: null,
          anchor: null,
        }),
      ),
    showEval: (assessmentEval) =>
      window.history.pushState(
        null,
        "",
        buildHref({
          tab: evidenceTab,
          section: AssessmentDetailSection.Evals,
          eval: assessmentEval,
          recordingAt: null,
          anchor: null,
        }),
      ),
    showRecordingAt: (at) =>
      window.history.pushState(
        null,
        "",
        buildHref({
          tab: evidenceTab,
          section: AssessmentDetailSection.Recording,
          eval: null,
          recordingAt: at,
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
          recordingAt: null,
          anchor: null,
        }),
      ),
  };
}
