// The HUD and screens: pearl goal, tide gauge with the next high or low water, breath and depth warnings, the
// hotbar, and the title / pause / win / lose cards. DOM only; the game hands it numbers.

import { BLOCKS, HOTBAR, PEARLS_TO_WIN } from './config.js';

const fmt = (seconds) => {
  const s = Math.max(0, Math.ceil(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

export class Hud {
  constructor() {
    this.el = {
      hud: document.getElementById('hud'),
      pearlCount: document.getElementById('pearl-count'),
      pearlIcons: document.getElementById('pearl-icons'),
      height: document.getElementById('height'),
      tideState: document.getElementById('tide-state'),
      tideNext: document.getElementById('tide-next'),
      gaugeMark: document.getElementById('gauge-mark'),
      gaugeFill: document.getElementById('gauge-fill'),
      warning: document.getElementById('warning'),
      warningText: document.getElementById('warning-text'),
      oxygen: document.getElementById('oxygen-fill'),
      hotbar: document.getElementById('hotbar'),
      toast: document.getElementById('toast'),
      crosshair: document.getElementById('crosshair'),
      winPips: document.getElementById('win-pips'),
      title: document.getElementById('title'),
      pause: document.getElementById('pause'),
      win: document.getElementById('win'),
      lose: document.getElementById('lose'),
      winTime: document.getElementById('win-time'),
      winTides: document.getElementById('win-tides'),
      losePearls: document.getElementById('lose-pearls'),
      loseTime: document.getElementById('lose-time'),
      loseTitle: document.getElementById('lose-title'),
      loseText: document.getElementById('lose-text'),
      watertint: document.getElementById('watertint'),
      vignette: document.getElementById('vignette'),
      muteBtn: document.getElementById('mute-btn'),
      muteLabel: document.getElementById('mute-label'),
    };
    this.slots = [];
    this.toastTimer = 0;
    this.buildHotbar();
    this.buildPips();
  }

  buildPips() {
    this.el.pearlIcons.innerHTML = '';
    this.el.winPips.innerHTML = '';
    this.pips = [];
    this.winPips = [];
    for (let i = 0; i < PEARLS_TO_WIN; i++) {
      const pip = document.createElement('span');
      pip.className = 'pip';
      this.el.pearlIcons.appendChild(pip);
      this.pips.push(pip);

      const wp = document.createElement('span');
      wp.className = 'pip';
      this.el.winPips.appendChild(wp);
      this.winPips.push(wp);
    }
  }

  buildHotbar() {
    this.el.hotbar.innerHTML = '';
    this.slots = HOTBAR.map((id, index) => {
      const def = BLOCKS[id];
      const slot = document.createElement('div');
      slot.className = 'slot';
      const color = '#' + def.color.toString(16).padStart(6, '0');
      slot.innerHTML = `
        <span class="num">${index + 1}</span>
        <span class="ct">0</span>
        <div class="swatch" style="background: linear-gradient(160deg, ${color}, ${shade(color, -22)})"></div>
        <div class="nm">${def.name}</div>`;
      slot.addEventListener('click', () => this.onSelect?.(index));
      this.el.hotbar.appendChild(slot);
      return { root: slot, count: slot.querySelector('.ct') };
    });
  }

  update(state) {
    const { pearls, height, tide, air, maxAir, warning, selected, inventory } = state;
    this.el.pearlCount.textContent = String(pearls);
    this.pips.forEach((pip, i) => pip.classList.toggle('full', i < pearls));
    this.el.height.textContent = `HEIGHT ${height.toFixed(1)} m`;

    const pct = Math.max(0, Math.min(1, tide.fraction));
    this.el.gaugeMark.style.left = `calc(${(pct * 100).toFixed(1)}% - 1px)`;
    this.el.gaugeFill.style.width = `${(pct * 100).toFixed(1)}%`;
    this.el.tideState.textContent = tide.label;
    const turn = tide.rising ? 'High tide' : tide.falling ? 'Low tide' : tide.next === 'high' ? 'High tide' : 'Low tide';
    this.el.tideNext.innerHTML = tide.seconds > 0.6
      ? `${turn} in <b>${fmt(tide.seconds)}</b>`
      : tide.rising ? 'Slack water — about to flood' : 'Slack water — about to ebb';

    this.el.warning.classList.toggle('on', Boolean(warning));
    if (warning) this.el.warningText.textContent = warning;
    const airPct = Math.max(0, Math.min(1, air / maxAir));
    this.el.oxygen.style.width = `${(airPct * 100).toFixed(1)}%`;
    this.el.oxygen.style.background = airPct < 0.3 ? 'linear-gradient(90deg,#ff6a4d,#ff9d63)' : 'linear-gradient(90deg,#ff8a63,#ffe4a3)';

    this.slots.forEach((slot, i) => {
      slot.root.classList.toggle('sel', i === selected);
      const id = HOTBAR[i];
      slot.count.textContent = String(inventory[id] ?? 0);
    });
    this.el.watertint.classList.toggle('on', Boolean(state.underwater));
  }

  setHotSelection(index) { this.onSelect?.(index); }

  setMuted(muted) {
    if (!this.el.muteBtn) return;
    this.el.muteBtn.classList.toggle('muted', muted);
    this.el.muteBtn.setAttribute('aria-pressed', String(muted));
    this.el.muteBtn.title = muted ? 'Unmute (M)' : 'Mute (M)';
    this.el.muteLabel.textContent = muted ? 'Muted' : 'Sound on';
  }

  toast(text, duration = 2.6) {
    this.el.toast.textContent = text;
    this.el.toast.style.opacity = '1';
    this.toastTimer = duration;
  }

  tick(dt) {
    if (this.toastTimer > 0) {
      this.toastTimer -= dt;
      if (this.toastTimer <= 0) this.el.toast.style.opacity = '0';
    }
  }

  screen(name) {
    const map = { title: this.el.title, pause: this.el.pause, win: this.el.win, lose: this.el.lose };
    for (const [screenName, node] of Object.entries(map)) {
      node.classList.toggle('on', screenName === name);
    }
    this.el.hud.classList.toggle('on', name === 'playing' || name === 'paused');
    this.el.vignette.classList.toggle('on', name === 'playing' || name === 'paused');
    if (name !== 'playing') this.el.watertint.classList.remove('on');
  }

  winStats(seconds, tides) {
    this.el.winTime.textContent = fmt(seconds);
    this.el.winTides.textContent = String(tides);
    this.winPips.forEach((pip) => pip.classList.add('full'));
  }

  loseStats(reason, seconds, pearls) {
    this.el.losePearls.textContent = `${pearls}/${PEARLS_TO_WIN}`;
    this.el.loseTime.textContent = fmt(seconds);
    if (reason === 'swept') {
      this.el.loseTitle.textContent = 'Swept Out to Sea';
      this.el.loseText.textContent = 'The ebb current carried you past the last shelf of rock. The isles shrank to a line, then nothing.';
    } else {
      this.el.loseTitle.textContent = 'Claimed by the Tide';
      this.el.loseText.textContent = 'You ran out of air beneath the flood. Next time, keep a route to high ground — or build one.';
    }
  }
}

function shade(hex, amount) {
  const n = parseInt(hex.slice(1), 16);
  const r = Math.max(0, Math.min(255, ((n >> 16) & 255) + amount));
  const g = Math.max(0, Math.min(255, ((n >> 8) & 255) + amount));
  const b = Math.max(0, Math.min(255, (n & 255) + amount));
  return '#' + ((r << 16) | (g << 8) | b).toString(16).padStart(6, '0');
}
