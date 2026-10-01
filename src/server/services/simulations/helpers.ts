import { addSeconds } from "date-fns";
import { MODEL_SIMULATION_VOICE } from "@/lib/constants/models";
import {
  SIMULATION_CALL_TOKEN_AUDIENCE,
  SIMULATION_CALL_WS_PATH,
  SIMULATION_PERSONA_PROMPT_VERSION,
  SIMULATION_VOICE_PROVIDER_NAMES,
} from "@/lib/constants/simulations";
import {
  type SimulationCallTokenPurpose,
  SimulationVoiceProvider,
} from "@/lib/enums/simulations";
import { signHmacToken } from "@/lib/helpers/common/hmac-token";
import type {
  SimulationCallTokenClaims,
  SimulationExercise,
} from "@/lib/schemas";
import type { SimulationCallAccess } from "@/lib/types/simulations";
import { env } from "@/env";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type SignSimulationCallAccessInput = {
  purpose: SimulationCallTokenPurpose;
  /** Null only for a probe, which names no conversation. */
  conversationId: string | null;
  userId: string;
  ttlSeconds: number;
};

type SimulationConversationRuntimeColumns = {
  provider: SimulationVoiceProvider;
  modelId: string;
  voice: string;
  promptVersion: number;
  scenarioSnapshot: SimulationExercise;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Rewritten from the public API base, as the copilot's socket URL is, so a call
// needs no new env var.
/** Mint a short-lived call socket token and the relay URL it opens. */
export async function signSimulationCallAccess({
  purpose,
  conversationId,
  userId,
  ttlSeconds,
}: SignSimulationCallAccessInput): Promise<SimulationCallAccess> {
  const claims: SimulationCallTokenClaims = {
    aud: SIMULATION_CALL_TOKEN_AUDIENCE,
    purpose,
    conversationId,
    userId,
    expiresAt: addSeconds(new Date(), ttlSeconds).getTime(),
  };
  const url = new URL(SIMULATION_CALL_WS_PATH, env.NEXT_PUBLIC_API_URL);
  url.protocol = url.protocol === "https:" ? "wss:" : "ws:";

  return {
    conversationId,
    wsUrl: url.toString(),
    token: await signHmacToken({
      payload: claims,
      accessSecret: env.BETTER_AUTH_SECRET,
    }),
  };
}

// Pinned on the row so a call is reproducible after the scenario, the voice
// shortlist or the prompt compiler changes.
/** The provider, model, voice, prompt version and scenario a new conversation runs on. */
export function toSimulationConversationRuntimeColumns(
  exercise: SimulationExercise,
): SimulationConversationRuntimeColumns {
  return {
    provider: SimulationVoiceProvider.GeminiLive,
    modelId: MODEL_SIMULATION_VOICE,
    voice: SIMULATION_VOICE_PROVIDER_NAMES[exercise.persona.voice],
    promptVersion: SIMULATION_PERSONA_PROMPT_VERSION,
    scenarioSnapshot: exercise,
  };
}
