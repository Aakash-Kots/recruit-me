// /////////////////////////////////////////////
/* Enums */
// /////////////////////////////////////////////

// Never stored: the provider-neutral events a voice session raises, which the
// call hub turns into frames, turns and conversation events.
/** One kind of event a voice session provider reports to the call hub. */
export enum VoiceSessionEventKind {
  /** A chunk of the persona's speech as 24 kHz PCM16. */
  Audio = "audio",
  CandidateTranscript = "candidate_transcript",
  PersonaTranscript = "persona_transcript",
  Interrupted = "interrupted",
  TurnComplete = "turn_complete",
  ToolCall = "tool_call",
  Usage = "usage",
  /** The session was swapped for a new one after a goAway or a drop. */
  Reconnected = "reconnected",
  /** The session is gone and could not be brought back. */
  Closed = "closed",
}

// Never stored: what folding one provider event into the open turns produced.
/** One kind of effect the turn assembler hands back to the call hub. */
export enum TurnAssemblerEffectKind {
  TurnClosed = "turn_closed",
  PersonaTurnStarted = "persona_turn_started",
  PersonaTurnEnded = "persona_turn_ended",
  PersonaInterrupted = "persona_interrupted",
}

// Never stored: the inputs the turn assembler folds, in arrival order.
/** One kind of input the turn assembler folds into the open turns. */
export enum TurnAssemblerInputKind {
  CandidateText = "candidate_text",
  PersonaAudio = "persona_audio",
  PersonaText = "persona_text",
  Interrupted = "interrupted",
  TurnComplete = "turn_complete",
  PlaybackMark = "playback_mark",
  /** Close everything still open, as the call ends or the relay lets go. */
  Flush = "flush",
}
