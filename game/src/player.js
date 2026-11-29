// First-person movement, swimming, collision and breath. A small AABB is swept axis by axis against the voxel grid;
// water changes the rules: slower strides, buoyancy while Space is held, and an oxygen clock that ends the run.

import * as THREE from 'three';
import { PLAYER, BLOCK } from './config.js';

const HALF = PLAYER.width / 2;

export class Player {
  constructor(camera, world) {
    this.camera = camera;
    this.world = world;
    this.position = new THREE.Vector3();
    this.velocity = new THREE.Vector3();
    this.yaw = 0;
    this.pitch = -0.12;
    this.onGround = false;
    this.inWater = false;
    this.submerged = 0;
    this.air = PLAYER.maxAir;
    this.bob = 0;
    this.walkSpeed = 0;
    this.target = null; // block under the crosshair, set by the game each frame
    this.lookSensitivity = 0.0022;
    this.active = true;
  }

  reset(spawn) {
    this.position.set(spawn.x, spawn.y, spawn.z);
    this.velocity.set(0, 0, 0);
    this.yaw = spawn.yaw ?? 0;
    this.pitch = spawn.pitch ?? -0.12;
    this.air = PLAYER.maxAir;
    this.onGround = false;
    this.inWater = false;
    this.updateCamera(0);
  }

  look(dx, dy) {
    this.yaw -= dx * this.lookSensitivity;
    this.pitch -= dy * this.lookSensitivity;
    this.pitch = Math.max(-1.48, Math.min(1.48, this.pitch));
  }

  forwardVector(out = new THREE.Vector3()) {
    return out.set(-Math.sin(this.yaw) * Math.cos(this.pitch), Math.sin(this.pitch), -Math.cos(this.yaw) * Math.cos(this.pitch));
  }

  solidAt(x, y, z) {
    return this.world.isSolid(Math.floor(x), Math.floor(y), Math.floor(z));
  }

  collides(px, py, pz) {
    const minX = Math.floor(px - HALF), maxX = Math.floor(px + HALF);
    const minY = Math.floor(py), maxY = Math.floor(py + PLAYER.height);
    const minZ = Math.floor(pz - HALF), maxZ = Math.floor(pz + HALF);
    for (let x = minX; x <= maxX; x++) {
      for (let y = minY; y <= maxY; y++) {
        for (let z = minZ; z <= maxZ; z++) {
          if (this.world.isSolid(x, y, z)) return true;
        }
      }
    }
    return false;
  }

  moveAxis(axis, amount) {
    if (amount === 0) return false;
    const p = this.position;
    const beforeX = p.x, beforeY = p.y, beforeZ = p.z;
    if (axis === 'x') p.x += amount;
    else if (axis === 'y') p.y += amount;
    else p.z += amount;
    if (!this.collides(p.x, p.y, p.z)) return true;
    p.set(beforeX, beforeY, beforeZ);
    // A voxel shore is a staircase: let a grounded player step up one block instead of stopping dead.
    if (axis !== 'y' && this.onGround) {
      const lifted = p.y + 1.04;
      if (axis === 'x') p.x += amount; else p.z += amount;
      p.y = lifted;
      if (!this.collides(p.x, p.y, p.z)) {
        p.y = Math.floor(p.y) + (lifted % 1 > 0.5 ? 0.5 : 0.02);
        this.velocity.y = Math.max(0, this.velocity.y);
        return true;
      }
      p.set(beforeX, beforeY, beforeZ);
    }
    return false;
  }

  update(dt, keys, waterLevel, active = true) {
    this.active = active;
    if (!active) {
      this.updateCamera(dt);
      return;
    }
    const p = this.position;
    const depth = waterLevel - p.y;
    const wasInWater = this.inWater;
    this.inWater = depth > 0.15;
    this.submerged = Math.max(0, waterLevel - (p.y + PLAYER.eye));

    const wish = new THREE.Vector2();
    if (keys.has('KeyW')) wish.y += 1;
    if (keys.has('KeyS')) wish.y -= 1;
    if (keys.has('KeyA')) wish.x -= 1;
    if (keys.has('KeyD')) wish.x += 1;
    if (wish.lengthSq() > 0) wish.normalize();

    const sin = Math.sin(this.yaw);
    const cos = Math.cos(this.yaw);
    const dirX = wish.x * cos - wish.y * sin;
    const dirZ = -wish.x * sin - wish.y * cos;

    const speed = this.inWater ? PLAYER.swimSpeed : PLAYER.speed;
    const accel = this.onGround ? 18 : this.inWater ? 9 : 6;
    this.velocity.x += (dirX * speed - this.velocity.x) * Math.min(1, accel * dt);
    this.velocity.z += (dirZ * speed - this.velocity.z) * Math.min(1, accel * dt);

    if (this.inWater) {
      this.velocity.y -= PLAYER.gravity * 0.16 * dt;
      if (keys.has('Space')) this.velocity.y += 24 * dt;
      this.velocity.y *= Math.max(0, 1 - 2.4 * dt);
      this.velocity.y = Math.max(-4.2, Math.min(4.2, this.velocity.y));
    } else {
      this.velocity.y -= PLAYER.gravity * dt;
      if (keys.has('Space') && this.onGround) {
        this.velocity.y = PLAYER.jump;
        this.onGround = false;
      }
    }
    this.velocity.y = Math.max(-32, this.velocity.y);

    // Move in sub-steps so a fast fall never tunnels through a shoreline.
    const steps = Math.max(1, Math.ceil((Math.abs(this.velocity.y) * dt) / 0.4));
    const sy = (this.velocity.y * dt) / steps;
    this.onGround = false;
    for (let i = 0; i < steps; i++) {
      if (!this.moveAxis('y', sy)) {
        if (sy < 0) this.onGround = true;
        this.velocity.y = 0;
        break;
      }
    }
    this.moveAxis('x', this.velocity.x * dt);
    this.moveAxis('z', this.velocity.z * dt);

    // Clamp to the island shelf; beyond it is open sea (the game treats that as a loss).
    p.x = Math.max(-6, Math.min(this.world.size + 6, p.x));
    p.z = Math.max(-6, Math.min(this.world.size + 6, p.z));

    if (wasInWater !== this.inWater && this.velocity.y < -2) this.splashed = true;

    if (this.submerged > 0.05) this.air = Math.max(0, this.air - dt);
    else this.air = Math.min(PLAYER.maxAir, this.air + dt * 4.5);

    this.walkSpeed = Math.hypot(this.velocity.x, this.velocity.z);
    if (this.onGround && this.walkSpeed > 0.5) this.bob += dt * this.walkSpeed * 1.7;
    this.updateCamera(dt);
  }

  updateCamera() {
    const bob = Math.sin(this.bob) * 0.035;
    this.camera.position.set(this.position.x, this.position.y + PLAYER.eye + bob, this.position.z);
    this.camera.rotation.set(this.pitch, this.yaw, 0, 'YXZ');
  }

  eyeUnderwater(waterLevel) {
    return this.position.y + PLAYER.eye < waterLevel - 0.05;
  }
}

/** Whether placing a block at (x,y,z) would trap the player inside it. */
export function intersectsPlayer(x, y, z, player) {
  const p = player.position;
  return x + 1 > p.x - HALF && x < p.x + HALF
    && z + 1 > p.z - HALF && z < p.z + HALF
    && y + 1 > p.y && y < p.y + PLAYER.height;
}

export { HALF };
