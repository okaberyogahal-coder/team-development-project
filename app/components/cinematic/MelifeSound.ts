'use client';

import type { SkyMode } from '../../../shared/sky-theme';

export type SoundCue = 'tap' | 'stamp' | 'celebrate' | 'transition' | 'sky';

class MelifeSoundEngine {
  private ctx: AudioContext | null = null;
  private muted = false;
  private unlocked = false;

  setMuted(next: boolean) {
    this.muted = next;
  }

  isMuted() {
    return this.muted;
  }

  unlock() {
    if (typeof window === 'undefined') return;
    if (!this.ctx) {
      const AudioCtor = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtor) return;
      try {
        this.ctx = new AudioCtor();
      } catch {
        return;
      }
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
    this.unlocked = true;
  }

  private ready(): AudioContext | null {
    if (this.muted || typeof window === 'undefined') return null;
    if (!this.unlocked) this.unlock();
    if (!this.ctx || this.ctx.state !== 'running') return null;
    return this.ctx;
  }

  private playTone(
    ctx: AudioContext,
    freq: number,
    startOffset: number,
    duration: number,
    peakGain: number,
    type: OscillatorType = 'sine',
    detune = 0,
  ) {
    const now = ctx.currentTime + startOffset;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (detune) osc.detune.setValueAtTime(detune, now);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(peakGain, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  playTap() {
    const ctx = this.ready();
    if (!ctx) return;
    this.playTone(ctx, 660, 0, 0.075, 0.045, 'triangle');
    this.playTone(ctx, 1320, 0.006, 0.055, 0.018, 'sine');
  }

  playStamp() {
    const ctx = this.ready();
    if (!ctx) return;
    this.playTone(ctx, 587.33, 0, 0.14, 0.06, 'triangle');
    this.playTone(ctx, 880, 0.055, 0.22, 0.065, 'sine');
    this.playTone(ctx, 1174.66, 0.11, 0.28, 0.04, 'sine');
  }

  playTransition() {
    const ctx = this.ready();
    if (!ctx) return;
    this.playTone(ctx, 523.25, 0, 0.22, 0.035, 'sine');
    this.playTone(ctx, 783.99, 0.05, 0.28, 0.035, 'sine');
  }

  playCelebrate() {
    const ctx = this.ready();
    if (!ctx) return;
    const notes = [523.25, 659.25, 783.99, 987.77, 1046.5];
    notes.forEach((freq, i) => {
      this.playTone(ctx, freq, i * 0.065, 0.42, 0.055, i % 2 === 0 ? 'sine' : 'triangle');
    });
  }

  playSkyShift(mode: SkyMode) {
    const ctx = this.ready();
    if (!ctx) return;
    const chords: Record<SkyMode, number[]> = {
      morning: [523.25, 659.25, 783.99, 1174.66], // Cmaj9 sunrise
      day: [587.33, 739.99, 880.0, 1174.66],      // D major bright open sky
      sunset: [349.23, 440.0, 523.25, 659.25],    // Fmaj7 warm nostalgic glow
      night: [440.0, 659.25, 987.77, 1108.73],    // Aadd9 glassy starlight
    };
    const wave: OscillatorType = mode === 'night' ? 'sine' : 'triangle';
    chords[mode].forEach((freq, i) => {
      this.playTone(ctx, freq, i * 0.06, 0.52, 0.048, wave, i * 2);
      this.playTone(ctx, freq * 2, i * 0.06 + 0.015, 0.36, 0.014, 'sine');
    });
  }
}

export const melifeSound = new MelifeSoundEngine();
