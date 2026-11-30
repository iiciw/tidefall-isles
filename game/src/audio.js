// All sound is synthesized at runtime with WebAudio: a grit burst for breaking, a woody knock for placing,
// filtered noise for the splashes and surf, a bright three-note chime for a tide-pearl, and a slow ambient
// melody that brightens with the flood and settles with the ebb. No audio files, no network.

// D major pentatonic, low to high: the calm "island" scale the plucks and pad draw from.
const SCALE = [146.83, 164.81, 185.0, 220.0, 246.94, 293.66, 329.63, 369.99, 440.0, 493.88, 587.33];

const PAD_CHORDS = [
  [146.83, 220.0, 293.66],   // low open D / A / D — calm water
  [164.81, 246.94, 329.63],  // E / B / E — the tide stirring
  [220.0, 293.66, 369.99],   // A / D / F# — bright high water
];

const clamp01 = (v) => Math.max(0, Math.min(1, v));

export class AudioSys {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.noise = null;
    this.ambientGain = null;
    this.enabled = true;
    this.muted = false;

    // Music state. Nothing is scheduled until ensure() runs from a real user gesture.
    this.music = null;
    this.musicStarted = false;
    this.mood = 0.25;
    this.moodTarget = 0.25;
    this.pluckClock = 0.6;
    this.chordClock = 0;
    this.chordIndex = -1;
    this.noteCounter = 0;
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
      this.master.gain.value = this.muted ? 0 : 0.45;
      this.master.connect(this.ctx.destination);
      const len = Math.floor(this.ctx.sampleRate * 1.2);
      this.noise = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = this.noise.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
      this.startSurf();
      this.startMusic();
    } catch {
      this.enabled = false;
    }
  }

  setMuted(muted) {
    this.muted = Boolean(muted);
    if (this.master) {
      const now = this.ctx.currentTime;
      this.master.gain.cancelScheduledValues(now);
      this.master.gain.setTargetAtTime(this.muted ? 0 : 0.45, now, 0.04);
    }
    return this.muted;
  }

  toggleMute() {
    return this.setMuted(!this.muted);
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

  // ------------------------------------------------------------------ ambient music

  startMusic() {
    if (!this.ctx || this.musicStarted) return;
    const ctx = this.ctx;

    const bus = ctx.createGain();
    bus.gain.value = 0.9;
    bus.connect(this.master);

    // A short echo makes the sparse plucks feel like they cross open water.
    const delay = ctx.createDelay(0.8);
    delay.delayTime.value = 0.34;
    const feedback = ctx.createGain();
    feedback.gain.value = 0.26;
    const wet = ctx.createGain();
    wet.gain.value = 0.3;
    delay.connect(feedback);
    feedback.connect(delay);
    delay.connect(wet);
    wet.connect(bus);

    // Slow, soft pad: three nearly-sine voices behind the surf.
    const padGain = ctx.createGain();
    padGain.gain.value = 0.055;
    const padFilter = ctx.createBiquadFilter();
    padFilter.type = 'lowpass';
    padFilter.frequency.value = 760;
    padGain.connect(padFilter);
    padFilter.connect(bus);

    const voices = [];
    for (let i = 0; i < 3; i++) {
      const osc = ctx.createOscillator();
      osc.type = i === 1 ? 'triangle' : 'sine';
      osc.frequency.value = PAD_CHORDS[0][i];
      osc.detune.value = (i - 1) * 4;
      const voiceGain = ctx.createGain();
      voiceGain.gain.value = i === 1 ? 0.16 : 0.24;
      osc.connect(voiceGain);
      voiceGain.connect(padGain);
      osc.start();
      voices.push(osc);
    }

    this.music = { bus, delay, padFilter, voices };
    this.musicStarted = true;
    this.chordIndex = 0;
    this.chordClock = 6.5;
    this.pluckClock = 0.8;
    this.pluck(this.scaleNote(0.3), 0);
  }

  /** Choose a note from the pentatonic scale, biased upward as the tide brightens. */
  scaleNote(brightness, offset = 0) {
    const spread = 3 + Math.round(brightness * 5);
    const low = Math.max(0, 6 - spread);
    const high = Math.min(SCALE.length - 1, low + spread);
    const index = low + ((this.noteCounter * 3 + offset) % (high - low + 1));
    return SCALE[index];
  }

  pluck(freq, delay = 0) {
    if (!this.ctx || !this.music) return;
    const ctx = this.ctx;
    const t0 = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, t0);
    // A tiny upward bloom on the attack keeps the pluck from sounding like a beep.
    osc.frequency.exponentialRampToValueAtTime(freq * 1.006, t0 + 0.1);
    const gain = ctx.createGain();
    const bright = 0.34 + this.mood * 0.26;
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.exponentialRampToValueAtTime(0.055 * bright, t0 + 0.014);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 1.25 + this.mood * 0.35);
    osc.connect(gain);
    gain.connect(this.music.bus);
    gain.connect(this.music.delay);
    osc.start(t0);
    osc.stop(t0 + 1.7);
    this.noteCounter++;
  }

  /** Tell the music where the water is; 0 = low slack, 1 = high water. */
  setTide(fraction, rising = false) {
    const lift = rising ? 0.08 : 0;
    this.moodTarget = clamp01(fraction + lift);
  }

  setPadChord(index) {
    if (!this.music || index === this.chordIndex) return;
    const now = this.ctx.currentTime;
    const chord = PAD_CHORDS[index];
    this.music.voices.forEach((osc, i) => {
      const target = chord[i] * (1 + (this.mood - 0.5) * 0.01);
      osc.frequency.cancelScheduledValues(now);
      osc.frequency.setValueAtTime(osc.frequency.value, now);
      osc.frequency.exponentialRampToValueAtTime(target, now + 3.2);
    });
    this.music.padFilter.frequency.cancelScheduledValues(now);
    this.music.padFilter.frequency.setValueAtTime(this.music.padFilter.frequency.value, now);
    this.music.padFilter.frequency.linearRampToValueAtTime(620 + this.mood * 520, now + 3.2);
    this.chordIndex = index;
  }

  updateMusic(dt) {
    if (!this.ctx || !this.musicStarted) return;
    const chase = Math.min(1, dt * 0.22);
    this.mood += (this.moodTarget - this.mood) * chase;

    this.chordClock -= dt;
    if (this.chordClock <= 0) {
      const next = this.mood > 0.72 ? 2 : this.mood > 0.42 ? 1 : 0;
      this.setPadChord(next);
      this.chordClock = 10.5 - this.mood * 3.2;
    }

    this.pluckClock -= dt;
    if (this.pluckClock <= 0) {
      const bright = this.mood;
      const interval = 2.7 - bright * 1.05;
      this.pluck(this.scaleNote(bright, (this.noteCounter % 5) * 2), 0);
      if (Math.random() < 0.22 + bright * 0.16) {
        this.pluck(this.scaleNote(bright, ((this.noteCounter + 2) % 5) * 2) * 2, 0.28);
      }
      this.pluckClock = interval * (0.82 + Math.random() * 0.36);
    }
  }

  // ------------------------------------------------------------------ one-shots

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
