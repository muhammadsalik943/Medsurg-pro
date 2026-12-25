import type { SoundCategory, SoundTrackSetting } from '../types/medical.ts';

export interface FocusSoundDefinition {
  id: string;
  name: string;
  category: SoundCategory;
  description: string;
  defaultVolume: number;
}

export const FOCUS_SOUND_CATALOG: FocusSoundDefinition[] = [
  // Nature Sounds (9)
  { id: 'rainfall', name: 'Rainfall', category: 'Nature Sounds', description: 'Steady soft rainfall on glass and leaves', defaultVolume: 0.55 },
  { id: 'heavy_rain', name: 'Heavy rain', category: 'Nature Sounds', description: 'Dense monsoon downpour with deep body', defaultVolume: 0.5 },
  { id: 'thunderstorm', name: 'Thunderstorm', category: 'Nature Sounds', description: 'Storm rain bed with rolling distant thunder', defaultVolume: 0.55 },
  { id: 'ocean_waves', name: 'Ocean waves', category: 'Nature Sounds', description: 'Slow rhythmic coastal surf swells', defaultVolume: 0.55 },
  { id: 'flowing_river', name: 'Flowing river', category: 'Nature Sounds', description: 'Continuous clear mountain stream', defaultVolume: 0.5 },
  { id: 'forest_ambience', name: 'Forest ambience', category: 'Nature Sounds', description: 'Canopy breeze rustling through woodland', defaultVolume: 0.5 },
  { id: 'birds_singing', name: 'Birds singing', category: 'Nature Sounds', description: 'Morning woodland breeze with soft bird calls', defaultVolume: 0.45 },
  { id: 'wind', name: 'Wind', category: 'Nature Sounds', description: 'Gentle sweeping alpine wind', defaultVolume: 0.45 },
  { id: 'night_crickets', name: 'Night crickets', category: 'Nature Sounds', description: 'Warm dusk air with rhythmic cricket chorus', defaultVolume: 0.45 },

  // Study Ambience (8)
  { id: 'library_ambience', name: 'Library ambience', category: 'Study Ambience', description: 'Quiet reading hall acoustic room tone', defaultVolume: 0.5 },
  { id: 'quiet_classroom', name: 'Quiet classroom', category: 'Study Ambience', description: 'Calm study hall hush with gentle airflow', defaultVolume: 0.45 },
  { id: 'coffee_shop', name: 'Coffee shop ambience', category: 'Study Ambience', description: 'Warm muted café murmur for focus', defaultVolume: 0.5 },
  { id: 'keyboard_typing', name: 'Keyboard typing', category: 'Study Ambience', description: 'Soft tactile keystroke cadence', defaultVolume: 0.45 },
  { id: 'page_turning', name: 'Page turning', category: 'Study Ambience', description: 'Gentle textbook paper rustle & turns', defaultVolume: 0.45 },
  { id: 'white_noise', name: 'White noise', category: 'Study Ambience', description: 'Balanced full-spectrum masking noise', defaultVolume: 0.35 },
  { id: 'pink_noise', name: 'Pink noise', category: 'Study Ambience', description: 'Warm -3 dB/octave study masking noise', defaultVolume: 0.45 },
  { id: 'brown_noise', name: 'Brown noise', category: 'Study Ambience', description: 'Deep -6 dB/octave low-frequency focus noise', defaultVolume: 0.55 },

  // Relaxation (3)
  { id: 'soft_instrumental', name: 'Soft instrumental ambience', category: 'Relaxation', description: 'Warm slow harmonic pad progressions', defaultVolume: 0.45 },
  { id: 'meditation_ambience', name: 'Meditation ambience', category: 'Relaxation', description: 'Calm resonant harmonic drone & chimes', defaultVolume: 0.45 },
  { id: 'calm_atmospheric', name: 'Calm atmospheric sounds', category: 'Relaxation', description: 'Airy wide-space ambient wash', defaultVolume: 0.45 },
];

interface ActiveAudioNodes {
  gainNode: GainNode;
  cleanup: () => void;
  loopTimerId?: number;
}

function createNoiseBuffer(
  ctx: AudioContext,
  kind: 'white' | 'pink' | 'brown',
  durationSec = 4
): AudioBuffer {
  const length = Math.floor(ctx.sampleRate * durationSec);
  const buffer = ctx.createBuffer(2, length, ctx.sampleRate);

  for (let ch = 0; ch < 2; ch++) {
    const out = buffer.getChannelData(ch);
    if (kind === 'white') {
      for (let i = 0; i < length; i++) {
        out[i] = Math.random() * 2 - 1;
      }
    } else if (kind === 'pink') {
      let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
      for (let i = 0; i < length; i++) {
        const white = Math.random() * 2 - 1;
        b0 = 0.99886 * b0 + white * 0.0555179;
        b1 = 0.99332 * b1 + white * 0.0750759;
        b2 = 0.96900 * b2 + white * 0.1538520;
        b3 = 0.86650 * b3 + white * 0.3104856;
        b4 = 0.55000 * b4 + white * 0.5329522;
        b5 = -0.7616 * b5 - white * 0.0168980;
        out[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.11;
        b6 = white * 0.115926;
      }
    } else {
      let lastOut = 0;
      for (let i = 0; i < length; i++) {
        const white = Math.random() * 2 - 1;
        lastOut = (lastOut + 0.02 * white) / 1.02;
        out[i] = lastOut * 3.2;
      }
    }
  }
  return buffer;
}

class FocusAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private activeNodes = new Map<string, ActiveAudioNodes>();
  private noiseCache = new Map<string, AudioBuffer>();
  private masterVolume = 0.75;
  private onAutoStopCallback: ((soundId: string) => void) | null = null;

  public setOnAutoStop(cb: ((soundId: string) => void) | null): void {
    this.onAutoStopCallback = cb;
  }

  private ensureContext(): { ctx: AudioContext; masterGain: GainNode } | null {
    if (typeof window === 'undefined') return null;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;

    if (!this.ctx) {
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.masterVolume;
      this.masterGain.connect(this.ctx.destination);
    }

    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
    return { ctx: this.ctx, masterGain: this.masterGain! };
  }

  private getCachedBuffer(ctx: AudioContext, kind: 'white' | 'pink' | 'brown'): AudioBuffer {
    const existing = this.noiseCache.get(kind);
    if (existing && existing.sampleRate === ctx.sampleRate) {
      return existing;
    }
    const buf = createNoiseBuffer(ctx, kind, 4);
    this.noiseCache.set(kind, buf);
    return buf;
  }

  public setMasterVolume(vol: number): void {
    this.masterVolume = Math.max(0, Math.min(1, vol));
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.masterVolume, this.ctx.currentTime, 0.04);
    }
  }

  public setTrackVolume(soundId: string, vol: number): void {
    const safeVol = Math.max(0, Math.min(1, vol));
    const entry = this.activeNodes.get(soundId);
    if (entry && this.ctx) {
      entry.gainNode.gain.setTargetAtTime(safeVol, this.ctx.currentTime, 0.05);
    }
  }

  public isPlaying(soundId: string): boolean {
    return this.activeNodes.has(soundId);
  }

  public getActiveCount(): number {
    return this.activeNodes.size;
  }

  public stopTrack(soundId: string): void {
    const entry = this.activeNodes.get(soundId);
    if (!entry) return;
    if (entry.loopTimerId !== undefined) {
      window.clearTimeout(entry.loopTimerId);
    }
    try {
      entry.cleanup();
      entry.gainNode.disconnect();
    } catch {
      /* ignore teardown race */
    }
    this.activeNodes.delete(soundId);
    this.updateMediaSession();
  }

  public stopAll(): void {
    for (const soundId of Array.from(this.activeNodes.keys())) {
      this.stopTrack(soundId);
    }
  }

  public startTrack(setting: SoundTrackSetting): boolean {
    const env = this.ensureContext();
    if (!env) return false;
    const { ctx, masterGain } = env;

    // Restart cleanly if already running
    this.stopTrack(setting.soundId);

    const trackGain = ctx.createGain();
    trackGain.gain.value = Math.max(0, Math.min(1, setting.volume));
    trackGain.connect(masterGain);

    const disposables: Array<() => void> = [];
    const intervals: number[] = [];

    const addNoiseLayer = (
      kind: 'white' | 'pink' | 'brown',
      filterType: BiquadFilterType,
      freq: number,
      q = 0.7,
      layerVol = 1
    ) => {
      const src = ctx.createBufferSource();
      src.buffer = this.getCachedBuffer(ctx, kind);
      src.loop = true;
      const filter = ctx.createBiquadFilter();
      filter.type = filterType;
      filter.frequency.value = freq;
      filter.Q.value = q;
      const g = ctx.createGain();
      g.gain.value = layerVol;
      src.connect(filter);
      filter.connect(g);
      g.connect(trackGain);
      src.start();
      disposables.push(() => {
        try { src.stop(); } catch { /* noop */ }
        src.disconnect();
        filter.disconnect();
        g.disconnect();
      });
      return { src, filter, gain: g };
    };

    const addLfo = (param: AudioParam, rateHz: number, depth: number) => {
      const lfo = ctx.createOscillator();
      lfo.type = 'sine';
      lfo.frequency.value = rateHz;
      const lfoGain = ctx.createGain();
      lfoGain.gain.value = depth;
      lfo.connect(lfoGain);
      lfoGain.connect(param);
      lfo.start();
      disposables.push(() => {
        try { lfo.stop(); } catch { /* noop */ }
        lfo.disconnect();
        lfoGain.disconnect();
      });
    };

    switch (setting.soundId) {
      case 'rainfall': {
        addNoiseLayer('pink', 'bandpass', 1450, 0.55, 0.7);
        addNoiseLayer('white', 'highpass', 3200, 0.7, 0.12);
        break;
      }
      case 'heavy_rain': {
        addNoiseLayer('brown', 'lowpass', 650, 0.7, 0.65);
        addNoiseLayer('pink', 'bandpass', 1900, 0.45, 0.85);
        addNoiseLayer('white', 'highpass', 4200, 0.6, 0.22);
        break;
      }
      case 'thunderstorm': {
        addNoiseLayer('brown', 'lowpass', 450, 0.7, 0.55);
        addNoiseLayer('pink', 'bandpass', 1600, 0.5, 0.65);
        const triggerThunder = () => {
          const t = ctx.currentTime;
          const src = ctx.createBufferSource();
          src.buffer = this.getCachedBuffer(ctx, 'brown');
          src.loop = true;
          const filter = ctx.createBiquadFilter();
          filter.type = 'lowpass';
          filter.frequency.setValueAtTime(110, t);
          filter.frequency.exponentialRampToValueAtTime(48, t + 3.4);
          const envGain = ctx.createGain();
          envGain.gain.setValueAtTime(0.001, t);
          envGain.gain.linearRampToValueAtTime(0.95, t + 0.35);
          envGain.gain.exponentialRampToValueAtTime(0.001, t + 3.8);
          src.connect(filter);
          filter.connect(envGain);
          envGain.connect(trackGain);
          src.start(t);
          src.stop(t + 3.9);
        };
        triggerThunder();
        intervals.push(window.setInterval(triggerThunder, 6500));
        break;
      }
      case 'ocean_waves': {
        const surf = addNoiseLayer('pink', 'lowpass', 520, 0.8, 0.75);
        addLfo(surf.filter.frequency, 0.085, 320);
        addLfo(surf.gain.gain, 0.085, 0.32);
        break;
      }
      case 'flowing_river': {
        const stream = addNoiseLayer('pink', 'bandpass', 1100, 0.8, 0.7);
        addNoiseLayer('brown', 'lowpass', 380, 0.7, 0.4);
        addLfo(stream.filter.frequency, 0.24, 240);
        break;
      }
      case 'forest_ambience': {
        const leaves = addNoiseLayer('pink', 'bandpass', 920, 0.9, 0.5);
        addNoiseLayer('brown', 'lowpass', 260, 0.7, 0.35);
        addLfo(leaves.filter.frequency, 0.14, 260);
        addLfo(leaves.gain.gain, 0.11, 0.18);
        break;
      }
      case 'birds_singing': {
        addNoiseLayer('pink', 'bandpass', 850, 0.9, 0.24);
        const chirp = () => {
          const t = ctx.currentTime;
          const osc = ctx.createOscillator();
          const mod = ctx.createOscillator();
          const modGain = ctx.createGain();
          const envGain = ctx.createGain();
          const baseFreq = 2100 + Math.random() * 1400;
          osc.type = 'sine';
          osc.frequency.setValueAtTime(baseFreq, t);
          osc.frequency.exponentialRampToValueAtTime(baseFreq * 1.35, t + 0.09);
          osc.frequency.exponentialRampToValueAtTime(baseFreq * 0.92, t + 0.2);
          mod.frequency.value = 26;
          modGain.gain.value = 180;
          mod.connect(modGain);
          modGain.connect(osc.frequency);
          envGain.gain.setValueAtTime(0.001, t);
          envGain.gain.linearRampToValueAtTime(0.18, t + 0.03);
          envGain.gain.exponentialRampToValueAtTime(0.001, t + 0.24);
          osc.connect(envGain);
          envGain.connect(trackGain);
          osc.start(t);
          mod.start(t);
          osc.stop(t + 0.26);
          mod.stop(t + 0.26);
        };
        chirp();
        intervals.push(window.setInterval(chirp, 2100));
        break;
      }
      case 'wind': {
        const gust = addNoiseLayer('pink', 'bandpass', 360, 3.2, 0.65);
        addLfo(gust.filter.frequency, 0.12, 180);
        addLfo(gust.gain.gain, 0.09, 0.24);
        break;
      }
      case 'night_crickets': {
        addNoiseLayer('brown', 'lowpass', 240, 0.7, 0.2);
        const pulse = () => {
          const base = ctx.currentTime;
          for (let i = 0; i < 3; i++) {
            const t = base + i * 0.075;
            const osc = ctx.createOscillator();
            const g = ctx.createGain();
            osc.type = 'sine';
            osc.frequency.value = 4150 + (i % 2) * 120;
            g.gain.setValueAtTime(0.001, t);
            g.gain.linearRampToValueAtTime(0.11, t + 0.015);
            g.gain.exponentialRampToValueAtTime(0.001, t + 0.055);
            osc.connect(g);
            g.connect(trackGain);
            osc.start(t);
            osc.stop(t + 0.06);
          }
        };
        pulse();
        intervals.push(window.setInterval(pulse, 1400));
        break;
      }
      case 'library_ambience': {
        addNoiseLayer('brown', 'lowpass', 280, 0.7, 0.42);
        addNoiseLayer('pink', 'bandpass', 620, 1.2, 0.16);
        break;
      }
      case 'quiet_classroom': {
        addNoiseLayer('brown', 'lowpass', 340, 0.7, 0.48);
        addNoiseLayer('pink', 'lowpass', 720, 0.7, 0.15);
        break;
      }
      case 'coffee_shop': {
        const murmur = addNoiseLayer('pink', 'bandpass', 580, 0.6, 0.6);
        addNoiseLayer('brown', 'lowpass', 300, 0.7, 0.35);
        addLfo(murmur.gain.gain, 0.35, 0.12);
        break;
      }
      case 'keyboard_typing': {
        addNoiseLayer('brown', 'lowpass', 220, 0.7, 0.12);
        const keyClick = () => {
          const t = ctx.currentTime;
          const src = ctx.createBufferSource();
          src.buffer = this.getCachedBuffer(ctx, 'white');
          const bp = ctx.createBiquadFilter();
          bp.type = 'bandpass';
          bp.frequency.value = 1800 + Math.random() * 1400;
          bp.Q.value = 2.5;
          const g = ctx.createGain();
          g.gain.setValueAtTime(0.001, t);
          g.gain.linearRampToValueAtTime(0.28, t + 0.004);
          g.gain.exponentialRampToValueAtTime(0.001, t + 0.035);
          src.connect(bp);
          bp.connect(g);
          g.connect(trackGain);
          src.start(t);
          src.stop(t + 0.04);
        };
        keyClick();
        intervals.push(window.setInterval(keyClick, 210));
        break;
      }
      case 'page_turning': {
        addNoiseLayer('brown', 'lowpass', 240, 0.7, 0.16);
        const turnPage = () => {
          const t = ctx.currentTime;
          const src = ctx.createBufferSource();
          src.buffer = this.getCachedBuffer(ctx, 'pink');
          const bp = ctx.createBiquadFilter();
          bp.type = 'bandpass';
          bp.frequency.setValueAtTime(1600, t);
          bp.frequency.exponentialRampToValueAtTime(3400, t + 0.25);
          bp.Q.value = 1.2;
          const g = ctx.createGain();
          g.gain.setValueAtTime(0.001, t);
          g.gain.linearRampToValueAtTime(0.32, t + 0.08);
          g.gain.exponentialRampToValueAtTime(0.001, t + 0.34);
          src.connect(bp);
          bp.connect(g);
          g.connect(trackGain);
          src.start(t);
          src.stop(t + 0.36);
        };
        turnPage();
        intervals.push(window.setInterval(turnPage, 4200));
        break;
      }
      case 'white_noise': {
        addNoiseLayer('white', 'lowpass', 12000, 0.5, 0.38);
        break;
      }
      case 'pink_noise': {
        addNoiseLayer('pink', 'lowpass', 9000, 0.5, 0.72);
        break;
      }
      case 'brown_noise': {
        addNoiseLayer('brown', 'lowpass', 950, 0.6, 0.85);
        break;
      }
      case 'soft_instrumental': {
        const chords = [
          [220, 261.63, 329.63, 392],
          [174.61, 220, 261.63, 349.23],
          [196, 246.94, 293.66, 392],
        ];
        let step = 0;
        const playChord = () => {
          const freqs = chords[step % chords.length];
          step++;
          const t = ctx.currentTime;
          for (const freq of freqs) {
            const osc = ctx.createOscillator();
            const g = ctx.createGain();
            osc.type = 'triangle';
            osc.frequency.value = freq;
            g.gain.setValueAtTime(0.001, t);
            g.gain.linearRampToValueAtTime(0.07, t + 0.8);
            g.gain.exponentialRampToValueAtTime(0.001, t + 4.4);
            osc.connect(g);
            g.connect(trackGain);
            osc.start(t);
            osc.stop(t + 4.5);
          }
        };
        playChord();
        intervals.push(window.setInterval(playChord, 4300));
        break;
      }
      case 'meditation_ambience': {
        for (const freq of [108, 216, 324]) {
          const osc = ctx.createOscillator();
          const g = ctx.createGain();
          osc.type = 'sine';
          osc.frequency.value = freq;
          g.gain.value = freq === 108 ? 0.12 : 0.05;
          osc.connect(g);
          g.connect(trackGain);
          osc.start();
          disposables.push(() => {
            try { osc.stop(); } catch { /* noop */ }
            osc.disconnect();
            g.disconnect();
          });
        }
        break;
      }
      case 'calm_atmospheric':
      default: {
        const pad = addNoiseLayer('pink', 'lowpass', 420, 0.9, 0.35);
        addLfo(pad.filter.frequency, 0.06, 180);
        for (const freq of [146.83, 220]) {
          const osc = ctx.createOscillator();
          const g = ctx.createGain();
          osc.type = 'sine';
          osc.frequency.value = freq;
          g.gain.value = 0.055;
          osc.connect(g);
          g.connect(trackGain);
          osc.start();
          disposables.push(() => {
            try { osc.stop(); } catch { /* noop */ }
            osc.disconnect();
            g.disconnect();
          });
        }
        break;
      }
    }

    let loopTimerId: number | undefined;
    if (!setting.loop) {
      // Single-play mode: plays 60 seconds then auto-stops cleanly
      loopTimerId = window.setTimeout(() => {
        this.stopTrack(setting.soundId);
        this.onAutoStopCallback?.(setting.soundId);
      }, 60000);
    }

    this.activeNodes.set(setting.soundId, {
      gainNode: trackGain,
      loopTimerId,
      cleanup: () => {
        for (const id of intervals) window.clearInterval(id);
        for (const fn of disposables) fn();
      },
    });
    this.updateMediaSession();
    return true;
  }

  private updateMediaSession(): void {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
    try {
      if (this.activeNodes.size === 0) {
        navigator.mediaSession.playbackState = 'none';
        return;
      }
      const names = Array.from(this.activeNodes.keys())
        .map((id) => FOCUS_SOUND_CATALOG.find((s) => s.id === id)?.name || id)
        .join(' + ');
      navigator.mediaSession.metadata = new MediaMetadata({
        title: names,
        artist: 'MedSurg Pro Focus Mode',
        album: 'Virtual Medical Study Audio',
      });
      navigator.mediaSession.playbackState = 'playing';
    } catch {
      /* ignore unsupported MediaSession */
    }
  }
}

export const focusAudioEngine = new FocusAudioEngine();
