import { AssessmentEvalRunStatus } from "@/lib/enums/assessment-evals";
import { areEvalUpstreamsSettled } from "@/lib/helpers/assessment-evals/are-eval-upstreams-settled";
import type {
  EvalChainRun,
  ListRequestableEvalRunsInput,
} from "@/lib/types/assessment-evals";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Requesting a run twice is harmless, since its event id is keyed on run and
// attempt, so this lists every open pending run rather than only new ones.
/** A submitted head's pending runs whose upstreams have all settled. */
export function listRequestableEvalRuns({
  evals,
  runs,
}: ListRequestableEvalRunsInput): EvalChainRun[] {
  return runs.filter(
    (run) =>
      run.status === AssessmentEvalRunStatus.Pending &&
      areEvalUpstreamsSettled({ eval: run.eval, enabledEvals: evals, runs }),
  );
}
