/* global AudioWorkletProcessor, registerProcessor, sampleRate, currentTime */

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// The message kinds mirror SimulationPlaybackMessageKind in src/lib/enums/simulations.ts.
const AUDIO = "audio";
const FLUSH = "flush";
const FLUSHED = "flushed";
const SPEAKING = "speaking";

// Only the turn playing and the one before it can still be asked about.
const TRACKED_ITEMS = 2;

// /////////////////////////////////////////////
/* Processor */
// /////////////////////////////////////////////

// Plain script, not a module the app bundles: the browser loads it by URL into
// the audio thread. Its processor name and options mirror src/lib/constants/simulations.ts.
/** Plays the caller's PCM16 through a small jitter buffer, resampled to the context's rate. */
class SimulationPlaybackProcessor extends AudioWorkletProcessor {
  constructor(options) {
    super();
    const { sourceSampleRate, prebufferMs, idleMs } = options.processorOptions;
    this.sourceSampleRate = sourceSampleRate;
    this.step = sourceSampleRate / sampleRate;
    this.prebufferSamples = (sourceSampleRate * prebufferMs) / 1000;
    this.prebufferSeconds = prebufferMs / 1000;
    this.idleSeconds = idleMs / 1000;
    this.chunks = [];
    this.position = 0;
    this.buffered = 0;
    this.isPlaying = false;
    this.isSpeaking = false;
    this.waitingSince = null;
    this.lastSoundAt = 0;
    this.playedByItem = new Map();
    this.port.onmessage = (event) => this.receive(event.data);
  }

  receive(message) {
    if (message.kind === AUDIO) {
      const pcm = new Int16Array(message.pcm);
      const samples = new Float32Array(pcm.length);
      for (let index = 0; index < pcm.length; index += 1) {
        samples[index] = pcm[index] / 0x8000;
      }
      this.track(message.itemId);
      this.chunks.push({ itemId: message.itemId, samples });
      this.buffered += samples.length;
      if (!this.isPlaying && this.waitingSince === null) {
        this.waitingSince = currentTime;
      }
      return;
    }
    if (message.kind === FLUSH) {
      this.chunks = [];
      this.position = 0;
      this.buffered = 0;
      this.isPlaying = false;
      this.waitingSince = null;
      const played = this.playedByItem.get(message.itemId) ?? 0;
      this.port.postMessage({
        kind: FLUSHED,
        itemId: message.itemId,
        playedMs: Math.round((played / this.sourceSampleRate) * 1000),
      });
      this.setSpeaking(false);
    }
  }

  track(itemId) {
    if (this.playedByItem.has(itemId)) return;
    this.playedByItem.set(itemId, 0);
    while (this.playedByItem.size > TRACKED_ITEMS) {
      const oldest = this.playedByItem.keys().next().value;
      this.playedByItem.delete(oldest);
    }
  }

  setSpeaking(isSpeaking) {
    if (this.isSpeaking === isSpeaking) return;
    this.isSpeaking = isSpeaking;
    this.port.postMessage({ kind: SPEAKING, isSpeaking });
  }

  // A turn shorter than the prebuffer still plays once it has waited as long.
  shouldStart() {
    if (this.chunks.length === 0) return false;
    if (this.buffered >= this.prebufferSamples) return true;
    return (
      this.waitingSince !== null &&
      currentTime - this.waitingSince >= this.prebufferSeconds
    );
  }

  process(_inputs, outputs) {
    const output = outputs[0]?.[0];
    if (output === undefined) return true;

    if (!this.isPlaying && this.shouldStart()) {
      this.isPlaying = true;
      this.waitingSince = null;
    }

    for (let index = 0; index < output.length; index += 1) {
      const head = this.chunks[0];
      if (!this.isPlaying || head === undefined) {
        output[index] = 0;
        continue;
      }
      // Linear interpolation, borrowing the next chunk's first sample at the seam.
      const whole = Math.floor(this.position);
      const fraction = this.position - whole;
      const current = head.samples[whole] ?? 0;
      const next =
        head.samples[whole + 1] ?? this.chunks[1]?.samples[0] ?? current;
      output[index] = current + (next - current) * fraction;

      this.playedByItem.set(
        head.itemId,
        (this.playedByItem.get(head.itemId) ?? 0) + this.step,
      );
      this.position += this.step;
      while (this.chunks[0] && this.position >= this.chunks[0].samples.length) {
        this.position -= this.chunks[0].samples.length;
        this.buffered -= this.chunks[0].samples.length;
        this.chunks.shift();
      }
      this.lastSoundAt = currentTime;
    }

    // An underrun rebuffers rather than stutter sample by sample.
    if (this.isPlaying && this.chunks.length === 0) {
      this.isPlaying = false;
      this.position = 0;
      this.buffered = 0;
    }
    if (this.isPlaying) this.setSpeaking(true);
    else if (currentTime - this.lastSoundAt >= this.idleSeconds) {
      this.setSpeaking(false);
    }
    return true;
  }
}

registerProcessor("simulation-playback", SimulationPlaybackProcessor);
