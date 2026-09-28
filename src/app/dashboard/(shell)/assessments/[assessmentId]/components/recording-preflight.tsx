"use client";

import {
  CheckCircle,
  Desktop,
  Microphone,
  Monitor,
  RecordIcon,
  Warning,
} from "@phosphor-icons/react";
import { useEffect, useRef, useState } from "react";
import { useAssessmentRecordingSession } from "@/hooks/use-assessment-recording-session";
import { useAudioLevel } from "@/hooks/use-audio-level";
import {
  ASSESSMENT_RECORDING_DISPLAY_MEDIA_REQUEST,
  ASSESSMENT_RECORDING_MIME_CANDIDATES,
} from "@/lib/constants/assessment-recordings";
import {
  RecorderStatus,
  RecordingPreflightStatus,
  RecordingSupport,
} from "@/lib/enums/assessment-recordings";
import { StatusTone } from "@/lib/enums/status";
import { isAcceptedDisplaySurface } from "@/lib/helpers/assessment-recordings/is-accepted-display-surface";
import { pickRecordingMimeType } from "@/lib/helpers/assessment-recordings/pick-recording-mime-type";
import { resolveRecordingSupport } from "@/lib/helpers/assessment-recordings/resolve-recording-support";
import { Button } from "@/shadcn-components/button";
import { Card, CardContent } from "@/shadcn-components/card";
import { AlertBanner } from "@/shared-components/alert-banner";
import { useAssessmentRecordingStore } from "@/stores/assessment-recording-store";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type RecordingUnsupportedNoticeProps = {
  support: RecordingSupport.Mobile | RecordingSupport.UnsupportedBrowser;
};

type PreflightPromptProps = {
  status: RecordingPreflightStatus;
  onShare: () => void;
  onAllowMic: () => void;
};

type LiveCaptureProps = {
  stream: MediaStream;
  onChangeScreen: () => void;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const UNSUPPORTED_MESSAGES: Record<RecordingUnsupportedNoticeProps["support"], string> = {
  [RecordingSupport.Mobile]:
    "This assessment records your entire screen, which phones and tablets can't share. Open this page on a desktop or laptop computer.",
  [RecordingSupport.UnsupportedBrowser]:
    "This browser can't record your screen and microphone. Open this page in a recent Chrome, Edge, Firefox or Safari.",
};

const PREFLIGHT_PROMPTS: Record<RecordingPreflightStatus, string> = {
  [RecordingPreflightStatus.Idle]:
    "Share your entire screen and your microphone to unlock Start. Nothing is recorded until you press Start.",
  [RecordingPreflightStatus.RequestingScreen]:
    "Choose Entire screen in your browser's prompt.",
  [RecordingPreflightStatus.WrongSurface]:
    "You shared a window or a tab. This assessment needs your entire screen, so choose Entire screen instead.",
  [RecordingPreflightStatus.ScreenDenied]:
    "Screen sharing was blocked. Allow it and try again. On macOS, your browser may also need Screen Recording permission in System Settings → Privacy & Security.",
  [RecordingPreflightStatus.ScreenShared]: "Allow your microphone in your browser's prompt.",
  [RecordingPreflightStatus.RequestingMic]: "Allow your microphone in your browser's prompt.",
  [RecordingPreflightStatus.MicDenied]:
    "Microphone access was blocked. Allow it in your browser's site settings, then try again.",
  [RecordingPreflightStatus.Live]: "Your screen and microphone are ready.",
};

const FAILED_STATUSES: readonly RecordingPreflightStatus[] = [
  RecordingPreflightStatus.WrongSurface,
  RecordingPreflightStatus.ScreenDenied,
  RecordingPreflightStatus.MicDenied,
];

const WAITING_STATUSES: readonly RecordingPreflightStatus[] = [
  RecordingPreflightStatus.RequestingScreen,
  RecordingPreflightStatus.ScreenShared,
  RecordingPreflightStatus.RequestingMic,
];

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

function RecordingUnsupportedNotice({ support }: RecordingUnsupportedNoticeProps) {
  return (
    <AlertBanner tone={StatusTone.Amber} icon={Desktop}>
      {UNSUPPORTED_MESSAGES[support]}
    </AlertBanner>
  );
}

function PreflightPrompt({ status, onShare, onAllowMic }: PreflightPromptProps) {
  const isWaiting = WAITING_STATUSES.includes(status);
  return (
    <div className="flex flex-col gap-3">
      <p
        className={
          FAILED_STATUSES.includes(status)
            ? "text-destructive text-sm text-pretty"
            : "text-muted-foreground text-sm text-pretty"
        }
      >
        {FAILED_STATUSES.includes(status) ? <Warning className="mr-1.5 inline size-4 align-text-bottom" /> : null}
        {PREFLIGHT_PROMPTS[status]}
      </p>
      {status === RecordingPreflightStatus.MicDenied ? (
        <Button variant="outline" className="w-fit cursor-pointer" onClick={onAllowMic}>
          <Microphone />
          Allow microphone
        </Button>
      ) : (
        <Button variant="outline" className="w-fit cursor-pointer" disabled={isWaiting} onClick={onShare}>
          <Monitor />
          {isWaiting
            ? "Waiting for your browser…"
            : status === RecordingPreflightStatus.Idle
              ? "Share screen and microphone"
              : "Share again"}
        </Button>
      )}
    </div>
  );
}

// The thumbnail is muted so the candidate never hears their own mic echoed back.
function LiveCapture({ stream, onChangeScreen }: LiveCaptureProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const micLevel = useAudioLevel(stream);

  // The external system is the video element, which takes a stream only by property.
  useEffect(() => {
    if (videoRef.current !== null) videoRef.current.srcObject = stream;
  }, [stream]);

  return (
    <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
      <video
        ref={videoRef}
        autoPlay
        muted
        playsInline
        aria-label="Preview of your shared screen"
        className="bg-muted aspect-video w-full rounded-md border object-contain sm:w-64"
      />
      <div className="flex flex-1 flex-col gap-3 text-sm">
        <p className="flex items-center gap-1.5 font-medium">
          <CheckCircle weight="fill" className="text-primary size-4" />
          {PREFLIGHT_PROMPTS[RecordingPreflightStatus.Live]}
        </p>
        <div className="flex items-center gap-2">
          <Microphone aria-hidden className="text-muted-foreground size-4" />
          <div
            role="meter"
            aria-label="Microphone level"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(micLevel * 100)}
            className="bg-muted h-1.5 flex-1 overflow-hidden rounded-full"
          >
            <div
              className="bg-primary h-full rounded-full transition-[width] duration-75"
              style={{ width: `${micLevel * 100}%` }}
            />
          </div>
        </div>
        <p className="text-muted-foreground text-pretty">
          Only the screen you shared is recorded. If you use more than one monitor, keep your work on this one.
        </p>
        <Button variant="ghost" size="sm" className="w-fit cursor-pointer" onClick={onChangeScreen}>
          Share a different screen
        </Button>
      </div>
    </div>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// The screen and mic are asked for from one click: the browser only opens the
// screen picker from a click, and asking for the mic straight after needs none.
/** Shares the entire screen and the mic before Start, and shows them live. */
export function RecordingPreflight() {
  const recorder = useAssessmentRecordingSession();
  const screenStream = useAssessmentRecordingStore((state) => state.screenStream);
  const [support, setSupport] = useState<RecordingSupport | null>(null);
  const [status, setStatus] = useState(RecordingPreflightStatus.Idle);
  // The shared screen while its mic is still being asked for.
  const pendingDisplayRef = useRef<MediaStream | null>(null);
  const isRecording = recorder?.status === RecorderStatus.Recording;

  // The external system is the browser's capability surface, absent on the server.
  useEffect(() => {
    setSupport(
      resolveRecordingSupport({
        hasDisplayMedia: typeof navigator.mediaDevices?.getDisplayMedia === "function",
        hasUserMedia: typeof navigator.mediaDevices?.getUserMedia === "function",
        hasIndexedDb: typeof indexedDB !== "undefined",
        mimeType:
          typeof MediaRecorder === "undefined"
            ? null
            : pickRecordingMimeType({
                candidates: ASSESSMENT_RECORDING_MIME_CANDIDATES,
                isTypeSupported: (candidate) => MediaRecorder.isTypeSupported(candidate),
              }),
        userAgent: navigator.userAgent,
        maxTouchPoints: navigator.maxTouchPoints,
      }),
    );
  }, []);

  // The external system is the capture: a share stopped from the browser's own
  // bar, or an unplugged mic, before Start sends the candidate back to sharing.
  // Once a take is capturing, the recorder owns those interruptions instead.
  useEffect(() => {
    if (screenStream === null || isRecording) return;
    const tracks = screenStream.getTracks();
    const handleTrackEnded = () => {
      useAssessmentRecordingStore.getState().releaseStreams();
      setStatus(RecordingPreflightStatus.Idle);
    };
    if (tracks.some((track) => track.readyState === "ended")) {
      handleTrackEnded();
      return;
    }
    tracks.forEach((track) => track.addEventListener("ended", handleTrackEnded));
    return () => tracks.forEach((track) => track.removeEventListener("ended", handleTrackEnded));
  }, [isRecording, screenStream]);

  // The external system is a half-finished capture, let go if the page moves on
  // before the mic is granted.
  useEffect(
    () => () => pendingDisplayRef.current?.getTracks().forEach((track) => track.stop()),
    [],
  );

  async function handleAllowMic() {
    const display = pendingDisplayRef.current;
    const [screenTrack] = display?.getVideoTracks() ?? [];
    if (screenTrack === undefined || screenTrack.readyState === "ended") {
      setStatus(RecordingPreflightStatus.Idle);
      return;
    }
    setStatus(RecordingPreflightStatus.RequestingMic);
    try {
      const mic = await navigator.mediaDevices.getUserMedia({ audio: true });
      const [micTrack] = mic.getAudioTracks();
      // A share stopped during the mic prompt is caught by the ended-track watch.
      if (micTrack === undefined) {
        mic.getTracks().forEach((track) => track.stop());
        setStatus(RecordingPreflightStatus.Idle);
        return;
      }
      pendingDisplayRef.current = null;
      // One stream carries both, so every segment plays the screen with its audio.
      useAssessmentRecordingStore.getState().setStreams({
        screenStream: new MediaStream([screenTrack, micTrack]),
        cameraStream: null,
      });
      setStatus(RecordingPreflightStatus.Live);
    } catch {
      setStatus(RecordingPreflightStatus.MicDenied);
    }
  }

  async function handleShareScreen() {
    pendingDisplayRef.current?.getTracks().forEach((track) => track.stop());
    pendingDisplayRef.current = null;
    setStatus(RecordingPreflightStatus.RequestingScreen);
    try {
      const display = await navigator.mediaDevices.getDisplayMedia(
        ASSESSMENT_RECORDING_DISPLAY_MEDIA_REQUEST,
      );
      const [screenTrack] = display.getVideoTracks();
      if (
        screenTrack === undefined ||
        !isAcceptedDisplaySurface(screenTrack.getSettings().displaySurface)
      ) {
        display.getTracks().forEach((track) => track.stop());
        setStatus(RecordingPreflightStatus.WrongSurface);
        return;
      }
      pendingDisplayRef.current = display;
      setStatus(RecordingPreflightStatus.ScreenShared);
    } catch {
      setStatus(RecordingPreflightStatus.ScreenDenied);
      return;
    }
    await handleAllowMic();
  }

  function handleChangeScreen() {
    useAssessmentRecordingStore.getState().releaseStreams();
    setStatus(RecordingPreflightStatus.Idle);
  }

  if (support === null) return null;

  return (
    <Card>
      <CardContent className="flex flex-col gap-4">
        <h2 className="flex items-center gap-2 text-sm font-medium">
          <RecordIcon className="text-destructive size-4" />
          Screen and audio recording
        </h2>
        {support !== RecordingSupport.Supported ? (
          <RecordingUnsupportedNotice support={support} />
        ) : screenStream !== null ? (
          <LiveCapture stream={screenStream} onChangeScreen={handleChangeScreen} />
        ) : (
          <PreflightPrompt
            status={status}
            onShare={() => void handleShareScreen()}
            onAllowMic={() => void handleAllowMic()}
          />
        )}
      </CardContent>
    </Card>
  );
}
