import { describe, expect, test } from "vitest";
import { hashSimulationExercise } from "@/lib/helpers/simulations/hash-simulation-exercise";
import type { VoiceCallExercise } from "@/lib/schemas";
import { COMPLETE_VOICE_CALL_EXERCISE } from "../roles/_build-role-assessment-row";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// A deep copy with every object's keys listed in reverse, as a parsed copy might.
function withReversedKeys(value: unknown): unknown {
  if (Array.isArray(value))
    return value.map((entry) => withReversedKeys(entry));
  if (value !== null && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value)
        .toReversed()
        .map(([key, entry]) => [key, withReversedKeys(entry)]),
    );
  }
  return value;
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("hashSimulationExercise", () => {
  test("is a SHA-256 hex digest, stable across calls", async () => {
    const hash = await hashSimulationExercise(COMPLETE_VOICE_CALL_EXERCISE);

    expect(hash).toMatch(/^[0-9a-f]{64}$/);
    await expect(
      hashSimulationExercise(COMPLETE_VOICE_CALL_EXERCISE),
    ).resolves.toBe(hash);
  });

  test("the same exercise with its keys in another order hashes the same", async () => {
    const reordered = withReversedKeys(
      COMPLETE_VOICE_CALL_EXERCISE,
    ) as VoiceCallExercise;

    expect(Object.keys(reordered)).not.toEqual(
      Object.keys(COMPLETE_VOICE_CALL_EXERCISE),
    );
    await expect(hashSimulationExercise(reordered)).resolves.toBe(
      await hashSimulationExercise(COMPLETE_VOICE_CALL_EXERCISE),
    );
  });

  test("a changed field hashes differently", async () => {
    const original = await hashSimulationExercise(COMPLETE_VOICE_CALL_EXERCISE);
    const retitled: VoiceCallExercise = {
      ...COMPLETE_VOICE_CALL_EXERCISE,
      title: `${COMPLETE_VOICE_CALL_EXERCISE.title} (edited)`,
    };
    const renamedCaller: VoiceCallExercise = {
      ...COMPLETE_VOICE_CALL_EXERCISE,
      persona: {
        ...COMPLETE_VOICE_CALL_EXERCISE.persona,
        name: "Someone Else",
      },
    };

    await expect(hashSimulationExercise(retitled)).resolves.not.toBe(original);
    await expect(hashSimulationExercise(renamedCaller)).resolves.not.toBe(
      original,
    );
  });

  test("reordering a list hashes differently, since order is content", async () => {
    const { mustDos } = COMPLETE_VOICE_CALL_EXERCISE;
    expect(mustDos.length).toBeGreaterThan(1);
    const reordered: VoiceCallExercise = {
      ...COMPLETE_VOICE_CALL_EXERCISE,
      mustDos: mustDos.toReversed(),
    };

    await expect(hashSimulationExercise(reordered)).resolves.not.toBe(
      await hashSimulationExercise(COMPLETE_VOICE_CALL_EXERCISE),
    );
  });

  test("fields set to undefined are ignored", async () => {
    // Held in a variable so the extra keys pass the type check unflagged.
    const withUndefined = {
      ...COMPLETE_VOICE_CALL_EXERCISE,
      draftNote: undefined,
      persona: { ...COMPLETE_VOICE_CALL_EXERCISE.persona, nickname: undefined },
    };

    await expect(hashSimulationExercise(withUndefined)).resolves.toBe(
      await hashSimulationExercise(COMPLETE_VOICE_CALL_EXERCISE),
    );
  });
});
