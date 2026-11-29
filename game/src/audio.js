// All sound is synthesized at runtime with WebAudio: a grit burst for breaking, a woody knock for placing,
// filtered noise for the splashes and surf, and a bright three-note chime for a tide-pearl.

export class AudioSys {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.noise = null;
    this.ambientGain = null;
    this.enabled = true;
  }

  ensure() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) { this.enabled = false; return; }
      this.ctx = new Ctx();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.45;
      this.master.connect(this.ctx.destination);
      const len = Math.floor(this.ctx.sampleRate * 1.2);
      this.noise = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = this.noise.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
      this.startSurf();
    } catch {
      this.enabled = false;
    }
  }

  startSurf() {
    if (!this.ctx) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noise;
    src.loop = true;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 420;
    const gain = this.ctx.createGain();
    gain.gain.value = 0.03;
    const lfo = this.ctx.createOscillator();
    lfo.frequency.value = 0.11;
    const lfoGain = this.ctx.createGain();
    lfoGain.gain.value = 0.018;
    lfo.connect(lfoGain);
    lfoGain.connect(gain.gain);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.master);
    src.start();
    lfo.start();
    this.ambientGain = gain;
  }

  tone(freq, dur, type = 'sine', volume = 0.18, slideTo = null, delay = 0) {
    if (!this.ctx) return;
    const t0 = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t0 + dur);
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.exponentialRampToValueAtTime(volume, t0 + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(gain);
    gain.connect(this.master);
    osc.start(t0);
    osc.stop(t0 + dur + 0.05);
  }

  burst(dur, freq, volume, type = 'bandpass', slideTo = null) {
    if (!this.ctx) return;
    const t0 = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noise;
    const filter = this.ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.setValueAtTime(freq, t0);
    filter.Q.value = 1.1;
    if (slideTo) filter.frequency.exponentialRampToValueAtTime(Math.max(40, slideTo), t0 + dur);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(volume, t0);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.master);
    src.start(t0);
    src.stop(t0 + dur + 0.02);
  }

  breakBlock() {
    this.burst(0.16, 1100, 0.32, 'bandpass', 260);
    this.tone(120, 0.1, 'triangle', 0.1, 70);
  }

  placeBlock() {
    this.burst(0.07, 520, 0.16, 'lowpass', 200);
    this.tone(190, 0.09, 'triangle', 0.14, 140);
  }

  splash() {
    this.burst(0.55, 1500, 0.26, 'lowpass', 220);
  }

  pearl() {
    this.tone(880, 0.32, 'sine', 0.16);
    this.tone(1174.7, 0.4, 'sine', 0.13, null, 0.09);
    this.tone(1568, 0.55, 'triangle', 0.09, null, 0.18);
  }

  pearlSpawn() {
    this.tone(1318, 0.25, 'sine', 0.05, 1760);
  }

  tideTurn(rising) {
    this.burst(1.4, rising ? 500 : 900, 0.12, 'lowpass', rising ? 240 : 380);
    this.tone(rising ? 196 : 147, 1.6, 'sine', 0.05, rising ? 220 : 110);
  }

  win() {
    [523, 659, 784, 1046].forEach((f, i) => this.tone(f, 0.55, 'sine', 0.16, null, i * 0.13));
    this.burst(1.8, 1800, 0.1, 'lowpass', 300);
  }

  lose() {
    this.tone(196, 1.2, 'sine', 0.14, 98);
    this.tone(147, 1.6, 'triangle', 0.09, 73, 0.2);
    this.burst(1.4, 700, 0.16, 'lowpass', 120);
  }
}
