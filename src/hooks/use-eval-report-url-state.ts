"use client";

import { useSearchParams } from "next/navigation";
import { EVAL_REPORT_EVIDENCE_PARAM } from "@/lib/constants/assessment-evals";
import {
  ASSESSMENT_DETAIL_SECTION_PARAM,
  ASSESSMENT_EVAL_PARAM,
  ASSESSMENT_RECORDING_AT_PARAM,
} from "@/lib/constants/assessments";
import { AssessmentEval } from "@/lib/enums/assessment-evals";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

/** What the URL says about the inspector: the eval it shows, and the citation its evidence pane shows. */
type EvalReportLocation = {
  eval: AssessmentEval | null;
  evidenceId: string | null;
};

type UseEvalReportUrlStateResult = {
  /** The eval the inspector is open on, or null when it is closed. */
  openEval: AssessmentEval | null;
  /** Opens the inspector on an eval, or switches it there, with the evidence pane on its default. */
  showEval: (assessmentEval: AssessmentEval) => void;
  closeEval: () => void;
  /** The citation the URL asks the evidence pane to show, or null to show its default. */
  selectedEvidenceId: string | null;
  selectEvidence: (evidenceId: string) => void;
  clearSelection: () => void;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// Every param the inspector writes; the section sheet's params go too, so the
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
/** Read and change which eval the inspector shows, and which citation its evidence pane shows. */
export function useEvalReportUrlState(): UseEvalReportUrlStateResult {
  const searchParams = useSearchParams();
  const evalParam = searchParams.get(ASSESSMENT_EVAL_PARAM);
  const openEval =
    Object.values(AssessmentEval).find((entry) => entry === evalParam) ?? null;
  const selectedEvidenceId = searchParams.get(EVAL_REPORT_EVIDENCE_PARAM);

  function buildHref({
    eval: nextEval,
    evidenceId: nextEvidenceId,
  }: EvalReportLocation) {
    const keptEntries = [...searchParams.entries()].filter(
      ([key]) => !OWNED_PARAMS.includes(key),
    );
    const query = new URLSearchParams([
      ...keptEntries,
      ...(nextEval === null ? [] : [[ASSESSMENT_EVAL_PARAM, nextEval]]),
      ...(nextEvidenceId === null
        ? []
        : [[EVAL_REPORT_EVIDENCE_PARAM, nextEvidenceId]]),
    ]).toString();
    return `${window.location.pathname}${query === "" ? "" : `?${query}`}`;
  }

  function replaceSelection(nextEvidenceId: string | null) {
    window.history.replaceState(
      null,
      "",
      buildHref({ eval: openEval, evidenceId: nextEvidenceId }),
    );
  }

  return {
    openEval,
    showEval: (nextEval) => {
      const href = buildHref({ eval: nextEval, evidenceId: null });
      if (openEval === null) window.history.pushState(null, "", href);
      else window.history.replaceState(null, "", href);
    },
    closeEval: () =>
      window.history.replaceState(
        null,
        "",
        buildHref({ eval: null, evidenceId: null }),
      ),
    selectedEvidenceId,
    selectEvidence: replaceSelection,
    clearSelection: () => replaceSelection(null),
  };
}
