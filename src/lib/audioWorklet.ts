// Inline Blob AudioWorklet implementing a dual-grain Hann-windowed granular pitch shifter
// Preserves tempo while shifting pitch in real time (-6 to +6 semitones) with zero external dependencies.

const PITCH_SHIFTER_WORKLET_CODE = `
class GranularPitchShifter extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    return [
      {
        name: 'semitones',
        defaultValue: 0,
        minValue: -12,
        maxValue: 12,
        automationRate: 'k-rate',
      },
    ];
  }

  constructor() {
    super();
    this.bufferSize = 8192;
    this.grainSize = 2048;
    this.buffers = [
      new Float32Array(this.bufferSize),
      new Float32Array(this.bufferSize),
    ];
    this.writeIdx = 0;
    this.phase = 0;
  }

  readSample(channelBuf, delay) {
    let idx = this.writeIdx - delay;
    while (idx < 0) idx += this.bufferSize;
    while (idx >= this.bufferSize) idx -= this.bufferSize;
    const i0 = Math.floor(idx);
    const i1 = (i0 + 1) % this.bufferSize;
    const frac = idx - i0;
    return channelBuf[i0] * (1 - frac) + channelBuf[i1] * frac;
  }

  process(inputs, outputs, parameters) {
    const input = inputs[0];
    const output = outputs[0];
    if (!input || !output || output.length === 0) return true;

    const semitones = parameters.semitones[0] || 0;
    const numSamples = output[0].length;
    const numChannels = Math.min(output.length, input.length || 1);

    // Clean bypass when pitch shift is 0 semitones
    if (Math.abs(semitones) < 0.01) {
      for (let ch = 0; ch < output.length; ch++) {
        const src = input[Math.min(ch, input.length - 1)];
        if (src) {
          output[ch].set(src);
        } else {
          output[ch].fill(0);
        }
      }
      return true;
    }

    const pitchRatio = Math.pow(2, semitones / 12);
    const phaseStep = (1 - pitchRatio) / this.grainSize;

    for (let i = 0; i < numSamples; i++) {
      for (let ch = 0; ch < numChannels; ch++) {
        const buf = this.buffers[ch] || this.buffers[0];
        const src = input[ch] || input[0];
        buf[this.writeIdx] = src ? src[i] : 0;
      }

      let p1 = this.phase;
      let p2 = p1 + 0.5;
      if (p2 >= 1) p2 -= 1;

      const d1 = p1 * this.grainSize + 128;
      const d2 = p2 * this.grainSize + 128;

      const w1 = 0.5 * (1 - Math.cos(2 * Math.PI * p1));
      const w2 = 0.5 * (1 - Math.cos(2 * Math.PI * p2));
      const norm = w1 + w2 || 1;

      for (let ch = 0; ch < output.length; ch++) {
        const buf = this.buffers[Math.min(ch, numChannels - 1)];
        const s1 = this.readSample(buf, d1);
        const s2 = this.readSample(buf, d2);
        output[ch][i] = (s1 * w1 + s2 * w2) / norm;
      }

      this.writeIdx = (this.writeIdx + 1) % this.bufferSize;
      this.phase += phaseStep;
      while (this.phase >= 1) this.phase -= 1;
      while (this.phase < 0) this.phase += 1;
    }

    return true;
  }
}

registerProcessor('granular-pitch-shifter', GranularPitchShifter);
`;

const loadedContexts = new WeakSet<BaseAudioContext>();

export async function ensurePitchShifterWorklet(ctx: AudioContext): Promise<boolean> {
  if (!ctx.audioWorklet) return false;
  if (loadedContexts.has(ctx)) return true;

  try {
    const blob = new Blob([PITCH_SHIFTER_WORKLET_CODE], {type: 'application/javascript'});
    const url = URL.createObjectURL(blob);
    await ctx.audioWorklet.addModule(url);
    URL.revokeObjectURL(url);
    loadedContexts.add(ctx);
    return true;
  } catch {
    return false;
  }
}
