"use client";

import { EvalReportRecording } from "@/app/org/[orgSlug]/assessments/[assessmentId]/components/eval-report-recording";
import { useEvalReportUrlState } from "@/hooks/use-eval-report-url-state";
import { useIsWideLayout } from "@/hooks/use-is-wide-layout";
import { TourTarget } from "@/lib/enums/onboarding";
import { formatRecordingOffset } from "@/lib/helpers/assessment-recordings/format-recording-offset";
import type { EvalEvidencePaneEntry } from "@/lib/types/assessment-evals";
import type { AssessmentRecordingPlayback } from "@/lib/types/assessment-recordings";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from "@/shadcn-components/sheet";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

/** The recording a moment plays from, with what signing its segment URLs needs. */
type EvalReportPlaybackSource = {
  organizationId: string;
  assessmentId: string;
  playback: AssessmentRecordingPlayback;
};

type EvalEvidencePaneProps = {
  /** In reading order; the first is shown when nothing is selected. */
  entries: EvalEvidencePaneEntry[];
  /** Null when the eval has no recording, or its footage can no longer be played. */
  recording: EvalReportPlaybackSource | null;
};

type EvidencePaneBodyProps = {
  entry: EvalEvidencePaneEntry | null;
  momentAt: Date | null;
  recording: EvalReportPlaybackSource | null;
};

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

// The player comes first and at a fixed position, so moving between moments
// keeps it mounted instead of reloading the video.
function EvidencePaneBody({
  entry,
  momentAt,
  recording,
}: EvidencePaneBodyProps) {
  const playable = momentAt !== null && recording !== null ? recording : null;

  return (
    <div className="flex flex-col gap-4">
      {playable === null || momentAt === null ? null : (
        <EvalReportRecording
          organizationId={playable.organizationId}
          assessmentId={playable.assessmentId}
          playback={playable.playback}
          momentAt={momentAt}
        />
      )}
      {entry !== null ? (
        entry.content
      ) : momentAt === null ? (
        <p className="text-muted-foreground text-sm">
          This eval cited no evidence.
        </p>
      ) : (
        <p className="text-muted-foreground text-sm tabular-nums">
          {playable === null
            ? "This recording can't be played here."
            : `Recording at ${formatRecordingOffset({ at: momentAt, clockStartedAt: playable.playback.clockWindow.startedAt })}`}
        </p>
      )}
    </div>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Wide screens keep the pane beside the report, pinned to the top of the
// inspector's scroll, showing the top concern's first citation until the
// reviewer picks another; narrow ones open it only on a pick.
/** An eval report's evidence pane: the selected citation in full, or the recording at a moment. */
export function EvalEvidencePane({
  entries,
  recording,
}: EvalEvidencePaneProps) {
  const { selection, clearSelection } = useEvalReportUrlState();
  const isWide = useIsWideLayout();
  const entry =
    selection?.momentAt != null
      ? null
      : (entries.find((candidate) => candidate.id === selection?.evidenceId) ??
        entries[0] ??
        null);
  const momentAt = selection?.momentAt ?? entry?.momentAt ?? null;
  const body = (
    <EvidencePaneBody entry={entry} momentAt={momentAt} recording={recording} />
  );

  if (isWide) {
    return (
      <aside
        aria-labelledby="eval-evidence-heading"
        data-tour={TourTarget.EvalEvidencePane}
        className="sticky top-24 flex max-h-[calc(100svh-7.5rem)] flex-col gap-4 self-start overflow-y-auto rounded-xl border p-4"
      >
        <h2 id="eval-evidence-heading" className="text-sm font-medium">
          Evidence
        </h2>
        {body}
      </aside>
    );
  }

  return (
    <Sheet
      open={selection !== null}
      onOpenChange={(isOpen) => {
        if (!isOpen) clearSelection();
      }}
    >
      <SheetContent side="bottom" className="max-h-[85dvh] overflow-y-auto">
        <SheetHeader>
          <SheetTitle>Evidence</SheetTitle>
        </SheetHeader>
        <div className="px-4 pb-6">{body}</div>
      </SheetContent>
    </Sheet>
  );
}
