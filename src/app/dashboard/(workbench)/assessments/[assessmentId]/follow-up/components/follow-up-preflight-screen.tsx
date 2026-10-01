"use client";

import {
  ArrowLeft,
  Browser,
  CircleNotch,
  Code,
  Desktop,
  Microphone,
  RecordIcon,
  VideoCamera,
  Warning,
} from "@phosphor-icons/react";
import Link from "next/link";
import { useEffect, useId, useRef, useState } from "react";
import { startAssessmentFollowUp } from "@/app/dashboard/actions";
import {
  ASSESSMENT_FOLLOW_UP_ACCEPTED_DISPLAY_SURFACES,
  ASSESSMENT_RECORDING_CAMERA_CONSTRAINTS,
  ASSESSMENT_FOLLOW_UP_DISPLAY_MEDIA_REQUEST,
  ASSESSMENT_RECORDING_MIME_CANDIDATES,
} from "@/lib/constants/assessment-recordings";
import { ACTION_FALLBACK_ERROR_MESSAGE } from "@/lib/constants/errors";
import { FollowUpPreflightStatus } from "@/lib/enums/assessment-follow-ups";
import {
  AssessmentRecordingEndReason,
  DisplaySurface,
  RecorderStatus,
  RecordingRequirementState,
  RecordingSetupMode,
  RecordingSupport,
} from "@/lib/enums/assessment-recordings";
import { StatusTone } from "@/lib/enums/status";
import {
  WorkbenchBootstrapStage,
  WorkbenchSandboxStatus,
} from "@/lib/enums/workbench";
import { isAcceptedDisplaySurface } from "@/lib/helpers/assessment-recordings/is-accepted-display-surface";
import { pickRecordingMimeType } from "@/lib/helpers/assessment-recordings/pick-recording-mime-type";
import { resolveRecordingSupport } from "@/lib/helpers/assessment-recordings/resolve-recording-support";
import { buildCandidateAssessmentRoute } from "@/lib/helpers/routes/build-candidate-assessment-route";
import type {
  CaptureHandleMediaDevices,
  CaptureHandleTrack,
  SegmentedRecorder,
} from "@/lib/types/assessment-recordings";
import { Alert, AlertDescription } from "@/shadcn-components/alert";
import { Button } from "@/shadcn-components/button";
import { Card, CardContent } from "@/shadcn-components/card";
import { AlertBanner } from "@/shared-components/alert-banner";
import { AnimatedCollapse } from "@/shared-components/animated-collapse";
import { CameraSelfView } from "@/shared-components/camera-self-view";
import { MicLevelMeter } from "@/shared-components/mic-level-meter";
import { PrimaryCtaButton } from "@/shared-components/primary-cta-button";
import { RecordingRequirementRow } from "@/shared-components/recording-requirement-row";
import { useAssessmentRecordingStore } from "@/stores/assessment-recording-store";
import { useWorkbenchStore } from "@/stores/workbench-store";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type FollowUpPreflightScreenProps = {
  assessmentId: string;
  recorder: SegmentedRecorder;
  /** Re-opens the sandbox, since the panes' own retry sits beneath this screen. */
  onRetryWorkspace: () => void;
  isRetryingWorkspace: boolean;
} & (
  | {
      mode: RecordingSetupMode.Start;
      questionCount: number;
      totalSuggestedMinutes: number;
    }
  | {
      mode: RecordingSetupMode.Resume;
      /** Why the last take ended, which the screen explains. */
      reason: AssessmentRecordingEndReason;
    }
);

type UnsupportedSupport = RecordingSupport.Mobile | RecordingSupport.UnsupportedBrowser;

type ShareActionProps = {
  status: FollowUpPreflightStatus;
  onShare: () => void;
  onAllowDevices: () => void;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const UNSUPPORTED_MESSAGES: Record<UnsupportedSupport, string> = {
  [RecordingSupport.Mobile]:
    "This follow-up records this tab and your camera, which phones and tablets can't share. Open this page on a desktop or laptop computer.",
  [RecordingSupport.UnsupportedBrowser]:
    "This browser can't record this tab, your camera and your microphone. Open this page in a recent Chrome, Edge, Firefox or Safari.",
};

const INTERRUPTION_TITLES: Record<AssessmentRecordingEndReason, string> = {
  [AssessmentRecordingEndReason.ShareStopped]: "You stopped sharing this tab",
  [AssessmentRecordingEndReason.DeviceLost]: "Your camera or microphone disconnected",
  [AssessmentRecordingEndReason.PageClosed]: "Recording paused when the page reloaded",
  [AssessmentRecordingEndReason.Completed]: "Your recording stopped",
  [AssessmentRecordingEndReason.UploadWindowClosed]: "The recording window has closed",
};

const PREFLIGHT_FAILURE_MESSAGES: Partial<Record<FollowUpPreflightStatus, string>> = {
  [FollowUpPreflightStatus.WrongSurface]:
    "That wasn't this tab. Share this tab, or your entire screen if your browser doesn't offer it. Windows and other tabs can't be recorded.",
  [FollowUpPreflightStatus.ScreenDenied]:
    "Sharing was blocked. Allow it and try again. On macOS, your browser may also need Screen Recording permission in System Settings → Privacy & Security.",
  [FollowUpPreflightStatus.DevicesDenied]:
    "Camera or microphone access was blocked. Allow both in your browser's site settings, then try again.",
};

const SCREEN_REQUIREMENT_STATES: Record<FollowUpPreflightStatus, RecordingRequirementState> = {
  [FollowUpPreflightStatus.Idle]: RecordingRequirementState.Waiting,
  [FollowUpPreflightStatus.RequestingScreen]: RecordingRequirementState.Requesting,
  [FollowUpPreflightStatus.WrongSurface]: RecordingRequirementState.Blocked,
  [FollowUpPreflightStatus.ScreenDenied]: RecordingRequirementState.Blocked,
  [FollowUpPreflightStatus.RequestingDevices]: RecordingRequirementState.Ready,
  [FollowUpPreflightStatus.DevicesDenied]: RecordingRequirementState.Ready,
  [FollowUpPreflightStatus.Live]: RecordingRequirementState.Ready,
};

const DEVICE_REQUIREMENT_STATES: Record<FollowUpPreflightStatus, RecordingRequirementState> = {
  [FollowUpPreflightStatus.Idle]: RecordingRequirementState.Waiting,
  [FollowUpPreflightStatus.RequestingScreen]: RecordingRequirementState.Waiting,
  [FollowUpPreflightStatus.WrongSurface]: RecordingRequirementState.Waiting,
  [FollowUpPreflightStatus.ScreenDenied]: RecordingRequirementState.Waiting,
  [FollowUpPreflightStatus.RequestingDevices]: RecordingRequirementState.Requesting,
  [FollowUpPreflightStatus.DevicesDenied]: RecordingRequirementState.Blocked,
  [FollowUpPreflightStatus.Live]: RecordingRequirementState.Ready,
};

const SCREEN_REQUIREMENT_DETAILS: Record<RecordingRequirementState, string> = {
  [RecordingRequirementState.Waiting]:
    "Share this tab. If your browser doesn't offer it, share your entire screen.",
  [RecordingRequirementState.Requesting]: "Choose this tab in your browser's prompt.",
  [RecordingRequirementState.Ready]: "Recorded with your microphone. Keep this workspace in view.",
  [RecordingRequirementState.Blocked]: "Not shared yet.",
};

const CAMERA_REQUIREMENT_DETAILS: Record<RecordingRequirementState, string> = {
  [RecordingRequirementState.Waiting]: "Recorded as its own video, beside this tab.",
  [RecordingRequirementState.Requesting]: "Allow your camera in your browser's prompt.",
  [RecordingRequirementState.Ready]: "Live.",
  [RecordingRequirementState.Blocked]: "Not allowed yet.",
};

const MIC_REQUIREMENT_DETAILS: Record<RecordingRequirementState, string> = {
  [RecordingRequirementState.Waiting]: "Talk through your answers as you work.",
  [RecordingRequirementState.Requesting]: "Allow your microphone in your browser's prompt.",
  [RecordingRequirementState.Ready]: "Live.",
  [RecordingRequirementState.Blocked]: "Not allowed yet.",
};

const WORKSPACE_REQUIREMENT_DETAILS: Record<RecordingRequirementState, string> = {
  [RecordingRequirementState.Waiting]: "Your submitted code is being checked out.",
  [RecordingRequirementState.Requesting]: "Your submitted code is being checked out.",
  [RecordingRequirementState.Ready]: "Your submitted code is ready to work in.",
  [RecordingRequirementState.Blocked]: "Your workspace could not start.",
};

const WAITING_STATUSES: readonly FollowUpPreflightStatus[] = [
  FollowUpPreflightStatus.RequestingScreen,
  FollowUpPreflightStatus.RequestingDevices,
];

const BLOCKED_SANDBOX_STATUSES: readonly WorkbenchSandboxStatus[] = [
  WorkbenchSandboxStatus.Paused,
  WorkbenchSandboxStatus.Terminated,
  WorkbenchSandboxStatus.Failed,
];

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

function ShareAction({ status, onShare, onAllowDevices }: ShareActionProps) {
  if (status === FollowUpPreflightStatus.DevicesDenied) {
    return (
      <PrimaryCtaButton size="lg" className="cursor-pointer" onClick={onAllowDevices}>
        <VideoCamera />
        Allow camera and microphone
      </PrimaryCtaButton>
    );
  }
  const isWaiting = WAITING_STATUSES.includes(status);
  return (
    <PrimaryCtaButton size="lg" className="cursor-pointer" disabled={isWaiting} onClick={onShare}>
      {isWaiting ? <CircleNotch className="motion-safe:animate-spin" /> : <Browser />}
      {isWaiting
        ? "Waiting for your browser…"
        : status === FollowUpPreflightStatus.Idle
          ? "Share this tab, camera and microphone"
          : "Try again"}
    </PrimaryCtaButton>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// The tab is asked for before the camera: the browser opens its share picker
// only from a click, and a permission prompt in between would spend that click.
/** The step over the workspace to share this tab, camera and mic, then start or resume the take. */
export function FollowUpPreflightScreen(props: FollowUpPreflightScreenProps) {
  const { assessmentId, recorder, onRetryWorkspace, isRetryingWorkspace } = props;
  const isResume = props.mode === RecordingSetupMode.Resume;
  const titleId = useId();
  const screenStream = useAssessmentRecordingStore((state) => state.screenStream);
  const cameraStream = useAssessmentRecordingStore((state) => state.cameraStream);
  const sandboxStatus = useWorkbenchStore((state) => state.connection.sandboxStatus);
  const bootstrapStage = useWorkbenchStore((state) => state.bootstrap.stage);
  // Only mounted on the client, so the browser's capabilities are always readable.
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
  const [status, setStatus] = useState(FollowUpPreflightStatus.Idle);
  const [isStarting, setIsStarting] = useState(false);
  const [startErrorMessage, setStartErrorMessage] = useState<string | null>(null);
  // The shared tab while the camera and mic are still being asked for.
  const pendingDisplayRef = useRef<MediaStream | null>(null);

  const isRecording = recorder.status === RecorderStatus.Recording;
  const isLive = screenStream !== null && cameraStream !== null;
  const screenState = isLive ? RecordingRequirementState.Ready : SCREEN_REQUIREMENT_STATES[status];
  const deviceState = isLive ? RecordingRequirementState.Ready : DEVICE_REQUIREMENT_STATES[status];
  const workspaceState =
    bootstrapStage === WorkbenchBootstrapStage.Failed ||
    (sandboxStatus !== null && BLOCKED_SANDBOX_STATUSES.includes(sandboxStatus))
      ? RecordingRequirementState.Blocked
      : sandboxStatus === WorkbenchSandboxStatus.Running &&
          bootstrapStage === WorkbenchBootstrapStage.Ready
        ? RecordingRequirementState.Ready
        : RecordingRequirementState.Requesting;
  const isWorkspaceReady = workspaceState === RecordingRequirementState.Ready;
  const failureMessage = PREFLIGHT_FAILURE_MESSAGES[status];

  // The external system is the capture: a share stopped or a device unplugged
  // before Start sends the candidate back to sharing; once a take runs, the
  // recorder owns it.
  useEffect(() => {
    if (screenStream === null || isRecording) return;
    const tracks = [...screenStream.getTracks(), ...(cameraStream?.getTracks() ?? [])];
    const handleTrackEnded = () => {
      useAssessmentRecordingStore.getState().releaseStreams();
      setStatus(FollowUpPreflightStatus.Idle);
    };
    if (tracks.some((track) => track.readyState === "ended")) {
      handleTrackEnded();
      return;
    }
    tracks.forEach((track) => track.addEventListener("ended", handleTrackEnded));
    return () => tracks.forEach((track) => track.removeEventListener("ended", handleTrackEnded));
  }, [cameraStream, isRecording, screenStream]);

  // The external system is a half-finished capture, let go if the page moves on
  // before the camera and mic are granted.
  useEffect(
    () => () => pendingDisplayRef.current?.getTracks().forEach((track) => track.stop()),
    [],
  );

  async function handleAllowDevices() {
    const [screenTrack] = pendingDisplayRef.current?.getVideoTracks() ?? [];
    if (screenTrack === undefined || screenTrack.readyState === "ended") {
      setStatus(FollowUpPreflightStatus.Idle);
      return;
    }
    setStatus(FollowUpPreflightStatus.RequestingDevices);
    try {
      const devices = await navigator.mediaDevices.getUserMedia({
        video: ASSESSMENT_RECORDING_CAMERA_CONSTRAINTS,
        audio: true,
      });
      const [micTrack] = devices.getAudioTracks();
      const cameraTracks = devices.getVideoTracks();
      if (micTrack === undefined || cameraTracks.length === 0) {
        devices.getTracks().forEach((track) => track.stop());
        setStatus(FollowUpPreflightStatus.DevicesDenied);
        return;
      }
      pendingDisplayRef.current = null;
      // The mic rides the tab's stream, so every screen segment plays with its audio.
      useAssessmentRecordingStore.getState().setStreams({
        screenStream: new MediaStream([screenTrack, micTrack]),
        cameraStream: new MediaStream(cameraTracks),
        microphoneStream: null,
        callAudioMix: null,
      });
      setStatus(FollowUpPreflightStatus.Live);
    } catch {
      setStatus(FollowUpPreflightStatus.DevicesDenied);
    }
  }

  // Chromium reports which page a tab share captured, so this tab tags itself
  // first; a share of any other tab comes back without the tag and is refused.
  async function handleShare() {
    useAssessmentRecordingStore.getState().primeAlertAudio();
    pendingDisplayRef.current?.getTracks().forEach((track) => track.stop());
    pendingDisplayRef.current = null;
    setStatus(FollowUpPreflightStatus.RequestingScreen);
    const captureHandle = crypto.randomUUID();
    const mediaDevices: CaptureHandleMediaDevices = navigator.mediaDevices;
    mediaDevices.setCaptureHandleConfig?.({
      handle: captureHandle,
      permittedOrigins: [window.location.origin],
    });
    try {
      const display = await navigator.mediaDevices.getDisplayMedia(
        ASSESSMENT_FOLLOW_UP_DISPLAY_MEDIA_REQUEST,
      );
      const [screenTrack]: (CaptureHandleTrack | undefined)[] = display.getVideoTracks();
      const surface = screenTrack?.getSettings().displaySurface;
      const isOtherTab =
        surface === DisplaySurface.Browser &&
        screenTrack?.getCaptureHandle !== undefined &&
        screenTrack.getCaptureHandle()?.handle !== captureHandle;
      if (
        screenTrack === undefined ||
        isOtherTab ||
        !isAcceptedDisplaySurface({
          surface,
          accepted: ASSESSMENT_FOLLOW_UP_ACCEPTED_DISPLAY_SURFACES,
        })
      ) {
        display.getTracks().forEach((track) => track.stop());
        setStatus(FollowUpPreflightStatus.WrongSurface);
        return;
      }
      pendingDisplayRef.current = display;
    } catch {
      setStatus(FollowUpPreflightStatus.ScreenDenied);
      return;
    }
    await handleAllowDevices();
  }

  function handleShareAgain() {
    useAssessmentRecordingStore.getState().releaseStreams();
    setStatus(FollowUpPreflightStatus.Idle);
  }

  // The take begins before the follow-up does, so the first question is never
  // shown unrecorded. A take left running by a failed press is kept.
  async function handleStart() {
    useAssessmentRecordingStore.getState().primeAlertAudio();
    setIsStarting(true);
    setStartErrorMessage(null);
    if (!isRecording) {
      const recording = await recorder.start();
      if (!recording.ok) {
        setIsStarting(false);
        setStartErrorMessage(recording.message);
        return;
      }
    }
    // A live take is all a resume needs; the session lets this screen go once it records.
    if (isResume) return;
    // A dropped connection rejects instead of returning a failed result.
    const result = await startAssessmentFollowUp({ assessmentId }).catch(() => null);
    if (result === null || !result.ok) {
      setIsStarting(false);
      setStartErrorMessage(result === null ? ACTION_FALLBACK_ERROR_MESSAGE : result.error.message);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      className="bg-background/80 animate-in fade-in fixed inset-0 z-50 flex flex-col backdrop-blur-sm duration-300 motion-reduce:animate-none"
    >
      <header className="flex h-14 shrink-0 items-center px-6">
        {isResume ? null : (
          <Button asChild variant="ghost" className="cursor-pointer">
            <Link href={buildCandidateAssessmentRoute({ assessmentId })}>
              <ArrowLeft />
              Back to assessment
            </Link>
          </Button>
        )}
      </header>
      <main className="flex min-h-0 flex-1 items-center justify-center px-6 pb-6 sm:pb-10">
        <Card className="max-h-full w-full max-w-2xl gap-0 overflow-hidden py-0">
          <CardContent className="flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto pt-8 sm:px-10 sm:pt-10">
            <div className="flex shrink-0 flex-col items-center text-center">
              {isLive ? (
                <CameraSelfView className="mb-4 max-w-72" />
              ) : (
                <span className="bg-primary/10 text-primary mb-4 flex size-16 items-center justify-center rounded-full [@media(max-height:760px)]:hidden">
                  <RecordIcon weight="fill" className="size-8" />
                </span>
              )}
              <h1
                id={titleId}
                className="text-2xl font-semibold tracking-tight text-balance"
              >
                {isLive
                  ? isResume
                    ? "You're ready to resume"
                    : "You're ready to start"
                  : props.mode === RecordingSetupMode.Resume
                    ? INTERRUPTION_TITLES[props.reason]
                    : "Camera, microphone and this tab needed"}
              </h1>
              <AnimatedCollapse isCollapsed={isLive}>
                <p className="text-muted-foreground mx-auto max-w-md pt-3 text-sm text-pretty">
                  {props.mode === RecordingSetupMode.Resume
                    ? "This follow-up records your camera, your microphone and this tab until you finish. Share them again to keep recording. The clock keeps running meanwhile."
                    : `${props.questionCount} questions, about ${props.totalSuggestedMinutes} minutes. Your camera, your microphone and this tab are recorded from Start until you finish. Nothing is recorded before you press Start.`}
                </p>
              </AnimatedCollapse>
            </div>

            {support !== RecordingSupport.Supported ? (
              <AlertBanner tone={StatusTone.Amber} icon={Desktop}>
                {UNSUPPORTED_MESSAGES[support]}
              </AlertBanner>
            ) : (
              <>
                <ul className="shrink-0 divide-y border-y">
                  <RecordingRequirementRow
                    icon={Browser}
                    label="This tab"
                    state={screenState}
                    detail={SCREEN_REQUIREMENT_DETAILS[screenState]}
                    meter={null}
                    action={null}
                    isCollapsed={isLive}
                  />
                  <RecordingRequirementRow
                    icon={VideoCamera}
                    label="Camera"
                    state={deviceState}
                    detail={CAMERA_REQUIREMENT_DETAILS[deviceState]}
                    meter={null}
                    action={null}
                    isCollapsed={isLive}
                  />
                  <RecordingRequirementRow
                    icon={Microphone}
                    label="Microphone"
                    state={deviceState}
                    detail={MIC_REQUIREMENT_DETAILS[deviceState]}
                    meter={isLive ? <MicLevelMeter stream={screenStream} /> : null}
                    action={null}
                    isCollapsed={isLive}
                  />
                  <RecordingRequirementRow
                    icon={Code}
                    label="Workspace"
                    state={workspaceState}
                    detail={WORKSPACE_REQUIREMENT_DETAILS[workspaceState]}
                    meter={null}
                    action={
                      workspaceState === RecordingRequirementState.Blocked ? (
                        <Button
                          variant="outline"
                          size="sm"
                          className="cursor-pointer"
                          disabled={isRetryingWorkspace}
                          onClick={onRetryWorkspace}
                        >
                          {isRetryingWorkspace ? "Starting…" : "Try again"}
                        </Button>
                      ) : null
                    }
                    isCollapsed={isLive && isWorkspaceReady}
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
                    disabled={isStarting || !isWorkspaceReady}
                    onClick={() => void handleStart()}
                  >
                    {isStarting || !isWorkspaceReady ? (
                      <CircleNotch className="motion-safe:animate-spin" />
                    ) : (
                      <RecordIcon weight="fill" />
                    )}
                    {!isWorkspaceReady
                      ? "Waiting for your workspace…"
                      : isResume
                        ? isStarting
                          ? "Resuming…"
                          : "Resume recording"
                        : isStarting
                          ? "Starting…"
                          : "Start follow-up"}
                  </PrimaryCtaButton>
                  {isResume ? null : (
                    <p className="text-muted-foreground text-center text-xs text-pretty">
                      The first question appears when you press Start.
                    </p>
                  )}
                  {isStarting || isRecording ? null : (
                    <Button
                      variant="ghost"
                      size="sm"
                      className="cursor-pointer"
                      onClick={handleShareAgain}
                    >
                      Share again
                    </Button>
                  )}
                </>
              ) : (
                <ShareAction
                  status={status}
                  onShare={() => void handleShare()}
                  onAllowDevices={() => void handleAllowDevices()}
                />
              )}
            </div>
          )}
        </Card>
      </main>
    </div>
  );
}
