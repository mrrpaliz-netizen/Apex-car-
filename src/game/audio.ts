import { WeatherKind } from './types';

interface EngineNodes {
  master: GainNode;
  compressor: DynamicsCompressorNode;
  lp: BiquadFilterNode;
  engineGain: GainNode;
  sirenGain: GainNode;
  sirenOsc: OscillatorNode;
  sirenLfo: OscillatorNode;
  sirenLfoGain: GainNode;
  skidGain: GainNode;
  skidFilter: BiquadFilterNode;
  weatherGain: GainNode;
  weatherFilter: BiquadFilterNode;
  oscA: OscillatorNode;
  oscB: OscillatorNode;
  oscC: OscillatorNode;
  noiseBuffer: AudioBuffer;
  hatBuffer: AudioBuffer;
  gear: number;
  shiftEndTime: number;
  lastSirenMode: -1 | 0 | 1;
}

const TAU_FAST = 0.035;
const TAU_MED = 0.075;
const TAU_SLOW = 0.14;

/**
 * Generates a seamless looping noise buffer with a cosine crossfade at the seam
 * so looping playback never produces a periodic tick or pop.
 */
function createSeamlessNoiseBuffer(
  ctx: AudioContext,
  durationSec: number,
  pinkish: boolean,
): AudioBuffer {
  const sr = ctx.sampleRate;
  const length = Math.max(2048, Math.floor(sr * durationSec));
  const fadeSamples = Math.min(Math.floor(sr * 0.2), Math.floor(length * 0.15));
  const raw = new Float32Array(length + fadeSamples);

  // Simple Paul Kellet pink-ish filter for warm rain/wind/skid beds
  let b0 = 0;
  let b1 = 0;
  let b2 = 0;
  for (let i = 0; i < raw.length; i++) {
    const white = Math.random() * 2 - 1;
    if (pinkish) {
      b0 = 0.997 * b0 + white * 0.029;
      b1 = 0.985 * b1 + white * 0.032;
      b2 = 0.95 * b2 + white * 0.048;
      raw[i] = Math.max(-1, Math.min(1, (b0 + b1 + b2 + white * 0.18) * 1.4));
    } else {
      raw[i] = white;
    }
  }

  const buffer = ctx.createBuffer(1, length, sr);
  const out = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) {
    out[i] = raw[i];
  }
  // Equal-power crossfade tail into head so loop boundary is completely continuous
  for (let i = 0; i < fadeSamples; i++) {
    const p = i / fadeSamples;
    const fadeIn = Math.sin(p * Math.PI * 0.5);
    const fadeOut = Math.cos(p * Math.PI * 0.5);
    out[i] = out[i] * fadeIn + raw[length + i] * fadeOut;
  }
  return buffer;
}

function clampFinite(val: number, min: number, max: number, fallback: number): number {
  if (!Number.isFinite(val)) return fallback;
  return Math.max(min, Math.min(max, val));
}

export class GameAudio {
  private ctx: AudioContext | null = null;
  private nodes: EngineNodes | null = null;
  private muted = false;
  private musicTimer: number | null = null;
  private beat = 0;
  private nextBeatTime = 0;
  private isPlaying = false;
  private sfxCooldowns = new Map<string, number>();
  private activeSfxVoices = 0;
  private readonly maxSfxVoices = 10;

  public init(): void {
    if (this.ctx) {
      if (!this.muted && this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      return;
    }
    try {
      const AC =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      // Prefer stable playback buffering over ultra-low latency to avoid underrun crackles
      const ctx = new AC({ latencyHint: 'playback' });
      this.ctx = ctx;

      const compressor = ctx.createDynamicsCompressor();
      compressor.threshold.setValueAtTime(-16, ctx.currentTime);
      compressor.knee.setValueAtTime(18, ctx.currentTime);
      compressor.ratio.setValueAtTime(6, ctx.currentTime);
      compressor.attack.setValueAtTime(0.004, ctx.currentTime);
      compressor.release.setValueAtTime(0.14, ctx.currentTime);

      const master = ctx.createGain();
      master.gain.setValueAtTime(this.muted ? 0 : 0.85, ctx.currentTime);

      compressor.connect(master);
      master.connect(ctx.destination);

      const makeGain = (val: number, dest: AudioNode) => {
        const g = ctx.createGain();
        g.gain.setValueAtTime(val, ctx.currentTime);
        g.connect(dest);
        return g;
      };
      const makeOsc = (type: OscillatorType, freq: number, dest: AudioNode) => {
        const o = ctx.createOscillator();
        o.type = type;
        o.frequency.setValueAtTime(freq, ctx.currentTime);
        o.connect(dest);
        o.start();
        return o;
      };

      // Warm multi-oscillator engine synth through a resonant lowpass filter
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.Q.setValueAtTime(1.4, ctx.currentTime);
      lp.frequency.setValueAtTime(320, ctx.currentTime);

      const engineGain = makeGain(0, compressor);
      const oscAGain = makeGain(0.55, lp);
      const oscBGain = makeGain(0.32, lp);
      const oscCGain = makeGain(0.22, lp);
      lp.connect(engineGain);

      const oscA = makeOsc('sawtooth', 55, oscAGain);
      const oscB = makeOsc('triangle', 27.5, oscBGain);
      const oscC = makeOsc('sawtooth', 110, oscCGain);

      // Smooth LFO-driven police siren (zero stepped jumps)
      const sirenGain = makeGain(0, compressor);
      const sirenOsc = makeOsc('triangle', 760, sirenGain);
      const sirenLfo = ctx.createOscillator();
      sirenLfo.type = 'sine';
      sirenLfo.frequency.setValueAtTime(0.95, ctx.currentTime);
      const sirenLfoGain = ctx.createGain();
      sirenLfoGain.gain.setValueAtTime(220, ctx.currentTime);
      sirenLfo.connect(sirenLfoGain);
      sirenLfoGain.connect(sirenOsc.frequency);
      sirenLfo.start();

      // Seamless crossfaded pink-ish noise buffer (3.2s) for skid & weather ambience
      const noiseBuffer = createSeamlessNoiseBuffer(ctx, 3.2, true);
      // Short crisp white-noise buffer for soft hi-hat texture
      const hatBuffer = createSeamlessNoiseBuffer(ctx, 0.25, false);

      const skidGain = makeGain(0, compressor);
      const skidNoise = ctx.createBufferSource();
      skidNoise.buffer = noiseBuffer;
      skidNoise.loop = true;
      const skidFilter = ctx.createBiquadFilter();
      skidFilter.type = 'bandpass';
      skidFilter.frequency.setValueAtTime(1550, ctx.currentTime);
      skidFilter.Q.setValueAtTime(2.6, ctx.currentTime);
      skidNoise.connect(skidFilter).connect(skidGain);
      skidNoise.start();

      const weatherGain = makeGain(0, compressor);
      const weatherNoise = ctx.createBufferSource();
      weatherNoise.buffer = noiseBuffer;
      weatherNoise.loop = true;
      const weatherFilter = ctx.createBiquadFilter();
      weatherFilter.type = 'bandpass';
      weatherFilter.frequency.setValueAtTime(520, ctx.currentTime);
      weatherFilter.Q.setValueAtTime(0.85, ctx.currentTime);
      weatherNoise.connect(weatherFilter).connect(weatherGain);
      weatherNoise.start();

      this.nodes = {
        master,
        compressor,
        lp,
        engineGain,
        sirenGain,
        sirenOsc,
        sirenLfo,
        sirenLfoGain,
        skidGain,
        skidFilter,
        weatherGain,
        weatherFilter,
        oscA,
        oscB,
        oscC,
        noiseBuffer,
        hatBuffer,
        gear: 0,
        shiftEndTime: 0,
        lastSirenMode: -1,
      };

      if (ctx.state === 'suspended' && !this.muted) {
        void ctx.resume();
      }
      this.startMusicLoop();
    } catch {
      // AudioContext unavailable in restricted environments
    }
  }

  private startMusicLoop(): void {
    if (this.musicTimer !== null) return;
    this.musicTimer = window.setInterval(() => {
      const ctx = this.ctx;
      const n = this.nodes;
      if (!ctx || !n || !this.isPlaying || this.muted || ctx.state !== 'running') {
        this.nextBeatTime = 0;
        return;
      }

      const now = ctx.currentTime;
      // Recover gracefully after tab switch or heavy frame without bursting queued notes
      if (this.nextBeatTime < now + 0.02 || this.nextBeatTime > now + 1.0) {
        this.nextBeatTime = now + 0.06;
      }

      const lookahead = 0.36;
      while (this.nextBeatTime < now + lookahead) {
        const t = this.nextBeatTime;
        const s = this.beat % 16;
        const bar = (this.beat >> 4) % 4;
        const root = [55, 55, 43.65, 49][bar];

        if (s % 4 === 0) {
          this.scheduleToneAt(t, 'sine', 132, 42, 0.14, 0.16);
        }
        if (s % 8 === 4) {
          this.scheduleToneAt(t, 'triangle', 220, 88, 0.075, 0.11);
        }
        if (s % 2 === 1) {
          this.scheduleHatAt(t, 0.018, 0.032);
        } else {
          this.scheduleToneAt(t, 'sawtooth', root * (s % 8 === 6 ? 2 : 1), 0, 0.032, 0.105, 520);
        }
        if ((this.beat >> 6) % 2 && s % 3 === 0) {
          const mul = [1, 1.19, 1.5, 2][s % 4];
          this.scheduleToneAt(t, 'triangle', root * 6 * mul, 0, 0.016, 0.13);
        }

        this.nextBeatTime += 0.112;
        this.beat++;
      }
    }, 95);
  }

  private scheduleHatAt(t: number, vol: number, len: number): void {
    const ctx = this.ctx;
    const n = this.nodes;
    if (!ctx || !n || this.muted) return;

    const src = ctx.createBufferSource();
    src.buffer = n.hatBuffer;

    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.setValueAtTime(6200, t);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.003);
    g.gain.exponentialRampToValueAtTime(0.0001, t + len);

    src.connect(hp).connect(g).connect(n.compressor);
    src.start(t, Math.random() * 0.12, len + 0.02);
  }

  private scheduleToneAt(
    t: number,
    type: OscillatorType,
    freq1: number,
    freq2: number,
    vol: number,
    len: number,
    lowpassHz?: number,
  ): void {
    const ctx = this.ctx;
    const n = this.nodes;
    if (!ctx || !n || this.muted) return;

    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(20, freq1), t);
    if (freq2 > 0) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, freq2), t + len);
    }

    // Click-free envelope: short attack ramp + clean decay down to near-zero before stop
    const attack = Math.min(0.008, len * 0.25);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(Math.max(0.0005, vol), t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + Math.max(attack + 0.015, len));

    if (lowpassHz) {
      const f = ctx.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.setValueAtTime(lowpassHz, t);
      osc.connect(f).connect(g).connect(n.compressor);
    } else {
      osc.connect(g).connect(n.compressor);
    }

    osc.start(t);
    osc.stop(t + len + 0.025);
  }

  public playSfx(
    f1: number,
    f2: number,
    vol: number,
    len: number,
    type: OscillatorType = 'sine',
    minIntervalMs = 55,
  ): void {
    const ctx = this.ctx;
    const n = this.nodes;
    if (!ctx || !n || this.muted || ctx.state !== 'running') return;
    if (this.activeSfxVoices >= this.maxSfxVoices) return;

    const key = `${type}_${Math.round(f1 / 20)}`;
    const nowMs = performance.now();
    const prevMs = this.sfxCooldowns.get(key) ?? 0;
    if (nowMs - prevMs < minIntervalMs) return;
    this.sfxCooldowns.set(key, nowMs);

    try {
      const t = ctx.currentTime + 0.004;
      const safeLen = clampFinite(len, 0.04, 1.2, 0.15);
      const safeVol = clampFinite(vol, 0.001, 0.26, 0.08);
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      const softLp = ctx.createBiquadFilter();
      softLp.type = 'lowpass';
      softLp.frequency.setValueAtTime(type === 'square' || type === 'sawtooth' ? 1800 : 4200, t);

      osc.type = type;
      osc.frequency.setValueAtTime(clampFinite(f1, 20, 4000, 440), t);
      if (f2 > 0) {
        osc.frequency.exponentialRampToValueAtTime(clampFinite(f2, 20, 4000, 220), t + safeLen);
      }

      const attack = Math.min(0.008, safeLen * 0.2);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(safeVol, t + attack);
      g.gain.exponentialRampToValueAtTime(0.0001, t + safeLen);

      osc.connect(softLp).connect(g).connect(n.compressor);
      this.activeSfxVoices++;
      osc.onended = () => {
        this.activeSfxVoices = Math.max(0, this.activeSfxVoices - 1);
      };
      osc.start(t);
      osc.stop(t + safeLen + 0.025);
    } catch {
      // Ignore audio errors
    }
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.ctx && this.nodes) {
      const now = this.ctx.currentTime;
      this.nodes.master.gain.setTargetAtTime(muted ? 0 : 0.85, now, 0.03);
    }
    if (muted) {
      this.silenceContinuous();
    } else if (this.ctx && this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
  }

  public setPlaying(playing: boolean): void {
    this.isPlaying = playing;
    if (playing && this.ctx && !this.muted && this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    if (!playing) {
      this.silenceContinuous();
    }
  }

  public silenceContinuous(): void {
    const ctx = this.ctx;
    const n = this.nodes;
    if (!ctx || !n) return;
    const now = ctx.currentTime;
    n.engineGain.gain.setTargetAtTime(0, now, TAU_FAST);
    n.sirenGain.gain.setTargetAtTime(0, now, TAU_FAST);
    n.skidGain.gain.setTargetAtTime(0, now, TAU_FAST);
    n.weatherGain.gain.setTargetAtTime(0, now, TAU_MED);
  }

  /**
   * Call STRICTLY ONCE per render frame (never inside physics substeps).
   * Uses exponential parameter smoothing (setTargetAtTime) to eliminate zipper noise/ticks.
   */
  public updateContinuous(params: {
    speed: number;
    boosting: boolean;
    lateralSlide: number;
    airborne: boolean;
    hasCops: boolean;
    time: number;
    weather: WeatherKind;
  }): number {
    const speed = Math.max(0, Number.isFinite(params.speed) ? params.speed : 0);
    const gear = Math.min(5, Math.floor(speed / 11)) + 1;
    const ctx = this.ctx;
    const n = this.nodes;

    if (!ctx || !n || this.muted || !this.isPlaying || ctx.state !== 'running') {
      this.silenceContinuous();
      return gear;
    }

    const now = ctx.currentTime;
    const gearIdx = gear - 1;
    const rpm = clampFinite(0.3 + (speed - gearIdx * 11) / 15, 0.15, 1.25, 0.4);
    const baseFreq = clampFinite(38 + rpm * 68 + gearIdx * 4.5, 32, 240, 60);

    if (gearIdx !== n.gear) {
      const upshift = gearIdx > n.gear && speed > 14;
      n.gear = gearIdx;
      n.shiftEndTime = params.time + 0.1;
      if (upshift) {
        this.playSfx(params.boosting ? 185 : 140, 58, params.boosting ? 0.065 : 0.04, 0.075, 'triangle', 140);
      }
    }

    const shifting = n.shiftEndTime > params.time;
    // Soft sinusoidal limiter wobble at high RPM instead of harsh square-wave cut
    const redlineDip = rpm > 1.02 ? 0.8 + 0.2 * Math.sin(params.time * 28) : 1;

    n.oscA.frequency.setTargetAtTime(baseFreq, now, TAU_FAST);
    n.oscB.frequency.setTargetAtTime(baseFreq * 0.5, now, TAU_FAST);
    n.oscC.frequency.setTargetAtTime(baseFreq * (params.boosting ? 2.12 : 2.0), now, TAU_FAST);
    n.lp.frequency.setTargetAtTime(
      clampFinite(250 + rpm * 780 + (params.boosting ? 850 : 0), 180, 2600, 600),
      now,
      TAU_FAST,
    );
    const targetEngineGain = shifting ? 0.022 : (0.048 + (params.boosting ? 0.02 : 0)) * redlineDip;
    n.engineGain.gain.setTargetAtTime(targetEngineGain, now, TAU_FAST);

    // Tire skid sound adapted to surface
    const isWetOrSnow =
      params.weather === 'rain' || params.weather === 'storm' || params.weather === 'snow';
    n.skidFilter.frequency.setTargetAtTime(isWetOrSnow ? 860 : 1650, now, TAU_MED);
    const slideMag = Math.abs(params.lateralSlide);
    const targetSkid =
      !params.airborne && slideMag > 3.2 ? Math.min(0.055, (slideMag - 3.0) * 0.008 + 0.015) : 0;
    n.skidGain.gain.setTargetAtTime(targetSkid, now, TAU_FAST);

    // Smooth continuous LFO-driven police siren (zero stepped frequency jumps)
    const targetSiren = params.hasCops ? 0.026 : 0;
    n.sirenGain.gain.setTargetAtTime(targetSiren, now, TAU_SLOW);
    const sirenMode: 0 | 1 = params.time % 8 < 4 ? 0 : 1;
    if (sirenMode !== n.lastSirenMode) {
      n.lastSirenMode = sirenMode;
      n.sirenLfo.frequency.setTargetAtTime(sirenMode === 0 ? 0.65 : 2.4, now, 0.2);
      n.sirenLfoGain.gain.setTargetAtTime(sirenMode === 0 ? 240 : 140, now, 0.2);
    }

    // Smooth weather ambient bed
    if (params.weather === 'storm' || params.weather === 'rain') {
      n.weatherFilter.frequency.setTargetAtTime(1150, now, TAU_SLOW);
      n.weatherGain.gain.setTargetAtTime(params.weather === 'storm' ? 0.032 : 0.018, now, TAU_SLOW);
    } else if (params.weather === 'sandstorm' || params.weather === 'snow') {
      const windFreq = 390 + Math.sin(params.time * 1.1) * 110;
      n.weatherFilter.frequency.setTargetAtTime(windFreq, now, TAU_SLOW);
      n.weatherGain.gain.setTargetAtTime(0.022, now, TAU_SLOW);
    } else {
      n.weatherGain.gain.setTargetAtTime(0, now, TAU_SLOW);
    }

    return gear;
  }

  public dispose(): void {
    if (this.musicTimer !== null) {
      window.clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
    this.silenceContinuous();
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
    this.nodes = null;
  }
}
