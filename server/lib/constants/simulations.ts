// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

/** How long the relay waits to bring a dropped provider session back before failing the call. */
export const SIMULATION_CALL_PROVIDER_RECONNECT_GRACE_MS = 1_500;

/** How long before the call's cap the persona is told to start wrapping up. */
export const SIMULATION_CALL_WRAP_UP_LEAD_SECONDS = 60;

/** How long the relay lets the persona's goodbye play out after it calls end_call. */
export const SIMULATION_CALL_CAP_OVERRUN_MS = 8_000;

/** How many recent turns re-seed a provider session that could not resume. */
export const SIMULATION_CALL_RESEED_TURNS = 30;

/** How long the candidate can stay silent before the persona is nudged to react. */
export const SIMULATION_CALL_MAX_CANDIDATE_SILENCE_SECONDS = 45;

/** How often the relay re-reads its conversation row for an end it did not cause. */
export const SIMULATION_CALL_ROW_POLL_MS = 5_000;

/** How often the relay checks the candidate's silence against the nudge threshold. */
export const SIMULATION_CALL_SILENCE_CHECK_MS = 5_000;

/** The prefix every stage direction carries, which the persona prompt says never to speak. */
export const SIMULATION_CALL_NOTE_PREFIX = "[call note]";

/** Told to the persona once, when the agent first picks up. */
export const SIMULATION_CALL_NOTE_SPEAK_FIRST =
  "The agent has just picked up the phone. Speak first now.";

/** Told to the persona when the agent comes back after the line dropped. */
export const SIMULATION_CALL_NOTE_LINE_DROPPED =
  "The line dropped for a moment and the agent is back. React the way a caller would, then carry on.";

/** Told to the persona about a minute before the call's cap. */
export const SIMULATION_CALL_NOTE_WRAP_UP =
  "You need to get off the phone within about a minute. Start wrapping up naturally.";

/** Told to the persona when the agent has said nothing for a while. */
export const SIMULATION_CALL_NOTE_GONE_QUIET =
  "The agent has gone quiet. React to the silence the way your character would.";

/** Bytes per second of the persona's 24 kHz mono PCM16 audio. */
export const SIMULATION_PERSONA_AUDIO_BYTES_PER_SECOND = 48_000;
