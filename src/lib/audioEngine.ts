import type {AudioSettings, GenreId, RecordedTake, ReverbPreset, TonePreset} from '../types';
import {ensurePitchShifterWorklet} from './audioWorklet';
import {PRACTICE_BASS, PRACTICE_CHORDS, PRACTICE_MELODY_BARS, PRACTICE_SONG} from './practiceSong';
import {getGenreTheme} from './themes';

function createImpulseResponse(
  ctx: AudioContext,
  preset: ReverbPreset
): AudioBuffer | null {
  if (preset === 'dry') return null;

  const spec: Record<Exclude<ReverbPreset, 'dry'>, {duration: number; decay: number; damping: number}> = {
    room: {duration: 0.9, decay: 2.8, damping: 0.45},
    plate: {duration: 1.8, decay: 2.4, damping: 0.2},
    hall: {duration: 2.6, decay: 2.2, damping: 0.32},
    cathedral: {duration: 4.1, decay: 1.8, damping: 0.28},
  };

  const {duration, decay, damping} = spec[preset];
  const sampleRate = ctx.sampleRate;
  const length = Math.floor(sampleRate * duration);
  const buffer = ctx.createBuffer(2, length, sampleRate);

  for (let ch = 0; ch < 2; ch++) {
    const data = buffer.getChannelData(ch);
    let last = 0;
    for (let i = 0; i < length; i++) {
      const t = i / length;
      const white = Math.random() * 2 - 1;
      last = white * (1 - damping) + last * damping;
      const envelope = Math.pow(1 - t, decay) * (1 - Math.exp(-i / (sampleRate * 0.015)));
      data[i] = last * envelope;
    }
  }

  return buffer;
}

export class KaraokeAudioEngine {
  private ctx: AudioContext | null = null;
  private workletReady = false;
  private settings: AudioSettings;

  // Backing master graph
  private backingMasterGain: GainNode | null = null;
  private backingPitchNode: AudioWorkletNode | null = null;
  private recordDest: MediaStreamAudioDestinationNode | null = null;
  private backingRecordSend: GainNode | null = null;

  // Local audio file playback nodes (supports paired Original + Instrumental stems)
  private localBuffer: AudioBuffer | null = null;
  private localSource: AudioBufferSourceNode | null = null;
  private instrumentalBuffer: AudioBuffer | null = null;
  private instrumentalSource: AudioBufferSourceNode | null = null;
  private instrumentalOffsetSec = 0;
  private localVocalDryGain: GainNode | null = null;
  private localVocalReducedGain: GainNode | null = null;
  private localStartCtxTime = 0;
  private localStartOffset = 0;
  private isPlayingLocal = false;

  // Synthesized practice stems playback
  private practiceTimer: number | null = null;
  private practiceStartCtxTime = 0;
  private practiceStartOffset = 0;
  private practiceLastBar = -1;
  private practiceBackingGain: GainNode | null = null;
  private practiceVocalGain: GainNode | null = null;
  private isPlayingPractice = false;

  // Microphone + FX graph
  private micStream: MediaStream | null = null;
  private micSource: MediaStreamAudioSourceNode | null = null;
  private micGainNode: GainNode | null = null;
  private micEqLow: BiquadFilterNode | null = null;
  private micEqHigh: BiquadFilterNode | null = null;
  private micCompressor: DynamicsCompressorNode | null = null;
  private micPitchNode: AudioWorkletNode | null = null;
  private micDryGain: GainNode | null = null;
  private micReverbConvolver: ConvolverNode | null = null;
  private micReverbGain: GainNode | null = null;
  private micDelayNode: DelayNode | null = null;
  private micDelayFeedback: GainNode | null = null;
  private micDelayGain: GainNode | null = null;
  private micSumGain: GainNode | null = null;
  private micMonitorGain: GainNode | null = null;
  private micAnalyser: AnalyserNode | null = null;
  private micMeterBuffer = new Uint8Array(256);
  private currentReverbPreset: ReverbPreset = 'hall';

  // Recorder
  private mediaRecorder: MediaRecorder | null = null;
  private recordedChunks: Blob[] = [];
  private recordingMimeType = 'audio/webm';

  constructor(initialSettings: AudioSettings) {
    this.settings = {...initialSettings};
  }

  public async ensureContext(): Promise<AudioContext> {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as {webkitAudioContext: typeof AudioContext}).webkitAudioContext;
      this.ctx = new AudioCtx();
      this.workletReady = await ensurePitchShifterWorklet(this.ctx);

      this.backingMasterGain = this.ctx.createGain();
      this.backingMasterGain.gain.value = this.settings.backingVolume;

      this.recordDest = this.ctx.createMediaStreamDestination();
      this.backingRecordSend = this.ctx.createGain();
      this.backingRecordSend.gain.value = 0.85;

      if (this.workletReady) {
        this.backingPitchNode = new AudioWorkletNode(this.ctx, 'granular-pitch-shifter', {
          numberOfInputs: 1,
          numberOfOutputs: 1,
          outputChannelCount: [2],
        });
        this.backingPitchNode.connect(this.backingMasterGain);
      }

      this.backingMasterGain.connect(this.ctx.destination);
      this.backingMasterGain.connect(this.backingRecordSend);
      this.backingRecordSend.connect(this.recordDest);
    }

    if (this.ctx.state === 'suspended') {
      await this.ctx.resume();
    }

    return this.ctx;
  }

  public getSupportsPitchShift(): boolean {
    return this.workletReady;
  }

  public applySettings(next: AudioSettings): void {
    this.settings = {...next};
    if (!this.ctx) return;

    const now = this.ctx.currentTime;
    const effectiveVocalLevel = next.vocalsEnabled ? next.vocalVolume : 0;

    // Backing master volume
    this.backingMasterGain?.gain.setTargetAtTime(next.backingVolume, now, 0.03);

    // Practice stem vocal vs backing mix
    this.practiceVocalGain?.gain.setTargetAtTime(effectiveVocalLevel * 0.42, now, 0.03);
    this.practiceBackingGain?.gain.setTargetAtTime(0.9, now, 0.03);

    // Local audio vocal crossfade (Original ↔ paired Instrumental or L-R vocal reducer)
    // Short 15ms time constant gives zero-delay, click-free instant switching
    this.localVocalDryGain?.gain.setTargetAtTime(effectiveVocalLevel, now, 0.015);
    this.localVocalReducedGain?.gain.setTargetAtTime(1 - effectiveVocalLevel, now, 0.015);

    // Backing pitch shift
    const backingPitchParam = this.backingPitchNode?.parameters.get('semitones');
    if (backingPitchParam) {
      backingPitchParam.setTargetAtTime(next.pitchSemitones, now, 0.03);
    }

    // Mic FX parameters
    this.micGainNode?.gain.setTargetAtTime(next.micGain, now, 0.03);
    this.micMonitorGain?.gain.setTargetAtTime(next.micMonitor ? 0.85 : 0, now, 0.03);
    this.micReverbGain?.gain.setTargetAtTime(
      next.reverbPreset === 'dry' ? 0 : next.reverbMix,
      now,
      0.04
    );
    this.micDelayGain?.gain.setTargetAtTime(next.echoMix * 0.65, now, 0.04);
    this.micDelayNode?.delayTime.setTargetAtTime(next.echoTimeSec, now, 0.05);

    const micPitchParam = this.micPitchNode?.parameters.get('semitones');
    if (micPitchParam) {
      micPitchParam.setTargetAtTime(next.micPitchSemitones, now, 0.03);
    }

    this.applyTonePreset(next.tonePreset, now);

    if (this.micReverbConvolver && this.currentReverbPreset !== next.reverbPreset) {
      this.currentReverbPreset = next.reverbPreset;
      const ir = createImpulseResponse(this.ctx, next.reverbPreset);
      if (ir) {
        this.micReverbConvolver.buffer = ir;
      }
    }
  }

  private applyTonePreset(preset: TonePreset, now: number): void {
    if (!this.micEqLow || !this.micEqHigh) return;
    switch (preset) {
      case 'warm':
        this.micEqLow.frequency.setTargetAtTime(220, now, 0.04);
        this.micEqLow.gain.setTargetAtTime(3.2, now, 0.04);
        this.micEqHigh.frequency.setTargetAtTime(3800, now, 0.04);
        this.micEqHigh.gain.setTargetAtTime(1.5, now, 0.04);
        break;
      case 'crisp':
        this.micEqLow.frequency.setTargetAtTime(180, now, 0.04);
        this.micEqLow.gain.setTargetAtTime(-2.0, now, 0.04);
        this.micEqHigh.frequency.setTargetAtTime(4200, now, 0.04);
        this.micEqHigh.gain.setTargetAtTime(4.8, now, 0.04);
        break;
      case 'radio':
        this.micEqLow.frequency.setTargetAtTime(380, now, 0.04);
        this.micEqLow.gain.setTargetAtTime(-12, now, 0.04);
        this.micEqHigh.frequency.setTargetAtTime(3000, now, 0.04);
        this.micEqHigh.gain.setTargetAtTime(-8, now, 0.04);
        break;
      case 'natural':
      default:
        this.micEqLow.frequency.setTargetAtTime(200, now, 0.04);
        this.micEqLow.gain.setTargetAtTime(0, now, 0.04);
        this.micEqHigh.frequency.setTargetAtTime(4000, now, 0.04);
        this.micEqHigh.gain.setTargetAtTime(0, now, 0.04);
        break;
    }
  }

  // ---- LOCAL AUDIO FILE DECODING & PLAYBACK (PAIRED INSTRUMENTAL OR CENTER-CHANNEL REDUCTION) ----

  public async loadLocalBlob(blob: Blob): Promise<number> {
    const ctx = await this.ensureContext();
    const arrayBuffer = await blob.arrayBuffer();
    this.localBuffer = await ctx.decodeAudioData(arrayBuffer);
    return this.localBuffer.duration;
  }

  public async loadInstrumentalBlob(blob: Blob): Promise<number> {
    const ctx = await this.ensureContext();
    const arrayBuffer = await blob.arrayBuffer();
    this.instrumentalBuffer = await ctx.decodeAudioData(arrayBuffer);
    return this.localBuffer?.duration || this.instrumentalBuffer.duration;
  }

  public clearLocalBuffer(): void {
    this.stopLocal();
    this.localBuffer = null;
  }

  public clearInstrumentalBuffer(): void {
    this.stopInstrumentalSourceOnly();
    this.instrumentalBuffer = null;
  }

  public setInstrumentalOffsetSec(offset: number): void {
    this.instrumentalOffsetSec = offset;
  }

  public hasPairedInstrumental(): boolean {
    return Boolean(this.localBuffer && this.instrumentalBuffer);
  }

  public getLoadedDuration(): number {
    return this.localBuffer?.duration || this.instrumentalBuffer?.duration || 0;
  }

  private stopInstrumentalSourceOnly(): void {
    if (this.instrumentalSource) {
      try {
        this.instrumentalSource.stop();
        this.instrumentalSource.disconnect();
      } catch {
        // already stopped
      }
      this.instrumentalSource = null;
    }
  }

  public async playLocal(offsetSec = 0): Promise<void> {
    if (!this.localBuffer && !this.instrumentalBuffer) return;
    const ctx = await this.ensureContext();
    this.stopAllBacking();

    const masterDur = this.getLoadedDuration();
    const safeOffset = Math.max(0, Math.min(offsetSec, Math.max(0, masterDur - 0.05)));
    const effectiveVocalLevel = this.settings.vocalsEnabled ? this.settings.vocalVolume : 0;

    const dryGain = ctx.createGain();
    dryGain.gain.value = effectiveVocalLevel;

    const reducedGain = ctx.createGain();
    reducedGain.gain.value = 1 - effectiveVocalLevel;

    const outNode = this.backingPitchNode ?? this.backingMasterGain!;
    dryGain.connect(outNode);
    reducedGain.connect(outNode);

    // Schedule both stems against the exact same future AudioContext timestamp for zero-delay, sample-accurate lock
    const startAt = ctx.currentTime + 0.02;

    if (this.localBuffer && this.instrumentalBuffer) {
      // Paired Original + Studio Instrumental running continuously in parallel
      const origSource = ctx.createBufferSource();
      origSource.buffer = this.localBuffer;
      origSource.connect(dryGain);

      const instSource = ctx.createBufferSource();
      instSource.buffer = this.instrumentalBuffer;
      instSource.connect(reducedGain);

      const instTarget = safeOffset + this.instrumentalOffsetSec;
      const origSafe = Math.min(safeOffset, Math.max(0, this.localBuffer.duration - 0.02));

      origSource.onended = () => {
        if (this.localSource === origSource) {
          this.isPlayingLocal = false;
        }
      };

      origSource.start(startAt, origSafe);

      if (instTarget >= 0 && instTarget < this.instrumentalBuffer.duration - 0.02) {
        instSource.start(startAt, instTarget);
      } else if (instTarget < 0) {
        instSource.start(startAt + Math.abs(instTarget), 0);
      }

      this.localSource = origSource;
      this.instrumentalSource = instSource;
    } else if (this.localBuffer) {
      // Single Original track: real-time stereo L-R vocal cancellation fallback
      const source = ctx.createBufferSource();
      source.buffer = this.localBuffer;
      source.connect(dryGain);

      const splitter = ctx.createChannelSplitter(2);
      const invertR = ctx.createGain();
      invertR.gain.value = -1;
      const sideSum = ctx.createGain();
      sideSum.gain.value = 0.85;
      const sideHighpass = ctx.createBiquadFilter();
      sideHighpass.type = 'highpass';
      sideHighpass.frequency.value = 160;

      const vocalNotch = ctx.createBiquadFilter();
      vocalNotch.type = 'peaking';
      vocalNotch.frequency.value = 1350;
      vocalNotch.Q.value = 0.7;
      vocalNotch.gain.value = -4.5;

      const bassFilter = ctx.createBiquadFilter();
      bassFilter.type = 'lowpass';
      bassFilter.frequency.value = 170;
      const bassGain = ctx.createGain();
      bassGain.gain.value = 0.85;

      const merger = ctx.createChannelMerger(2);

      source.connect(splitter);
      splitter.connect(sideSum, 0);
      if (this.localBuffer.numberOfChannels > 1) {
        splitter.connect(invertR, 1);
        invertR.connect(sideSum);
      } else {
        sideSum.gain.value = 0.65;
        vocalNotch.gain.value = -14;
      }

      sideSum.connect(sideHighpass);
      sideHighpass.connect(vocalNotch);
      vocalNotch.connect(merger, 0, 0);
      vocalNotch.connect(merger, 0, 1);

      source.connect(bassFilter);
      bassFilter.connect(bassGain);
      bassGain.connect(merger, 0, 0);
      bassGain.connect(merger, 0, 1);

      merger.connect(reducedGain);

      source.onended = () => {
        if (this.localSource === source) {
          this.isPlayingLocal = false;
        }
      };

      source.start(startAt, Math.min(safeOffset, Math.max(0, this.localBuffer.duration - 0.02)));
      this.localSource = source;
    } else if (this.instrumentalBuffer) {
      // Instrumental-only uploaded song
      const instSource = ctx.createBufferSource();
      instSource.buffer = this.instrumentalBuffer;
      instSource.connect(outNode);
      instSource.onended = () => {
        if (this.instrumentalSource === instSource) {
          this.isPlayingLocal = false;
        }
      };
      instSource.start(startAt, Math.min(safeOffset, Math.max(0, this.instrumentalBuffer.duration - 0.02)));
      this.instrumentalSource = instSource;
    }

    this.localVocalDryGain = dryGain;
    this.localVocalReducedGain = reducedGain;
    this.localStartCtxTime = startAt;
    this.localStartOffset = safeOffset;
    this.isPlayingLocal = true;
  }

  public stopLocal(): void {
    if (this.localSource) {
      try {
        this.localSource.stop();
        this.localSource.disconnect();
      } catch {
        // already stopped
      }
      this.localSource = null;
    }
    this.stopInstrumentalSourceOnly();
    this.isPlayingLocal = false;
  }

  public getLocalCurrentTime(): number {
    const dur = this.getLoadedDuration();
    if (!dur) return 0;
    if (!this.isPlayingLocal || !this.ctx) return this.localStartOffset;
    const elapsed = Math.max(0, this.ctx.currentTime - this.localStartCtxTime);
    return Math.min(dur, Math.max(0, this.localStartOffset + elapsed));
  }

  // ---- MULTI-STEM SYNTHESIZED PRACTICE TRACK (TRUE SEPARATE VOCAL & BACKING STEMS) ----

  public async playPractice(offsetSec = 0): Promise<void> {
    const ctx = await this.ensureContext();
    this.stopAllBacking();

    const safeOffset = Math.max(0, Math.min(offsetSec, PRACTICE_SONG.durationSec - 0.1));
    this.practiceStartCtxTime = ctx.currentTime;
    this.practiceStartOffset = safeOffset;
    this.practiceLastBar = -1;
    this.isPlayingPractice = true;

    const backingGain = ctx.createGain();
    backingGain.gain.value = 0.9;
    const vocalGain = ctx.createGain();
    const effectiveVocalLevel = this.settings.vocalsEnabled ? this.settings.vocalVolume : 0;
    vocalGain.gain.value = effectiveVocalLevel * 0.42;

    const outNode = this.backingPitchNode ?? this.backingMasterGain!;
    backingGain.connect(outNode);
    vocalGain.connect(outNode);

    this.practiceBackingGain = backingGain;
    this.practiceVocalGain = vocalGain;

    const scheduleStep = () => {
      if (!this.isPlayingPractice || !this.ctx || !this.practiceBackingGain || !this.practiceVocalGain) return;
      const elapsed = this.ctx.currentTime - this.practiceStartCtxTime + this.practiceStartOffset;
      if (elapsed >= PRACTICE_SONG.durationSec) {
        this.stopPractice();
        return;
      }

      const barIndex = Math.floor(elapsed / 4);
      if (barIndex > this.practiceLastBar && barIndex < 16) {
        this.practiceLastBar = barIndex;
        const barStartOffset = barIndex * 4 - elapsed;
        const barStartTime = this.ctx.currentTime + Math.max(0, barStartOffset);
        this.triggerPracticeBar(this.ctx, barIndex, barStartTime, this.practiceBackingGain, this.practiceVocalGain);
      }
    };

    scheduleStep();
    this.practiceTimer = window.setInterval(scheduleStep, 120);
  }

  private triggerPracticeBar(
    ctx: AudioContext,
    barIndex: number,
    startTime: number,
    backingOut: GainNode,
    vocalOut: GainNode
  ): void {
    const chord = PRACTICE_CHORDS[barIndex % PRACTICE_CHORDS.length];
    const bassFreq = PRACTICE_BASS[barIndex % PRACTICE_BASS.length];
    const melody = PRACTICE_MELODY_BARS[barIndex % PRACTICE_MELODY_BARS.length];

    // Warm electric piano pad chord
    chord.forEach((freq) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const filter = ctx.createBiquadFilter();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, startTime);

      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(1100, startTime);

      gain.gain.setValueAtTime(0.0001, startTime);
      gain.gain.linearRampToValueAtTime(0.065, startTime + 0.14);
      gain.gain.exponentialRampToValueAtTime(0.025, startTime + 3.4);
      gain.gain.exponentialRampToValueAtTime(0.0001, startTime + 3.92);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(backingOut);
      osc.start(startTime);
      osc.stop(startTime + 3.95);
    });

    // Warm bass notes on beat 1 and beat 3
    [0, 2.0].forEach((beatOffset, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(bassFreq * (i === 1 ? 1.0 : 1.0), startTime + beatOffset);
      gain.gain.setValueAtTime(0.0001, startTime + beatOffset);
      gain.gain.linearRampToValueAtTime(0.18, startTime + beatOffset + 0.05);
      gain.gain.exponentialRampToValueAtTime(0.0001, startTime + beatOffset + 1.85);
      osc.connect(gain);
      gain.connect(backingOut);
      osc.start(startTime + beatOffset);
      osc.stop(startTime + beatOffset + 1.9);
    });

    // Soft rhythmic brush click on beats 1, 2, 3, 4
    [0, 1, 2, 3].forEach((beat) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(beat % 2 === 0 ? 115 : 880, startTime + beat);
      osc.frequency.exponentialRampToValueAtTime(48, startTime + beat + 0.08);
      gain.gain.setValueAtTime(beat % 2 === 0 ? 0.16 : 0.022, startTime + beat);
      gain.gain.exponentialRampToValueAtTime(0.0001, startTime + beat + 0.11);
      osc.connect(gain);
      gain.connect(backingOut);
      osc.start(startTime + beat);
      osc.stop(startTime + beat + 0.12);
    });

    // Separate Guide Vocal Melody Stem (fully controlled by Vocal On/Off & Vocal Volume!)
    melody.forEach(([freq, relStart, dur]) => {
      const osc = ctx.createOscillator();
      const overtone = ctx.createOscillator();
      const formant = ctx.createBiquadFilter();
      const gain = ctx.createGain();
      const t = startTime + relStart;

      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(freq, t);
      overtone.type = 'sine';
      overtone.frequency.setValueAtTime(freq, t);

      formant.type = 'bandpass';
      formant.frequency.setValueAtTime(950, t);
      formant.Q.value = 1.6;

      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(0.24, t + 0.08);
      gain.gain.setValueAtTime(0.19, t + Math.max(0.1, dur - 0.12));
      gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);

      osc.connect(formant);
      formant.connect(gain);
      overtone.connect(gain);
      gain.connect(vocalOut);

      osc.start(t);
      overtone.start(t);
      osc.stop(t + dur + 0.05);
      overtone.stop(t + dur + 0.05);
    });
  }

  public stopPractice(): void {
    if (this.practiceTimer !== null) {
      window.clearInterval(this.practiceTimer);
      this.practiceTimer = null;
    }
    this.isPlayingPractice = false;
    try {
      this.practiceBackingGain?.disconnect();
      this.practiceVocalGain?.disconnect();
    } catch {
      // ignore
    }
    this.practiceBackingGain = null;
    this.practiceVocalGain = null;
  }

  public getPracticeCurrentTime(): number {
    if (!this.isPlayingPractice || !this.ctx) return this.practiceStartOffset;
    const elapsed = this.ctx.currentTime - this.practiceStartCtxTime;
    return Math.min(PRACTICE_SONG.durationSec, Math.max(0, this.practiceStartOffset + elapsed));
  }

  public stopAllBacking(): void {
    this.stopLocal();
    this.stopPractice();
  }

  // ---- MICROPHONE & STUDIO VOCAL FX CHAIN ----

  public async enableMic(): Promise<void> {
    const ctx = await this.ensureContext();
    if (this.micStream) return;

    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false,
        },
      });
    } catch {
      // Fallback with browser defaults if strict constraints fail
      stream = await navigator.mediaDevices.getUserMedia({audio: true});
    }

    this.micStream = stream;
    this.micSource = ctx.createMediaStreamSource(stream);

    this.micGainNode = ctx.createGain();
    this.micGainNode.gain.value = this.settings.micGain;

    this.micEqLow = ctx.createBiquadFilter();
    this.micEqLow.type = 'lowshelf';
    this.micEqHigh = ctx.createBiquadFilter();
    this.micEqHigh.type = 'highshelf';

    this.micCompressor = ctx.createDynamicsCompressor();
    this.micCompressor.threshold.value = -20;
    this.micCompressor.knee.value = 18;
    this.micCompressor.ratio.value = 3.5;
    this.micCompressor.attack.value = 0.008;
    this.micCompressor.release.value = 0.14;

    this.micDryGain = ctx.createGain();
    this.micDryGain.gain.value = 0.9;

    this.micReverbConvolver = ctx.createConvolver();
    this.currentReverbPreset = this.settings.reverbPreset;
    const ir = createImpulseResponse(ctx, this.settings.reverbPreset);
    if (ir) {
      this.micReverbConvolver.buffer = ir;
    }
    this.micReverbGain = ctx.createGain();
    this.micReverbGain.gain.value =
      this.settings.reverbPreset === 'dry' ? 0 : this.settings.reverbMix;

    this.micDelayNode = ctx.createDelay(1.0);
    this.micDelayNode.delayTime.value = this.settings.echoTimeSec;
    this.micDelayFeedback = ctx.createGain();
    this.micDelayFeedback.gain.value = 0.34;
    this.micDelayGain = ctx.createGain();
    this.micDelayGain.gain.value = this.settings.echoMix * 0.65;

    this.micSumGain = ctx.createGain();
    this.micSumGain.gain.value = 1.0;

    this.micMonitorGain = ctx.createGain();
    this.micMonitorGain.gain.value = this.settings.micMonitor ? 0.85 : 0;

    this.micAnalyser = ctx.createAnalyser();
    this.micAnalyser.fftSize = 256;
    this.micMeterBuffer = new Uint8Array(this.micAnalyser.frequencyBinCount);

    // Build chain
    this.micSource.connect(this.micGainNode);
    this.micGainNode.connect(this.micEqLow);
    this.micEqLow.connect(this.micEqHigh);
    this.micEqHigh.connect(this.micCompressor);

    let postCompNode: AudioNode = this.micCompressor;
    if (this.workletReady) {
      this.micPitchNode = new AudioWorkletNode(ctx, 'granular-pitch-shifter', {
        numberOfInputs: 1,
        numberOfOutputs: 1,
        outputChannelCount: [1],
      });
      const param = this.micPitchNode.parameters.get('semitones');
      if (param) param.value = this.settings.micPitchSemitones;
      this.micCompressor.connect(this.micPitchNode);
      postCompNode = this.micPitchNode;
    }

    // Analyser reads vocal level
    postCompNode.connect(this.micAnalyser);

    // Dry send
    postCompNode.connect(this.micDryGain);
    this.micDryGain.connect(this.micSumGain);

    // Reverb send
    postCompNode.connect(this.micReverbConvolver);
    this.micReverbConvolver.connect(this.micReverbGain);
    this.micReverbGain.connect(this.micSumGain);

    // Echo/delay send with feedback loop
    postCompNode.connect(this.micDelayNode);
    this.micDelayNode.connect(this.micDelayFeedback);
    this.micDelayFeedback.connect(this.micDelayNode);
    this.micDelayNode.connect(this.micDelayGain);
    this.micDelayGain.connect(this.micSumGain);

    // Route processed vocal to recorder + optional headphone monitor
    if (this.recordDest) {
      this.micSumGain.connect(this.recordDest);
    }
    this.micSumGain.connect(this.micMonitorGain);
    this.micMonitorGain.connect(ctx.destination);

    this.applyTonePreset(this.settings.tonePreset, ctx.currentTime);
  }

  public getMicLevel(): number {
    if (!this.micAnalyser) return 0;
    this.micAnalyser.getByteTimeDomainData(this.micMeterBuffer);
    let peak = 0;
    for (let i = 0; i < this.micMeterBuffer.length; i++) {
      const v = Math.abs(this.micMeterBuffer[i] - 128) / 128;
      if (v > peak) peak = v;
    }
    return Math.min(1, peak * 1.8);
  }

  public hasMicActive(): boolean {
    return this.micStream !== null;
  }

  public disableMic(): void {
    if (this.micStream) {
      this.micStream.getTracks().forEach((t) => t.stop());
      this.micStream = null;
    }
    try {
      this.micSource?.disconnect();
      this.micSumGain?.disconnect();
    } catch {
      // ignore
    }
    this.micSource = null;
    this.micAnalyser = null;
    this.micPitchNode = null;
    this.micReverbConvolver = null;
  }

  // ---- RECORDING (MIC + OPTIONAL BACKING MIX) ----

  public async startRecording(includeBacking: boolean): Promise<void> {
    await this.enableMic();
    await this.ensureContext();
    if (!this.recordDest) {
      throw new Error('Audio recording bus is not ready.');
    }

    if (this.backingRecordSend && this.ctx) {
      this.backingRecordSend.gain.setTargetAtTime(includeBacking ? 0.85 : 0, this.ctx.currentTime, 0.02);
    }

    this.recordedChunks = [];
    const preferredTypes = [
      'audio/webm;codecs=opus',
      'audio/webm',
      'audio/mp4',
      'audio/ogg;codecs=opus',
    ];
    const supported = preferredTypes.find((type) =>
      typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(type)
    );
    this.recordingMimeType = supported || 'audio/webm';

    const recorder = new MediaRecorder(
      this.recordDest.stream,
      supported ? {mimeType: supported} : undefined
    );

    recorder.ondataavailable = (ev) => {
      if (ev.data && ev.data.size > 0) {
        this.recordedChunks.push(ev.data);
      }
    };

    this.mediaRecorder = recorder;
    recorder.start(250);
  }

  public stopRecording(): Promise<{blob: Blob; mimeType: string}> {
    return new Promise((resolve, reject) => {
      const recorder = this.mediaRecorder;
      if (!recorder || recorder.state === 'inactive') {
        reject(new Error('No active recording found.'));
        return;
      }

      recorder.onstop = () => {
        const mimeType = recorder.mimeType || this.recordingMimeType;
        const blob = new Blob(this.recordedChunks, {type: mimeType});
        this.recordedChunks = [];
        this.mediaRecorder = null;
        resolve({blob, mimeType});
      };

      recorder.onerror = () => {
        this.mediaRecorder = null;
        reject(new Error('Recording failed while finalizing audio.'));
      };

      recorder.stop();
    });
  }

  public dispose(): void {
    this.stopAllBacking();
    this.disableMic();
    if (this.ctx) {
      this.ctx.close().catch(() => undefined);
      this.ctx = null;
    }
  }
}

export function getTakeSettingsSummary(take: RecordedTake): string {
  const parts: string[] = [];
  if (take.settingsSnapshot.pitchSemitones !== 0) {
    parts.push(
      `Pitch ${take.settingsSnapshot.pitchSemitones > 0 ? '+' : ''}${take.settingsSnapshot.pitchSemitones} st`
    );
  }
  if (take.settingsSnapshot.reverbPreset !== 'dry') {
    parts.push(
      take.settingsSnapshot.reverbPreset.charAt(0).toUpperCase() +
        take.settingsSnapshot.reverbPreset.slice(1) +
        ' reverb'
    );
  }
  if (!take.settingsSnapshot.vocalsEnabled) {
    parts.push('Vocals off');
  }
  return parts.length > 0 ? parts.join(' · ') : 'Original mix';
}

export function getGenreAccentCss(genre: GenreId): string {
  return getGenreTheme(genre).accent;
}
