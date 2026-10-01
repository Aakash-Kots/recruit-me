"use client";

import { useRouter } from "next/navigation";
import { type ReactNode, useEffect, useState } from "react";
import { AssessmentRecordingHost } from "@/app/dashboard/(shell)/assessments/[assessmentId]/components/assessment-recording-host";
import { AssessmentProvisioningFeedContext } from "@/hooks/use-assessment-provisioning-feed";
import { CandidateAssessmentActionsContext } from "@/hooks/use-candidate-assessment-actions";
import { useTimedAssessmentDemoProvisioningFeed } from "@/hooks/use-timed-assessment-demo-provisioning-feed";
import { useTimedAssessmentDemoRecorder } from "@/hooks/use-timed-assessment-demo-recorder";
import {
  TIMED_ASSESSMENT_DEMO_ACTION_LATENCY_MS,
  TIMED_ASSESSMENT_DEMO_COLLECTION_DELAY_MS,
  TIMED_ASSESSMENT_DEMO_SUBMIT_HANDOFF_MS,
} from "@/lib/constants/timed-assessment-demo";
import {
  TimedAssessmentDemoStage,
  TimedAssessmentDemoTimeLeft,
} from "@/lib/enums/timed-assessment-demo";
import { buildTimedAssessmentDemoHref } from "@/lib/helpers/timed-assessment-demo/build-timed-assessment-demo-href";
import type { ActionResult } from "@/lib/types/api";
import type {
  AssessmentCandidateDetail,
  CandidateAssessmentActions,
} from "@/lib/types/assessments";
import type { TimedAssessmentDemoScenario } from "@/lib/types/timed-assessment-demo";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type TimedAssessmentDemoSessionProps = {
  scenario: TimedAssessmentDemoScenario;
  detail: AssessmentCandidateDetail;
  /** The server's clock when it rendered, which the fixture's dates hang off. */
  serverNow: Date;
  children: ReactNode;
};

type MoveToStageInput = {
  stage: TimedAssessmentDemoStage;
  timeLeft: TimedAssessmentDemoTimeLeft;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// The recorder sits above the keyed host, so its take survives Start while a newly
// picked stage or time left still reaches the host as a fresh attempt.
/** Stands fake actions, a fake recorder, and a fake setup feed in for the server's, so the demo's own buttons walk the flow. */
export function TimedAssessmentDemoSession({
  scenario,
  detail,
  serverNow,
  children,
}: TimedAssessmentDemoSessionProps) {
  const router = useRouter();
  // Read once, as the real session does: a later render's clock would shift the take.
  const [serverClockOffsetMs] = useState(
    () => serverNow.getTime() - Date.now(),
  );
  const recorder = useTimedAssessmentDemoRecorder({ serverClockOffsetMs });
  const collectAtMs =
    scenario.stage === TimedAssessmentDemoStage.InProgress &&
    detail.dueAt !== null
      ? detail.dueAt.getTime() + TIMED_ASSESSMENT_DEMO_COLLECTION_DELAY_MS
      : null;

  // The callers refresh the route on success; the push has already queued ahead
  // of that refresh, so it renders the next stage's fixture.
  async function moveToStage<T>(
    { stage, timeLeft }: MoveToStageInput,
    data: T,
  ): Promise<ActionResult<T>> {
    await new Promise((resolve) =>
      window.setTimeout(resolve, TIMED_ASSESSMENT_DEMO_ACTION_LATENCY_MS),
    );
    router.push(buildTimedAssessmentDemoHref({ ...scenario, stage, timeLeft }));
    return { ok: true, data };
  }

  const actions: CandidateAssessmentActions = {
    acceptInvitation: () =>
      moveToStage(
        {
          stage: TimedAssessmentDemoStage.SettingUpRepository,
          timeLeft: scenario.timeLeft,
        },
        null,
      ),
    declineInvitation: () =>
      moveToStage(
        {
          stage: TimedAssessmentDemoStage.Declined,
          timeLeft: scenario.timeLeft,
        },
        null,
      ),
    retryProvisioning: () =>
      moveToStage(
        {
          stage: TimedAssessmentDemoStage.SettingUpRepository,
          timeLeft: scenario.timeLeft,
        },
        null,
      ),
    confirmGithubInvite: () =>
      moveToStage(
        { stage: TimedAssessmentDemoStage.Ready, timeLeft: scenario.timeLeft },
        true,
      ),
    startTimed: () =>
      moveToStage(
        {
          stage: TimedAssessmentDemoStage.InProgress,
          timeLeft: TimedAssessmentDemoTimeLeft.Full,
        },
        null,
      ),
    // Answers like the others, but moves on only once the submission scene has played.
    submitWork: async () => {
      await new Promise((resolve) =>
        window.setTimeout(resolve, TIMED_ASSESSMENT_DEMO_ACTION_LATENCY_MS),
      );
      window.setTimeout(
        () =>
          router.push(
            buildTimedAssessmentDemoHref({
              ...scenario,
              stage: TimedAssessmentDemoStage.Submitted,
            }),
          ),
        TIMED_ASSESSMENT_DEMO_SUBMIT_HANDOFF_MS,
      );
      return { ok: true, data: null };
    },
  };

  // The external system is the wall clock: the real collection job lands a few
  // seconds after time-up, so the demo moves to the time's-up receipt then too.
  const timeExpiredHref = buildTimedAssessmentDemoHref({
    ...scenario,
    stage: TimedAssessmentDemoStage.TimeExpired,
  });
  useEffect(() => {
    if (collectAtMs === null) return;
    const timeoutId = window.setTimeout(
      () => router.push(timeExpiredHref),
      Math.max(0, collectAtMs - (Date.now() + serverClockOffsetMs)),
    );
    return () => window.clearTimeout(timeoutId);
  }, [collectAtMs, router, serverClockOffsetMs, timeExpiredHref]);

  return (
    <CandidateAssessmentActionsContext value={actions}>
      <AssessmentProvisioningFeedContext
        value={useTimedAssessmentDemoProvisioningFeed}
      >
        <AssessmentRecordingHost
          key={`${scenario.stage}:${scenario.timeLeft}`}
          assessmentId={detail.id}
          kind={detail.kind}
          status={detail.status}
          isRecordingRequired={detail.isScreenRecorded}
          dueAt={detail.dueAt}
          serverNow={serverNow}
          serverClockOffsetMs={serverClockOffsetMs}
          recorder={recorder}
        >
          {children}
        </AssessmentRecordingHost>
      </AssessmentProvisioningFeedContext>
    </CandidateAssessmentActionsContext>
  );
}
