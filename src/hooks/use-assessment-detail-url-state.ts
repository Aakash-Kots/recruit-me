"use client";

import { useSearchParams } from "next/navigation";
import {
  EVAL_REPORT_EVIDENCE_PARAM,
  EVAL_REPORT_INCIDENT_FILTER_PARAM,
} from "@/lib/constants/assessment-evals";
import {
  ASSESSMENT_DETAIL_SECTION_PARAM,
  ASSESSMENT_EVAL_PARAM,
  ASSESSMENT_RECORDING_AT_PARAM,
} from "@/lib/constants/assessments";
import { AssessmentDetailSection } from "@/lib/enums/assessments";
import { parseRecordingAtParam } from "@/lib/helpers/assessment-recordings/parse-recording-at-param";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

/** The URL a change writes: the open side sheet, and the instant a recording opens at. */
type DetailLocation = {
  section: AssessmentDetailSection | null;
  /** The instant the Recording sheet opens at; written only beside the recording section. */
  recordingAt: Date | null;
};

type UseAssessmentDetailUrlStateResult = {
  /** The answer card open in the side sheet, or null when it is closed. */
  openSection: AssessmentDetailSection | null;
  /** The instant the Recording sheet was asked to open at, or null unless it is open. */
  recordingAt: Date | null;
  showSection: (section: AssessmentDetailSection) => void;
  /** Opens the Recording sheet seeked to an instant, closing the eval inspector. */
  showRecordingAt: (at: Date) => void;
  closeSection: () => void;
};

// /////////////////////////////////////////////
/* Hook */
// /////////////////////////////////////////////

// Native history calls keep useSearchParams in sync without a server round trip,
// so deep links work and Back closes a sheet it opened.
/** Read and change the assessment detail page's open side sheet. */
export function useAssessmentDetailUrlState(): UseAssessmentDetailUrlStateResult {
  const searchParams = useSearchParams();
  const sectionParam = searchParams.get(ASSESSMENT_DETAIL_SECTION_PARAM);
  const openSection =
    Object.values(AssessmentDetailSection).find(
      (section) => section === sectionParam,
    ) ?? null;
  const recordingAt =
    openSection === AssessmentDetailSection.Recording
      ? parseRecordingAtParam(searchParams.get(ASSESSMENT_RECORDING_AT_PARAM))
      : null;

  // Only this page's own params change; anything else on the URL rides along.
  // The eval inspector's params go too, so a sheet and the inspector never stack.
  function buildHref({ section, recordingAt: requestedAt }: DetailLocation) {
    const keptEntries = [...searchParams.entries()].filter(
      ([key]) =>
        key !== ASSESSMENT_DETAIL_SECTION_PARAM &&
        key !== ASSESSMENT_RECORDING_AT_PARAM &&
        key !== ASSESSMENT_EVAL_PARAM &&
        key !== EVAL_REPORT_EVIDENCE_PARAM &&
        key !== EVAL_REPORT_INCIDENT_FILTER_PARAM,
    );
    const query = new URLSearchParams([
      ...keptEntries,
      ...(section === null ? [] : [[ASSESSMENT_DETAIL_SECTION_PARAM, section]]),
      ...(requestedAt === null
        ? []
        : [[ASSESSMENT_RECORDING_AT_PARAM, requestedAt.toISOString()]]),
    ]).toString();
    return `${window.location.pathname}${query === "" ? "" : `?${query}`}`;
  }

  // Opening a sheet pushes, so Back closes it; closing replaces, so Back after a
  // close does not replay it.
  return {
    openSection,
    recordingAt,
    showSection: (section) =>
      window.history.pushState(
        null,
        "",
        buildHref({ section, recordingAt: null }),
      ),
    showRecordingAt: (at) =>
      window.history.pushState(
        null,
        "",
        buildHref({
          section: AssessmentDetailSection.Recording,
          recordingAt: at,
        }),
      ),
    closeSection: () =>
      window.history.replaceState(
        null,
        "",
        buildHref({ section: null, recordingAt: null }),
      ),
  };
}
