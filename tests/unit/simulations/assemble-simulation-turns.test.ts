import { describe, expect, test } from "vitest";
import { SimulationSpeaker } from "@/lib/enums/simulations";
import type { SimulationTranscriptTurn } from "@/lib/types/simulations";
import {
  TurnAssemblerEffectKind,
  TurnAssemblerInputKind,
} from "../../../server/lib/enums/simulations";
import {
  createTurnAssemblerState,
  foldTurnInput,
} from "../../../server/lib/helpers/simulations/assemble-simulation-turns";
import type {
  TurnAssemblerInput,
  TurnAssemblerStep,
} from "../../../server/lib/types/simulations";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const PERSONA_LINE = "I have been waiting three weeks for this refund";
const FIRST_ITEM = "persona-0";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** Fold inputs one after another from an empty call, collecting every effect. */
function foldAll(
  inputs: readonly TurnAssemblerInput[],
  start: TurnAssemblerStep = { state: createTurnAssemblerState(), effects: [] },
): TurnAssemblerStep {
  return inputs.reduce<TurnAssemblerStep>((accumulated, input) => {
    const next = foldTurnInput(accumulated.state, input);
    return {
      state: next.state,
      effects: [...accumulated.effects, ...next.effects],
    };
  }, start);
}

function closedTurns(step: TurnAssemblerStep): SimulationTranscriptTurn[] {
  return step.effects.flatMap((effect) =>
    effect.kind === TurnAssemblerEffectKind.TurnClosed ? [effect.turn] : [],
  );
}

function personaSays(
  text: string,
  atMs: number,
  audioMs: number,
): TurnAssemblerInput[] {
  return [
    { kind: TurnAssemblerInputKind.PersonaAudio, audioMs, atMs },
    { kind: TurnAssemblerInputKind.PersonaText, text, atMs },
  ];
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("foldTurnInput", () => {
  test("writes a persona turn, then the candidate's reply when the persona speaks again", () => {
    const step = foldAll([
      ...personaSays("Hi, you charged me twice.", 0, 1_500),
      { kind: TurnAssemblerInputKind.TurnComplete, atMs: 1_600 },
      {
        kind: TurnAssemblerInputKind.CandidateText,
        text: "Sorry about",
        atMs: 2_000,
      },
      {
        kind: TurnAssemblerInputKind.CandidateText,
        text: " that.",
        atMs: 2_400,
      },
      ...personaSays("Fine.", 3_000, 500),
    ]);

    expect(closedTurns(step)).toEqual([
      {
        ordinal: 0,
        speaker: SimulationSpeaker.Persona,
        text: "Hi, you charged me twice.",
        heardText: null,
        startedMs: 0,
        endedMs: 1_600,
        interrupted: false,
      },
      {
        ordinal: 1,
        speaker: SimulationSpeaker.Candidate,
        text: "Sorry about that.",
        heardText: null,
        startedMs: 2_000,
        endedMs: 2_400,
        interrupted: false,
      },
    ]);
    expect(step.effects.map((effect) => effect.kind)).toEqual([
      TurnAssemblerEffectKind.PersonaTurnStarted,
      TurnAssemblerEffectKind.TurnClosed,
      TurnAssemblerEffectKind.PersonaTurnEnded,
      TurnAssemblerEffectKind.TurnClosed,
      TurnAssemblerEffectKind.PersonaTurnStarted,
    ]);
    expect(step.state.persona?.itemId).toBe("persona-1");
  });

  test("drops a persona turn that produced audio but no words", () => {
    const step = foldAll([
      { kind: TurnAssemblerInputKind.PersonaAudio, audioMs: 400, atMs: 0 },
      { kind: TurnAssemblerInputKind.TurnComplete, atMs: 500 },
    ]);

    expect(closedTurns(step)).toEqual([]);
    expect(step.state.nextOrdinal).toBe(0);
  });

  test("marks a barged-in persona turn interrupted and closes it on turnComplete alone", () => {
    const step = foldAll([
      ...personaSays(PERSONA_LINE, 0, 2_000),
      { kind: TurnAssemblerInputKind.Interrupted, atMs: 900 },
      { kind: TurnAssemblerInputKind.TurnComplete, atMs: 950 },
    ]);

    expect(step.effects).toEqual([
      { kind: TurnAssemblerEffectKind.PersonaTurnStarted, itemId: FIRST_ITEM },
      { kind: TurnAssemblerEffectKind.PersonaInterrupted, itemId: FIRST_ITEM },
      { kind: TurnAssemblerEffectKind.PersonaTurnEnded, itemId: FIRST_ITEM },
    ]);
    expect(step.state.persona).toBeNull();
    expect(step.state.awaitingMark?.turn).toMatchObject({
      ordinal: 0,
      interrupted: true,
      endedMs: 950,
    });
  });

  test("raises a second interruption of the same turn only once", () => {
    const step = foldAll([
      ...personaSays(PERSONA_LINE, 0, 2_000),
      { kind: TurnAssemblerInputKind.Interrupted, atMs: 900 },
      { kind: TurnAssemblerInputKind.Interrupted, atMs: 920 },
    ]);

    expect(
      step.effects.filter(
        (effect) => effect.kind === TurnAssemblerEffectKind.PersonaInterrupted,
      ),
    ).toHaveLength(1);
  });

  test("derives the heard text from a playback mark that follows the cut", () => {
    const step = foldAll([
      ...personaSays(PERSONA_LINE, 0, 2_000),
      { kind: TurnAssemblerInputKind.Interrupted, atMs: 900 },
      { kind: TurnAssemblerInputKind.TurnComplete, atMs: 950 },
      {
        kind: TurnAssemblerInputKind.PlaybackMark,
        itemId: FIRST_ITEM,
        playedMs: 1_000,
      },
    ]);

    expect(closedTurns(step)).toEqual([
      {
        ordinal: 0,
        speaker: SimulationSpeaker.Persona,
        text: PERSONA_LINE,
        heardText: "I have been waiting three",
        startedMs: 0,
        endedMs: 950,
        interrupted: true,
      },
    ]);
    expect(step.state.awaitingMark).toBeNull();
  });

  test("uses a playback mark that arrives before turnComplete", () => {
    const step = foldAll([
      ...personaSays(PERSONA_LINE, 0, 2_000),
      { kind: TurnAssemblerInputKind.Interrupted, atMs: 900 },
      {
        kind: TurnAssemblerInputKind.PlaybackMark,
        itemId: FIRST_ITEM,
        playedMs: 1_000,
      },
      { kind: TurnAssemblerInputKind.TurnComplete, atMs: 950 },
    ]);

    expect(closedTurns(step)).toEqual([
      expect.objectContaining({
        heardText: "I have been waiting three",
        interrupted: true,
      }),
    ]);
    expect(step.state.awaitingMark).toBeNull();
  });

  test("ignores a playback mark for a turn it is not waiting on", () => {
    const cut = foldAll([
      ...personaSays(PERSONA_LINE, 0, 2_000),
      { kind: TurnAssemblerInputKind.Interrupted, atMs: 900 },
      { kind: TurnAssemblerInputKind.TurnComplete, atMs: 950 },
    ]);
    const step = foldTurnInput(cut.state, {
      kind: TurnAssemblerInputKind.PlaybackMark,
      itemId: "persona-7",
      playedMs: 1_000,
    });

    expect(step).toEqual({ state: cut.state, effects: [] });
  });

  test("orders the cut-off persona line before the candidate who spoke over it", () => {
    const step = foldAll([
      ...personaSays(PERSONA_LINE, 0, 2_000),
      { kind: TurnAssemblerInputKind.Interrupted, atMs: 900 },
      {
        kind: TurnAssemblerInputKind.CandidateText,
        text: "Let me stop you",
        atMs: 920,
      },
      { kind: TurnAssemblerInputKind.TurnComplete, atMs: 950 },
      {
        kind: TurnAssemblerInputKind.CandidateText,
        text: " there.",
        atMs: 1_400,
      },
      {
        kind: TurnAssemblerInputKind.PlaybackMark,
        itemId: FIRST_ITEM,
        playedMs: 1_000,
      },
      ...personaSays("Go on then.", 2_000, 800),
    ]);

    expect(
      closedTurns(step).map(({ ordinal, speaker, text, heardText }) => ({
        ordinal,
        speaker,
        text,
        heardText,
      })),
    ).toEqual([
      {
        ordinal: 0,
        speaker: SimulationSpeaker.Persona,
        text: PERSONA_LINE,
        heardText: "I have been waiting three",
      },
      {
        ordinal: 1,
        speaker: SimulationSpeaker.Candidate,
        text: "Let me stop you there.",
        heardText: null,
      },
    ]);
  });

  test("releases a cut-off line without heard text when the next persona line beats its mark", () => {
    const step = foldAll([
      ...personaSays(PERSONA_LINE, 0, 2_000),
      { kind: TurnAssemblerInputKind.Interrupted, atMs: 900 },
      {
        kind: TurnAssemblerInputKind.CandidateText,
        text: "Hold on.",
        atMs: 920,
      },
      { kind: TurnAssemblerInputKind.TurnComplete, atMs: 950 },
      ...personaSays("What?", 1_500, 300),
    ]);

    expect(
      closedTurns(step).map(({ ordinal, speaker, heardText, interrupted }) => ({
        ordinal,
        speaker,
        heardText,
        interrupted,
      })),
    ).toEqual([
      {
        ordinal: 0,
        speaker: SimulationSpeaker.Persona,
        heardText: null,
        interrupted: true,
      },
      {
        ordinal: 1,
        speaker: SimulationSpeaker.Candidate,
        heardText: null,
        interrupted: false,
      },
    ]);
  });

  test("closes a candidate who speaks first, before any persona line", () => {
    const step = foldAll([
      { kind: TurnAssemblerInputKind.CandidateText, text: "Hello?", atMs: 100 },
      { kind: TurnAssemblerInputKind.Flush, atMs: 500 },
    ]);

    expect(closedTurns(step)).toEqual([
      {
        ordinal: 0,
        speaker: SimulationSpeaker.Candidate,
        text: "Hello?",
        heardText: null,
        startedMs: 100,
        endedMs: 100,
        interrupted: false,
      },
    ]);
  });

  test("flush closes the open persona and candidate turns in the order they began", () => {
    const step = foldAll([
      ...personaSays("Are you still there?", 0, 1_000),
      { kind: TurnAssemblerInputKind.CandidateText, text: "Yes", atMs: 400 },
      { kind: TurnAssemblerInputKind.Flush, atMs: 1_200 },
    ]);

    expect(
      closedTurns(step).map(({ ordinal, speaker, endedMs }) => ({
        ordinal,
        speaker,
        endedMs,
      })),
    ).toEqual([
      { ordinal: 0, speaker: SimulationSpeaker.Persona, endedMs: 1_200 },
      { ordinal: 1, speaker: SimulationSpeaker.Candidate, endedMs: 400 },
    ]);
    expect(step.effects.at(-2)).toEqual({
      kind: TurnAssemblerEffectKind.PersonaTurnEnded,
      itemId: FIRST_ITEM,
    });
    expect(step.state).toMatchObject({
      candidate: null,
      persona: null,
      awaitingMark: null,
    });
  });

  test("flush writes an interrupted turn at once instead of waiting for its mark", () => {
    const step = foldAll([
      ...personaSays(PERSONA_LINE, 0, 2_000),
      { kind: TurnAssemblerInputKind.Interrupted, atMs: 900 },
      { kind: TurnAssemblerInputKind.Flush, atMs: 1_000 },
    ]);

    expect(closedTurns(step)).toEqual([
      expect.objectContaining({
        ordinal: 0,
        interrupted: true,
        heardText: null,
        endedMs: 1_000,
      }),
    ]);
    expect(step.state.awaitingMark).toBeNull();
  });

  test("flush releases a turn still waiting on its playback mark", () => {
    const step = foldAll([
      ...personaSays(PERSONA_LINE, 0, 2_000),
      { kind: TurnAssemblerInputKind.Interrupted, atMs: 900 },
      { kind: TurnAssemblerInputKind.TurnComplete, atMs: 950 },
      { kind: TurnAssemblerInputKind.Flush, atMs: 1_000 },
    ]);

    expect(closedTurns(step)).toEqual([
      expect.objectContaining({ ordinal: 0, heardText: null, endedMs: 950 }),
    ]);
    expect(step.state.awaitingMark).toBeNull();
  });

  test("flush on an empty call writes nothing", () => {
    const step = foldAll([{ kind: TurnAssemblerInputKind.Flush, atMs: 0 }]);

    expect(step.effects).toEqual([]);
  });
});
