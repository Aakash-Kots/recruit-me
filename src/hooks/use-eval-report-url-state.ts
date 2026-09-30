"use client";

import { useSearchParams } from "next/navigation";
import { EVAL_REPORT_EVIDENCE_PARAM } from "@/lib/constants/assessment-evals";
import {
  ASSESSMENT_DETAIL_SECTION_PARAM,
  ASSESSMENT_EVAL_PARAM,
  ASSESSMENT_RECORDING_AT_PARAM,
} from "@/lib/constants/assessments";
import { AssessmentEval } from "@/lib/enums/assessment-evals";
import { parseRecordingAtParam } from "@/lib/helpers/assessment-recordings/parse-recording-at-param";
import type { EvalReportSelection } from "@/lib/types/assessment-evals";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

/** What the URL says about the inspector: the eval it shows, and what its evidence pane shows. */
type EvalReportLocation = {
  eval: AssessmentEval | null;
  selection: EvalReportSelection | null;
};

type UseEvalReportUrlStateResult = {
  /** The eval the inspector is open on, or null when it is closed. */
  openEval: AssessmentEval | null;
  /** Opens the inspector on an eval, or switches it there, with the evidence pane on its default. */
  showEval: (assessmentEval: AssessmentEval) => void;
  closeEval: () => void;
  /** What the URL asks the evidence pane to show, or null to show its default. */
  selection: EvalReportSelection | null;
  selectEvidence: (evidenceId: string) => void;
  /** Shows the recording at an instant no citation names, from a timeline or decision row. */
  selectMoment: (at: Date) => void;
  clearSelection: () => void;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// Every param the inspector writes; the section sheet's param goes too, so the
// inspector and a side sheet are never open at once.
const OWNED_PARAMS: readonly string[] = [
  ASSESSMENT_EVAL_PARAM,
  EVAL_REPORT_EVIDENCE_PARAM,
  ASSESSMENT_RECORDING_AT_PARAM,
  ASSESSMENT_DETAIL_SECTION_PARAM,
];

// /////////////////////////////////////////////
/* Hook */
// /////////////////////////////////////////////

// Opening pushes, so Back closes the inspector; switching evals and picking
// evidence replace, so Back never steps through every tab or chip clicked.
/** Read and change which eval the inspector shows, and which citation or recording moment its evidence pane shows. */
export function useEvalReportUrlState(): UseEvalReportUrlStateResult {
  const searchParams = useSearchParams();
  const evalParam = searchParams.get(ASSESSMENT_EVAL_PARAM);
  const openEval =
    Object.values(AssessmentEval).find((entry) => entry === evalParam) ?? null;
  const evidenceId = searchParams.get(EVAL_REPORT_EVIDENCE_PARAM);
  const momentAt = parseRecordingAtParam(
    searchParams.get(ASSESSMENT_RECORDING_AT_PARAM),
  );
  const selection: EvalReportSelection | null =
    evidenceId !== null
      ? { evidenceId, momentAt: null }
      : momentAt !== null
        ? { evidenceId: null, momentAt }
        : null;

  function buildHref({
    eval: nextEval,
    selection: nextSelection,
  }: EvalReportLocation) {
    const keptEntries = [...searchParams.entries()].filter(
      ([key]) => !OWNED_PARAMS.includes(key),
    );
    const query = new URLSearchParams([
      ...keptEntries,
      ...(nextEval === null ? [] : [[ASSESSMENT_EVAL_PARAM, nextEval]]),
      ...(nextSelection === null || nextSelection.evidenceId === null
        ? []
        : [[EVAL_REPORT_EVIDENCE_PARAM, nextSelection.evidenceId]]),
      ...(nextSelection === null || nextSelection.momentAt === null
        ? []
        : [
            [
              ASSESSMENT_RECORDING_AT_PARAM,
              nextSelection.momentAt.toISOString(),
            ],
          ]),
    ]).toString();
    return `${window.location.pathname}${query === "" ? "" : `?${query}`}`;
  }

  function replaceSelection(next: EvalReportSelection | null) {
    window.history.replaceState(
      null,
      "",
      buildHref({ eval: openEval, selection: next }),
    );
  }

  return {
    openEval,
    showEval: (nextEval) => {
      const href = buildHref({ eval: nextEval, selection: null });
      if (openEval === null) window.history.pushState(null, "", href);
      else window.history.replaceState(null, "", href);
    },
    closeEval: () =>
      window.history.replaceState(
        null,
        "",
        buildHref({ eval: null, selection: null }),
      ),
    selection,
    selectEvidence: (nextEvidenceId) =>
      replaceSelection({ evidenceId: nextEvidenceId, momentAt: null }),
    selectMoment: (at) => replaceSelection({ evidenceId: null, momentAt: at }),
    clearSelection: () => replaceSelection(null),
  };
}
