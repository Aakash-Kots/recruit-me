"use client";

import {
  ArrowLeft,
  Browser,
  CircleNotch,
  ClockCountdown,
  Headphones,
  Headset,
  Microphone,
  Monitor,
  RecordIcon,
  SpeakerHigh,
  SpeakerSimpleSlash,
  VideoCamera,
  Warning,
} from "@phosphor-icons/react";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { RecordingResumeTimeLeft } from "@/app/dashboard/(shell)/assessments/[assessmentId]/components/recording-resume-time-left";
import { useAssessmentRecordingSession } from "@/hooks/use-assessment-recording-session";
import { useCandidateAssessmentActions } from "@/hooks/use-candidate-assessment-actions";
import { useSimulationRelayProbe } from "@/hooks/use-simulation-relay-probe";
import { useVoiceSamplePlayer } from "@/hooks/use-voice-sample-player";
import {
  ASSESSMENT_RECORDING_ACCEPTED_DISPLAY_SURFACES,
  ASSESSMENT_RECORDING_CAMERA_CONSTRAINTS,
  ASSESSMENT_RECORDING_DISPLAY_MEDIA_REQUEST,
  ASSESSMENT_RECORDING_INTERRUPTION_TITLES,
  ASSESSMENT_RECORDING_MIME_CANDIDATES,
} from "@/lib/constants/assessment-recordings";
import {
  SIMULATION_MICROPHONE_CONSTRAINTS,
  SIMULATION_PERSONA_VOICES,
} from "@/lib/constants/simulations";
import {
  AssessmentRecordingEndReason,
  RecorderStatus,
  RecordingRequirementState,
  RecordingSetupMode,
  RecordingSupport,
} from "@/lib/enums/assessment-recordings";
import {
  SimulationAudioOutput,
  SimulationCapturePreflightStatus,
  type SimulationPersonaVoice,
  SimulationPreflightCheck,
  SimulationRelayProbeStatus,
} from "@/lib/enums/simulations";
import { isAcceptedDisplaySurface } from "@/lib/helpers/assessment-recordings/is-accepted-display-surface";
import { pickRecordingMimeType } from "@/lib/helpers/assessment-recordings/pick-recording-mime-type";
import { resolveRecordingSupport } from "@/lib/helpers/assessment-recordings/resolve-recording-support";
import { cn } from "@/lib/helpers/common/cn";
import { Alert, AlertDescription } from "@/shadcn-components/alert";
import { Button } from "@/shadcn-components/button";
import { Card, CardContent } from "@/shadcn-components/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/shadcn-components/select";
import { CameraSelfView } from "@/shared-components/camera-self-view";
import { MicLevelMeter } from "@/shared-components/mic-level-meter";
import { PrimaryCtaButton } from "@/shared-components/primary-cta-button";
import { RecordingRequirementRow } from "@/shared-components/recording-requirement-row";
import { useAssessmentRecordingStore } from "@/stores/assessment-recording-store";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type SimulationPreflightProps =
  | {
      mode: RecordingSetupMode.Start;
      assessmentId: string;
      timeLimitMinutes: number;
      /** The caller's voice, which the speaker check plays a line in. */
      callerVoice: SimulationPersonaVoice;
      onBack: () => void;
    }
  | {
      mode: RecordingSetupMode.Resume;
      /** Why the last take ended, which the screen explains. */
      reason: AssessmentRecordingEndReason;
      dueAt: Date | null;
      serverNow: Date;
    };

type MicrophonePickerProps = {
  inputDevices: readonly MediaDeviceInfo[];
  deviceId: string | null;
  onPickDevice: (deviceId: string) => void;
};

type ShareActionProps = {
  status: SimulationCapturePreflightStatus;
  isSupported: boolean;
  onShare: () => void;
  onAllowDevices: () => void;
};

type CallAudioChecksProps = {
  callerVoice: SimulationPersonaVoice;
  browserSupport: RecordingSupport;
  relayProbeStatus: SimulationRelayProbeStatus;
  onCheckRelayAgain: () => void;
  hasHeardSample: boolean;
  onConfirmHeard: () => void;
  audioOutput: SimulationAudioOutput | null;
  onPickAudioOutput: (audioOutput: SimulationAudioOutput) => void;
};

type SpeakerActionProps = {
  isPlaying: boolean;
  hasPlayedSample: boolean;
  onTogglePlay: () => void;
  onConfirmHeard: () => void;
};

type AudioOutputActionProps = {
  audioOutput: SimulationAudioOutput | null;
  onPick: (audioOutput: SimulationAudioOutput) => void;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const PREFLIGHT_CHECK_LABELS: Record<SimulationPreflightCheck, string> = {
  [SimulationPreflightCheck.Screen]: "Entire screen",
  [SimulationPreflightCheck.Camera]: "Camera",
  [SimulationPreflightCheck.Microphone]: "Microphone",
  [SimulationPreflightCheck.Speaker]: "Speaker",
  [SimulationPreflightCheck.Headphones]: "Headphones",
  [SimulationPreflightCheck.BrowserSupport]: "Browser",
  [SimulationPreflightCheck.QuietSpace]: "A quiet space",
};

// A simulation records the camera as well, so a lost device may be either.
const INTERRUPTION_TITLES: Record<AssessmentRecordingEndReason, string> = {
  ...ASSESSMENT_RECORDING_INTERRUPTION_TITLES,
  [AssessmentRecordingEndReason.DeviceLost]:
    "Your camera or microphone disconnected",
};

const PREFLIGHT_FAILURE_MESSAGES: Partial<
  Record<SimulationCapturePreflightStatus, string>
> = {
  [SimulationCapturePreflightStatus.WrongSurface]:
    "You shared a window or a tab. This assessment needs your entire screen, so choose Entire screen instead.",
  [SimulationCapturePreflightStatus.ScreenDenied]:
    "Screen sharing was blocked. Allow it and try again. On macOS, your browser may also need Screen Recording permission in System Settings → Privacy & Security.",
  [SimulationCapturePreflightStatus.DevicesDenied]:
    "Camera or microphone access was blocked. Allow both in your browser's site settings, then try again.",
};

const SCREEN_REQUIREMENT_STATES: Record<
  SimulationCapturePreflightStatus,
  RecordingRequirementState
> = {
  [SimulationCapturePreflightStatus.Idle]: RecordingRequirementState.Waiting,
  [SimulationCapturePreflightStatus.RequestingScreen]:
    RecordingRequirementState.Requesting,
  [SimulationCapturePreflightStatus.WrongSurface]:
    RecordingRequirementState.Blocked,
  [SimulationCapturePreflightStatus.ScreenDenied]:
    RecordingRequirementState.Blocked,
  [SimulationCapturePreflightStatus.RequestingDevices]:
    RecordingRequirementState.Ready,
  [SimulationCapturePreflightStatus.DevicesDenied]:
    RecordingRequirementState.Ready,
  [SimulationCapturePreflightStatus.Live]: RecordingRequirementState.Ready,
};

const DEVICE_REQUIREMENT_STATES: Record<
  SimulationCapturePreflightStatus,
  RecordingRequirementState
> = {
  [SimulationCapturePreflightStatus.Idle]: RecordingRequirementState.Waiting,
  [SimulationCapturePreflightStatus.RequestingScreen]:
    RecordingRequirementState.Waiting,
  [SimulationCapturePreflightStatus.WrongSurface]:
    RecordingRequirementState.Waiting,
  [SimulationCapturePreflightStatus.ScreenDenied]:
    RecordingRequirementState.Waiting,
  [SimulationCapturePreflightStatus.RequestingDevices]:
    RecordingRequirementState.Requesting,
  [SimulationCapturePreflightStatus.DevicesDenied]:
    RecordingRequirementState.Blocked,
  [SimulationCapturePreflightStatus.Live]: RecordingRequirementState.Ready,
};

const SCREEN_REQUIREMENT_DETAILS: Record<RecordingRequirementState, string> = {
  [RecordingRequirementState.Waiting]:
    "Choose Entire screen, not a window or a tab.",
  [RecordingRequirementState.Requesting]:
    "Choose Entire screen in your browser's prompt.",
  [RecordingRequirementState.Ready]:
    "Only this screen is recorded. If you use more than one monitor, keep the call on this one.",
  [RecordingRequirementState.Blocked]: "Not shared yet.",
};

const CAMERA_REQUIREMENT_DETAILS: Record<RecordingRequirementState, string> = {
  [RecordingRequirementState.Waiting]:
    "The hiring team sees who is on the call.",
  [RecordingRequirementState.Requesting]:
    "Allow your camera in your browser's prompt.",
  [RecordingRequirementState.Ready]: "Your face is visible.",
  [RecordingRequirementState.Blocked]: "Not allowed yet.",
};

const MIC_REQUIREMENT_DETAILS: Record<RecordingRequirementState, string> = {
  [RecordingRequirementState.Waiting]: "The caller hears you through it.",
  [RecordingRequirementState.Requesting]:
    "Allow your microphone in your browser's prompt.",
  [RecordingRequirementState.Ready]: "Say something: the bar should move.",
  [RecordingRequirementState.Blocked]: "Not allowed yet.",
};

const BROWSER_SUPPORT_DETAILS: Record<RecordingSupport, string> = {
  [RecordingSupport.Supported]: "This browser can carry and record the call.",
  [RecordingSupport.Mobile]:
    "Phones and tablets can't share an entire screen. Open this page on a desktop or laptop computer.",
  [RecordingSupport.UnsupportedBrowser]:
    "This browser can't carry and record a live call. Open this page in a recent Chrome, Edge, Firefox or Safari.",
};

const RELAY_PROBE_DETAILS: Record<SimulationRelayProbeStatus, string> = {
  [SimulationRelayProbeStatus.Checking]:
    "Checking this browser can reach the call service…",
  [SimulationRelayProbeStatus.Reachable]:
    BROWSER_SUPPORT_DETAILS[RecordingSupport.Supported],
  [SimulationRelayProbeStatus.Blocked]:
    "Your network is blocking the call service. Try another network, or turn off a VPN or proxy, then check again.",
};

const RELAY_PROBE_STATES: Record<
  SimulationRelayProbeStatus,
  RecordingRequirementState
> = {
  [SimulationRelayProbeStatus.Checking]: RecordingRequirementState.Requesting,
  [SimulationRelayProbeStatus.Reachable]: RecordingRequirementState.Ready,
  [SimulationRelayProbeStatus.Blocked]: RecordingRequirementState.Blocked,
};

const AUDIO_OUTPUT_DETAILS: Record<SimulationAudioOutput, string> = {
  [SimulationAudioOutput.Headphones]:
    "Best: the caller won't hear its own voice back.",
  [SimulationAudioOutput.Speakers]:
    "That works. Keep the volume moderate so the caller doesn't hear itself.",
};

const AUDIO_OUTPUT_LABELS: Record<SimulationAudioOutput, string> = {
  [SimulationAudioOutput.Headphones]: "Headphones",
  [SimulationAudioOutput.Speakers]: "Speakers",
};

const WAITING_STATUSES: readonly SimulationCapturePreflightStatus[] = [
  SimulationCapturePreflightStatus.RequestingScreen,
  SimulationCapturePreflightStatus.RequestingDevices,
];

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

function MicrophonePicker({
  inputDevices,
  deviceId,
  onPickDevice,
}: MicrophonePickerProps) {
  if (inputDevices.length < 2) return null;

  return (
    <Select value={deviceId ?? undefined} onValueChange={onPickDevice}>
      <SelectTrigger
        size="sm"
        aria-label="Microphone"
        className="max-w-48 cursor-pointer"
      >
        <SelectValue placeholder="Choose a microphone" />
      </SelectTrigger>
      <SelectContent>
        {inputDevices.map((device, index) => (
          <SelectItem
            key={device.deviceId}
            value={device.deviceId}
            className="cursor-pointer"
          >
            {device.label === "" ? `Microphone ${index + 1}` : device.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

function ShareAction({
  status,
  isSupported,
  onShare,
  onAllowDevices,
}: ShareActionProps) {
  if (status === SimulationCapturePreflightStatus.DevicesDenied) {
    return (
      <PrimaryCtaButton
        size="lg"
        className="cursor-pointer"
        onClick={onAllowDevices}
      >
        <VideoCamera />
        Allow camera and microphone
      </PrimaryCtaButton>
    );
  }
  const isWaiting = WAITING_STATUSES.includes(status);
  return (
    <PrimaryCtaButton
      size="lg"
      className="cursor-pointer"
      disabled={isWaiting || !isSupported}
      onClick={onShare}
    >
      {isWaiting ? (
        <CircleNotch className="motion-safe:animate-spin" />
      ) : (
        <Monitor />
      )}
      {isWaiting
        ? "Waiting for your browser…"
        : status === SimulationCapturePreflightStatus.Idle
          ? "Share screen, camera and microphone"
          : "Try again"}
    </PrimaryCtaButton>
  );
}

function SpeakerAction({
  isPlaying,
  hasPlayedSample,
  onTogglePlay,
  onConfirmHeard,
}: SpeakerActionProps) {
  return (
    <div className="flex items-center gap-2">
      <Button
        variant="outline"
        size="sm"
        className="cursor-pointer"
        onClick={onTogglePlay}
      >
        {isPlaying ? "Stop" : hasPlayedSample ? "Play again" : "Play a sample"}
      </Button>
      {hasPlayedSample ? (
        <Button
          variant="secondary"
          size="sm"
          className="cursor-pointer"
          onClick={onConfirmHeard}
        >
          I can hear it
        </Button>
      ) : null}
    </div>
  );
}

function AudioOutputAction({ audioOutput, onPick }: AudioOutputActionProps) {
  return (
    <div className="flex items-center gap-2">
      {Object.values(SimulationAudioOutput).map((option) => (
        <Button
          key={option}
          variant={audioOutput === option ? "secondary" : "outline"}
          size="sm"
          aria-pressed={audioOutput === option}
          className="cursor-pointer"
          onClick={() => onPick(option)}
        >
          {AUDIO_OUTPUT_LABELS[option]}
        </Button>
      ))}
    </div>
  );
}

// Only the first start asks these: a resumed take keeps the speakers and the
// browser the candidate already checked.
function CallAudioChecks({
  callerVoice,
  browserSupport,
  relayProbeStatus,
  onCheckRelayAgain,
  hasHeardSample,
  onConfirmHeard,
  audioOutput,
  onPickAudioOutput,
}: CallAudioChecksProps) {
  const player = useVoiceSamplePlayer();
  const isSupported = browserSupport === RecordingSupport.Supported;
  const [hasPlayedSample, setHasPlayedSample] = useState(false);
  const sampleUrl =
    SIMULATION_PERSONA_VOICES.find((option) => option.voice === callerVoice)
      ?.sampleUrl ?? null;
  const isSamplePlaying = sampleUrl !== null && player.playingUrl === sampleUrl;

  function handleToggleSample() {
    if (sampleUrl === null) return;
    player.toggle(sampleUrl);
    setHasPlayedSample(true);
  }

  return (
    <>
      <RecordingRequirementRow
        icon={SpeakerHigh}
        label={PREFLIGHT_CHECK_LABELS[SimulationPreflightCheck.Speaker]}
        state={
          hasHeardSample
            ? RecordingRequirementState.Ready
            : isSamplePlaying
              ? RecordingRequirementState.Requesting
              : RecordingRequirementState.Waiting
        }
        detail={
          hasHeardSample
            ? "You'll hear the caller clearly."
            : hasPlayedSample
              ? "Can you hear it? If not, check your volume and output device, then play it again."
              : "Play a line in your caller's voice and check you can hear it."
        }
        meter={null}
        action={
          hasHeardSample ? null : (
            <SpeakerAction
              isPlaying={isSamplePlaying}
              hasPlayedSample={hasPlayedSample}
              onTogglePlay={handleToggleSample}
              onConfirmHeard={onConfirmHeard}
            />
          )
        }
        isCollapsed={false}
      />
      <RecordingRequirementRow
        icon={Headphones}
        label={PREFLIGHT_CHECK_LABELS[SimulationPreflightCheck.Headphones]}
        state={
          audioOutput === null
            ? RecordingRequirementState.Waiting
            : RecordingRequirementState.Ready
        }
        detail={
          audioOutput === null
            ? "Recommended, so the caller doesn't hear its own voice back."
            : AUDIO_OUTPUT_DETAILS[audioOutput]
        }
        meter={null}
        action={
          <AudioOutputAction
            audioOutput={audioOutput}
            onPick={onPickAudioOutput}
          />
        }
        isCollapsed={false}
      />
      <RecordingRequirementRow
        icon={Browser}
        label={PREFLIGHT_CHECK_LABELS[SimulationPreflightCheck.BrowserSupport]}
        state={
          isSupported
            ? RELAY_PROBE_STATES[relayProbeStatus]
            : RecordingRequirementState.Blocked
        }
        detail={
          isSupported
            ? RELAY_PROBE_DETAILS[relayProbeStatus]
            : BROWSER_SUPPORT_DETAILS[browserSupport]
        }
        meter={null}
        action={
          isSupported &&
          relayProbeStatus === SimulationRelayProbeStatus.Blocked ? (
            <Button
              variant="outline"
              size="sm"
              className="cursor-pointer"
              onClick={onCheckRelayAgain}
            >
              Check again
            </Button>
          ) : null
        }
        isCollapsed={false}
      />
      <RecordingRequirementRow
        icon={SpeakerSimpleSlash}
        label={PREFLIGHT_CHECK_LABELS[SimulationPreflightCheck.QuietSpace]}
        state={RecordingRequirementState.Waiting}
        detail="Background noise cuts across the caller, so find somewhere quiet."
        meter={null}
        action={<span className="text-muted-foreground text-xs">Reminder</span>}
        isCollapsed={false}
      />
    </>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Portalled to the body so it covers the app shell, as the recording setup does.
// The screen is asked for first: the browser opens its picker only from a click,
// and a camera prompt in between would spend that click.
/** The full-screen step to share the screen, camera and mic and check the call audio, then start or resume. */
export function SimulationPreflight(props: SimulationPreflightProps) {
  const isResume = props.mode === RecordingSetupMode.Resume;
  const router = useRouter();
  const { startTimed } = useCandidateAssessmentActions();
  const titleId = useId();
  const recorder = useAssessmentRecordingSession();
  const screenStream = useAssessmentRecordingStore(
    (state) => state.screenStream,
  );
  const cameraStream = useAssessmentRecordingStore(
    (state) => state.cameraStream,
  );
  const microphoneStream = useAssessmentRecordingStore(
    (state) => state.microphoneStream,
  );
  // Only mounted after a click, so the browser's capabilities are always readable.
  // The call engine runs in an audio worklet, so a browser without one can't call.
  const [browserSupport] = useState(() =>
    typeof AudioWorkletNode === "undefined"
      ? RecordingSupport.UnsupportedBrowser
      : resolveRecordingSupport({
          hasDisplayMedia:
            typeof navigator.mediaDevices?.getDisplayMedia === "function",
          hasUserMedia:
            typeof navigator.mediaDevices?.getUserMedia === "function",
          hasIndexedDb: typeof indexedDB !== "undefined",
          mimeType:
            typeof MediaRecorder === "undefined"
              ? null
              : pickRecordingMimeType({
                  candidates: ASSESSMENT_RECORDING_MIME_CANDIDATES,
                  isTypeSupported: (candidate) =>
                    MediaRecorder.isTypeSupported(candidate),
                }),
          userAgent: navigator.userAgent,
          maxTouchPoints: navigator.maxTouchPoints,
        }),
  );
  const [status, setStatus] = useState(SimulationCapturePreflightStatus.Idle);
  const [hasConfirmedFace, setHasConfirmedFace] = useState(false);
  const [inputDevices, setInputDevices] = useState<readonly MediaDeviceInfo[]>(
    [],
  );
  const [deviceId, setDeviceId] = useState<string | null>(null);
  const [hasHeardSample, setHasHeardSample] = useState(false);
  // Kept in the store, so the call that starts after this screen closes can
  // declare it to the relay.
  const audioOutput = useAssessmentRecordingStore((state) => state.audioOutput);
  const setAudioOutput = useAssessmentRecordingStore(
    (state) => state.setAudioOutput,
  );
  const relayProbe = useSimulationRelayProbe({
    assessmentId:
      props.mode === RecordingSetupMode.Start ? props.assessmentId : null,
  });
  const [isStarting, setIsStarting] = useState(false);
  const [isClosing, setIsClosing] = useState(false);
  const [startErrorMessage, setStartErrorMessage] = useState<string | null>(
    null,
  );
  // The shared screen while the camera and mic are still being asked for.
  const pendingDisplayRef = useRef<MediaStream | null>(null);
  // The mic's node in the call mix, swapped out when the candidate picks another.
  const microphoneSourceRef = useRef<MediaStreamAudioSourceNode | null>(null);
  // Set once a take owns the capture, so leaving no longer lets it go.
  const hasHandedOffRef = useRef(false);

  const isSupported = browserSupport === RecordingSupport.Supported;
  const isRecording = recorder?.status === RecorderStatus.Recording;
  const isLive =
    screenStream !== null && cameraStream !== null && microphoneStream !== null;
  const screenState = isLive
    ? RecordingRequirementState.Ready
    : SCREEN_REQUIREMENT_STATES[status];
  const deviceState = isLive
    ? RecordingRequirementState.Ready
    : DEVICE_REQUIREMENT_STATES[status];
  const isAwaitingFace = isLive && !hasConfirmedFace;
  const cameraState = isAwaitingFace
    ? RecordingRequirementState.Waiting
    : deviceState;
  const isReady =
    isLive &&
    hasConfirmedFace &&
    (isResume ||
      (isSupported &&
        relayProbe.status === SimulationRelayProbeStatus.Reachable &&
        hasHeardSample &&
        audioOutput !== null));
  const failureMessage = PREFLIGHT_FAILURE_MESSAGES[status];

  // The external system is the capture: a share stopped or a device unplugged
  // before Start sends the candidate back to sharing; once a take runs, the
  // recorder owns it. The mixed audio track never ends, so the mic is watched.
  useEffect(() => {
    if (screenStream === null || isRecording) return;
    const tracks = [
      ...screenStream.getVideoTracks(),
      ...(cameraStream?.getTracks() ?? []),
      ...(microphoneStream?.getTracks() ?? []),
    ];
    const handleTrackEnded = () => {
      useAssessmentRecordingStore.getState().releaseStreams();
      microphoneSourceRef.current = null;
      setHasConfirmedFace(false);
      setStatus(SimulationCapturePreflightStatus.Idle);
    };
    if (tracks.some((track) => track.readyState === "ended")) {
      handleTrackEnded();
      return;
    }
    tracks.forEach((track) =>
      track.addEventListener("ended", handleTrackEnded),
    );
    return () =>
      tracks.forEach((track) =>
        track.removeEventListener("ended", handleTrackEnded),
      );
  }, [cameraStream, isRecording, microphoneStream, screenStream]);

  // The external system is the capture: leaving before Start hands it to a take
  // lets go of the screen, camera, mic and mix, not only a half-granted share.
  useEffect(
    () => () => {
      pendingDisplayRef.current?.getTracks().forEach((track) => track.stop());
      if (props.mode === RecordingSetupMode.Start && !hasHandedOffRef.current) {
        useAssessmentRecordingStore.getState().releaseStreams();
      }
    },
    [props.mode],
  );

  async function listInputDevices(microphone: MediaStream) {
    const devices = await navigator.mediaDevices.enumerateDevices();
    setInputDevices(
      devices.filter(
        (device) => device.kind === "audioinput" && device.deviceId !== "",
      ),
    );
    setDeviceId(microphone.getAudioTracks()[0]?.getSettings().deviceId ?? null);
  }

  // The recording keeps the mix rather than the raw mic, so the caller's voice
  // lands in it too once the call engine connects its playback to the mix.
  async function handleAllowDevices() {
    const [screenTrack] = pendingDisplayRef.current?.getVideoTracks() ?? [];
    if (screenTrack === undefined || screenTrack.readyState === "ended") {
      setStatus(SimulationCapturePreflightStatus.Idle);
      return;
    }
    setStatus(SimulationCapturePreflightStatus.RequestingDevices);
    try {
      const devices = await navigator.mediaDevices.getUserMedia({
        audio: SIMULATION_MICROPHONE_CONSTRAINTS,
        video: ASSESSMENT_RECORDING_CAMERA_CONSTRAINTS,
      });
      const micTracks = devices.getAudioTracks();
      const cameraTracks = devices.getVideoTracks();
      if (micTracks.length === 0 || cameraTracks.length === 0) {
        devices.getTracks().forEach((track) => track.stop());
        setStatus(SimulationCapturePreflightStatus.DevicesDenied);
        return;
      }
      pendingDisplayRef.current = null;
      const microphone = new MediaStream(micTracks);
      const context = new AudioContext();
      const destination = context.createMediaStreamDestination();
      const source = context.createMediaStreamSource(microphone);
      source.connect(destination);
      microphoneSourceRef.current = source;
      useAssessmentRecordingStore.getState().setStreams({
        screenStream: new MediaStream([
          screenTrack,
          ...destination.stream.getAudioTracks(),
        ]),
        cameraStream: new MediaStream(cameraTracks),
        microphoneStream: microphone,
        callAudioMix: { context, destination },
      });
      setStatus(SimulationCapturePreflightStatus.Live);
      await listInputDevices(microphone);
    } catch {
      setStatus(SimulationCapturePreflightStatus.DevicesDenied);
    }
  }

  async function handleShare() {
    useAssessmentRecordingStore.getState().primeAlertAudio();
    pendingDisplayRef.current?.getTracks().forEach((track) => track.stop());
    pendingDisplayRef.current = null;
    setStatus(SimulationCapturePreflightStatus.RequestingScreen);
    try {
      const display = await navigator.mediaDevices.getDisplayMedia(
        ASSESSMENT_RECORDING_DISPLAY_MEDIA_REQUEST,
      );
      const [screenTrack] = display.getVideoTracks();
      if (
        screenTrack === undefined ||
        !isAcceptedDisplaySurface({
          surface: screenTrack.getSettings().displaySurface,
          accepted: ASSESSMENT_RECORDING_ACCEPTED_DISPLAY_SURFACES,
        })
      ) {
        display.getTracks().forEach((track) => track.stop());
        setStatus(SimulationCapturePreflightStatus.WrongSurface);
        return;
      }
      pendingDisplayRef.current = display;
    } catch {
      setStatus(SimulationCapturePreflightStatus.ScreenDenied);
      return;
    }
    await handleAllowDevices();
  }

  // Only the mic's node in the mix is replaced, so the recorded track and the
  // screen stay as they are. A refused device keeps the current one.
  async function handlePickMicrophone(nextDeviceId: string) {
    const current = useAssessmentRecordingStore.getState();
    if (current.callAudioMix === null || current.screenStream === null) return;
    try {
      const microphone = await navigator.mediaDevices.getUserMedia({
        audio: {
          ...SIMULATION_MICROPHONE_CONSTRAINTS,
          deviceId: { exact: nextDeviceId },
        },
      });
      const source =
        current.callAudioMix.context.createMediaStreamSource(microphone);
      microphoneSourceRef.current?.disconnect();
      current.microphoneStream?.getTracks().forEach((track) => track.stop());
      source.connect(current.callAudioMix.destination);
      microphoneSourceRef.current = source;
      current.setStreams({
        screenStream: current.screenStream,
        cameraStream: current.cameraStream,
        microphoneStream: microphone,
        callAudioMix: current.callAudioMix,
      });
      setDeviceId(nextDeviceId);
    } catch {
      setDeviceId(
        current.microphoneStream?.getAudioTracks()[0]?.getSettings().deviceId ??
          null,
      );
    }
  }

  function handleChangeCapture() {
    useAssessmentRecordingStore.getState().releaseStreams();
    microphoneSourceRef.current = null;
    setHasConfirmedFace(false);
    setStatus(SimulationCapturePreflightStatus.Idle);
  }

  function handleClosed() {
    useAssessmentRecordingStore.getState().releaseStreams();
    if (props.mode === RecordingSetupMode.Start) props.onBack();
  }

  // Reduced motion skips the exit animation, whose end would otherwise never fire.
  function handleBack() {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      handleClosed();
      return;
    }
    setIsClosing(true);
  }

  // The mix is resumed in this click because a browser may have created it
  // suspended, and a suspended mix records silence. The take begins before the
  // clock, so no started minute goes unrecorded.
  async function handleStart() {
    const store = useAssessmentRecordingStore.getState();
    store.primeAlertAudio();
    void store.callAudioMix?.context.resume();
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
    hasHandedOffRef.current = true;
    // The clock already runs mid-attempt; a live take is all a resume needs, and
    // the host lets this screen go the moment it is capturing.
    if (props.mode === RecordingSetupMode.Resume) return;
    const result = await startTimed({ assessmentId: props.assessmentId });
    if (!result.ok) {
      setIsStarting(false);
      setStartErrorMessage(result.error.message);
    }
    router.refresh();
  }

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      className={cn(
        "bg-background fixed inset-0 z-50 flex flex-col duration-300 motion-reduce:animate-none",
        isClosing
          ? "animate-out fade-out fill-mode-forwards"
          : "animate-in fade-in",
      )}
      onAnimationEnd={(event) => {
        if (isClosing && event.target === event.currentTarget) handleClosed();
      }}
    >
      <header className="flex h-17 shrink-0 items-center px-6">
        {isResume ? null : (
          <Button
            variant="ghost"
            className="cursor-pointer"
            disabled={isStarting || isRecording || isClosing}
            onClick={handleBack}
          >
            <ArrowLeft />
            Back to assessment
          </Button>
        )}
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
                <Headset weight="fill" className="size-8" />
              </span>
              <h1
                id={titleId}
                className="text-2xl font-semibold tracking-tight text-balance"
              >
                {isReady
                  ? isResume
                    ? "You're ready to resume"
                    : "You're ready to start"
                  : isResume
                    ? INTERRUPTION_TITLES[props.reason]
                    : "Set up your call"}
              </h1>
              <p className="text-muted-foreground mx-auto max-w-md pt-3 text-sm text-pretty">
                {isResume
                  ? "This assessment records your entire screen, your camera and your microphone until it ends. Share them again to keep recording."
                  : "The call is live, so the caller needs to hear you and you need to hear them. Your entire screen, your camera and your microphone are recorded from when you press Start until the assessment ends."}
              </p>
            </div>

            <ul className="shrink-0 divide-y border-y">
              <RecordingRequirementRow
                icon={Monitor}
                label={PREFLIGHT_CHECK_LABELS[SimulationPreflightCheck.Screen]}
                state={screenState}
                detail={SCREEN_REQUIREMENT_DETAILS[screenState]}
                meter={null}
                action={null}
                isCollapsed={false}
              />
              <RecordingRequirementRow
                icon={VideoCamera}
                label={PREFLIGHT_CHECK_LABELS[SimulationPreflightCheck.Camera]}
                state={cameraState}
                detail={
                  isAwaitingFace
                    ? "Check the preview below: your face should be clearly visible and lit from the front."
                    : CAMERA_REQUIREMENT_DETAILS[cameraState]
                }
                meter={null}
                action={
                  isAwaitingFace ? (
                    <Button
                      variant="secondary"
                      size="sm"
                      className="cursor-pointer"
                      onClick={() => setHasConfirmedFace(true)}
                    >
                      My face is visible
                    </Button>
                  ) : null
                }
                isCollapsed={false}
              />
              <RecordingRequirementRow
                icon={Microphone}
                label={
                  PREFLIGHT_CHECK_LABELS[SimulationPreflightCheck.Microphone]
                }
                state={deviceState}
                detail={MIC_REQUIREMENT_DETAILS[deviceState]}
                meter={
                  microphoneStream === null ? null : (
                    <MicLevelMeter stream={microphoneStream} />
                  )
                }
                action={
                  isLive && !isStarting && !isRecording ? (
                    <MicrophonePicker
                      inputDevices={inputDevices}
                      deviceId={deviceId}
                      onPickDevice={(nextDeviceId) =>
                        void handlePickMicrophone(nextDeviceId)
                      }
                    />
                  ) : null
                }
                isCollapsed={false}
              />
              {props.mode === RecordingSetupMode.Start ? (
                <CallAudioChecks
                  callerVoice={props.callerVoice}
                  browserSupport={browserSupport}
                  relayProbeStatus={relayProbe.status}
                  onCheckRelayAgain={relayProbe.checkAgain}
                  hasHeardSample={hasHeardSample}
                  onConfirmHeard={() => setHasHeardSample(true)}
                  audioOutput={audioOutput}
                  onPickAudioOutput={setAudioOutput}
                />
              ) : null}
            </ul>

            {isLive ? (
              <CameraSelfView className="mx-auto max-w-64 shrink-0" />
            ) : null}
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
          </CardContent>

          <div className="flex shrink-0 flex-col items-center gap-3 px-6 pt-6 pb-8 sm:px-10 sm:pb-10">
            {isLive ? (
              <>
                <PrimaryCtaButton
                  size="lg"
                  className="cursor-pointer"
                  disabled={!isReady || isStarting}
                  onClick={handleStart}
                >
                  {isStarting ? (
                    <CircleNotch className="motion-safe:animate-spin" />
                  ) : isResume ? (
                    <RecordIcon weight="fill" />
                  ) : (
                    <ClockCountdown />
                  )}
                  {isResume
                    ? isStarting
                      ? "Resuming…"
                      : "Resume recording"
                    : isStarting
                      ? "Starting…"
                      : `Start the ${props.timeLimitMinutes}-minute clock`}
                </PrimaryCtaButton>
                {props.mode === RecordingSetupMode.Start ? (
                  <p className="text-muted-foreground text-center text-xs text-pretty">
                    The clock and the recording begin together. Your case notes
                    open then; answer the call once you&apos;ve read them.
                  </p>
                ) : props.dueAt === null ? null : (
                  <RecordingResumeTimeLeft
                    dueAt={props.dueAt}
                    serverNow={props.serverNow}
                  />
                )}
                {isStarting || isRecording ? null : (
                  <Button
                    variant="ghost"
                    size="sm"
                    className="cursor-pointer"
                    onClick={handleChangeCapture}
                  >
                    Share again
                  </Button>
                )}
              </>
            ) : (
              <ShareAction
                status={status}
                isSupported={isSupported}
                onShare={() => void handleShare()}
                onAllowDevices={() => void handleAllowDevices()}
              />
            )}
          </div>
        </Card>
      </main>
    </div>,
    document.body,
  );
}
