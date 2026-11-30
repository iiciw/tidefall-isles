// The archipelago: seeded terrain, a stilt hut, palms, tide erosion and pearl spawning. The world owns the block
// grid; it never draws anything itself (mesher.js and water.js do that) and never moves the player (player.js does).

import { WORLD, BLOCK } from './config.js';
import { makeRng, fbm, smoothstep, clamp } from './noise.js';

const S = WORLD.size;
const H = WORLD.height;

const ISLANDS = [
  { x: 29, z: 31, r: 21, peak: 16.5 },   // the home isle, high enough to keep its crown
  { x: 56, z: 47, r: 14, peak: 10.5 },   // the eastern shelf, mostly beach
  { x: 22, z: 57, r: 12, peak: 9.0 },    // southern spit
  { x: 50, z: 17, r: 8, peak: 7.0 },     // northern islet
  { x: 12, z: 20, r: 7, peak: 5.5 },     // low western shoal
];

export class World {
  constructor(seed = 1337) {
    this.seed = seed >>> 0;
    this.size = S;
    this.height = H;
    this.blocks = new Uint8Array(S * H * S);
    this.soft = [];          // flattened x,y,z positions of sand/soil that the tide can eat
    this.wet = new Map();    // block index -> seconds under water
    this.pearls = [];        // {x,y,z} pearls currently in the world
    this.hut = null;
    this.spawn = { x: S / 2, y: 20, z: S / 2 };
    this.erosionTimer = 0;
    this.onDissolve = null;  // (x, y, z, block) => void, installed by the game
    this.generate();
  }

  index(x, y, z) { return (y * S + x) * S + z; }

  inside(x, y, z) { return x >= 0 && x < S && z >= 0 && z < S && y >= 0 && y < H; }

  get(x, y, z) {
    if (y < 0) return BLOCK.ROCK;
    if (!this.inside(x, y, z)) return BLOCK.AIR;
    return this.blocks[this.index(x, y, z)];
  }

  set(x, y, z, id) {
    if (!this.inside(x, y, z)) return;
    this.blocks[this.index(x, y, z)] = id;
    if (id === BLOCK.SAND || id === BLOCK.SOIL) this.addSoft(x, y, z);
  }

  addSoft(x, y, z) {
    this.soft.push(x, y, z);
  }

  isSolid(x, y, z) { return this.get(x, y, z) !== BLOCK.AIR; }

  /** Height of the highest solid block in a column, or 0 when the column is empty. */
  columnTop(x, z) {
    for (let y = H - 1; y >= 0; y--) if (this.get(x, y, z) !== BLOCK.AIR) return y;
    return 0;
  }

  // ------------------------------------------------------------------ generation

  generate() {
    const rng = makeRng(this.seed);
    this.blocks.fill(BLOCK.AIR);
    this.soft.length = 0;
    this.wet.clear();
    this.pearls = [];

    for (let x = 0; x < S; x++) {
      for (let z = 0; z < S; z++) {
        const h = this.heightAt(x, z);
        const top = Math.round(h);
        const beach = top <= WORLD.seaHigh - 1.2;
        for (let y = 0; y <= top; y++) {
          let id = BLOCK.ROCK;
          const depth = top - y;
          if (depth === 0) {
            id = beach ? BLOCK.SAND : BLOCK.GRASS;
            if (top < WORLD.seaLow && top >= 2 && rng() < 0.2) id = BLOCK.CORAL;
          } else if (depth < 4) {
            id = beach ? BLOCK.SAND : BLOCK.SOIL;
          }
          this.blocks[this.index(x, y, z)] = id;
          if (id === BLOCK.SAND || id === BLOCK.SOIL) this.soft.push(x, y, z);
        }
      }
    }

    this.plantPalms(rng);
    this.buildStiltHut(rng);
    this.seedPools(rng);
    this.findSpawn();
  }

  heightAt(x, z) {
    let h = 2.0 + fbm(this.seed, x * 0.055, z * 0.055, 4) * 2.1;
    for (const island of ISLANDS) {
      const dx = (x - island.x) / island.r;
      const dz = (z - island.z) / island.r;
      const d = Math.sqrt(dx * dx + dz * dz);
      const warp = (fbm(this.seed + 77, x * 0.09, z * 0.09, 3) - 0.5) * 0.34;
      const ridge = 1 - smoothstep(0.42, 1.02, d + warp);
      h += island.peak * ridge * (0.62 + 0.55 * fbm(this.seed + 31, x * 0.13, z * 0.13, 3));
    }
    return clamp(h, 1, H - 6);
  }

  plantPalms(rng) {
    let planted = 0;
    for (let attempt = 0; attempt < 320 && planted < 14; attempt++) {
      const x = 6 + Math.floor(rng() * (S - 12));
      const z = 6 + Math.floor(rng() * (S - 12));
      const top = this.columnTop(x, z);
      if (top < WORLD.seaHigh + 2.2) continue;
      if (this.get(x, top, z) !== BLOCK.GRASS) continue;
      const trunk = 3 + Math.floor(rng() * 3);
      for (let i = 1; i <= trunk; i++) this.blocks[this.index(x, top + i, z)] = BLOCK.WOOD;
      const cy = top + trunk;
      for (let ox = -2; ox <= 2; ox++) {
        for (let oz = -2; oz <= 2; oz++) {
          if (ox === 0 && oz === 0) continue;
          const manhattan = Math.abs(ox) + Math.abs(oz);
          if (manhattan > 3) continue;
          if (manhattan === 3 && rng() < 0.45) continue;
          const lx = x + ox, lz = z + oz, ly = cy + (manhattan <= 1 ? 1 : 0);
          if (this.get(lx, ly, lz) === BLOCK.AIR) this.blocks[this.index(lx, ly, lz)] = BLOCK.LEAF;
        }
      }
      this.blocks[this.index(x, cy, z)] = BLOCK.LEAF;
      planted++;
    }
  }

  buildStiltHut(rng) {
    // A landmark that can survive the flood: find a shallow, flat shelf off the home isle and raise a hut on stilts.
    // Scan the whole shore rather than a small random box: the low shelf usually sits near the map edge, and the old
    // random box missed it often enough that the hut fell back to a dry hillside and vanished inside it.
    const home = ISLANDS[0];
    const candidates = [];
    for (let x = 10; x < S - 10; x++) {
      for (let z = 10; z < S - 10; z++) {
        const h = this.columnTop(x, z);
        if (h < 3.2 || h > 7.5) continue;
        let low = h;
        let high = h;
        for (let ox = -2; ox <= 2; ox++) {
          for (let oz = -2; oz <= 2; oz++) {
            const top = this.columnTop(x + ox, z + oz);
            if (top < low) low = top;
            if (top > high) high = top;
          }
        }
        if (high - low > 2.2) continue;
        const d = Math.hypot(x - home.x, z - home.z);
        if (d < 10) continue;
        candidates.push({ x, z, h, d });
      }
    }
    let best = null;
    if (candidates.length > 0) {
      candidates.sort((a, b) => a.d - b.d);
      // Keep the hut near the home isle, but let the seed shuffle among the closest few shelves.
      const pick = Math.min(candidates.length - 1, Math.floor(rng() * Math.min(6, candidates.length)));
      best = candidates[pick];
    }
    if (!best) best = { x: 36, z: 26, h: this.columnTop(36, 26) };
    const platformY = 14;
    const cx = best.x, cz = best.z;

    // Stilts down to whatever seabed the tide leaves exposed.
    for (const [ox, oz] of [[-2, -2], [2, -2], [-2, 2], [2, 2], [-2, 0], [2, 0], [0, -2], [0, 2]]) {
      const ground = this.columnTop(cx + ox, cz + oz);
      for (let y = ground + 1; y < platformY; y++) this.blocks[this.index(cx + ox, y, cz + oz)] = BLOCK.WOOD;
    }
    // Deck.
    for (let ox = -2; ox <= 2; ox++) {
      for (let oz = -2; oz <= 2; oz++) this.blocks[this.index(cx + ox, platformY, cz + oz)] = BLOCK.WOOD;
    }
    // Posts and a leaf roof, with the landward side left open as a doorway.
    for (const [ox, oz] of [[-2, -2], [2, -2], [-2, 2], [2, 2]]) {
      for (let y = platformY + 1; y <= platformY + 3; y++) this.blocks[this.index(cx + ox, y, cz + oz)] = BLOCK.WOOD;
    }
    for (let ox = -2; ox <= 2; ox++) {
      for (let oz = -2; oz <= 2; oz++) this.blocks[this.index(cx + ox, platformY + 4, cz + oz)] = BLOCK.LEAF;
    }
    this.blocks[this.index(cx, platformY + 3, cz)] = BLOCK.PEARL; // a shrine pearl, visible from the shore
    this.hut = { x: cx, z: cz, platformY };
  }

  seedPools(rng) {
    // A few pearls already resting in the home lagoon, so a low tide is worth exploring even before one is left behind.
    let placed = 0;
    for (let attempt = 0; attempt < 900 && placed < 3; attempt++) {
      const x = 14 + Math.floor(rng() * 44);
      const z = 14 + Math.floor(rng() * 44);
      const top = this.columnTop(x, z);
      if (top < 2 || top > WORLD.seaLow - 0.3) continue;
      if (this.get(x, top + 1, z) !== BLOCK.AIR) continue;
      this.blocks[this.index(x, top + 1, z)] = BLOCK.PEARL;
      this.pearls.push({ x, y: top + 1, z });
      placed++;
    }
  }

  findSpawn() {
    let best = { x: 29, y: 20, z: 31 };
    let bestH = -1;
    for (let x = 22; x <= 38; x++) {
      for (let z = 24; z <= 40; z++) {
        const h = this.columnTop(x, z);
        if (h > bestH && h > WORLD.seaHigh + 2) {
          bestH = h;
          best = { x: x + 0.5, y: h + 1.02, z: z + 0.5 };
        }
      }
    }
    if (bestH < 0 && this.hut) best = { x: this.hut.x + 0.5, y: this.hut.platformY + 1.02, z: this.hut.z + 0.5 };
    this.spawn = best;
  }

  // ------------------------------------------------------------------ interaction

  /**
   * Voxel DDA ray march (Amanatides & Woo). Returns the first solid block and the face normal it was entered
   * through, or null within `reach`.
   */
  raycast(origin, direction, reach) {
    let x = Math.floor(origin.x);
    let y = Math.floor(origin.y);
    let z = Math.floor(origin.z);
    const stepX = Math.sign(direction.x);
    const stepY = Math.sign(direction.y);
    const stepZ = Math.sign(direction.z);
    const deltaX = stepX !== 0 ? Math.abs(1 / direction.x) : Infinity;
    const deltaY = stepY !== 0 ? Math.abs(1 / direction.y) : Infinity;
    const deltaZ = stepZ !== 0 ? Math.abs(1 / direction.z) : Infinity;
    const frac = (v, s) => (s > 0 ? Math.ceil(v) - v : v - Math.floor(v));
    let distX = stepX !== 0 ? frac(origin.x, stepX) * deltaX : Infinity;
    let distY = stepY !== 0 ? frac(origin.y, stepY) * deltaY : Infinity;
    let distZ = stepZ !== 0 ? frac(origin.z, stepZ) * deltaZ : Infinity;
    let nx = 0, ny = 0, nz = 0;

    for (let guard = 0; guard < 128; guard++) {
      if (this.isSolid(x, y, z) && y >= 0) return { x, y, z, nx, ny, nz, block: this.get(x, y, z) };
      if (distX < distY && distX < distZ) {
        if (distX > reach) return null;
        x += stepX; distX += deltaX; nx = -stepX; ny = 0; nz = 0;
      } else if (distY < distZ) {
        if (distY > reach) return null;
        y += stepY; distY += deltaY; nx = 0; ny = -stepY; nz = 0;
      } else {
        if (distZ > reach) return null;
        z += stepZ; distZ += deltaZ; nx = 0; ny = 0; nz = -stepZ;
      }
    }
    return null;
  }

  breakBlock(x, y, z) {
    const id = this.get(x, y, z);
    if (id === BLOCK.AIR) return BLOCK.AIR;
    this.blocks[this.index(x, y, z)] = BLOCK.AIR;
    this.wet.delete(this.index(x, y, z));
    if (id === BLOCK.PEARL) {
      this.pearls = this.pearls.filter((p) => !(p.x === x && p.y === y && p.z === z));
    }
    return id;
  }

  /** Soft shore blocks (sand, soil) sitting under water slowly wash away. Wood, rock, coral and pearls hold. */
  update(dt, waterLevel) {
    this.erosionTimer += dt;
    if (this.erosionTimer < 0.45) return;
    const tick = this.erosionTimer;
    this.erosionTimer = 0;
    if (waterLevel < WORLD.seaLow + 0.55) {
      if (this.wet.size > 0) this.wet.clear();
      return;
    }
    const count = Math.min(90, this.soft.length / 3);
    for (let i = 0; i < count; i++) {
      const at = Math.floor(Math.random() * (this.soft.length / 3)) * 3;
      const x = this.soft[at], y = this.soft[at + 1], z = this.soft[at + 2];
      const id = this.get(x, y, z);
      if (id !== BLOCK.SAND && id !== BLOCK.SOIL) continue;
      if (waterLevel <= y + 0.75) { this.wet.delete(this.index(x, y, z)); continue; }
      const k = this.index(x, y, z);
      const wetFor = (this.wet.get(k) ?? 0) + tick;
      if (wetFor < 3.4) { this.wet.set(k, wetFor); continue; }
      this.blocks[k] = BLOCK.AIR;
      this.wet.delete(k);
      if (this.onDissolve) this.onDissolve(x, y, z, id);
    }
  }

  /** Leave a pearl on the floor of a shallow pool as the tide pulls back. Returns the position or null. */
  spawnTidePearl(nearX, nearZ, waterLevel) {
    if (this.pearls.length >= 12) return null;
    for (let attempt = 0; attempt < 60; attempt++) {
      const x = Math.floor(nearX + (Math.random() - 0.5) * 34);
      const z = Math.floor(nearZ + (Math.random() - 0.5) * 34);
      if (x < 3 || x >= S - 3 || z < 3 || z >= S - 3) continue;
      const top = this.columnTop(x, z);
      if (top < 2 || top > WORLD.seaLow + 0.4) continue;
      if (this.get(x, top + 1, z) !== BLOCK.AIR) continue;
      const ground = this.get(x, top, z);
      if (ground !== BLOCK.SAND && ground !== BLOCK.ROCK && ground !== BLOCK.CORAL) continue;
      if (waterLevel < top + 0.4) continue;
      this.blocks[this.index(x, top + 1, z)] = BLOCK.PEARL;
      const pearl = { x, y: top + 1, z };
      this.pearls.push(pearl);
      return pearl;
    }
    return null;
  }

  /** Depth of water over the seabed at a point (how far the ground is below the surface). */
  waterDepth(x, z, waterLevel) {
    return waterLevel - this.columnTop(Math.floor(x), Math.floor(z));
  }

  /** Build a small solid stage for screenshot/preset scenes without leaving a hole in the world. */
  placeScenePearl(x, y, z) {
    if (this.get(x, y, z) === BLOCK.AIR) {
      this.blocks[this.index(x, y, z)] = BLOCK.PEARL;
      this.pearls.push({ x, y, z });
    }
  }
}
