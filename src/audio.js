/**
 * Procedural Web Audio engine for Crypto Roam:
 * - Adaptive ambient motion sound for all 7 transport modes
 * - Sparkling crypto coin pickup chime
 * - Purchase confirmation chord
 * - SpaceX rocket rumble near Boca Chica
 */
export class SoundEngine {
  constructor() {
    this.ctx = null;
    this.enabled = false;
    this.userMuted = false;
    this.master = null;
    this.engineOsc = null;
    this.engineGain = null;
    this.windGain = null;
    this.stepTimer = 0;
  }

  unlockOnGesture() {
    if (this.userMuted) return false;
    if (!this.ctx) this._init();
    if (this.ctx.state === 'suspended') this.ctx.resume();
    if (!this.enabled) {
      this.enabled = true;
      const now = this.ctx.currentTime;
      this.master.gain.cancelScheduledValues(now);
      this.master.gain.linearRampToValueAtTime(0.45, now + 0.3);
      return true;
    }
    return false;
  }

  toggle() {
    if (!this.ctx) this._init();
    this.enabled = !this.enabled;
    this.userMuted = !this.enabled;
    if (this.enabled && this.ctx.state === 'suspended') this.ctx.resume();
    if (this.master) {
      const now = this.ctx.currentTime;
      this.master.gain.cancelScheduledValues(now);
      this.master.gain.linearRampToValueAtTime(this.enabled ? 0.45 : 0.0001, now + 0.25);
    }
    return this.enabled;
  }

  _init() {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    this.ctx = new AudioCtx();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.0001;
    this.master.connect(this.ctx.destination);

    // Continuous smooth engine / maglev hum
    this.engineOsc = this.ctx.createOscillator();
    this.engineOsc.type = 'triangle';
    this.engineOsc.frequency.value = 70;
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 260;
    this.engineGain = this.ctx.createGain();
    this.engineGain.gain.value = 0.0001;
    this.engineOsc.connect(lp);
    lp.connect(this.engineGain);
    this.engineGain.connect(this.master);
    this.engineOsc.start();

    // Wind / jet / ambient air noise
    const buf = this.ctx.createBuffer(1, this.ctx.sampleRate * 2, this.ctx.sampleRate);
    const ch = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < ch.length; i++) {
      last = last * 0.96 + (Math.random() * 2 - 1) * 0.08;
      ch[i] = last * 2.5;
    }
    const noise = this.ctx.createBufferSource();
    noise.buffer = buf;
    noise.loop = true;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 520;
    this.windGain = this.ctx.createGain();
    this.windGain.gain.value = 0.04;
    noise.connect(bp);
    bp.connect(this.windGain);
    this.windGain.connect(this.master);
    noise.start();
  }

  playCoinPickup() {
    if (!this.ctx || !this.enabled) return;
    const now = this.ctx.currentTime;
    [587.33, 880, 1174.66].forEach((freq, i) => {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      const t = now + i * 0.045;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.11, t + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.35);
      osc.connect(g);
      g.connect(this.master);
      osc.start(t);
      osc.stop(t + 0.38);
    });
  }

  playBuyChime() {
    if (!this.ctx || !this.enabled) return;
    const now = this.ctx.currentTime;
    [523.25, 659.25, 783.99, 1046.5].forEach((freq, i) => {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.value = freq;
      const t = now + i * 0.055;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.12, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.65);
      osc.connect(g);
      g.connect(this.master);
      osc.start(t);
      osc.stop(t + 0.7);
    });
  }

  _playStep() {
    if (!this.ctx || !this.enabled) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(120, now);
    osc.frequency.exponentialRampToValueAtTime(45, now + 0.055);
    g.gain.setValueAtTime(0.09, now);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.065);
    osc.connect(g);
    g.connect(this.master);
    osc.start(now);
    osc.stop(now + 0.07);
  }

  update(dt, modeId, speedKmh, maxKmh) {
    if (!this.ctx || !this.enabled) return;
    const ratio = Math.min(1, speedKmh / Math.max(maxKmh, 1));
    const now = this.ctx.currentTime;

    if (modeId === 'walk') {
      this.engineGain.gain.setTargetAtTime(0.0001, now, 0.08);
      this.windGain.gain.setTargetAtTime(0.04, now, 0.1);
      if (speedKmh > 1.2) {
        this.stepTimer += dt;
        if (this.stepTimer > Math.max(0.28, 0.54 - ratio * 0.2)) {
          this.stepTimer = 0;
          this._playStep();
        }
      }
    } else if (modeId === 'hyperloop') {
      this.engineOsc.type = 'sine';
      this.engineOsc.frequency.setTargetAtTime(160 + ratio * 280, now, 0.08);
      this.engineGain.gain.setTargetAtTime(0.04 + ratio * 0.14, now, 0.08);
      this.windGain.gain.setTargetAtTime(0.06 + ratio * 0.2, now, 0.1);
    } else if (modeId === 'flight') {
      this.engineOsc.type = 'sawtooth';
      this.engineOsc.frequency.setTargetAtTime(95 + ratio * 110, now, 0.1);
      this.engineGain.gain.setTargetAtTime(0.03 + ratio * 0.08, now, 0.1);
      this.windGain.gain.setTargetAtTime(0.1 + ratio * 0.25, now, 0.1);
    } else {
      this.engineOsc.type = 'triangle';
      const baseFreq = modeId === 'bicycle' ? 140 : modeId === 'motorbike' ? 88 : 65;
      this.engineOsc.frequency.setTargetAtTime(baseFreq + ratio * 145, now, 0.08);
      this.engineGain.gain.setTargetAtTime(speedKmh > 1 ? 0.03 + ratio * 0.11 : 0.002, now, 0.08);
      this.windGain.gain.setTargetAtTime(0.04 + ratio * 0.14, now, 0.1);
    }
  }
}
