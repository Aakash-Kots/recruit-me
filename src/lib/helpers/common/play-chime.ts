// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type PlayChimeInput = {
  audioContext: AudioContext;
  /** Each note's pitch, played one after another. */
  tonesHz: readonly number[];
  toneMs: number;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const CHIME_PEAK_GAIN = 0.2;

const CHIME_ATTACK_SECONDS = 0.01;

// An exponential ramp cannot reach zero, so each note fades to just above it.
const CHIME_FLOOR_GAIN = 0.0001;

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Each note ramps in and out rather than switching on and off, which clicks.
/** Play a short run of soft notes on an audio context. */
export function playChime({ audioContext, tonesHz, toneMs }: PlayChimeInput): void {
  const toneSeconds = toneMs / 1_000;
  const startAt = audioContext.currentTime;
  tonesHz.forEach((frequency, index) => {
    const noteAt = startAt + index * toneSeconds;
    const oscillator = new OscillatorNode(audioContext, { frequency });
    const envelope = new GainNode(audioContext, { gain: 0 });
    envelope.gain.setValueAtTime(0, noteAt);
    envelope.gain.linearRampToValueAtTime(CHIME_PEAK_GAIN, noteAt + CHIME_ATTACK_SECONDS);
    envelope.gain.exponentialRampToValueAtTime(CHIME_FLOOR_GAIN, noteAt + toneSeconds);
    oscillator.connect(envelope).connect(audioContext.destination);
    oscillator.start(noteAt);
    oscillator.stop(noteAt + toneSeconds);
  });
}
