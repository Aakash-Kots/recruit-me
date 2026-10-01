import { Path, Phone } from "@phosphor-icons/react/ssr";
import { AssessmentAnswerCardReveal } from "@/app/org/[orgSlug]/assessments/[assessmentId]/components/assessment-answer-card-reveal";
import { AssessmentRecordingDetail } from "@/app/org/[orgSlug]/assessments/[assessmentId]/components/assessment-recording-detail";
import { AssessmentRecordingCard } from "@/app/org/[orgSlug]/assessments/[assessmentId]/components/assessment-recording-section";
import { AssessmentSectionSheet } from "@/app/org/[orgSlug]/assessments/[assessmentId]/components/assessment-section-sheet";
import {
  AssessmentAnswerCardVariant,
  AssessmentDetailSection,
} from "@/lib/enums/assessments";
import { readWorkSessionRecording } from "@/lib/helpers/assessment-recordings/read-work-session-recording";
import type { AssessmentRecordingPlayback } from "@/lib/types/assessment-recordings";
import type { AssessmentBusinessDetail } from "@/lib/types/assessments";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type SimulationAttemptBodyProps = {
  organizationId: string;
  detail: AssessmentBusinessDetail;
  recordingPromise: Promise<AssessmentRecordingPlayback | null>;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// The recording is the screen, the camera and the call audio, so a reviewer sees
// what the candidate saw and who was speaking. Nothing here is sent to a model.
/** A job simulation's answer board: its recording card, opening a sheet with the replay. */
export async function SimulationAttemptBody({
  organizationId,
  detail,
  recordingPromise,
}: SimulationAttemptBodyProps) {
  const recording = await recordingPromise;
  const { gaps, reading } = readWorkSessionRecording({
    status: detail.status,
    startedAt: detail.milestones.startedAt,
    submittedAt: detail.milestones.submittedAt,
    recording,
    now: new Date(),
  });

  return (
    <section
      aria-labelledby="simulation-attempt-heading"
      className="flex flex-col gap-3"
    >
      <h2
        id="simulation-attempt-heading"
        className="flex items-center gap-2 text-sm font-medium"
      >
        <Path aria-hidden className="text-muted-foreground size-4 shrink-0" />
        The attempt
      </h2>
      {detail.isRecordingRequired ? (
        <AssessmentAnswerCardReveal position={0} isFullWidth>
          <AssessmentRecordingCard
            reading={reading}
            gaps={gaps}
            displayTimeZone={detail.displayTimeZone}
          />
        </AssessmentAnswerCardReveal>
      ) : null}
      <p className="text-muted-foreground flex items-center gap-2 text-sm">
        <Phone aria-hidden className="size-4 shrink-0" />
        The call&apos;s transcript and evaluation will show here once simulation
        calls run.
      </p>
      <AssessmentSectionSheet
        panels={
          recording === null ||
          reading.variant === AssessmentAnswerCardVariant.Pending
            ? []
            : [
                {
                  section: AssessmentDetailSection.Recording,
                  content: (
                    <AssessmentRecordingDetail
                      organizationId={organizationId}
                      assessmentId={detail.id}
                      playback={recording}
                      reading={reading}
                      markers={[]}
                      gaps={gaps}
                      displayTimeZone={detail.displayTimeZone}
                    />
                  ),
                },
              ]
        }
      />
    </section>
  );
}
