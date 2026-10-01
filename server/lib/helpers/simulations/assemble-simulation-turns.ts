import { SimulationSpeaker } from "@/lib/enums/simulations";
import type { SimulationTranscriptTurn } from "@/lib/types/simulations";
import {
  TurnAssemblerEffectKind,
  TurnAssemblerInputKind,
} from "../../enums/simulations";
import type {
  OpenPersonaTurn,
  TurnAssemblerEffect,
  TurnAssemblerInput,
  TurnAssemblerState,
  TurnAssemblerStep,
} from "../../types/simulations";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// The transcript runs ahead of the audio, so the played share of the audio is
// mapped onto the text and widened to the end of the word it lands in.
/** Roughly the part of an interrupted line the candidate actually heard. */
function clipToPlayed(text: string, playedMs: number, audioMs: number): string {
  if (audioMs <= 0) return "";
  const cut = Math.round(text.length * Math.min(1, playedMs / audioMs));
  const wordEnd = text.indexOf(" ", cut);
  return (wordEnd === -1 ? text : text.slice(0, wordEnd)).trim();
}

/** Number a finished turn and hand it on, or drop it when nothing was said. */
function emitTurn(
  state: TurnAssemblerState,
  turn: Omit<SimulationTranscriptTurn, "ordinal">,
): TurnAssemblerStep {
  if (turn.text.trim() === "") return { state, effects: [] };
  return {
    state: { ...state, nextOrdinal: state.nextOrdinal + 1 },
    effects: [
      {
        kind: TurnAssemblerEffectKind.TurnClosed,
        turn: { ...turn, text: turn.text.trim(), ordinal: state.nextOrdinal },
      },
    ],
  };
}

/** Run steps one after another, threading the state and collecting effects. */
function chain(
  state: TurnAssemblerState,
  steps: readonly ((current: TurnAssemblerState) => TurnAssemblerStep)[],
): TurnAssemblerStep {
  return steps.reduce<TurnAssemblerStep>(
    (accumulated, step) => {
      const next = step(accumulated.state);
      return {
        state: next.state,
        effects: [...accumulated.effects, ...next.effects],
      };
    },
    { state, effects: [] },
  );
}

/** Close the candidate's open turn, if any. */
function closeCandidate(state: TurnAssemblerState): TurnAssemblerStep {
  const { candidate } = state;
  if (candidate === null) return { state, effects: [] };
  return emitTurn(
    { ...state, candidate: null },
    {
      speaker: SimulationSpeaker.Candidate,
      text: candidate.text,
      heardText: null,
      startedMs: candidate.startedMs,
      endedMs: candidate.lastMs,
      interrupted: false,
    },
  );
}

/** Give up waiting for a playback mark, writing the cut-off turn without its heard text. */
function releaseAwaitingMark(state: TurnAssemblerState): TurnAssemblerStep {
  const { awaitingMark } = state;
  if (awaitingMark === null) return { state, effects: [] };
  return {
    state: { ...state, awaitingMark: null },
    effects: [
      { kind: TurnAssemblerEffectKind.TurnClosed, turn: awaitingMark.turn },
    ],
  };
}

// A persona reply means the candidate has finished, so their turn closes first;
// a line still waiting on its playback mark will not get one now.
/** Open a persona turn unless one is already open. */
function openPersona(
  state: TurnAssemblerState,
  atMs: number,
): TurnAssemblerStep {
  if (state.persona !== null) return { state, effects: [] };
  const itemId = `persona-${state.nextPersonaItem}`;
  return chain(state, [
    releaseAwaitingMark,
    closeCandidate,
    (current) => ({
      state: {
        ...current,
        nextPersonaItem: current.nextPersonaItem + 1,
        persona: {
          itemId,
          text: "",
          startedMs: atMs,
          lastMs: atMs,
          audioMs: 0,
          interrupted: false,
          playedMs: null,
        },
      },
      effects: [{ kind: TurnAssemblerEffectKind.PersonaTurnStarted, itemId }],
    }),
  ]);
}

/** Apply a change to the open persona turn. */
function updatePersona(
  state: TurnAssemblerState,
  update: (persona: OpenPersonaTurn) => OpenPersonaTurn,
): TurnAssemblerState {
  return state.persona === null
    ? state
    : { ...state, persona: update(state.persona) };
}

// An interrupted line waits for the browser's playback mark to learn what was
// heard, unless the mark already came in or the call is ending.
/** Close the open persona turn at `endedMs`. */
function closePersona(
  state: TurnAssemblerState,
  endedMs: number,
  isFlushing: boolean,
): TurnAssemblerStep {
  const { persona } = state;
  if (persona === null) return { state, effects: [] };
  const ended: TurnAssemblerEffect = {
    kind: TurnAssemblerEffectKind.PersonaTurnEnded,
    itemId: persona.itemId,
  };
  const turn = {
    speaker: SimulationSpeaker.Persona,
    text: persona.text,
    heardText:
      persona.interrupted && persona.playedMs !== null
        ? clipToPlayed(persona.text.trim(), persona.playedMs, persona.audioMs)
        : null,
    startedMs: persona.startedMs,
    endedMs,
    interrupted: persona.interrupted,
  };
  const cleared = { ...state, persona: null };

  if (
    !persona.interrupted ||
    persona.playedMs !== null ||
    isFlushing ||
    turn.text.trim() === ""
  ) {
    const step = emitTurn(cleared, turn);
    return { state: step.state, effects: [...step.effects, ended] };
  }
  return {
    state: {
      ...cleared,
      nextOrdinal: cleared.nextOrdinal + 1,
      awaitingMark: {
        itemId: persona.itemId,
        audioMs: persona.audioMs,
        turn: { ...turn, text: turn.text.trim(), ordinal: cleared.nextOrdinal },
      },
    },
    effects: [ended],
  };
}

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

/** The assembler's state before anything has been said. */
export function createTurnAssemblerState(): TurnAssemblerState {
  return {
    nextOrdinal: 0,
    nextPersonaItem: 0,
    candidate: null,
    persona: null,
    awaitingMark: null,
  };
}

// Gemini sends no generationComplete for a cut-off turn: it goes interrupted,
// then turnComplete, so turnComplete alone closes a persona line either way.
/** Fold one provider or browser input into the open turns, returning what closed. */
export function foldTurnInput(
  state: TurnAssemblerState,
  input: TurnAssemblerInput,
): TurnAssemblerStep {
  switch (input.kind) {
    case TurnAssemblerInputKind.CandidateText:
      return {
        state: {
          ...state,
          candidate:
            state.candidate === null
              ? { text: input.text, startedMs: input.atMs, lastMs: input.atMs }
              : {
                  ...state.candidate,
                  text: state.candidate.text + input.text,
                  lastMs: input.atMs,
                },
        },
        effects: [],
      };
    case TurnAssemblerInputKind.PersonaAudio:
      return chain(state, [
        (current) => openPersona(current, input.atMs),
        (current) => ({
          state: updatePersona(current, (persona) => ({
            ...persona,
            audioMs: persona.audioMs + input.audioMs,
            lastMs: input.atMs,
          })),
          effects: [],
        }),
      ]);
    case TurnAssemblerInputKind.PersonaText:
      return chain(state, [
        (current) => openPersona(current, input.atMs),
        (current) => ({
          state: updatePersona(current, (persona) => ({
            ...persona,
            text: persona.text + input.text,
            lastMs: input.atMs,
          })),
          effects: [],
        }),
      ]);
    case TurnAssemblerInputKind.Interrupted:
      if (state.persona === null || state.persona.interrupted) {
        return { state, effects: [] };
      }
      return {
        state: updatePersona(state, (persona) => ({
          ...persona,
          interrupted: true,
        })),
        effects: [
          {
            kind: TurnAssemblerEffectKind.PersonaInterrupted,
            itemId: state.persona.itemId,
          },
        ],
      };
    case TurnAssemblerInputKind.TurnComplete:
      return closePersona(state, input.atMs, false);
    case TurnAssemblerInputKind.PlaybackMark: {
      const { awaitingMark } = state;
      if (awaitingMark !== null && awaitingMark.itemId === input.itemId) {
        return {
          state: { ...state, awaitingMark: null },
          effects: [
            {
              kind: TurnAssemblerEffectKind.TurnClosed,
              turn: {
                ...awaitingMark.turn,
                heardText: clipToPlayed(
                  awaitingMark.turn.text,
                  input.playedMs,
                  awaitingMark.audioMs,
                ),
              },
            },
          ],
        };
      }
      if (state.persona?.itemId !== input.itemId) return { state, effects: [] };
      return {
        state: updatePersona(state, (persona) => ({
          ...persona,
          playedMs: input.playedMs,
        })),
        effects: [],
      };
    }
    case TurnAssemblerInputKind.Flush: {
      const isCandidateFirst =
        state.candidate !== null &&
        (state.persona === null ||
          state.candidate.startedMs < state.persona.startedMs);
      return chain(state, [
        releaseAwaitingMark,
        ...(isCandidateFirst
          ? [
              closeCandidate,
              (current: TurnAssemblerState) =>
                closePersona(current, input.atMs, true),
            ]
          : [
              (current: TurnAssemblerState) =>
                closePersona(current, input.atMs, true),
              closeCandidate,
            ]),
      ]);
    }
  }
}
