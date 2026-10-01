/* global AudioWorkletProcessor, registerProcessor, sampleRate */

// /////////////////////////////////////////////
/* Processor */
// /////////////////////////////////////////////

// Plain script, not a module the app bundles: the browser loads it by URL into
// the audio thread. Its processor name and options mirror src/lib/constants/simulations.ts.
/** Downsamples the microphone to mono PCM16 at the voice model's rate and posts fixed-size chunks. */
class SimulationCaptureProcessor extends AudioWorkletProcessor {
  constructor(options) {
    super();
    const { targetSampleRate, chunkMs } = options.processorOptions;
    this.ratio = sampleRate / targetSampleRate;
    this.chunkLength = Math.round((targetSampleRate * chunkMs) / 1000);
    this.chunk = new Int16Array(this.chunkLength);
    this.filled = 0;
    this.phase = 0;
    this.sum = 0;
    this.count = 0;
  }

  // Box-averages each run of device samples into one output sample, which is
  // a cheap low-pass that keeps speech clear at 16 kHz.
  process(inputs) {
    const channel = inputs[0]?.[0];
    if (channel === undefined) return true;

    for (let index = 0; index < channel.length; index += 1) {
      this.sum += channel[index];
      this.count += 1;
      this.phase += 1;
      if (this.phase < this.ratio) continue;

      this.phase -= this.ratio;
      const sample = Math.max(-1, Math.min(1, this.sum / this.count));
      this.chunk[this.filled] = sample < 0 ? sample * 0x8000 : sample * 0x7fff;
      this.filled += 1;
      this.sum = 0;
      this.count = 0;

      if (this.filled === this.chunkLength) {
        this.port.postMessage(this.chunk.buffer, [this.chunk.buffer]);
        this.chunk = new Int16Array(this.chunkLength);
        this.filled = 0;
      }
    }
    return true;
  }
}

registerProcessor("simulation-capture", SimulationCaptureProcessor);
