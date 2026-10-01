import {
  SimulationAssessmentDemoCall,
  SimulationAssessmentDemoStage,
} from "@/lib/enums/simulation-assessment-demo";
import {
  SimulationScenarioTemplateKey,
  SimulationSpeaker,
} from "@/lib/enums/simulations";
import type { SimulationAssessmentDemoScenario } from "@/lib/types/simulation-assessment-demo";
import type { SimulationCaptionLine } from "@/lib/types/simulations";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// A well-formed id no row will ever have, so a button that reaches the server
// is refused as not found rather than touching real data.
/** The demo attempt's id. */
export const SIMULATION_ASSESSMENT_DEMO_ID =
  "00000000-0000-4000-8000-00000000d5e1";

/** The scenario the demo opens on when the URL names none. */
export const SIMULATION_ASSESSMENT_DEMO_DEFAULT_SCENARIO: SimulationAssessmentDemoScenario =
  {
    stage: SimulationAssessmentDemoStage.Invited,
    call: SimulationAssessmentDemoCall.Ringing,
  };

/** The screens the demo's stage control offers, in the order a candidate meets them. */
export const SIMULATION_ASSESSMENT_DEMO_STAGE_LABELS: Record<
  SimulationAssessmentDemoStage,
  string
> = {
  [SimulationAssessmentDemoStage.Invited]: "Invited",
  [SimulationAssessmentDemoStage.Ready]: "Ready + pre-flight",
  [SimulationAssessmentDemoStage.StartWindowClosed]: "Start window closed",
  [SimulationAssessmentDemoStage.InProgress]: "Workspace",
  [SimulationAssessmentDemoStage.Submitted]: "Submitted",
  [SimulationAssessmentDemoStage.TimeExpired]: "Time's up",
  [SimulationAssessmentDemoStage.Declined]: "Declined",
};

/** The call states the demo's call control offers. */
export const SIMULATION_ASSESSMENT_DEMO_CALL_LABELS: Record<
  SimulationAssessmentDemoCall,
  string
> = {
  [SimulationAssessmentDemoCall.Ringing]: "Ringing",
  [SimulationAssessmentDemoCall.AutoAnswerWarning]: "Auto-answer soon",
  [SimulationAssessmentDemoCall.Connecting]: "Connecting",
  [SimulationAssessmentDemoCall.Live]: "Live",
  [SimulationAssessmentDemoCall.Muted]: "Muted",
  [SimulationAssessmentDemoCall.Reconnecting]: "Reconnecting",
  [SimulationAssessmentDemoCall.Ended]: "Ended",
  [SimulationAssessmentDemoCall.CallFailed]: "Couldn't connect",
  [SimulationAssessmentDemoCall.MicrophoneRevoked]: "Mic revoked",
  [SimulationAssessmentDemoCall.ConnectionLost]: "Connection lost",
  [SimulationAssessmentDemoCall.Superseded]: "Other tab",
  [SimulationAssessmentDemoCall.NoController]: "No call runtime",
};

/** The template the demo's exercise is built from. */
export const SIMULATION_ASSESSMENT_DEMO_TEMPLATE_KEY =
  SimulationScenarioTemplateKey.DoubleCharge;

/** The demo attempt's working time from Start. */
export const SIMULATION_ASSESSMENT_DEMO_TIME_LIMIT_MINUTES = 20;

/** The demo attempt's start window after acceptance. */
export const SIMULATION_ASSESSMENT_DEMO_START_WINDOW_HOURS = 72;

/** How far before auto-answer the warning variant opens, in seconds. */
export const SIMULATION_ASSESSMENT_DEMO_AUTO_ANSWER_LEAD_SECONDS = 40;

/** How long into the call the live variants open, in seconds. */
export const SIMULATION_ASSESSMENT_DEMO_LIVE_ELAPSED_SECONDS = 20;

/** How long the ended variant's call lasted, in seconds. */
export const SIMULATION_ASSESSMENT_DEMO_ENDED_DURATION_SECONDS = 312;

/** How long a demo button pretends the server takes, so pending states show. */
export const SIMULATION_ASSESSMENT_DEMO_ACTION_LATENCY_MS = 700;

/** How long the scripted call takes to connect, in milliseconds. */
export const SIMULATION_ASSESSMENT_DEMO_CONNECT_MS = 1_800;

/** How long the scripted call takes to come back from a dropped connection, in milliseconds. */
export const SIMULATION_ASSESSMENT_DEMO_RECONNECT_MS = 5_000;

/** How long the scripted caller speaks before each caption lands, in milliseconds. */
export const SIMULATION_ASSESSMENT_DEMO_SPEAKING_MS = 2_400;

/** The zone the demo's deadlines are shown in. */
export const SIMULATION_ASSESSMENT_DEMO_TIME_ZONE = "America/Los_Angeles";

/** The demo workspace's name. */
export const SIMULATION_ASSESSMENT_DEMO_WORKSPACE_NAME = "Lumen";

// Timed from the moment the call connects, so a reload into a live call shows
// the lines already said and plays the rest.
/** What the scripted caller says, and when. */
export const SIMULATION_ASSESSMENT_DEMO_CAPTIONS: readonly SimulationCaptionLine[] =
  [
    {
      id: "demo-caption-1",
      speaker: SimulationSpeaker.Persona,
      text: "Hi, yeah, you've charged me twice this month and I need that money back today.",
      atMs: 3_000,
    },
    {
      id: "demo-caption-2",
      speaker: SimulationSpeaker.Persona,
      text: "Seventy-four ninety-nine, twice, on the same day. Right before rent.",
      atMs: 11_000,
    },
    {
      id: "demo-caption-3",
      speaker: SimulationSpeaker.Persona,
      text: "And this is the second time. Last year it took three calls to sort out.",
      atMs: 24_000,
    },
    {
      id: "demo-caption-4",
      speaker: SimulationSpeaker.Persona,
      text: "Fine. It's dana.ortiz@fastmail.com.",
      atMs: 36_000,
    },
    {
      id: "demo-caption-5",
      speaker: SimulationSpeaker.Persona,
      text: "So when exactly does the money come back? I need a date, not a range.",
      atMs: 50_000,
    },
  ];
