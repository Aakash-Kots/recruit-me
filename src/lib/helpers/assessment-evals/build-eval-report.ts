import { rankEvalConcerns, rankEvalStrengths } from "@/lib/helpers/assessment-evals/rank-eval-findings";
import { splitLeadSentence } from "@/lib/helpers/assessment-evals/split-lead-sentence";
import type {
  AssessmentEvalCitationView,
  CompletedEvalRunView,
  EvalReport,
  EvalReportEvidence,
  EvalReportFinding,
  RankedEvalClaim,
} from "@/lib/types/assessment-evals";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ToReportEvidenceInput = {
  prefix: string;
  citations: readonly AssessmentEvalCitationView[];
  context: string;
};

type ToReportFindingsInput = {
  ranked: readonly RankedEvalClaim[];
  /** `c` for concerns, `s` for strengths. */
  prefix: string;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function toReportEvidence({ prefix, citations, context }: ToReportEvidenceInput): EvalReportEvidence[] {
  return citations.map((citation, index) => ({ id: `${prefix}.${index}`, citation, context }));
}

// Ids key off the judge's position, not the ranked one, so a link to a
// citation still lands on it if a later ranking change reorders the list.
function toReportFindings({ ranked, prefix }: ToReportFindingsInput): EvalReportFinding[] {
  return ranked.map(({ position, claim }) => ({
    position,
    text: claim.text,
    evidence: toReportEvidence({
      prefix: `${prefix}.${position}`,
      citations: claim.citations,
      context: claim.text,
    }),
  }));
}

/** Lay a completed run out as a report: its verdict, dimensions with takeaways, ranked findings and evidence ids. */
export function buildEvalReport(run: CompletedEvalRunView): EvalReport {
  const dimensions = run.dimensions.map((dimension) => ({
    dimension,
    rationale: splitLeadSentence(dimension.rationale),
    evidence: toReportEvidence({
      prefix: `d.${dimension.key}`,
      citations: dimension.citations,
      context: dimension.label,
    }),
  }));
  const concerns = toReportFindings({
    ranked: rankEvalConcerns({ claims: run.concerns, dimensions: run.dimensions }),
    prefix: "c",
  });
  const strengths = toReportFindings({
    ranked: rankEvalStrengths({ claims: run.strengths, dimensions: run.dimensions }),
    prefix: "s",
  });

  return {
    verdict: splitLeadSentence(run.summary),
    dimensions,
    concerns,
    strengths,
    evidence: [...concerns, ...dimensions, ...strengths].flatMap((entry) => entry.evidence),
  };
}
