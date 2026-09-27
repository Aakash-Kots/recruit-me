"use client";

import { ArrowClockwise } from "@phosphor-icons/react";
import { useRouter } from "next/navigation";
import { type ReactNode, useOptimistic, useState, useTransition } from "react";
import { rerunWorkspaceAssessmentEval } from "@/app/org/[orgSlug]/actions";
import { EvalRerunContext, useEvalRerun } from "@/hooks/use-eval-rerun";
import type { AssessmentEval } from "@/lib/enums/assessment-evals";
import { Button } from "@/shadcn-components/button";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type EvalRerunProviderProps = {
  organizationId: string;
  assessmentId: string;
  children: ReactNode;
};

type EvalRunSlotProps = {
  eval: AssessmentEval;
  /** The eval as the server last read it. */
  settled: ReactNode;
  /** The same eval drawn as queued, shown while its re-run request is in flight. */
  queued: ReactNode;
};

type RerunEvalButtonProps = {
  eval: AssessmentEval;
  label: string;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Held above the band and the sheets so a re-run queues its tile and its sheet
// together; errors live here too, since the button unmounts while its eval is queued.
/** Tracks re-runs in flight on the answer board and the errors of any that were refused. */
export function EvalRerunProvider({
  organizationId,
  assessmentId,
  children,
}: EvalRerunProviderProps) {
  const router = useRouter();
  const [, startTransition] = useTransition();
  const [queuedEvals, addQueuedEval] = useOptimistic<
    readonly AssessmentEval[],
    AssessmentEval
  >([], (current, assessmentEval) => [...current, assessmentEval]);
  const [rerunErrors, setRerunErrors] = useState<
    ReadonlyMap<AssessmentEval, string>
  >(new Map());

  function requestRerun(assessmentEval: AssessmentEval) {
    setRerunErrors(
      (current) =>
        new Map([...current].filter(([key]) => key !== assessmentEval)),
    );
    startTransition(async () => {
      addQueuedEval(assessmentEval);
      const result = await rerunWorkspaceAssessmentEval({
        organizationId,
        assessmentId,
        eval: assessmentEval,
      });
      if (!result.ok) {
        setRerunErrors(
          (current) =>
            new Map([...current, [assessmentEval, result.error.message]]),
        );
        return;
      }
      router.refresh();
    });
  }

  return (
    <EvalRerunContext value={{ queuedEvals, rerunErrors, requestRerun }}>
      {children}
    </EvalRerunContext>
  );
}

/** Shows an eval's queued rendering while its re-run is in flight, and its settled one otherwise. */
export function EvalRunSlot({
  eval: assessmentEval,
  settled,
  queued,
}: EvalRunSlotProps) {
  const { queuedEvals } = useEvalRerun();

  return queuedEvals.includes(assessmentEval) ? queued : settled;
}

/** A manager's button to re-run one eval, with the reason inline if the server refuses. */
export function RerunEvalButton({
  eval: assessmentEval,
  label,
}: RerunEvalButtonProps) {
  const { rerunErrors, requestRerun } = useEvalRerun();
  const errorMessage = rerunErrors.get(assessmentEval) ?? null;

  return (
    <div className="flex flex-col gap-2">
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="w-fit cursor-pointer"
        onClick={() => requestRerun(assessmentEval)}
      >
        <ArrowClockwise aria-hidden />
        {label}
      </Button>
      {errorMessage === null ? null : (
        <p role="alert" className="text-destructive text-sm">
          {errorMessage}
        </p>
      )}
    </div>
  );
}
