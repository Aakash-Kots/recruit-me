"use client";

import { useRefreshWhileLive } from "@/hooks/use-refresh-while-live";
import { EVAL_REPORT_LIVE_REFRESH_MS } from "@/lib/constants/assessment-evals";

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Mounted only while the run is queued or judging; the refresh that brings the
// settled run unmounts it, which stops the polling.
/** Refreshes an eval report on an interval until its run settles. */
export function EvalReportLiveRefresh() {
  useRefreshWhileLive({ isLive: true, intervalMs: EVAL_REPORT_LIVE_REFRESH_MS });

  return null;
}
