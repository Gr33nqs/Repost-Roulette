"use client";

const MUTE_STORAGE_KEY = "rr_sound_muted";

type AudioContextConstructor = typeof AudioContext;

class SoundEngine {
  private ctx: AudioContext | null = null;
  private muted: boolean | null = null;

  private ensureContext(): AudioContext | null {
    if (typeof window === "undefined") return null;
    if (!this.ctx) {
      const win = window as Window & { webkitAudioContext?: AudioContextConstructor };
      const Ctx = window.AudioContext || win.webkitAudioContext;
      if (!Ctx) return null;
      try {
        this.ctx = new Ctx();
      } catch {
        return null;
      }
    }
    return this.ctx;
  }

  isMuted(): boolean {
    if (this.muted !== null) return this.muted;
    if (typeof window === "undefined") return false;
    try {
      this.muted = localStorage.getItem(MUTE_STORAGE_KEY) === "1";
    } catch {
      this.muted = false;
    }
    return this.muted;
  }

  setMuted(next: boolean): void {
    this.muted = next;
    if (typeof window !== "undefined") {
      try {
        localStorage.setItem(MUTE_STORAGE_KEY, next ? "1" : "0");
      } catch {
        // Ignore storage restrictions
      }
    }
  }

  /**
   * Unlocks Web Audio on iOS Safari / Chrome Android during a user gesture
   * (e.g., tapping "Je suis prêt !" or "Lancer").
   */
  unlock(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    if (ctx.state === "suspended") {
      ctx.resume().catch(() => {});
    }
  }

  private tone(params: {
    freq: number;
    endFreq?: number;
    durationSec: number;
    type?: OscillatorType;
    gain?: number;
    delaySec?: number;
  }): void {
    if (this.isMuted()) return;
    const ctx = this.ensureContext();
    if (!ctx || ctx.state !== "running") return;

    const now = ctx.currentTime + (params.delaySec ?? 0);
    const osc = ctx.createOscillator();
    const amp = ctx.createGain();
    osc.type = params.type ?? "triangle";
    osc.frequency.setValueAtTime(params.freq, now);
    if (params.endFreq && params.endFreq !== params.freq) {
      osc.frequency.exponentialRampToValueAtTime(
        params.endFreq,
        now + params.durationSec
      );
    }

    const peak = params.gain ?? 0.08;
    amp.gain.setValueAtTime(0.0001, now);
    amp.gain.linearRampToValueAtTime(peak, now + 0.012);
    amp.gain.exponentialRampToValueAtTime(0.0001, now + params.durationSec);

    osc.connect(amp);
    amp.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + params.durationSec + 0.02);
  }

  playSpinTick(): void {
    this.tone({ freq: 520, endFreq: 260, durationSec: 0.055, type: "square", gain: 0.04 });
  }

  playVoteOpen(): void {
    this.tone({ freq: 440, durationSec: 0.09, type: "triangle", gain: 0.08 });
    this.tone({ freq: 659.25, durationSec: 0.14, type: "triangle", gain: 0.09, delaySec: 0.07 });
  }

  playCountdownTick(urgent = false): void {
    this.tone({
      freq: urgent ? 880 : 620,
      durationSec: 0.06,
      type: urgent ? "square" : "sine",
      gain: urgent ? 0.055 : 0.035,
    });
  }

  playVoteLock(): void {
    this.tone({ freq: 392, endFreq: 587.33, durationSec: 0.1, type: "triangle", gain: 0.08 });
  }

  playReveal(isCorrect: boolean): void {
    if (isCorrect) {
      this.tone({ freq: 523.25, durationSec: 0.11, type: "triangle", gain: 0.09 });
      this.tone({ freq: 659.25, durationSec: 0.11, type: "triangle", gain: 0.09, delaySec: 0.08 });
      this.tone({ freq: 783.99, durationSec: 0.24, type: "triangle", gain: 0.1, delaySec: 0.16 });
    } else {
      this.tone({ freq: 293.66, endFreq: 220, durationSec: 0.18, type: "sawtooth", gain: 0.05 });
      this.tone({ freq: 196, endFreq: 164.81, durationSec: 0.22, type: "sawtooth", gain: 0.05, delaySec: 0.12 });
    }
  }

  playPodiumFanfare(): void {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((freq, idx) => {
      this.tone({
        freq,
        durationSec: idx === notes.length - 1 ? 0.42 : 0.13,
        type: "triangle",
        gain: 0.095,
        delaySec: idx * 0.095,
      });
    });
  }
}

export const soundEngine = new SoundEngine();
