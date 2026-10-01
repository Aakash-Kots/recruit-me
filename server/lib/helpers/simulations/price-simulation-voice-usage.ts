import { SIMULATION_VOICE_PRICE } from "@/lib/constants/models";
import type { SimulationVoiceUsage } from "@/lib/types/simulations";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** What a voice session's tokens cost, in nano-USD, at the voice model's list prices. */
export function priceSimulationVoiceUsage(usage: SimulationVoiceUsage): number {
  return (
    usage.textInputTokens * SIMULATION_VOICE_PRICE.textInputNanoUsd +
    usage.audioInputTokens * SIMULATION_VOICE_PRICE.audioInputNanoUsd +
    usage.textOutputTokens * SIMULATION_VOICE_PRICE.textOutputNanoUsd +
    usage.audioOutputTokens * SIMULATION_VOICE_PRICE.audioOutputNanoUsd
  );
}
