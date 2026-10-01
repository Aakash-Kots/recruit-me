import { describe, expect, test } from "vitest";
import { SIMULATION_VOICE_PRICE } from "@/lib/constants/models";
import type { SimulationVoiceUsage } from "@/lib/types/simulations";
import { priceSimulationVoiceUsage } from "../../../server/lib/helpers/simulations/price-simulation-voice-usage";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const NO_USAGE: SimulationVoiceUsage = {
  textInputTokens: 0,
  audioInputTokens: 0,
  textOutputTokens: 0,
  audioOutputTokens: 0,
};

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("priceSimulationVoiceUsage", () => {
  test("costs nothing when nothing was used", () => {
    expect(priceSimulationVoiceUsage(NO_USAGE)).toBe(0);
  });

  test.each([
    ["textInputTokens", SIMULATION_VOICE_PRICE.textInputNanoUsd],
    ["audioInputTokens", SIMULATION_VOICE_PRICE.audioInputNanoUsd],
    ["textOutputTokens", SIMULATION_VOICE_PRICE.textOutputNanoUsd],
    ["audioOutputTokens", SIMULATION_VOICE_PRICE.audioOutputNanoUsd],
  ] as const)(
    "prices %s at its own modality's rate",
    (field, nanoUsdPerToken) => {
      expect(priceSimulationVoiceUsage({ ...NO_USAGE, [field]: 1_000 })).toBe(
        1_000 * nanoUsdPerToken,
      );
    },
  );

  test("adds the modalities together", () => {
    expect(
      priceSimulationVoiceUsage({
        textInputTokens: 2_000,
        audioInputTokens: 30_000,
        textOutputTokens: 500,
        audioOutputTokens: 25_000,
      }),
    ).toBe(
      2_000 * SIMULATION_VOICE_PRICE.textInputNanoUsd +
        30_000 * SIMULATION_VOICE_PRICE.audioInputNanoUsd +
        500 * SIMULATION_VOICE_PRICE.textOutputNanoUsd +
        25_000 * SIMULATION_VOICE_PRICE.audioOutputNanoUsd,
    );
  });

  test("charges audio output more than text output per token", () => {
    expect(
      priceSimulationVoiceUsage({ ...NO_USAGE, audioOutputTokens: 1 }),
    ).toBeGreaterThan(
      priceSimulationVoiceUsage({ ...NO_USAGE, textOutputTokens: 1 }),
    );
  });
});
