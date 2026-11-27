/**
 * Unified gallery soundscape engine:
 * - Plays and smoothly loops custom uploaded audio (.mp3/.wav/.ogg) with gentle fade-in
 * - Seamlessly falls back to browser-native Web Audio API Dmaj9 ambient chords & room tone
 */
class AmbientSoundscapeEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private noiseSource: AudioBufferSourceNode | null = null;
  private oscNodes: OscillatorNode[] = [];
  private lfoNodes: OscillatorNode[] = [];

  private customAudioEl: HTMLAudioElement | null = null;
  private customAudioUrl: string | null = null;
  private useCustomAudio = false;
  private volume = 0.65;
  private fadeTimer: number | null = null;

  private playing = false;
  private listeners = new Set<(playing: boolean) => void>();

  public subscribe(listener: (playing: boolean) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private notify(): void {
    this.listeners.forEach((fn) => fn(this.playing));
  }

  public isPlaying(): boolean {
    return this.playing;
  }

  public getVolume(): number {
    return this.volume;
  }

  public isUsingCustomAudio(): boolean {
    return this.useCustomAudio && Boolean(this.customAudioUrl);
  }

  public setVolume(nextVol: number): void {
    this.volume = Math.max(0, Math.min(1, nextVol));
    if (this.customAudioEl && this.fadeTimer === null) {
      this.customAudioEl.volume = this.volume;
    }
    if (this.masterGain && this.ctx && this.playing && !this.isUsingCustomAudio()) {
      const now = this.ctx.currentTime;
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setTargetAtTime(0.03 + this.volume * 0.16, now, 0.08);
    }
  }

  public setCustomAudio(url: string | null, useCustom: boolean): void {
    const wasPlaying = this.playing;
    const prevUsingCustom = this.isUsingCustomAudio();
    const urlChanged = this.customAudioUrl !== url;

    this.customAudioUrl = url;
    this.useCustomAudio = Boolean(useCustom && url);

    if (urlChanged && this.customAudioEl) {
      this.stopCustomAudioImmediate();
    }

    if (wasPlaying) {
      if (this.isUsingCustomAudio() && (!prevUsingCustom || urlChanged)) {
        this.stopAmbientSynth();
        this.startCustomAudio();
      } else if (!this.isUsingCustomAudio() && prevUsingCustom) {
        this.stopCustomAudioImmediate();
        this.startAmbientSynth();
      }
    }
  }

  public start(): void {
    if (this.playing) return;
    if (this.isUsingCustomAudio()) {
      this.startCustomAudio();
    } else {
      this.startAmbientSynth();
    }
    this.notify();
  }

  public stop(): void {
    if (!this.playing) return;
    this.stopCustomAudioFade();
    this.stopAmbientSynth();
    this.playing = false;
    this.notify();
  }

  public toggle(): boolean {
    if (this.playing) {
      this.stop();
    } else {
      this.start();
    }
    return this.playing;
  }

  private clearFadeTimer(): void {
    if (this.fadeTimer !== null) {
      window.clearInterval(this.fadeTimer);
      this.fadeTimer = null;
    }
  }

  private startCustomAudio(): void {
    if (!this.customAudioUrl) return;
    this.clearFadeTimer();

    if (!this.customAudioEl || this.customAudioEl.src !== this.customAudioUrl) {
      if (this.customAudioEl) {
        this.customAudioEl.pause();
      }
      this.customAudioEl = new Audio(this.customAudioUrl);
      this.customAudioEl.loop = true;
      this.customAudioEl.preload = 'auto';
    }

    const audio = this.customAudioEl;
    audio.volume = 0.01;
    this.playing = true;

    const playPromise = audio.play();
    if (playPromise && typeof playPromise.catch === 'function') {
      playPromise.catch(() => {
        // Fallback to ambient synth if browser rejects custom element playback
        this.playing = false;
        this.notify();
      });
    }

    // Gentle 1.1s fade-in to target volume
    const targetVol = this.volume;
    const steps = 22;
    let step = 0;
    this.fadeTimer = window.setInterval(() => {
      step += 1;
      const t = Math.min(1, step / steps);
      if (this.customAudioEl === audio) {
        audio.volume = Math.max(0.005, targetVol * t);
      }
      if (step >= steps) {
        this.clearFadeTimer();
      }
    }, 50);
  }

  private stopCustomAudioFade(): void {
    this.clearFadeTimer();
    const audio = this.customAudioEl;
    if (!audio) return;
    const startVol = audio.volume;
    if (audio.paused || startVol <= 0.01) {
      audio.pause();
      return;
    }
    const steps = 10;
    let step = 0;
    this.fadeTimer = window.setInterval(() => {
      step += 1;
      const t = Math.max(0, 1 - step / steps);
      audio.volume = startVol * t;
      if (step >= steps) {
        this.clearFadeTimer();
        audio.pause();
      }
    }, 35);
  }

  private stopCustomAudioImmediate(): void {
    this.clearFadeTimer();
    if (this.customAudioEl) {
      this.customAudioEl.pause();
      this.customAudioEl = null;
    }
  }

  private startAmbientSynth(): void {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    if (!this.ctx) {
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }

    const ctx = this.ctx;
    const now = ctx.currentTime;

    const master = ctx.createGain();
    master.gain.setValueAtTime(0.0001, now);
    master.gain.exponentialRampToValueAtTime(0.03 + this.volume * 0.16, now + 2.0);

    const warmFilter = ctx.createBiquadFilter();
    warmFilter.type = 'lowpass';
    warmFilter.frequency.setValueAtTime(620, now);
    warmFilter.Q.setValueAtTime(0.6, now);

    warmFilter.connect(master);
    master.connect(ctx.destination);
    this.masterGain = master;

    const voices: Array<{
      freq: number;
      type: OscillatorType;
      gain: number;
      pan: number;
      lfoRate: number;
    }> = [
      { freq: 146.83, type: 'sine', gain: 0.24, pan: -0.2, lfoRate: 0.08 },
      { freq: 220.0, type: 'sine', gain: 0.16, pan: 0.22, lfoRate: 0.11 },
      { freq: 277.18, type: 'triangle', gain: 0.07, pan: -0.35, lfoRate: 0.07 },
      { freq: 329.63, type: 'sine', gain: 0.09, pan: 0.35, lfoRate: 0.09 },
      { freq: 369.99, type: 'sine', gain: 0.06, pan: 0.0, lfoRate: 0.06 },
    ];

    voices.forEach((v, idx) => {
      const osc = ctx.createOscillator();
      osc.type = v.type;
      osc.frequency.setValueAtTime(v.freq, now);

      const voiceGain = ctx.createGain();
      voiceGain.gain.setValueAtTime(v.gain * 0.55, now);

      const lfo = ctx.createOscillator();
      lfo.type = 'sine';
      lfo.frequency.setValueAtTime(v.lfoRate, now);
      const lfoGain = ctx.createGain();
      lfoGain.gain.setValueAtTime(v.gain * 0.42, now);
      lfo.connect(lfoGain);
      lfoGain.connect(voiceGain.gain);

      const detuneLfo = ctx.createOscillator();
      detuneLfo.type = 'sine';
      detuneLfo.frequency.setValueAtTime(0.05 + idx * 0.015, now);
      const detuneGain = ctx.createGain();
      detuneGain.gain.setValueAtTime(3.5, now);
      detuneLfo.connect(detuneGain);
      detuneGain.connect(osc.detune);

      const panner = ctx.createStereoPanner();
      panner.pan.setValueAtTime(v.pan, now);

      osc.connect(voiceGain);
      voiceGain.connect(panner);
      panner.connect(warmFilter);

      osc.start(now);
      lfo.start(now);
      detuneLfo.start(now);

      this.oscNodes.push(osc);
      this.lfoNodes.push(lfo, detuneLfo);
    });

    const bufferLen = ctx.sampleRate * 3;
    const noiseBuffer = ctx.createBuffer(1, bufferLen, ctx.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    let lastOut = 0;
    for (let i = 0; i < bufferLen; i++) {
      const white = Math.random() * 2 - 1;
      lastOut = (lastOut + 0.02 * white) / 1.02;
      data[i] = lastOut * 1.4;
    }

    const noise = ctx.createBufferSource();
    noise.buffer = noiseBuffer;
    noise.loop = true;

    const airFilter = ctx.createBiquadFilter();
    airFilter.type = 'bandpass';
    airFilter.frequency.setValueAtTime(240, now);
    airFilter.Q.setValueAtTime(0.7, now);

    const airGain = ctx.createGain();
    airGain.gain.setValueAtTime(0.09, now);

    noise.connect(airFilter);
    airFilter.connect(airGain);
    airGain.connect(master);
    noise.start(now);
    this.noiseSource = noise;

    this.playing = true;
  }

  private stopAmbientSynth(): void {
    if (!this.ctx || !this.masterGain) {
      return;
    }
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const master = this.masterGain;

    master.gain.cancelScheduledValues(now);
    master.gain.setValueAtTime(Math.max(0.0001, master.gain.value), now);
    master.gain.exponentialRampToValueAtTime(0.0001, now + 0.75);

    const oscs = [...this.oscNodes];
    const lfos = [...this.lfoNodes];
    const noise = this.noiseSource;

    this.oscNodes = [];
    this.lfoNodes = [];
    this.noiseSource = null;
    this.masterGain = null;

    window.setTimeout(() => {
      oscs.forEach((o) => {
        try {
          o.stop();
          o.disconnect();
        } catch {
          // ignore already stopped
        }
      });
      lfos.forEach((l) => {
        try {
          l.stop();
          l.disconnect();
        } catch {
          // ignore
        }
      });
      if (noise) {
        try {
          noise.stop();
          noise.disconnect();
        } catch {
          // ignore
        }
      }
      master.disconnect();
    }, 800);
  }

  public dispose(): void {
    this.stopCustomAudioImmediate();
    this.stopAmbientSynth();
    this.playing = false;
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
  }
}

export const ambientSoundscape = new AmbientSoundscapeEngine();
