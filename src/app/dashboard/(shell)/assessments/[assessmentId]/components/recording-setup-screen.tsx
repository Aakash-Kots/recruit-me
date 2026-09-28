"use client";

import {
  ArrowLeft,
  CheckCircle,
  CircleNotch,
  Desktop,
  type Icon,
  Microphone,
  Monitor,
  RecordIcon,
  Warning,
} from "@phosphor-icons/react";
import { useRouter } from "next/navigation";
import { type ReactNode, useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { startTimedAssessment } from "@/app/dashboard/actions";
import { useAssessmentRecordingSession } from "@/hooks/use-assessment-recording-session";
import { useAudioLevel } from "@/hooks/use-audio-level";
import {
  ASSESSMENT_RECORDING_DISPLAY_MEDIA_REQUEST,
  ASSESSMENT_RECORDING_MIME_CANDIDATES,
} from "@/lib/constants/assessment-recordings";
import {
  RecorderStatus,
  RecordingPreflightStatus,
  RecordingRequirementState,
  RecordingSupport,
} from "@/lib/enums/assessment-recordings";
import { StatusTone } from "@/lib/enums/status";
import { isAcceptedDisplaySurface } from "@/lib/helpers/assessment-recordings/is-accepted-display-surface";
import { pickRecordingMimeType } from "@/lib/helpers/assessment-recordings/pick-recording-mime-type";
import { resolveRecordingSupport } from "@/lib/helpers/assessment-recordings/resolve-recording-support";
import { cn } from "@/lib/helpers/common/cn";
import { Alert, AlertDescription } from "@/shadcn-components/alert";
import { Button } from "@/shadcn-components/button";
import { Card, CardContent } from "@/shadcn-components/card";
import { AlertBanner } from "@/shared-components/alert-banner";
import { PrimaryCtaButton } from "@/shared-components/primary-cta-button";
import { useAssessmentRecordingStore } from "@/stores/assessment-recording-store";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type RecordingSetupScreenProps = {
  assessmentId: string;
  timeLimitMinutes: number;
  onBack: () => void;
};

type RecordingUnsupportedNoticeProps = {
  support: RecordingSupport.Mobile | RecordingSupport.UnsupportedBrowser;
};

type RequirementRowProps = {
  icon: Icon;
  label: string;
  state: RecordingRequirementState;
  detail: string;
  /** Shown beside the label, such as the mic's level; null for none. */
  meter: ReactNode;
  isCollapsed: boolean;
};

type AnimatedCollapseProps = {
  isCollapsed: boolean;
  children: ReactNode;
};

type RequirementStateBadgeProps = {
  state: RecordingRequirementState;
};

type MicLevelMeterProps = {
  stream: MediaStream;
};

type ShareActionProps = {
  status: RecordingPreflightStatus;
  onShare: () => void;
  onAllowMic: () => void;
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

const PREFLIGHT_FAILURE_MESSAGES: Partial<Record<RecordingPreflightStatus, string>> = {
  [RecordingPreflightStatus.WrongSurface]:
    "You shared a window or a tab. This assessment needs your entire screen, so choose Entire screen instead.",
  [RecordingPreflightStatus.ScreenDenied]:
    "Screen sharing was blocked. Allow it and try again. On macOS, your browser may also need Screen Recording permission in System Settings → Privacy & Security.",
  [RecordingPreflightStatus.MicDenied]:
    "Microphone access was blocked. Allow it in your browser's site settings, then try again.",
};

const SCREEN_REQUIREMENT_STATES: Record<RecordingPreflightStatus, RecordingRequirementState> = {
  [RecordingPreflightStatus.Idle]: RecordingRequirementState.Waiting,
  [RecordingPreflightStatus.RequestingScreen]: RecordingRequirementState.Requesting,
  [RecordingPreflightStatus.WrongSurface]: RecordingRequirementState.Blocked,
  [RecordingPreflightStatus.ScreenDenied]: RecordingRequirementState.Blocked,
  [RecordingPreflightStatus.ScreenShared]: RecordingRequirementState.Ready,
  [RecordingPreflightStatus.RequestingMic]: RecordingRequirementState.Ready,
  [RecordingPreflightStatus.MicDenied]: RecordingRequirementState.Ready,
  [RecordingPreflightStatus.Live]: RecordingRequirementState.Ready,
};

const MIC_REQUIREMENT_STATES: Record<RecordingPreflightStatus, RecordingRequirementState> = {
  [RecordingPreflightStatus.Idle]: RecordingRequirementState.Waiting,
  [RecordingPreflightStatus.RequestingScreen]: RecordingRequirementState.Waiting,
  [RecordingPreflightStatus.WrongSurface]: RecordingRequirementState.Waiting,
  [RecordingPreflightStatus.ScreenDenied]: RecordingRequirementState.Waiting,
  [RecordingPreflightStatus.ScreenShared]: RecordingRequirementState.Requesting,
  [RecordingPreflightStatus.RequestingMic]: RecordingRequirementState.Requesting,
  [RecordingPreflightStatus.MicDenied]: RecordingRequirementState.Blocked,
  [RecordingPreflightStatus.Live]: RecordingRequirementState.Ready,
};

const SCREEN_REQUIREMENT_DETAILS: Record<RecordingRequirementState, string> = {
  [RecordingRequirementState.Waiting]: "Choose Entire screen, not a window or a tab.",
  [RecordingRequirementState.Requesting]: "Choose Entire screen in your browser's prompt.",
  [RecordingRequirementState.Ready]:
    "Only this screen is recorded. If you use more than one monitor, keep your work on this one.",
  [RecordingRequirementState.Blocked]: "Not shared yet.",
};

const MIC_REQUIREMENT_DETAILS: Record<RecordingRequirementState, string> = {
  [RecordingRequirementState.Waiting]: "Your voice is recorded alongside your screen.",
  [RecordingRequirementState.Requesting]: "Allow your microphone in your browser's prompt.",
  [RecordingRequirementState.Ready]: "Live.",
  [RecordingRequirementState.Blocked]: "Not allowed yet.",
};

const REQUIREMENT_STATE_LABELS: Record<RecordingRequirementState, string> = {
  [RecordingRequirementState.Waiting]: "Not shared",
  [RecordingRequirementState.Requesting]: "Waiting",
  [RecordingRequirementState.Ready]: "Ready",
  [RecordingRequirementState.Blocked]: "Blocked",
};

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

function RequirementStateBadge({ state }: RequirementStateBadgeProps) {
  return (
    <span
      className={cn(
        "flex shrink-0 items-center gap-1.5 text-xs font-medium",
        state === RecordingRequirementState.Ready && "text-primary",
        state === RecordingRequirementState.Blocked && "text-destructive",
        (state === RecordingRequirementState.Waiting ||
          state === RecordingRequirementState.Requesting) &&
          "text-muted-foreground",
      )}
    >
      {state === RecordingRequirementState.Ready ? (
        <CheckCircle weight="fill" className="size-4" />
      ) : state === RecordingRequirementState.Blocked ? (
        <Warning weight="fill" className="size-4" />
      ) : state === RecordingRequirementState.Requesting ? (
        <CircleNotch className="size-4 motion-safe:animate-spin" />
      ) : null}
      {REQUIREMENT_STATE_LABELS[state]}
    </span>
  );
}

// Animates by grid row height, since `height: auto` cannot be transitioned.
function AnimatedCollapse({ isCollapsed, children }: AnimatedCollapseProps) {
  return (
    <div
      aria-hidden={isCollapsed}
      className={cn(
        "grid transition-[grid-template-rows,opacity] duration-300 ease-out motion-reduce:transition-none",
        isCollapsed ? "grid-rows-[0fr] opacity-0" : "grid-rows-[1fr] opacity-100",
      )}
    >
      <div className="min-h-0 overflow-hidden">{children}</div>
    </div>
  );
}

function RequirementRow({
  icon: RowIcon,
  label,
  state,
  detail,
  meter,
  isCollapsed,
}: RequirementRowProps) {
  return (
    <li
      className={cn(
        "flex items-center gap-3 transition-[padding] duration-300 ease-out motion-reduce:transition-none",
        isCollapsed ? "py-3" : "py-4",
      )}
    >
      <span
        className={cn(
          "flex size-9 shrink-0 items-center justify-center rounded-full",
          state === RecordingRequirementState.Ready
            ? "bg-primary/10 text-primary"
            : "bg-muted text-muted-foreground",
        )}
      >
        <RowIcon className="size-4" />
      </span>
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex items-center gap-3">
          <span className="text-sm font-medium">{label}</span>
          {meter}
        </div>
        <AnimatedCollapse isCollapsed={isCollapsed}>
          <p className="text-muted-foreground pt-1 text-sm text-pretty">{detail}</p>
        </AnimatedCollapse>
      </div>
      <RequirementStateBadge state={state} />
    </li>
  );
}

function MicLevelMeter({ stream }: MicLevelMeterProps) {
  const micLevel = useAudioLevel(stream);
  return (
    <div
      role="meter"
      aria-label="Microphone level"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(micLevel * 100)}
      className="bg-muted animate-in fade-in h-1.5 max-w-40 flex-1 overflow-hidden rounded-full duration-300 motion-reduce:animate-none"
    >
      <div
        className="bg-primary h-full rounded-full transition-[width] duration-75"
        style={{ width: `${micLevel * 100}%` }}
      />
    </div>
  );
}

function ShareAction({ status, onShare, onAllowMic }: ShareActionProps) {
  if (status === RecordingPreflightStatus.MicDenied) {
    return (
      <PrimaryCtaButton size="lg" className="cursor-pointer" onClick={onAllowMic}>
        <Microphone />
        Allow microphone
      </PrimaryCtaButton>
    );
  }
  const isWaiting = WAITING_STATUSES.includes(status);
  return (
    <PrimaryCtaButton size="lg" className="cursor-pointer" disabled={isWaiting} onClick={onShare}>
      {isWaiting ? <CircleNotch className="motion-safe:animate-spin" /> : <Monitor />}
      {isWaiting
        ? "Waiting for your browser…"
        : status === RecordingPreflightStatus.Idle
          ? "Share screen and microphone"
          : "Try again"}
    </PrimaryCtaButton>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Portalled to the body so it covers the app shell, whose glass surfaces would
// otherwise trap a fixed overlay. The screen and mic come from one click: the
// browser opens the screen picker only from a click, and the mic prompt needs none.
/** The full-screen step before a recorded Start: share the screen and mic, then start. */
export function RecordingSetupScreen({
  assessmentId,
  timeLimitMinutes,
  onBack,
}: RecordingSetupScreenProps) {
  const router = useRouter();
  const titleId = useId();
  const recorder = useAssessmentRecordingSession();
  const screenStream = useAssessmentRecordingStore((state) => state.screenStream);
  // Only mounted after a click, so the browser's capabilities are always readable.
  const [support] = useState(() =>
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
  const [status, setStatus] = useState(RecordingPreflightStatus.Idle);
  const [isStarting, setIsStarting] = useState(false);
  const [isClosing, setIsClosing] = useState(false);
  const [startErrorMessage, setStartErrorMessage] = useState<string | null>(null);
  // The shared screen while its mic is still being asked for.
  const pendingDisplayRef = useRef<MediaStream | null>(null);
  const isRecording = recorder?.status === RecorderStatus.Recording;
  const isLive = screenStream !== null;
  const screenState = isLive
    ? RecordingRequirementState.Ready
    : SCREEN_REQUIREMENT_STATES[status];
  const micState = isLive ? RecordingRequirementState.Ready : MIC_REQUIREMENT_STATES[status];
  const failureMessage = PREFLIGHT_FAILURE_MESSAGES[status];

  // The external system is the capture: a share stopped or a mic unplugged before
  // Start sends the candidate back to sharing; once a take runs, the recorder owns it.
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

  function handleClosed() {
    useAssessmentRecordingStore.getState().releaseStreams();
    onBack();
  }

  // Reduced motion skips the exit animation, whose end would otherwise never fire.
  function handleBack() {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      handleClosed();
      return;
    }
    setIsClosing(true);
  }

  // The take begins before the clock, so no started minute goes unrecorded. A
  // take already running from a failed press is kept and only the clock retried.
  async function handleStart() {
    setIsStarting(true);
    setStartErrorMessage(null);
    if (recorder !== null && recorder.status !== RecorderStatus.Recording) {
      const recording = await recorder.start();
      if (!recording.ok) {
        setIsStarting(false);
        setStartErrorMessage(recording.message);
        return;
      }
    }
    const result = await startTimedAssessment({ assessmentId });
    if (!result.ok) {
      setIsStarting(false);
      setStartErrorMessage(result.error.message);
    }
    router.refresh();
  }

  // The card never outgrows the window: the Start area is pinned to its bottom
  // and the body above it shrinks, then scrolls, so Start is always in view.
  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      className={cn(
        "bg-background fixed inset-0 z-50 flex flex-col duration-300 motion-reduce:animate-none",
        isClosing ? "animate-out fade-out fill-mode-forwards" : "animate-in fade-in",
      )}
      onAnimationEnd={(event) => {
        if (isClosing && event.target === event.currentTarget) handleClosed();
      }}
    >
      <header className="shrink-0 px-6 py-4">
        <Button
          variant="ghost"
          className="cursor-pointer"
          disabled={isStarting || isRecording || isClosing}
          onClick={handleBack}
        >
          <ArrowLeft />
          Back to assessment
        </Button>
      </header>
      <main className="flex min-h-0 flex-1 items-center justify-center px-6 pb-6 sm:pb-10">
        <Card
          className={cn(
            "max-h-full w-full max-w-2xl gap-0 overflow-hidden py-0 duration-300 ease-out motion-reduce:animate-none",
            isClosing
              ? "animate-out fade-out zoom-out-95 slide-out-to-bottom-4 fill-mode-forwards"
              : "animate-in fade-in zoom-in-95 slide-in-from-bottom-4",
          )}
        >
          <CardContent className="flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto pt-8 sm:px-10 sm:pt-10">
            <div className="flex shrink-0 flex-col items-center text-center">
              <span className="bg-primary/10 text-primary mb-4 flex size-16 items-center justify-center rounded-full [@media(max-height:760px)]:hidden">
                <RecordIcon weight="fill" className="size-8" />
              </span>
              <h1
                key={isLive ? "live" : "setup"}
                id={titleId}
                className="animate-in fade-in slide-in-from-bottom-1 text-2xl font-semibold tracking-tight text-balance duration-300 motion-reduce:animate-none"
              >
                {isLive ? "You're ready to start" : "Screen recording and microphone needed"}
              </h1>
              <AnimatedCollapse isCollapsed={isLive}>
                <p className="text-muted-foreground mx-auto max-w-md pt-3 text-sm text-pretty">
                  This assessment records your entire screen and your microphone from the moment
                  you start until you submit. Nothing is recorded until you press Start assessment.
                </p>
              </AnimatedCollapse>
            </div>

            {support !== RecordingSupport.Supported ? (
              <RecordingUnsupportedNotice support={support} />
            ) : (
              <>
                <ul className="shrink-0 divide-y border-y">
                  <RequirementRow
                    icon={Monitor}
                    label="Entire screen"
                    state={screenState}
                    detail={SCREEN_REQUIREMENT_DETAILS[screenState]}
                    meter={null}
                    isCollapsed={isLive}
                  />
                  <RequirementRow
                    icon={Microphone}
                    label="Microphone"
                    state={micState}
                    detail={MIC_REQUIREMENT_DETAILS[micState]}
                    meter={isLive ? <MicLevelMeter stream={screenStream} /> : null}
                    isCollapsed={isLive}
                  />
                </ul>

                {failureMessage === undefined || isLive ? null : (
                  <Alert variant="destructive" className="shrink-0">
                    <Warning />
                    <AlertDescription>{failureMessage}</AlertDescription>
                  </Alert>
                )}
                {startErrorMessage === null ? null : (
                  <Alert variant="destructive" className="shrink-0">
                    <Warning />
                    <AlertDescription>{startErrorMessage}</AlertDescription>
                  </Alert>
                )}
              </>
            )}
          </CardContent>

          {support !== RecordingSupport.Supported ? (
            <div className="h-8 shrink-0 sm:h-10" />
          ) : (
            <div className="flex shrink-0 flex-col items-center gap-3 px-6 pt-6 pb-8 sm:px-10 sm:pb-10">
              {isLive ? (
                <>
                  <PrimaryCtaButton
                    size="lg"
                    className="cursor-pointer"
                    disabled={isStarting}
                    onClick={handleStart}
                  >
                    {isStarting ? (
                      <CircleNotch className="motion-safe:animate-spin" />
                    ) : (
                      <RecordIcon weight="fill" />
                    )}
                    {isStarting ? "Starting…" : "Start assessment"}
                  </PrimaryCtaButton>
                  <p className="text-muted-foreground text-center text-xs text-pretty">
                    Your {timeLimitMinutes}-minute clock and the recording begin together. Only
                    the screen you shared is recorded, so keep your work on it.
                  </p>
                  {isStarting || isRecording ? null : (
                    <Button
                      variant="ghost"
                      size="sm"
                      className="cursor-pointer"
                      onClick={handleChangeScreen}
                    >
                      Share a different screen
                    </Button>
                  )}
                </>
              ) : (
                <ShareAction
                  status={status}
                  onShare={() => void handleShareScreen()}
                  onAllowMic={() => void handleAllowMic()}
                />
              )}
            </div>
          )}
        </Card>
      </main>
    </div>,
    document.body,
  );
}
