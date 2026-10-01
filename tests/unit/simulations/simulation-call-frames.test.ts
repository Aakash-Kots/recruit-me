import { describe, expect, test } from "vitest";
import {
  SIMULATION_CALL_TOKEN_AUDIENCE,
  SIMULATION_PERSONA_MOOD_MAX,
  SIMULATION_PERSONA_MOOD_MIN,
  SIMULATION_PERSONA_MOOD_REASON_MAX_CHARS,
} from "@/lib/constants/simulations";
import {
  SimulationCallClientFrameKind,
  SimulationCallEndReason,
  SimulationCallErrorCode,
  SimulationCallOutcome,
  SimulationCallPhase,
  SimulationCallServerFrameKind,
  SimulationCallTokenPurpose,
  SimulationPersonaTool,
  SimulationSpeaker,
} from "@/lib/enums/simulations";
import {
  simulationCallClientFrameSchema,
  simulationCallServerFrameSchema,
  simulationCallTokenPayloadSchema,
  simulationEndCallArgsSchema,
  simulationSetMoodArgsSchema,
} from "@/lib/schemas";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const NOW_MS = Date.parse("2026-10-01T10:00:00.000Z");

const VALID_CLIENT_FRAMES = [
  { kind: SimulationCallClientFrameKind.HangUp },
  { kind: SimulationCallClientFrameKind.Mute, muted: true },
  {
    kind: SimulationCallClientFrameKind.PlaybackMark,
    itemId: "persona-3",
    playedMs: 0,
  },
  { kind: SimulationCallClientFrameKind.CaptionsToggled, on: false },
];

const INVALID_CLIENT_FRAMES: [string, unknown][] = [
  ["an unknown kind", { kind: "dial" }],
  ["a missing kind", { muted: true }],
  [
    "a mute flag that is a string",
    { kind: SimulationCallClientFrameKind.Mute, muted: "yes" },
  ],
  [
    "a negative played time",
    {
      kind: SimulationCallClientFrameKind.PlaybackMark,
      itemId: "persona-3",
      playedMs: -1,
    },
  ],
  [
    "a fractional played time",
    {
      kind: SimulationCallClientFrameKind.PlaybackMark,
      itemId: "persona-3",
      playedMs: 1.5,
    },
  ],
  [
    "an empty item id",
    {
      kind: SimulationCallClientFrameKind.PlaybackMark,
      itemId: "",
      playedMs: 10,
    },
  ],
  ["a non-object frame", "hang_up"],
];

const VALID_SERVER_FRAMES = [
  {
    kind: SimulationCallServerFrameKind.Ready,
    startedAt: NOW_MS,
    callCapEndsAt: NOW_MS + 480_000,
    resumed: false,
  },
  {
    kind: SimulationCallServerFrameKind.PersonaTurnStarted,
    itemId: "persona-0",
  },
  { kind: SimulationCallServerFrameKind.PersonaTurnEnded, itemId: "persona-0" },
  { kind: SimulationCallServerFrameKind.Interrupted, itemId: "persona-0" },
  {
    kind: SimulationCallServerFrameKind.Caption,
    id: "caption-1",
    speaker: SimulationSpeaker.Persona,
    text: "You charged me twice.",
    atMs: 1_200,
  },
  {
    kind: SimulationCallServerFrameKind.State,
    phase: SimulationCallPhase.Live,
  },
  {
    kind: SimulationCallServerFrameKind.Ended,
    reason: SimulationCallEndReason.CallCapReached,
    durationSeconds: 480,
  },
  {
    kind: SimulationCallServerFrameKind.Error,
    code: SimulationCallErrorCode.ProviderUnavailable,
    retryable: true,
  },
  { kind: SimulationCallServerFrameKind.Superseded },
  { kind: SimulationCallServerFrameKind.ProbeOk },
  {
    kind: SimulationCallServerFrameKind.Debug,
    toolCall: {
      tool: SimulationPersonaTool.SetMood,
      args: { level: 4, reason: "Got a scripted apology" },
    },
    atMs: 3_000,
  },
];

const INVALID_SERVER_FRAMES: [string, unknown][] = [
  ["an unknown kind", { kind: "ringing" }],
  [
    "a caption from an unknown speaker",
    {
      kind: SimulationCallServerFrameKind.Caption,
      id: "caption-1",
      speaker: "supervisor",
      text: "Hello",
      atMs: 0,
    },
  ],
  [
    "an end with an unknown reason",
    {
      kind: SimulationCallServerFrameKind.Ended,
      reason: "bored",
      durationSeconds: 10,
    },
  ],
  [
    "a ready frame with string times",
    {
      kind: SimulationCallServerFrameKind.Ready,
      startedAt: "now",
      callCapEndsAt: NOW_MS,
      resumed: false,
    },
  ],
  [
    "a state frame with an unknown phase",
    { kind: SimulationCallServerFrameKind.State, phase: "ringing" },
  ],
  [
    "a debug frame with a mood out of range",
    {
      kind: SimulationCallServerFrameKind.Debug,
      toolCall: {
        tool: SimulationPersonaTool.SetMood,
        args: { level: SIMULATION_PERSONA_MOOD_MAX + 1, reason: "Furious" },
      },
      atMs: 0,
    },
  ],
  [
    "a debug frame for an unknown tool",
    {
      kind: SimulationCallServerFrameKind.Debug,
      toolCall: { tool: "transfer", args: {} },
      atMs: 0,
    },
  ],
];

const VALID_TOKEN_CLAIMS = {
  aud: SIMULATION_CALL_TOKEN_AUDIENCE,
  purpose: SimulationCallTokenPurpose.Assessment,
  conversationId: "conv_1",
  userId: "usr_1",
  expiresAt: NOW_MS + 120_000,
};

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("simulationCallClientFrameSchema", () => {
  test.each(VALID_CLIENT_FRAMES)("round-trips a $kind frame", (frame) => {
    expect(
      simulationCallClientFrameSchema.parse(JSON.parse(JSON.stringify(frame))),
    ).toEqual(frame);
  });

  test.each(INVALID_CLIENT_FRAMES)("rejects %s", (_label, frame) => {
    expect(simulationCallClientFrameSchema.safeParse(frame).success).toBe(
      false,
    );
  });
});

describe("simulationCallServerFrameSchema", () => {
  test.each(VALID_SERVER_FRAMES)("round-trips a $kind frame", (frame) => {
    expect(
      simulationCallServerFrameSchema.parse(JSON.parse(JSON.stringify(frame))),
    ).toEqual(frame);
  });

  test.each(INVALID_SERVER_FRAMES)("rejects %s", (_label, frame) => {
    expect(simulationCallServerFrameSchema.safeParse(frame).success).toBe(
      false,
    );
  });
});

describe("simulationCallTokenPayloadSchema", () => {
  test("accepts an assessment token naming a conversation", () => {
    expect(simulationCallTokenPayloadSchema.parse(VALID_TOKEN_CLAIMS)).toEqual(
      VALID_TOKEN_CLAIMS,
    );
  });

  test("accepts a probe token that names no conversation", () => {
    const probe = {
      ...VALID_TOKEN_CLAIMS,
      purpose: SimulationCallTokenPurpose.Probe,
      conversationId: null,
    };

    expect(simulationCallTokenPayloadSchema.parse(probe)).toEqual(probe);
  });

  test("rejects a probe token that names a conversation", () => {
    expect(
      simulationCallTokenPayloadSchema.safeParse({
        ...VALID_TOKEN_CLAIMS,
        purpose: SimulationCallTokenPurpose.Probe,
      }).success,
    ).toBe(false);
  });

  test.each([
    SimulationCallTokenPurpose.Assessment,
    SimulationCallTokenPurpose.Preview,
  ])("rejects a %s token that names no conversation", (purpose) => {
    expect(
      simulationCallTokenPayloadSchema.safeParse({
        ...VALID_TOKEN_CLAIMS,
        purpose,
        conversationId: null,
      }).success,
    ).toBe(false);
  });

  test.each([
    ["another audience", { aud: "copilot" }],
    ["an unknown purpose", { purpose: "demo" }],
    ["an empty user id", { userId: "" }],
    ["a string expiry", { expiresAt: "soon" }],
  ])("rejects %s", (_label, override) => {
    expect(
      simulationCallTokenPayloadSchema.safeParse({
        ...VALID_TOKEN_CLAIMS,
        ...override,
      }).success,
    ).toBe(false);
  });
});

describe("simulationEndCallArgsSchema", () => {
  test.each(Object.values(SimulationCallOutcome))(
    "accepts the %s outcome",
    (outcome) => {
      expect(simulationEndCallArgsSchema.parse({ outcome })).toEqual({
        outcome,
      });
    },
  );

  test.each([{ outcome: "won" }, {}, { outcome: 1 }])("rejects %j", (args) => {
    expect(simulationEndCallArgsSchema.safeParse(args).success).toBe(false);
  });
});

describe("simulationSetMoodArgsSchema", () => {
  test.each([SIMULATION_PERSONA_MOOD_MIN, SIMULATION_PERSONA_MOOD_MAX])(
    "accepts the boundary level %i",
    (level) => {
      const args = { level, reason: "Agent owned the mistake" };
      expect(simulationSetMoodArgsSchema.parse(args)).toEqual(args);
    },
  );

  test.each([
    ["below the scale", SIMULATION_PERSONA_MOOD_MIN - 1],
    ["above the scale", SIMULATION_PERSONA_MOOD_MAX + 1],
    ["between levels", 2.5],
  ])("rejects a level %s", (_label, level) => {
    expect(
      simulationSetMoodArgsSchema.safeParse({ level, reason: "Upset" }).success,
    ).toBe(false);
  });

  test("rejects a reason over the length cap", () => {
    expect(
      simulationSetMoodArgsSchema.safeParse({
        level: 3,
        reason: "x".repeat(SIMULATION_PERSONA_MOOD_REASON_MAX_CHARS + 1),
      }).success,
    ).toBe(false);
  });

  test("rejects a missing reason", () => {
    expect(simulationSetMoodArgsSchema.safeParse({ level: 3 }).success).toBe(
      false,
    );
  });
});
