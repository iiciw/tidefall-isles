// Tidefall Isles — bootstrap and game loop. Owns the state machine (title / playing / paused / win / lose), the
// renderer, block editing, the tide's consequences, and the optional staged screenshot scenes.

import * as THREE from 'three';
import { WORLD, BLOCK, BLOCKS, HOTBAR, START_STOCK, PLAYER, PALETTE, PEARLS_TO_WIN } from './config.js';
import { buildAtlas } from './textures.js';
import { World } from './world.js';
import { WorldMesh } from './mesher.js';
import { Ocean } from './water.js';
import { Tide } from './tide.js';
import { Player, intersectsPlayer } from './player.js';
import { Hud } from './hud.js';
import { Effects } from './effects.js';
import { AudioSys } from './audio.js';
import { setupShot } from './shots.js';

class Game {
  constructor() {
    this.canvas = document.getElementById('game');
    this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.06;

    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.Fog(PALETTE.fog, 38, 135);
    this.camera = new THREE.PerspectiveCamera(72, window.innerWidth / window.innerHeight, 0.05, 600);

    this.hemiLight = new THREE.HemisphereLight(0xfff5de, 0x235e5c, 1.55);
    this.scene.add(this.hemiLight);
    this.sunLight = new THREE.DirectionalLight(PALETTE.sun, 2.15);
    this.sunLight.position.set(42, 70, 18);
    this.scene.add(this.sunLight);
    this.fillLight = new THREE.DirectionalLight(0x9fd8d2, 0.55);
    this.fillLight.position.set(-30, 25, -40);
    this.scene.add(this.fillLight);

    // Colours the light shifts through as the tide peaks: teal midday to a warm golden-hour flood.
    this.sunBase = new THREE.Color(PALETTE.sun);
    this.sunWarm = new THREE.Color(0xffb066);
    this.hemiBase = new THREE.Color(0xfff5de);
    this.hemiWarm = new THREE.Color(0xffd49a);
    this.fillBase = new THREE.Color(0x9fd8d2);
    this.fillWarm = new THREE.Color(0xffc59a);
    this.fogBase = new THREE.Color(PALETTE.fog);
    this.fogWarm = new THREE.Color(0xffd6ae);
    this.warmth = 0;

    this.atlas = buildAtlas();
    this.seed = Number(new URLSearchParams(location.search).get('seed')) || 1337;
    this.state = 'title';
    this.keys = new Set();
    this.inventory = { ...START_STOCK };
    this.selected = 0;
    this.pearls = 0;
    this.elapsed = 0;
    this.pearlTimer = 0;
    this.lastRising = null;
    this.lastCycle = 0;
    this.shotMode = false;
    this.cameraOverride = null;
    this.titleCamera = null;
    this.frames = 0;
    this.breakCooldown = 0;
    this.orbit = 0;

    this.world = this.createWorld(this.seed);
    this.mesher = new WorldMesh(this.scene, this.world, this.atlas);
    this.mesher.buildAll();
    this.ocean = new Ocean(this.scene);
    this.tide = new Tide();
    this.ocean.setLevel(this.tide.level);
    this.effects = new Effects(this.scene);
    this.effects.setPearls(this.world.pearls);
    this.audio = new AudioSys();
    this.hud = new Hud();
    this.hud.setMuted(this.audio.muted);
    this.player = new Player(this.camera, this.world);
    this.player.reset({ ...this.world.spawn, yaw: this.facingHut(), pitch: -0.1 });

    this.hud.onSelect = (index) => { this.selected = index; };
    this.bindUi();
    this.bindInput();

    window.addEventListener('resize', () => this.resize());
    this.clock = new THREE.Clock();
    this.hud.screen('title');
    this.loop = this.loop.bind(this);
    requestAnimationFrame(this.loop);

    const shot = new URLSearchParams(location.search).get('shot');
    if (shot) {
      this.hud.screen('playing');
      setupShot(shot, this);
    }
    window.__game = this;
  }

  createWorld(seed) {
    const world = new World(seed);
    world.onDissolve = (x, y, z, id) => {
      this.effects.burst(x, y, z, BLOCKS[id].color, 6);
      if (Math.random() < 0.14) this.audio.splash();
    };
    return world;
  }

  facingHut() {
    const hut = this.world.hut ?? { x: 36, z: 26 };
    const dx = hut.x + 0.5 - this.world.spawn.x;
    const dz = hut.z + 0.5 - this.world.spawn.z;
    return Math.atan2(-dx, -dz);
  }

  resize() {
    this.camera.aspect = window.innerWidth / window.innerHeight;
    this.camera.updateProjectionMatrix();
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
  }

  setState(name) {
    this.state = name;
    this.hud.screen(name);
    if (name !== 'playing' && document.pointerLockElement) document.exitPointerLock();
  }

  requestLock() {
    if (this.shotMode) return;
    try {
      const p = this.canvas.requestPointerLock();
      if (p && typeof p.catch === 'function') p.catch(() => {});
    } catch { /* pointer lock is optional; keyboard play still works */ }
  }

  startRun(requestLock = true) {
    this.world = this.createWorld(this.seed);
    this.mesher.world = this.world;
    this.mesher.buildAll();
    this.player.world = this.world;
    this.player.reset({ ...this.world.spawn, yaw: this.facingHut(), pitch: -0.1 });
    this.tide.reset();
    this.ocean.setLevel(this.tide.level);
    this.effects.setPearls(this.world.pearls);
    this.inventory = { ...START_STOCK };
    this.selected = 0;
    this.pearls = 0;
    this.elapsed = 0;
    this.pearlTimer = 0;
    this.lastRising = null;
    this.lastCycle = 0;
    this.cameraOverride = null;
    this.titleCamera = null;
    this.effects.setHighlight(null);
    this.setState('playing');
    this.audio.ensure();
    if (requestLock) this.requestLock();
    this.hud.toast('Low water. The pools are full of pearls — and the sea is already turning.', 3.4);
  }

  bindUi() {
    const on = (id, fn) => document.getElementById(id)?.addEventListener('click', fn);
    on('play-btn', () => { this.audio.ensure(); this.startRun(true); });
    on('resume-btn', () => { this.audio.ensure(); this.setState('playing'); this.requestLock(); });
    on('pause-restart-btn', () => this.startRun(true));
    on('win-restart-btn', () => this.startRun(true));
    on('lose-restart-btn', () => this.startRun(true));
    on('mute-btn', () => this.toggleMute());
    this.canvas.addEventListener('click', () => {
      if (this.state === 'playing' && !document.pointerLockElement) this.requestLock();
    });
  }

  bindInput() {
    window.addEventListener('keydown', (event) => {
      if (event.code === 'Space') event.preventDefault();
      this.keys.add(event.code);
      if (/^Digit[1-6]$/.test(event.code)) {
        this.selected = Number(event.code.slice(5)) - 1;
      }
      if (event.code === 'KeyM' && !event.repeat) {
        event.preventDefault();
        this.toggleMute();
      }
      if (event.code === 'KeyP' && this.state === 'playing') this.pause();
    });
    window.addEventListener('keyup', (event) => this.keys.delete(event.code));
    window.addEventListener('blur', () => this.keys.clear());
    window.addEventListener('mousemove', (event) => {
      if (document.pointerLockElement === this.canvas) this.player.look(event.movementX || 0, event.movementY || 0);
    });
    window.addEventListener('mousedown', (event) => {
      if (this.state !== 'playing' || this.shotMode) return;
      if (document.pointerLockElement !== this.canvas) return;
      if (event.button === 0) this.breakTarget();
      else if (event.button === 2) this.placeTarget();
    });
    window.addEventListener('contextmenu', (event) => event.preventDefault());
    document.addEventListener('pointerlockchange', () => {
      if (document.pointerLockElement !== this.canvas && this.state === 'playing' && !this.shotMode) this.pause();
    });
  }

  pause() {
    this.keys.clear();
    this.setState('paused');
  }

  toggleMute() {
    const muted = this.audio.toggleMute();
    this.hud.setMuted(muted);
    if (this.state === 'playing') {
      this.hud.toast(muted ? 'Sound off — press M to hear the isles again.' : 'Sound on.', 1.7);
    }
  }

  /** Shift the sun, sky, fog and exposure toward golden hour as the water peaks. */
  updateAtmosphere(dt) {
    const span = WORLD.seaHigh - WORLD.seaLow;
    const fraction = Math.max(0, Math.min(1, (this.tide.level - WORLD.seaLow) / span));
    const raw = Math.max(0, Math.min(1, (fraction - 0.52) / 0.4));
    const warm = raw * raw * (3 - 2 * raw);
    if (this.shotMode) this.warmth = warm;
    else this.warmth += (warm - this.warmth) * Math.min(1, dt * 2.4);
    const w = this.warmth;

    this.sunLight.color.copy(this.sunBase).lerp(this.sunWarm, w * 0.9);
    this.sunLight.intensity = 2.15 + w * 0.5;
    this.hemiLight.color.copy(this.hemiBase).lerp(this.hemiWarm, w * 0.7);
    this.hemiLight.intensity = 1.55 - w * 0.18;
    this.fillLight.color.copy(this.fillBase).lerp(this.fillWarm, w * 0.65);
    this.renderer.toneMappingExposure = 1.06 + w * 0.07;
    this.scene.fog.color.copy(this.fogBase).lerp(this.fogWarm, w * 0.72);
    this.ocean.setWarmth(w);
    this.audio.setTide(fraction, this.tide.info?.rising ?? false);
  }

  breakTarget() {
    const target = this.player.target;
    if (!target || target.y < 0) return;
    const id = this.world.breakBlock(target.x, target.y, target.z);
    if (id === BLOCK.AIR) return;
    this.mesher.rebuildAround(target.x, target.z);
    this.effects.burst(target.x, target.y, target.z, BLOCKS[id]?.color ?? 0xffffff, 11);
    this.audio.breakBlock();
    if (id === BLOCK.PEARL) {
      this.pearls++;
      this.audio.pearl();
      this.hud.toast(`Tide-pearl ${this.pearls}/${PEARLS_TO_WIN}${this.pearls >= PEARLS_TO_WIN ? ' — the tide is yours.' : ''}`, 2.4);
      if (this.pearls >= PEARLS_TO_WIN) this.win();
      return;
    }
    if (HOTBAR.includes(id)) this.inventory[id] = (this.inventory[id] ?? 0) + 1;
    if (id === BLOCK.LEAF) this.inventory[BLOCK.CORAL] = (this.inventory[BLOCK.CORAL] ?? 0) + 0;
  }

  placeTarget() {
    const target = this.player.target;
    if (!target) return;
    const id = HOTBAR[this.selected];
    if ((this.inventory[id] ?? 0) <= 0) {
      this.hud.toast(`Out of ${BLOCKS[id].name.toLowerCase()} — break some to stock up.`, 1.8);
      return;
    }
    const x = target.x + target.nx;
    const y = target.y + target.ny;
    const z = target.z + target.nz;
    if (x < 0 || x >= WORLD.size || z < 0 || z >= WORLD.size || y < 0 || y >= WORLD.height) return;
    if (this.world.get(x, y, z) !== BLOCK.AIR) return;
    if (intersectsPlayer(x, y, z, this.player)) return;
    this.world.set(x, y, z, id);
    this.inventory[id]--;
    this.mesher.rebuildAround(x, z);
    this.effects.burst(x, y, z, BLOCKS[id].color, 4);
    this.audio.placeBlock();
  }

  win() {
    if (this.state !== 'playing' && !this.shotMode) return;
    this.hud.winStats(this.elapsed, Math.max(1, this.tide.info.cycle + 1));
    this.setState('win');
    this.audio.win();
    this.keys.clear();
  }

  lose(reason) {
    if (this.state !== 'playing') return;
    this.hud.loseStats(reason, this.elapsed, this.pearls);
    this.setState('lose');
    this.audio.lose();
    this.keys.clear();
  }

  /** The tide's own pressure: swimming far offshore at high water lets the current take you. */
  applyCurrent(dt) {
    const p = this.player.position;
    const level = this.tide.level;
    if (!this.player.inWater || level < 9.2) return;
    const depth = this.world.waterDepth(p.x, p.z, level);
    if (depth < 5.5) return;
    const cx = WORLD.size / 2;
    const cz = WORLD.size / 2;
    const dx = p.x - cx;
    const dz = p.z - cz;
    const len = Math.hypot(dx, dz) || 1;
    this.player.velocity.x += (dx / len) * 1.8 * dt;
    this.player.velocity.z += (dz / len) * 1.8 * dt;
  }

  updatePlaying(dt) {
    this.elapsed += dt;
    this.breakCooldown = Math.max(0, this.breakCooldown - dt);
    this.tide.update(dt);
    const info = this.tide.info;

    if (this.lastRising !== null && info.rising !== this.lastRising) {
      this.audio.tideTurn(info.rising);
      this.hud.toast(info.rising ? 'The flood is here. Sand and soil will not hold.' : 'The tide is pulling back — watch the pools.', 3.2);
    }
    this.lastRising = info.rising;
    if (info.cycle > this.lastCycle) {
      this.lastCycle = info.cycle;
    }

    this.ocean.setLevel(this.tide.level);
    this.world.update(dt, this.tide.level);
    this.effects.setPearls(this.world.pearls);
    this.applyCurrent(dt);
    this.player.update(dt, this.keys, this.tide.level, true);
    this.effects.setHighlight(this.player.target);
    this.effects.update(dt);
    this.ocean.update(dt);
    this.hud.tick(dt);

    // Where the crosshair points.
    const origin = this.camera.position;
    const dir = this.player.forwardVector();
    this.player.target = this.world.raycast(origin, dir, PLAYER.reach);

    // Pearls left by the ebb, in the shallow rock pools around the player.
    if (!info.rising && this.tide.level < 7.0) {
      this.pearlTimer -= dt;
      if (this.pearlTimer <= 0) {
        this.pearlTimer = 1.5;
        const pearl = this.world.spawnTidePearl(this.player.position.x, this.player.position.z, this.tide.level);
        if (pearl) {
          this.audio.pearlSpawn();
          this.effects.pulsePearl(pearl.x, pearl.y, pearl.z);
          this.hud.toast('Something pale catches the light in a pool.', 1.9);
        }
      }
    }

    const depthHere = this.world.waterDepth(this.player.position.x, this.player.position.z, this.tide.level);
    let warning = null;
    if (this.player.submerged > 0.05) warning = 'AIR LOW — GET TO THE SURFACE';
    else if (this.tide.level > 8.4 && this.player.inWater && depthHere > 5) warning = 'DEEP WATER — HEAD FOR HIGH GROUND';
    else if (info.rising && this.player.position.y < this.tide.level + 1.2) warning = 'THE TIDE IS RISING';

    this.hud.update({
      pearls: this.pearls,
      height: this.player.position.y,
      tide: { ...info, level: this.tide.level },
      air: this.player.air,
      maxAir: PLAYER.maxAir,
      warning,
      selected: this.selected,
      inventory: this.inventory,
      underwater: this.player.eyeUnderwater(this.tide.level),
    });

    if (this.player.air <= 0) { this.lose('drowned'); return; }
    const p = this.player.position;
    if ((p.x < 1.5 || p.x > WORLD.size - 1.5 || p.z < 1.5 || p.z > WORLD.size - 1.5) && this.player.inWater && this.tide.level > 6.5) {
      this.lose('swept');
    }
  }

  updateTitle(dt) {
    this.orbit += dt * 0.045;
    if (this.titleCamera) {
      this.camera.position.set(this.titleCamera.pos.x, this.titleCamera.pos.y, this.titleCamera.pos.z);
      this.camera.lookAt(this.titleCamera.look.x, this.titleCamera.look.y, this.titleCamera.look.z);
    } else {
      const hut = this.world.hut ?? { x: 36, z: 26, platformY: 14 };
      const radius = 27;
      this.camera.position.set(
        hut.x + Math.cos(this.orbit) * radius,
        18.5 + Math.sin(this.orbit * 0.7) * 1.6,
        hut.z + Math.sin(this.orbit) * radius,
      );
      this.camera.lookAt(hut.x, 10.4, hut.z);
    }
    this.ocean.update(dt);
    this.effects.update(dt);
    this.hud.tick(dt);
  }

  applyCameraOverride() {
    if (!this.cameraOverride) return;
    const o = this.cameraOverride;
    this.camera.position.set(o.pos.x, o.pos.y, o.pos.z);
    this.camera.lookAt(o.look.x, o.look.y, o.look.z);
  }

  loop() {
    requestAnimationFrame(this.loop);
    const dt = Math.min(0.05, this.clock.getDelta());
    if (this.state === 'playing') this.updatePlaying(dt);
    else if (this.state === 'title') this.updateTitle(dt);
    else if (this.state === 'paused') {
      this.hud.tick(dt);
      this.effects.update(dt);
    } else {
      this.ocean.update(dt * 0.5);
      this.effects.update(dt);
      this.applyCameraOverride();
    }
    this.applyCameraOverride();
    this.updateAtmosphere(dt);
    this.audio.updateMusic(dt);
    this.effects.updatePlayerShadow(this.player.position, this.world, this.tide.level, this.state === 'playing');
    const tideFraction = Math.max(0, Math.min(1, (this.tide.level - WORLD.seaLow) / (WORLD.seaHigh - WORLD.seaLow)));
    this.effects.updateFoam(dt, this.world, this.tide.level, tideFraction);
    this.renderer.render(this.scene, this.camera);

    this.frames++;
    if (this.shotMode && this.frames > 4) window.__shotReady = true;
  }
}

new Game();
