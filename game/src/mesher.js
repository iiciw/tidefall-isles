// Turns the block grid into chunk meshes: only faces that touch air are emitted, each with the atlas tile for its
// face and a baked shade per direction. Edits rebuild just the chunk they touch (and its neighbours at a seam).

import * as THREE from 'three';
import { WORLD, BLOCK, BLOCKS } from './config.js';

const FACES = [
  { // +X
    n: [1, 0, 0], shade: 0.82,
    corners: [[1, 0, 0], [1, 1, 0], [1, 1, 1], [1, 0, 1]],
    uv: [[0, 0], [0, 1], [1, 1], [1, 0]], tile: 'side',
  },
  { // -X
    n: [-1, 0, 0], shade: 0.7,
    corners: [[0, 0, 1], [0, 1, 1], [0, 1, 0], [0, 0, 0]],
    uv: [[0, 0], [0, 1], [1, 1], [1, 0]], tile: 'side',
  },
  { // +Y
    n: [0, 1, 0], shade: 1.0,
    corners: [[0, 1, 0], [0, 1, 1], [1, 1, 1], [1, 1, 0]],
    uv: [[0, 0], [0, 1], [1, 1], [1, 0]], tile: 'top',
  },
  { // -Y
    n: [0, -1, 0], shade: 0.55,
    corners: [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]],
    uv: [[0, 0], [1, 0], [1, 1], [0, 1]], tile: 'bottom',
  },
  { // +Z
    n: [0, 0, 1], shade: 0.9,
    corners: [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]],
    uv: [[0, 0], [1, 0], [1, 1], [0, 1]], tile: 'side',
  },
  { // -Z
    n: [0, 0, -1], shade: 0.76,
    corners: [[1, 0, 0], [0, 0, 0], [0, 1, 0], [1, 1, 0]],
    uv: [[0, 0], [1, 0], [1, 1], [0, 1]], tile: 'side',
  },
];

const hashShade = (x, y, z) => 0.95 + (((x * 73856093) ^ (y * 19349663) ^ (z * 83492791)) & 7) / 100;

export class WorldMesh {
  constructor(scene, world, atlas) {
    this.scene = scene;
    this.world = world;
    this.atlas = atlas;
    this.chunks = new Map();
    this.material = new THREE.MeshLambertMaterial({ map: atlas.texture, vertexColors: true });
    this.group = new THREE.Group();
    scene.add(this.group);
  }

  chunkKey(cx, cz) { return `${cx},${cz}`; }

  buildAll() {
    for (const mesh of this.chunks.values()) {
      this.group.remove(mesh);
      mesh.geometry.dispose();
    }
    this.chunks.clear();
    const c = WORLD.chunk;
    const count = Math.ceil(this.world.size / c);
    for (let cx = 0; cx < count; cx++) {
      for (let cz = 0; cz < count; cz++) this.buildChunk(cx, cz);
    }
  }

  buildChunk(cx, cz) {
    const world = this.world;
    const c = WORLD.chunk;
    const startX = cx * c;
    const startZ = cz * c;
    const endX = Math.min(world.size, startX + c);
    const endZ = Math.min(world.size, startZ + c);
    const positions = [];
    const normals = [];
    const uvs = [];
    const colors = [];
    const indices = [];
    let v = 0;

    for (let x = startX; x < endX; x++) {
      for (let z = startZ; z < endZ; z++) {
        for (let y = 0; y < world.height; y++) {
          const id = world.get(x, y, z);
          if (id === BLOCK.AIR) continue;
          const def = BLOCKS[id];
          if (!def) continue;
          const tint = hashShade(x, y, z);
          // Pearls are their own small light source; lift their baked colour above the scene so they read at range.
          const glow = id === BLOCK.PEARL ? 1.75 : 1;
          for (const face of FACES) {
            const nx = x + face.n[0];
            const ny = y + face.n[1];
            const nz = z + face.n[2];
            if (world.get(nx, ny, nz) !== BLOCK.AIR) continue;
            const tileName = def[face.tile] ?? def.side;
            const t = this.atlas.tiles[tileName];
            if (!t) continue;
            for (let i = 0; i < 4; i++) {
              const corner = face.corners[i];
              positions.push(x + corner[0], y + corner[1], z + corner[2]);
              normals.push(face.n[0], face.n[1], face.n[2]);
              const u = face.uv[i][0];
              const w = face.uv[i][1];
              uvs.push(t.u0 + (t.u1 - t.u0) * u, t.v0 + (t.v1 - t.v0) * w);
              const light = Math.min(2, face.shade * tint * glow);
              colors.push(light, light, light);
            }
            indices.push(v, v + 1, v + 2, v, v + 2, v + 3);
            v += 4;
          }
        }
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    geo.setIndex(indices);
    geo.computeBoundingSphere();

    const mesh = new THREE.Mesh(geo, this.material);
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    this.group.add(mesh);
    const old = this.chunks.get(this.chunkKey(cx, cz));
    if (old) {
      this.group.remove(old);
      old.geometry.dispose();
    }
    this.chunks.set(this.chunkKey(cx, cz), mesh);
  }

  /** Rebuild the chunk holding (x, z) and any chunk whose edge block touches it. */
  rebuildAround(x, z) {
    const c = WORLD.chunk;
    const set = new Set();
    const base = { cx: Math.floor(x / c), cz: Math.floor(z / c) };
    set.add(`${base.cx},${base.cz}`);
    if (x % c === 0) set.add(`${base.cx - 1},${base.cz}`);
    if (x % c === c - 1) set.add(`${base.cx + 1},${base.cz}`);
    if (z % c === 0) set.add(`${base.cx},${base.cz - 1}`);
    if (z % c === c - 1) set.add(`${base.cx},${base.cz + 1}`);
    for (const key of set) {
      const [cx, cz] = key.split(',').map(Number);
      if (cx < 0 || cz < 0) continue;
      if (cx * c >= this.world.size || cz * c >= this.world.size) continue;
      this.buildChunk(cx, cz);
    }
  }
}
