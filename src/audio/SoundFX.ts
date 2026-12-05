class SoundFXEngine {
  private ctx: AudioContext | null = null;
  private musicTimer: number | null = null;
  private musicStep = 0;
  private musicActiveCount = 0;
  private muted = false;

  private ensureContext(): AudioContext | null {
    if (this.muted) return null;
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as {webkitAudioContext?: typeof AudioContext})
          .webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  setMuted(muted: boolean) {
    this.muted = muted;
    if (muted) {
      this.stopVinylLoop(true);
    }
  }

  private playTone(
    freq: number,
    duration: number,
    type: OscillatorType = 'sine',
    volume = 0.12,
    delay = 0,
    slideTo?: number
  ) {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (slideTo) {
      osc.frequency.exponentialRampToValueAtTime(slideTo, now + duration);
    }
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(volume, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  playTap() {
    this.playTone(540, 0.08, 'triangle', 0.11, 0, 720);
  }

  playPlace() {
    this.playTone(280, 0.12, 'sine', 0.14, 0, 440);
    this.playTone(560, 0.16, 'triangle', 0.1, 0.04, 660);
  }

  playSelect() {
    this.playTone(620, 0.09, 'sine', 0.09, 0, 820);
  }

  playCustomize() {
    this.playTone(440, 0.08, 'sine', 0.09, 0);
    this.playTone(660, 0.1, 'sine', 0.09, 0.05);
  }

  playDelete() {
    this.playTone(360, 0.14, 'triangle', 0.1, 0, 180);
  }

  playScanPing() {
    this.playTone(320, 0.45, 'sine', 0.09, 0, 960);
    this.playTone(640, 0.35, 'sine', 0.05, 0.12, 1280);
  }

  playToyBounce(variant = 0) {
    const scale = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5];
    const base = scale[variant % scale.length];
    this.playTone(base, 0.18, 'sine', 0.13, 0, base * 1.25);
    this.playTone(base * 1.5, 0.2, 'triangle', 0.07, 0.05);
  }

  playPeerJoin() {
    this.playTone(523.25, 0.12, 'sine', 0.08, 0);
    this.playTone(659.25, 0.12, 'sine', 0.08, 0.08);
    this.playTone(783.99, 0.22, 'sine', 0.09, 0.16);
  }

  playOpticScan() {
    this.playTone(480, 0.22, 'sine', 0.09, 0, 960);
    this.playTone(960, 0.24, 'triangle', 0.06, 0.18, 640);
  }

  playOpticGranted() {
    this.playTone(587.33, 0.12, 'sine', 0.1, 0);
    this.playTone(880.0, 0.18, 'sine', 0.11, 0.08);
    this.playTone(1174.66, 0.26, 'triangle', 0.09, 0.16);
  }

  playOpticDenied() {
    this.playTone(240, 0.18, 'sawtooth', 0.09, 0, 170);
    this.playTone(170, 0.26, 'sawtooth', 0.09, 0.15, 110);
  }

  setVinylPlaying(active: boolean) {
    if (active) {
      this.musicActiveCount++;
      this.startVinylLoop();
    } else {
      this.musicActiveCount = Math.max(0, this.musicActiveCount - 1);
      if (this.musicActiveCount === 0) {
        this.stopVinylLoop(false);
      }
    }
  }

  private startVinylLoop() {
    if (this.musicTimer !== null || this.muted) return;
    const chords = [
      [261.63, 329.63, 392.0, 493.88],
      [220.0, 261.63, 329.63, 392.0],
      [174.61, 220.0, 261.63, 349.23],
      [196.0, 246.94, 293.66, 392.0],
    ];
    const playStep = () => {
      if (this.muted || this.musicActiveCount <= 0) return;
      const chord = chords[this.musicStep % chords.length];
      chord.forEach((freq, idx) => {
        this.playTone(freq, 0.75, 'sine', 0.032, idx * 0.06);
      });
      this.musicStep++;
    };
    playStep();
    this.musicTimer = window.setInterval(playStep, 1100);
  }

  private stopVinylLoop(resetCount: boolean) {
    if (resetCount) this.musicActiveCount = 0;
    if (this.musicTimer !== null) {
      clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
  }
}

export const soundFX = new SoundFXEngine();
