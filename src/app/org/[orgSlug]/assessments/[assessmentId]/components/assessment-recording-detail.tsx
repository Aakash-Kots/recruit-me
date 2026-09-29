"use client";

import {
  ArrowRight,
  HourglassMedium,
  Trash,
  WarningCircle,
} from "@phosphor-icons/react";
import { type ReactNode, useCallback, useEffect, useRef } from "react";
import { signAssessmentRecordingSegmentUrls } from "@/app/org/[orgSlug]/actions";
import { AssessmentDetailBlock } from "@/app/org/[orgSlug]/assessments/[assessmentId]/components/assessment-detail-block";
import { useAssessmentDetailUrlState } from "@/hooks/use-assessment-detail-url-state";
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
import { formatCalendarDate } from "@/lib/helpers/common/format-calendar-date";
import { formatDurationMs } from "@/lib/helpers/common/format-duration-ms";
import { formatTimeOfDay } from "@/lib/helpers/common/format-time-of-day";
import type {
  AssessmentRecordingPlayback,
  RecordingCoverageReading,
  RecordingGapView,
  RecordingMarker,
} from "@/lib/types/assessment-recordings";
import { Alert, AlertDescription } from "@/shadcn-components/alert";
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
  displayTimeZone: string;
  /** Null once the footage is gone and there is nothing to jump to. */
  onJumpToGap: ((gap: RecordingGapView) => void) | null;
};

type SeekableRecordingGapListProps = {
  gaps: readonly RecordingGapView[];
  clockWindowStartedAt: Date;
  displayTimeZone: string;
};

type GapRowProps = {
  gap: RecordingGapView;
  displayTimeZone: string;
  onJump: (() => void) | null;
};

type RecordingCoverageBlocksProps = {
  reading: AssessmentRecordingDetailProps["reading"];
  /** Null when the recording has no gaps to list. */
  gapList: ReactNode;
};

type SeekToRequestedMomentProps = {
  clockWindowStartedAt: Date;
};

type FootageDeletedNoticeProps = {
  footageDeletedAt: Date;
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
      {onJump === null ? null : (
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
      )}
    </ListBoxRow>
  );
}

function RecordingGapList({
  gaps,
  displayTimeZone,
  onJumpToGap,
}: RecordingGapListProps) {
  return (
    <ListBox>
      <ListBoxRows>
        {gaps.map((gap) => (
          <GapRow
            key={gap.startedAt.getTime()}
            gap={gap}
            displayTimeZone={displayTimeZone}
            onJump={onJumpToGap === null ? null : () => onJumpToGap(gap)}
          />
        ))}
      </ListBoxRows>
    </ListBox>
  );
}

// Jumping lands a few seconds before a gap, so the reviewer sees what was on
// screen as the recording stopped rather than the frame after it resumed.
function SeekableRecordingGapList({
  gaps,
  clockWindowStartedAt,
  displayTimeZone,
}: SeekableRecordingGapListProps) {
  const seekTo = useRecordingSeek();

  return (
    <RecordingGapList
      gaps={gaps}
      displayTimeZone={displayTimeZone}
      onJumpToGap={(gap) =>
        seekTo(
          Math.max(
            clockWindowStartedAt.getTime(),
            gap.startedAt.getTime() - ASSESSMENT_RECORDING_GAP_JUMP_LEAD_MS,
          ),
        )
      }
    />
  );
}

function RecordingCoverageBlocks({ reading, gapList }: RecordingCoverageBlocksProps) {
  return (
    <div className="mt-4 flex flex-col gap-7">
      <AssessmentDetailBlock title="Coverage">
        <CoverageTiles reading={reading} />
      </AssessmentDetailBlock>
      {gapList === null ? null : (
        <AssessmentDetailBlock title="Gaps">{gapList}</AssessmentDetailBlock>
      )}
    </div>
  );
}

// The player's seek is rebuilt every render, so the ref, not a dependency list,
// is what keeps one link from seeking again on every playhead tick.
function SeekToRequestedMoment({ clockWindowStartedAt }: SeekToRequestedMomentProps) {
  const seekTo = useRecordingSeek();
  const { recordingAt } = useAssessmentDetailUrlState();
  const seekedAtMsRef = useRef<number | null>(null);

  useEffect(() => {
    if (recordingAt === null || seekedAtMsRef.current === recordingAt.getTime()) return;
    seekedAtMsRef.current = recordingAt.getTime();
    seekTo(
      Math.max(
        clockWindowStartedAt.getTime(),
        recordingAt.getTime() - ASSESSMENT_RECORDING_GAP_JUMP_LEAD_MS,
      ),
    );
  });

  return null;
}

function FootageDeletedNotice({ footageDeletedAt }: FootageDeletedNoticeProps) {
  return (
    <Alert>
      <Trash />
      <AlertDescription>
        The footage was deleted on {formatCalendarDate(footageDeletedAt)} under
        the recording retention policy. Its coverage and gaps were kept.
      </AlertDescription>
    </Alert>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Once retention has deleted the footage there is nothing to replay, so the
// sheet keeps only the stamped coverage and gaps, without the player.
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

  if (reading.footageDeletedAt !== null) {
    return (
      <div className="flex flex-col">
        <FootageDeletedNotice footageDeletedAt={reading.footageDeletedAt} />
        <RecordingCoverageBlocks
          reading={reading}
          gapList={
            gaps.length === 0 ? null : (
              <RecordingGapList
                gaps={gaps}
                displayTimeZone={displayTimeZone}
                onJumpToGap={null}
              />
            )
          }
        />
      </div>
    );
  }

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
      <SeekToRequestedMoment clockWindowStartedAt={playback.clockWindow.startedAt} />
      <RecordingCoverageBlocks
        reading={reading}
        gapList={
          gaps.length === 0 ? null : (
            <SeekableRecordingGapList
              gaps={gaps}
              clockWindowStartedAt={playback.clockWindow.startedAt}
              displayTimeZone={displayTimeZone}
            />
          )
        }
      />
    </RecordingPlayer>
  );
}
