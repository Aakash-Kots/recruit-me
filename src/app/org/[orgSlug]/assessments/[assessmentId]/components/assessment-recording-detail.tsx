"use client";

import {
  ArrowRight,
  HourglassMedium,
  WarningCircle,
} from "@phosphor-icons/react";
import { useCallback } from "react";
import { signAssessmentRecordingSegmentUrls } from "@/app/org/[orgSlug]/actions";
import { AssessmentDetailBlock } from "@/app/org/[orgSlug]/assessments/[assessmentId]/components/assessment-detail-block";
import { useRecordingSeek } from "@/hooks/use-recording-seek";
import {
  ASSESSMENT_RECORDING_GAP_JUMP_LEAD_MS,
  RECORDING_GAP_REASON_LABELS,
} from "@/lib/constants/assessment-recordings";
import {
  AssessmentRecordingKind,
  RecordingGapReason,
  RecordingPlayerMode,
} from "@/lib/enums/assessment-recordings";
import type { AssessmentAnswerCardVariant } from "@/lib/enums/assessments";
import { formatDurationMs } from "@/lib/helpers/common/format-duration-ms";
import { formatTimeOfDay } from "@/lib/helpers/common/format-time-of-day";
import type {
  AssessmentRecordingPlayback,
  RecordingCoverageReading,
  RecordingGapView,
  RecordingMarker,
} from "@/lib/types/assessment-recordings";
import { Button } from "@/shadcn-components/button";
import { ListBox, ListBoxRow, ListBoxRows } from "@/shared-components/list-box";
import { RecordingPlayer } from "@/shared-components/recording-player";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type AssessmentRecordingDetailProps = {
  organizationId: string;
  assessmentId: string;
  playback: AssessmentRecordingPlayback;
  reading: Extract<
    RecordingCoverageReading,
    { variant: AssessmentAnswerCardVariant.Content }
  >;
  markers: readonly RecordingMarker[];
  gaps: readonly RecordingGapView[];
  displayTimeZone: string;
};

type CoverageTilesProps = {
  reading: AssessmentRecordingDetailProps["reading"];
};

type CoverageTile = {
  label: string;
  value: string;
};

type RecordingGapListProps = {
  gaps: readonly RecordingGapView[];
  clockWindowStartedAt: Date;
  displayTimeZone: string;
};

type GapRowProps = {
  gap: RecordingGapView;
  displayTimeZone: string;
  onJump: () => void;
};

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

function CoverageTiles({ reading }: CoverageTilesProps) {
  const tiles: CoverageTile[] = [
    { label: "Coverage", value: `${reading.percent}%` },
    { label: "Recorded", value: formatDurationMs(reading.recordedMs) },
    { label: "On the clock", value: formatDurationMs(reading.windowMs) },
    { label: "Gaps", value: String(reading.gapCount) },
  ];

  return (
    <ListBox>
      <dl className="divide-border grid grid-cols-2 divide-x sm:grid-cols-4">
        {tiles.map((tile) => (
          <div key={tile.label} className="flex flex-col gap-0.5 px-4 py-3">
            <dt className="text-muted-foreground text-xs">{tile.label}</dt>
            <dd className="text-base font-semibold tabular-nums">
              {tile.value}
            </dd>
          </div>
        ))}
      </dl>
    </ListBox>
  );
}

// A gap still uploading is expected to fill, so it waits rather than warns.
function GapRow({ gap, displayTimeZone, onJump }: GapRowProps) {
  const GapIcon =
    gap.reason === RecordingGapReason.StillUploading
      ? HourglassMedium
      : WarningCircle;

  return (
    <ListBoxRow>
      <GapIcon aria-hidden className="text-muted-foreground size-4 shrink-0" />
      <span className="text-sm tabular-nums">
        {formatTimeOfDay({ value: gap.startedAt, timeZone: displayTimeZone })}{" "}
        – {formatTimeOfDay({ value: gap.endedAt, timeZone: displayTimeZone })}
      </span>
      <span className="text-muted-foreground text-sm tabular-nums">
        {formatDurationMs(gap.durationMs)}
      </span>
      <span className="min-w-0 flex-1 truncate text-sm">
        {RECORDING_GAP_REASON_LABELS[gap.reason]}
      </span>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        onClick={onJump}
        className="cursor-pointer"
      >
        Jump
        <ArrowRight aria-hidden />
      </Button>
    </ListBoxRow>
  );
}

// Jumping lands a few seconds before a gap, so the reviewer sees what was on
// screen as the recording stopped rather than the frame after it resumed.
function RecordingGapList({
  gaps,
  clockWindowStartedAt,
  displayTimeZone,
}: RecordingGapListProps) {
  const seekTo = useRecordingSeek();

  return (
    <ListBox>
      <ListBoxRows>
        {gaps.map((gap) => (
          <GapRow
            key={gap.startedAt.getTime()}
            gap={gap}
            displayTimeZone={displayTimeZone}
            onJump={() =>
              seekTo(
                Math.max(
                  clockWindowStartedAt.getTime(),
                  gap.startedAt.getTime() -
                    ASSESSMENT_RECORDING_GAP_JUMP_LEAD_MS,
                ),
              )
            }
          />
        ))}
      </ListBoxRows>
    </ListBox>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** The recording sheet: the replay, how much of the clock it covers, and each gap with its reason. */
export function AssessmentRecordingDetail({
  organizationId,
  assessmentId,
  playback,
  reading,
  markers,
  gaps,
  displayTimeZone,
}: AssessmentRecordingDetailProps) {
  const signSegmentUrls = useCallback(
    () =>
      signAssessmentRecordingSegmentUrls({
        organizationId,
        assessmentId,
        kind: AssessmentRecordingKind.WorkSession,
      }),
    [organizationId, assessmentId],
  );

  return (
    <RecordingPlayer
      playback={playback}
      mode={
        playback.cameraSegments.length > 0
          ? RecordingPlayerMode.ScreenWithCamera
          : RecordingPlayerMode.Screen
      }
      markers={markers}
      signSegmentUrls={signSegmentUrls}
    >
      <div className="mt-4 flex flex-col gap-7">
        <AssessmentDetailBlock title="Coverage">
          <CoverageTiles reading={reading} />
        </AssessmentDetailBlock>
        {gaps.length === 0 ? null : (
          <AssessmentDetailBlock title="Gaps">
            <RecordingGapList
              gaps={gaps}
              clockWindowStartedAt={playback.clockWindow.startedAt}
              displayTimeZone={displayTimeZone}
            />
          </AssessmentDetailBlock>
        )}
      </div>
    </RecordingPlayer>
  );
}
