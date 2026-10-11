"use client";

import {
  ArrowsLeftRight,
  Pause,
  Play,
  VideoCameraSlash,
} from "@phosphor-icons/react";
import {
  type MouseEvent,
  type ReactNode,
  useEffect,
  useRef,
  useState,
} from "react";
import {
  ASSESSMENT_RECORDING_SIGNED_URL_REFRESH_MARGIN_MS,
  RECORDING_MARKER_KIND_LABELS,
} from "@/lib/constants/assessment-recordings";
import {
  RecordingMarkerKind,
  RecordingPlaybackSpeed,
  RecordingPlayerLayout,
  RecordingPlayerMode,
} from "@/lib/enums/assessment-recordings";
import { RecordingSeekContext } from "@/hooks/use-recording-seek";
import { INCIDENT_OUTCOME_LABELS } from "@/lib/constants/eval-incidents";
import { EmptyStatePlacement } from "@/lib/enums/empty-state";
import { IncidentOutcome } from "@/lib/enums/eval-incidents";
import { SegmentedControlSelection } from "@/lib/enums/segmented-control";
import { positionOnRecordingClock } from "@/lib/helpers/assessment-recordings/position-on-recording-clock";
import { resolveRecordingSeek } from "@/lib/helpers/assessment-recordings/resolve-recording-seek";
import { cn } from "@/lib/helpers/common/cn";
import { formatCountdown } from "@/lib/helpers/common/format-countdown";
import type { ActionResult } from "@/lib/types/api";
import type {
  AssessmentRecordingPlayback,
  RecordingMarker,
  RecordingPlaybackSegment,
  RecordingSegmentUrls,
  RecordingSpan,
} from "@/lib/types/assessment-recordings";
import { Button } from "@/shadcn-components/button";
import { Slider } from "@/shadcn-components/slider";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/shadcn-components/tooltip";
import { EmptyState } from "@/shared-components/empty-state";
import { SegmentedControl } from "@/shared-components/segmented-control";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type RecordingPlayerProps = {
  playback: AssessmentRecordingPlayback;
  mode: RecordingPlayerMode;
  markers?: readonly RecordingMarker[];
  /** Re-signs every segment, called before the current batch of URLs lapses. */
  signSegmentUrls: () => Promise<ActionResult<RecordingSegmentUrls>>;
  /** Content under the controls, which can move the playhead through `useRecordingSeek`. */
  children?: ReactNode;
};

// The URL is captured when the segment activates, so a refreshed batch of URLs
// never swaps the source of the video that is already playing.
/** The screen segment on screen, the URL it loaded from, and where to start in it. */
type ActiveScreenSegment = {
  segmentIndex: number;
  url: string | undefined;
  startOffsetMs: number;
};

type CameraVideoProps = {
  layout: RecordingPlayerLayout;
  cameraSegments: readonly RecordingPlaybackSegment[];
  signedUrls: Record<string, string>;
  playheadMs: number;
  isPlaying: boolean;
  playbackRate: number;
};

type LayoutSwapButtonProps = {
  layout: RecordingPlayerLayout;
  onSwap: () => void;
};

type RecordingTimelineProps = {
  clockWindow: RecordingSpan;
  gaps: readonly RecordingSpan[];
  markers: readonly RecordingMarker[];
  playheadMs: number;
  onSeek: (atMs: number) => void;
};

type RecordingMarkerButtonProps = {
  marker: RecordingMarker;
  clockWindow: RecordingSpan;
  onSeek: (atMs: number) => void;
};

type RecordingLegendProps = {
  markers: readonly RecordingMarker[];
  hasGaps: boolean;
};

type PlaybackControlsProps = {
  clockWindow: RecordingSpan;
  playheadMs: number;
  isPlaying: boolean;
  speed: RecordingPlaybackSpeed;
  onTogglePlaying: () => void;
  onSeek: (atMs: number) => void;
  onSpeedChange: (speed: RecordingPlaybackSpeed) => void;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const SPEED_LABELS: Record<RecordingPlaybackSpeed, string> = {
  [RecordingPlaybackSpeed.Normal]: "1×",
  [RecordingPlaybackSpeed.OneAndHalf]: "1.5×",
  [RecordingPlaybackSpeed.Double]: "2×",
  [RecordingPlaybackSpeed.Quadruple]: "4×",
};

// Purple sits apart from the turquoise track, so prompts and commits read as two
// sources at a glance. An incident with no counted outcome stays neutral.
const MARKER_KIND_CLASSES: Record<RecordingMarkerKind, string> = {
  [RecordingMarkerKind.Commit]: "bg-foreground/70",
  [RecordingMarkerKind.Prompt]: "bg-status-purple",
  [RecordingMarkerKind.Question]: "bg-status-amber",
  [RecordingMarkerKind.Incident]: "bg-muted-foreground",
};

// Partial shares the follow-up Question's amber; the two never share a player,
// and the label tells them apart anyway.
const INCIDENT_OUTCOME_MARKER_CLASSES: Record<IncidentOutcome, string> = {
  [IncidentOutcome.Missed]: "bg-status-red",
  [IncidentOutcome.Partial]: "bg-status-amber",
  [IncidentOutcome.Good]: "bg-status-green",
  [IncidentOutcome.Unknown]: "bg-muted-foreground",
  [IncidentOutcome.Excluded]: "bg-muted-foreground",
};

const LAYOUT_SWAP_LABELS: Record<RecordingPlayerLayout, string> = {
  [RecordingPlayerLayout.ScreenMain]: "Show face",
  [RecordingPlayerLayout.CameraMain]: "Show screen",
};

const MAIN_VIDEO_CLASS = "absolute inset-0 h-full w-full object-contain";
const PIP_VIDEO_CLASS =
  "border-border bg-muted absolute right-3 bottom-3 z-10 aspect-video w-1/4 rounded-md border object-cover shadow-md";

// Two clocks never agree to the frame; past this the camera is visibly out of
// step with the screen and is snapped back.
const CAMERA_MAX_DRIFT_MS = 1_000;

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** Where to start playing, from the segments' URLs as they are signed right now. */
function activateScreenSegment(
  segments: readonly RecordingPlaybackSegment[],
  signedUrls: Record<string, string>,
  atMs: number,
): ActiveScreenSegment | null {
  const target = resolveRecordingSeek({ segments, atMs });
  if (target === null) return null;
  const segment = segments[target.segmentIndex];

  return {
    segmentIndex: target.segmentIndex,
    url: segment === undefined ? undefined : signedUrls[segment.id],
    startOffsetMs: target.offsetMs,
  };
}

/** A marker's colour: its kind's, or its outcome's when it's an incident. */
function toMarkerClass(marker: RecordingMarker): string {
  return marker.outcome === null
    ? MARKER_KIND_CLASSES[marker.kind]
    : INCIDENT_OUTCOME_MARKER_CLASSES[marker.outcome];
}

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

// The camera holds no playhead of its own, so it can take the main view
// without moving the recording's clock or its audio, which stay on the screen.
/** The camera, held in step with the screen's playhead, as the picture-in-picture or the main view. */
function CameraVideo({
  layout,
  cameraSegments,
  signedUrls,
  playheadMs,
  isPlaying,
  playbackRate,
}: CameraVideoProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const segment = cameraSegments.find(
    (entry) =>
      entry.startedAt.getTime() <= playheadMs &&
      entry.endedAt.getTime() > playheadMs,
  );
  const segmentStartMs = segment?.startedAt.getTime() ?? 0;

  // The external system is the camera's video element, which follows the screen's
  // playhead rather than keeping time of its own.
  useEffect(() => {
    const video = videoRef.current;
    if (video === null) return;
    const expectedSeconds = (playheadMs - segmentStartMs) / 1_000;
    if (
      Math.abs(video.currentTime - expectedSeconds) * 1_000 >
      CAMERA_MAX_DRIFT_MS
    ) {
      video.currentTime = expectedSeconds;
    }
    video.playbackRate = playbackRate;
    if (isPlaying && video.paused) void video.play().catch(() => undefined);
    if (!isPlaying && !video.paused) video.pause();
  }, [isPlaying, playbackRate, playheadMs, segmentStartMs]);

  if (segment === undefined) {
    return layout === RecordingPlayerLayout.CameraMain ? (
      <div className="text-muted-foreground absolute inset-0 flex flex-col items-center justify-center gap-2 text-sm">
        <VideoCameraSlash aria-hidden className="size-6" />
        No camera at this moment
      </div>
    ) : null;
  }

  return (
    <video
      key={segment.id}
      ref={videoRef}
      src={signedUrls[segment.id]}
      muted
      playsInline
      className={
        layout === RecordingPlayerLayout.CameraMain
          ? MAIN_VIDEO_CLASS
          : PIP_VIDEO_CLASS
      }
    />
  );
}

/** Swaps the camera and the screen between the main view and the picture-in-picture. */
function LayoutSwapButton({ layout, onSwap }: LayoutSwapButtonProps) {
  return (
    <Button
      type="button"
      variant="secondary"
      size="sm"
      onClick={onSwap}
      className="absolute top-3 right-3 z-20 cursor-pointer shadow-sm"
    >
      <ArrowsLeftRight aria-hidden />
      {LAYOUT_SWAP_LABELS[layout]}
    </Button>
  );
}

// A marker is wider than its line so it's easy to hit, and sits beside the seek
// button rather than inside it, so the two never nest.
function RecordingMarkerButton({
  marker,
  clockWindow,
  onSeek,
}: RecordingMarkerButtonProps) {
  const atMs = marker.at.getTime();
  const offset = formatCountdown(
    Math.max(0, atMs - clockWindow.startedAt.getTime()) / 1_000,
  );

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          type="button"
          aria-label={`${marker.label} · ${offset}`}
          onClick={() => onSeek(atMs)}
          className="focus-visible:ring-ring/50 absolute inset-y-0 flex w-2 -translate-x-1/2 cursor-pointer justify-center rounded-full outline-none focus-visible:ring-[3px]"
          style={{
            left: `${positionOnRecordingClock({ clockWindow, atMs })}%`,
          }}
        >
          <span
            aria-hidden
            className={cn(
              "h-full",
              marker.kind === RecordingMarkerKind.Incident ? "w-1" : "w-0.5",
              toMarkerClass(marker),
            )}
          />
        </button>
      </TooltipTrigger>
      <TooltipContent className="max-w-64">
        {marker.label} · {offset}
      </TooltipContent>
    </Tooltip>
  );
}

/** The full clock window, with the gaps shaded and the markers ticked, that seeks on click. */
function RecordingTimeline({
  clockWindow,
  gaps,
  markers,
  playheadMs,
  onSeek,
}: RecordingTimelineProps) {
  const windowStartMs = clockWindow.startedAt.getTime();
  const windowMs = Math.max(1, clockWindow.endedAt.getTime() - windowStartMs);
  const toPercent = (atMs: number) =>
    `${positionOnRecordingClock({ clockWindow, atMs })}%`;

  const handleClick = (event: MouseEvent<HTMLButtonElement>) => {
    const bounds = event.currentTarget.getBoundingClientRect();
    const fraction = (event.clientX - bounds.left) / bounds.width;
    onSeek(windowStartMs + fraction * windowMs);
  };

  return (
    <div className="relative h-3 w-full">
      <button
        type="button"
        aria-label="Seek the recording"
        onClick={handleClick}
        className="bg-primary/30 absolute inset-0 cursor-pointer overflow-hidden rounded-full"
      >
        {gaps.map((gap) => (
          <span
            key={gap.startedAt.getTime()}
            aria-hidden
            title="Not recorded"
            className="bg-muted absolute inset-y-0"
            style={{
              left: toPercent(gap.startedAt.getTime()),
              width: `calc(${toPercent(gap.endedAt.getTime())} - ${toPercent(gap.startedAt.getTime())})`,
            }}
          />
        ))}
        <span
          aria-hidden
          className="bg-foreground absolute inset-y-0 w-0.5 -translate-x-1/2"
          style={{ left: toPercent(playheadMs) }}
        />
      </button>
      {markers.map((marker) => (
        <RecordingMarkerButton
          key={`${marker.at.getTime()}-${marker.label}`}
          marker={marker}
          clockWindow={clockWindow}
          onSeek={onSeek}
        />
      ))}
    </div>
  );
}

/** A key to the timeline, naming only the kinds of mark it carries, and each incident outcome apart. */
// Walks kinds then outcomes rather than the markers, so the legend's order is
// fixed whatever order the markers fall in.
function RecordingLegend({ markers, hasGaps }: RecordingLegendProps) {
  const entries = Object.values(RecordingMarkerKind).flatMap((kind) =>
    [null, ...Object.values(IncidentOutcome)].flatMap((outcome) => {
      const marker = markers.find(
        (entry) => entry.kind === kind && entry.outcome === outcome,
      );
      if (marker === undefined) return [];
      return [
        {
          key: `${kind}-${outcome}`,
          className: toMarkerClass(marker),
          label:
            outcome === null
              ? RECORDING_MARKER_KIND_LABELS[kind]
              : `${RECORDING_MARKER_KIND_LABELS[kind]} · ${INCIDENT_OUTCOME_LABELS[outcome]}`,
        },
      ];
    }),
  );
  if (entries.length === 0 && !hasGaps) return null;

  return (
    <ul className="text-muted-foreground flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
      {entries.map((entry) => (
        <li key={entry.key} className="flex items-center gap-1.5">
          <span
            aria-hidden
            className={cn("h-3 w-0.5 rounded-full", entry.className)}
          />
          {entry.label}
        </li>
      ))}
      {hasGaps ? (
        <li className="flex items-center gap-1.5">
          <span aria-hidden className="bg-muted h-3 w-3 rounded-sm border" />
          Not recorded
        </li>
      ) : null}
    </ul>
  );
}

/** Play and pause, a scrubber over the clock window, and the speed picker. */
function PlaybackControls({
  clockWindow,
  playheadMs,
  isPlaying,
  speed,
  onTogglePlaying,
  onSeek,
  onSpeedChange,
}: PlaybackControlsProps) {
  const windowStartMs = clockWindow.startedAt.getTime();
  const windowMs = Math.max(0, clockWindow.endedAt.getTime() - windowStartMs);
  const elapsedMs = Math.min(windowMs, Math.max(0, playheadMs - windowStartMs));

  return (
    <div className="flex items-center gap-3">
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        aria-label={isPlaying ? "Pause" : "Play"}
        onClick={onTogglePlaying}
        className="cursor-pointer"
      >
        {isPlaying ? (
          <Pause aria-hidden weight="fill" />
        ) : (
          <Play aria-hidden weight="fill" />
        )}
      </Button>
      <Slider
        aria-label="Playback position"
        min={0}
        max={windowMs}
        step={1_000}
        value={[elapsedMs]}
        onValueChange={([value]) => {
          if (value !== undefined) onSeek(windowStartMs + value);
        }}
        className="flex-1 cursor-pointer"
      />
      <span className="text-muted-foreground shrink-0 text-xs tabular-nums">
        {formatCountdown(elapsedMs / 1_000)} /{" "}
        {formatCountdown(windowMs / 1_000)}
      </span>
      <SegmentedControl
        selection={SegmentedControlSelection.Single}
        ariaLabel="Playback speed"
        value={speed}
        onValueChange={onSpeedChange}
        options={Object.values(RecordingPlaybackSpeed).map((entry) => ({
          value: entry,
          label: SPEED_LABELS[entry],
        }))}
      />
    </div>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// The playhead is an instant on the assessment clock, not a position in any one
// file: segments play back to back, gaps are skipped, and the timeline shows them.
/** Replays a take-based assessment recording across its segments, with gaps and markers. */
export function RecordingPlayer({
  playback,
  mode,
  markers = [],
  signSegmentUrls,
  children,
}: RecordingPlayerProps) {
  const { clockWindow, screenSegments, coverage } = playback;
  const [refreshedUrls, setRefreshedUrls] =
    useState<RecordingSegmentUrls | null>(null);
  const urls =
    refreshedUrls !== null && refreshedUrls.expiresAt > playback.urls.expiresAt
      ? refreshedUrls
      : playback.urls;

  const [active, setActive] = useState<ActiveScreenSegment | null>(() =>
    activateScreenSegment(
      screenSegments,
      playback.urls.signedUrls,
      clockWindow.startedAt.getTime(),
    ),
  );
  const [playheadMs, setPlayheadMs] = useState(
    () =>
      screenSegments[0]?.startedAt.getTime() ?? clockWindow.startedAt.getTime(),
  );
  const [isPlaying, setIsPlaying] = useState(false);
  const [speed, setSpeed] = useState(RecordingPlaybackSpeed.Normal);
  const [layout, setLayout] = useState(RecordingPlayerLayout.ScreenMain);
  const screenVideoRef = useRef<HTMLVideoElement>(null);

  const activeSegment =
    active === null ? undefined : screenSegments[active.segmentIndex];
  const nextSegment =
    active === null ? undefined : screenSegments[active.segmentIndex + 1];
  const playbackRate = Number(speed);
  const hasCamera = mode === RecordingPlayerMode.ScreenWithCamera;

  // The external system is the signing clock: a fresh batch is fetched a margin
  // before the current one lapses, so no segment starts on a dead URL.
  useEffect(() => {
    const delayMs = Math.max(
      0,
      urls.expiresAt.getTime() -
        ASSESSMENT_RECORDING_SIGNED_URL_REFRESH_MARGIN_MS -
        Date.now(),
    );
    const timeoutId = window.setTimeout(() => {
      void signSegmentUrls().then((result) => {
        if (result.ok) setRefreshedUrls(result.data);
      });
    }, delayMs);
    return () => window.clearTimeout(timeoutId);
  }, [signSegmentUrls, urls.expiresAt]);

  const seekTo = (atMs: number) => {
    const next = activateScreenSegment(screenSegments, urls.signedUrls, atMs);
    if (next === null) return;
    const video = screenVideoRef.current;
    if (next.segmentIndex === active?.segmentIndex && video !== null) {
      video.currentTime = next.startOffsetMs / 1_000;
    } else {
      setActive(next);
    }
    const segment = screenSegments[next.segmentIndex];
    setPlayheadMs((segment?.startedAt.getTime() ?? atMs) + next.startOffsetMs);
  };

  const handleTogglePlaying = () => {
    const video = screenVideoRef.current;
    if (video === null) return;
    if (isPlaying) {
      video.pause();
      setIsPlaying(false);
      return;
    }
    setIsPlaying(true);
    void video.play().catch(() => setIsPlaying(false));
  };

  const handleSpeedChange = (nextSpeed: RecordingPlaybackSpeed) => {
    setSpeed(nextSpeed);
    if (screenVideoRef.current !== null) {
      screenVideoRef.current.playbackRate = Number(nextSpeed);
    }
  };

  const handleSwapLayout = () =>
    setLayout((current) =>
      current === RecordingPlayerLayout.ScreenMain
        ? RecordingPlayerLayout.CameraMain
        : RecordingPlayerLayout.ScreenMain,
    );

  const handleEnded = () => {
    if (active === null || nextSegment === undefined) {
      setIsPlaying(false);
      return;
    }
    setActive({
      segmentIndex: active.segmentIndex + 1,
      url: urls.signedUrls[nextSegment.id],
      startOffsetMs: 0,
    });
    setPlayheadMs(nextSegment.startedAt.getTime());
  };

  if (activeSegment === undefined || active === null) {
    return (
      <EmptyState
        icon={VideoCameraSlash}
        title="No recording"
        description="No part of this recording finished uploading."
        placement={EmptyStatePlacement.Standalone}
      />
    );
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="bg-muted relative aspect-video overflow-hidden rounded-md">
        <video
          key={activeSegment.id}
          ref={screenVideoRef}
          src={active.url}
          autoPlay={isPlaying}
          playsInline
          onLoadedMetadata={(event) => {
            event.currentTarget.currentTime = active.startOffsetMs / 1_000;
            event.currentTarget.playbackRate = playbackRate;
          }}
          onTimeUpdate={(event) =>
            setPlayheadMs(
              activeSegment.startedAt.getTime() +
                event.currentTarget.currentTime * 1_000,
            )
          }
          onEnded={handleEnded}
          className={
            hasCamera && layout === RecordingPlayerLayout.CameraMain
              ? PIP_VIDEO_CLASS
              : MAIN_VIDEO_CLASS
          }
        />
        {nextSegment === undefined ? null : (
          <video
            src={urls.signedUrls[nextSegment.id]}
            preload="auto"
            muted
            aria-hidden
            className="hidden"
          />
        )}
        {hasCamera ? (
          <>
            <CameraVideo
              layout={layout}
              cameraSegments={playback.cameraSegments}
              signedUrls={urls.signedUrls}
              playheadMs={playheadMs}
              isPlaying={isPlaying}
              playbackRate={playbackRate}
            />
            <LayoutSwapButton layout={layout} onSwap={handleSwapLayout} />
          </>
        ) : null}
      </div>
      <RecordingTimeline
        clockWindow={clockWindow}
        gaps={coverage.gaps}
        markers={markers}
        playheadMs={playheadMs}
        onSeek={seekTo}
      />
      <PlaybackControls
        clockWindow={clockWindow}
        playheadMs={playheadMs}
        isPlaying={isPlaying}
        speed={speed}
        onTogglePlaying={handleTogglePlaying}
        onSeek={seekTo}
        onSpeedChange={handleSpeedChange}
      />
      <RecordingLegend markers={markers} hasGaps={coverage.gaps.length > 0} />
      <RecordingSeekContext value={seekTo}>{children}</RecordingSeekContext>
    </div>
  );
}
