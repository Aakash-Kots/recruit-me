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
import { AssessmentEval } from "@/lib/enums/assessment-evals";
import { EvalIncidentFilter } from "@/lib/enums/eval-incidents";
import { toEvalIncidentFilter } from "@/lib/helpers/eval-incidents/steering-report";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

/** What the URL says about the inspector: the eval it shows, the citation its evidence pane shows, and the incident filter. */
type EvalReportLocation = {
  eval: AssessmentEval | null;
  evidenceId: string | null;
  incidentFilter: EvalIncidentFilter;
};

type UseEvalReportUrlStateResult = {
  /** The eval the inspector is open on, or null when it is closed. */
  openEval: AssessmentEval | null;
  /** Opens the inspector on an eval, or switches it there, with the evidence pane on the given citation or its default. */
  showEval: (assessmentEval: AssessmentEval, evidenceId?: string) => void;
  closeEval: () => void;
  /** The citation the URL asks the evidence pane to show, or null to show its default. */
  selectedEvidenceId: string | null;
  selectEvidence: (evidenceId: string) => void;
  clearSelection: () => void;
  /** Which outcome the Steering incident list is narrowed to. */
  incidentFilter: EvalIncidentFilter;
  setIncidentFilter: (filter: EvalIncidentFilter) => void;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// Every param the inspector writes; the section sheet's params go too, so the
// inspector and a side sheet are never open at once.
const OWNED_PARAMS: readonly string[] = [
  ASSESSMENT_EVAL_PARAM,
  EVAL_REPORT_EVIDENCE_PARAM,
  EVAL_REPORT_INCIDENT_FILTER_PARAM,
  ASSESSMENT_RECORDING_AT_PARAM,
  ASSESSMENT_DETAIL_SECTION_PARAM,
];

// /////////////////////////////////////////////
/* Hook */
// /////////////////////////////////////////////

// Opening pushes, so Back closes the inspector; switching evals, picking
// evidence and filtering replace, so Back never steps through every click.
/** Read and change which eval the inspector shows, which citation its evidence pane shows, and how its incidents are filtered. */
export function useEvalReportUrlState(): UseEvalReportUrlStateResult {
  const searchParams = useSearchParams();
  const evalParam = searchParams.get(ASSESSMENT_EVAL_PARAM);
  const openEval =
    Object.values(AssessmentEval).find((entry) => entry === evalParam) ?? null;
  const selectedEvidenceId = searchParams.get(EVAL_REPORT_EVIDENCE_PARAM);
  const incidentFilter = toEvalIncidentFilter(
    searchParams.get(EVAL_REPORT_INCIDENT_FILTER_PARAM),
  );

  function buildHref({
    eval: nextEval,
    evidenceId: nextEvidenceId,
    incidentFilter: nextFilter,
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
      ...(nextFilter === EvalIncidentFilter.All
        ? []
        : [[EVAL_REPORT_INCIDENT_FILTER_PARAM, nextFilter]]),
    ]).toString();
    return `${window.location.pathname}${query === "" ? "" : `?${query}`}`;
  }

  function replaceLocation(location: EvalReportLocation) {
    window.history.replaceState(null, "", buildHref(location));
  }

  function replaceSelection(nextEvidenceId: string | null) {
    replaceLocation({
      eval: openEval,
      evidenceId: nextEvidenceId,
      incidentFilter,
    });
  }

  return {
    openEval,
    showEval: (nextEval, evidenceId) => {
      const href = buildHref({
        eval: nextEval,
        evidenceId: evidenceId ?? null,
        incidentFilter: EvalIncidentFilter.All,
      });
      if (openEval === null) window.history.pushState(null, "", href);
      else window.history.replaceState(null, "", href);
    },
    closeEval: () =>
      replaceLocation({
        eval: null,
        evidenceId: null,
        incidentFilter: EvalIncidentFilter.All,
      }),
    selectedEvidenceId,
    selectEvidence: replaceSelection,
    clearSelection: () => replaceSelection(null),
    incidentFilter,
    setIncidentFilter: (nextFilter) =>
      replaceLocation({
        eval: openEval,
        evidenceId: selectedEvidenceId,
        incidentFilter: nextFilter,
      }),
  };
}
