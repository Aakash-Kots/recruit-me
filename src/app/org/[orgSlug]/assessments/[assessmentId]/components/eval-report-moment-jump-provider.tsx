"use client";

import type { ReactNode } from "react";
import { useEvalReportUrlState } from "@/hooks/use-eval-report-url-state";
import { RecordingMomentJumpContext } from "@/hooks/use-recording-moment-jump";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type EvalReportMomentJumpProviderProps = {
  children: ReactNode;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** Points every Jump inside it at the report's evidence pane rather than the assessment page's Recording sheet. */
export function EvalReportMomentJumpProvider({
  children,
}: EvalReportMomentJumpProviderProps) {
  const { selectMoment } = useEvalReportUrlState();

  return (
    <RecordingMomentJumpContext value={selectMoment}>
      {children}
    </RecordingMomentJumpContext>
  );
}
