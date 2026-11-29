// The tide clock. A shaped sine gives four comfortable phases per three-minute cycle: low slack, a fast flood,
// high slack, then the ebb. The HUD asks this file where the water is and when it will turn.

import { WORLD } from './config.js';
import { smoothstep } from './noise.js';

const LOW = WORLD.seaLow;
const HIGH = WORLD.seaHigh;
const PERIOD = WORLD.period;

/** Raw tide curve at a time, before smoothing: 0 at low, 1 at high. */
function curve(t) {
  const phase = ((t / PERIOD) % 1 + 1) % 1;
  const raw = (1 - Math.cos(phase * Math.PI * 2)) / 2;
  return { phase, shaped: smoothstep(0.25, 0.75, raw) };
}

export function tideLevelAt(t) {
  return LOW + (HIGH - LOW) * curve(t).shaped;
}

export class Tide {
  constructor() {
    this.time = 0;
    this.level = tideLevelAt(0);
    this.info = this.describe();
    this.refresh = 0;
  }

  reset() {
    this.time = 0;
    this.level = tideLevelAt(0);
    this.info = this.describe();
    this.refresh = 0;
  }

  update(dt) {
    this.time += dt;
    this.level = tideLevelAt(this.time);
    this.refresh -= dt;
    if (this.refresh <= 0) {
      this.refresh = 0.2;
      this.info = this.describe();
    }
  }

  describe() {
    const t = this.time;
    const level = tideLevelAt(t);
    const ahead = tideLevelAt(t + 0.8) - level;
    const rising = ahead > 0.0002;
    const falling = ahead < -0.0002;
    let next = rising ? 'high' : falling ? 'low' : (level - LOW < HIGH - level ? 'high' : 'low');
    let seconds = 0;
    if (rising || falling) {
      // March forward to the next turning point of the curve.
      const dir = rising ? 1 : -1;
      let prev = level;
      let step = 0.25;
      for (; step < PERIOD; step += 0.25) {
        const now = tideLevelAt(t + step);
        if ((dir > 0 && now <= prev - 0.0001) || (dir < 0 && now >= prev + 0.0001)) break;
        prev = now;
      }
      seconds = step;
      next = rising ? 'high' : 'low';
    } else {
      seconds = 0;
    }
    const fraction = (level - LOW) / (HIGH - LOW);
    const label = !rising && !falling ? (level > (LOW + HIGH) / 2 ? 'HIGH SLACK' : 'LOW SLACK')
      : rising ? (fraction > 0.75 ? 'FLOODING' : 'RISING') : 'EBBING';
    return { level, rising, falling, next, seconds, fraction, label, cycle: Math.floor(t / PERIOD) };
  }

  /** Fraction of the way through a full cycle, 0..1. */
  get phase() {
    return ((this.time / PERIOD) % 1 + 1) % 1;
  }
}
