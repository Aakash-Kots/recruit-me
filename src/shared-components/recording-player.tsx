"use client";

import { Pause, Play, VideoCameraSlash } from "@phosphor-icons/react";
import { type MouseEvent, useEffect, useRef, useState } from "react";
import { ASSESSMENT_RECORDING_SIGNED_URL_REFRESH_MARGIN_MS } from "@/lib/constants/assessment-recordings";
import {
  RecordingPlaybackSpeed,
  RecordingPlayerMode,
} from "@/lib/enums/assessment-recordings";
import { EmptyStatePlacement } from "@/lib/enums/empty-state";
import { SegmentedControlSelection } from "@/lib/enums/segmented-control";
import { resolveRecordingSeek } from "@/lib/helpers/assessment-recordings/resolve-recording-seek";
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
};

// The URL is captured when the segment activates, so a refreshed batch of URLs
// never swaps the source of the video that is already playing.
/** The screen segment on screen, the URL it loaded from, and where to start in it. */
type ActiveScreenSegment = {
  segmentIndex: number;
  url: string | undefined;
  startOffsetMs: number;
};

type CameraPipProps = {
  cameraSegments: readonly RecordingPlaybackSegment[];
  signedUrls: Record<string, string>;
  playheadMs: number;
  isPlaying: boolean;
  playbackRate: number;
};

type RecordingTimelineProps = {
  clockWindow: RecordingSpan;
  gaps: readonly RecordingSpan[];
  markers: readonly RecordingMarker[];
  playheadMs: number;
  onSeek: (atMs: number) => void;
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

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

/** A picture-in-picture camera held in step with the screen's playhead. */
function CameraPip({
  cameraSegments,
  signedUrls,
  playheadMs,
  isPlaying,
  playbackRate,
}: CameraPipProps) {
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

  if (segment === undefined) return null;

  return (
    <video
      key={segment.id}
      ref={videoRef}
      src={signedUrls[segment.id]}
      muted
      playsInline
      className="border-border bg-muted absolute right-3 bottom-3 aspect-video w-1/4 rounded-md border object-cover shadow-md"
    />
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
    `${Math.min(100, Math.max(0, ((atMs - windowStartMs) / windowMs) * 100))}%`;

  const handleClick = (event: MouseEvent<HTMLButtonElement>) => {
    const bounds = event.currentTarget.getBoundingClientRect();
    const fraction = (event.clientX - bounds.left) / bounds.width;
    onSeek(windowStartMs + fraction * windowMs);
  };

  return (
    <button
      type="button"
      aria-label="Seek the recording"
      onClick={handleClick}
      className="bg-primary/30 relative h-3 w-full cursor-pointer overflow-hidden rounded-full"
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
      {markers.map((marker) => (
        <span
          key={`${marker.at.getTime()}-${marker.label}`}
          title={marker.label}
          className="bg-foreground/60 absolute inset-y-0 w-0.5 -translate-x-1/2"
          style={{ left: toPercent(marker.at.getTime()) }}
        />
      ))}
      <span
        aria-hidden
        className="bg-foreground absolute inset-y-0 w-0.5 -translate-x-1/2"
        style={{ left: toPercent(playheadMs) }}
      />
    </button>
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
        {formatCountdown(elapsedMs / 1_000)} / {formatCountdown(windowMs / 1_000)}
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
}: RecordingPlayerProps) {
  const { clockWindow, screenSegments, coverage } = playback;
  const [refreshedUrls, setRefreshedUrls] =
    useState<RecordingSegmentUrls | null>(null);
  const urls =
    refreshedUrls !== null &&
    refreshedUrls.expiresAt > playback.urls.expiresAt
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
    () => screenSegments[0]?.startedAt.getTime() ?? clockWindow.startedAt.getTime(),
  );
  const [isPlaying, setIsPlaying] = useState(false);
  const [speed, setSpeed] = useState(RecordingPlaybackSpeed.Normal);
  const screenVideoRef = useRef<HTMLVideoElement>(null);

  const activeSegment =
    active === null ? undefined : screenSegments[active.segmentIndex];
  const nextSegment =
    active === null ? undefined : screenSegments[active.segmentIndex + 1];
  const playbackRate = Number(speed);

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
      <div className="bg-muted relative overflow-hidden rounded-md">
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
          className="aspect-video w-full object-contain"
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
        {mode === RecordingPlayerMode.ScreenWithCamera ? (
          <CameraPip
            cameraSegments={playback.cameraSegments}
            signedUrls={urls.signedUrls}
            playheadMs={playheadMs}
            isPlaying={isPlaying}
            playbackRate={playbackRate}
          />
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
    </div>
  );
}
