// Feedback for every hit: a pool of little cubes flies out of broken blocks, a wireframe box frames the block under
// the crosshair, and the tide leaves a puff where the shore gives way. Also the island's small lights: pearl halos,
// a pulse when a pearl is left behind, a foam line on the high-tide shore, and a soft contact shadow under the player.

import * as THREE from 'three';

const MAX_PARTICLES = 90;
const MAX_GLOWS = 14;
const MAX_FOAM = 900;

function radialTexture(stops) {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  for (const [at, color] of stops) g.addColorStop(at, color);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

const smoothstep = (a, b, v) => {
  const t = Math.max(0, Math.min(1, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

export class Effects {
  constructor(scene) {
    this.scene = scene;
    this.group = new THREE.Group();
    scene.add(this.group);
    const geo = new THREE.BoxGeometry(1, 1, 1);
    this.particles = [];
    for (let i = 0; i < MAX_PARTICLES; i++) {
      const mat = new THREE.MeshLambertMaterial({ color: 0xffffff });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.visible = false;
      mesh.scale.setScalar(0.16);
      this.group.add(mesh);
      this.particles.push({ mesh, life: 0, ttl: 1, vel: new THREE.Vector3(), spin: 0, mat });
    }
    this.cursor = 0;

    const box = new THREE.BoxGeometry(1.004, 1.004, 1.004);
    this.highlight = new THREE.LineSegments(
      new THREE.EdgesGeometry(box),
      new THREE.LineBasicMaterial({ color: 0xfff2c9, transparent: true, opacity: 0.85 }),
    );
    this.highlight.visible = false;
    this.highlight.renderOrder = 5;
    scene.add(this.highlight);

    this.glowTexture = radialTexture([[0, 'rgba(255,255,255,1)'], [0.28, 'rgba(226,246,255,.85)'], [0.62, 'rgba(168,220,255,.28)'], [1, 'rgba(120,190,255,0)']]);

    // Pearl halos: one additive sprite per pearl currently in the world.
    this.glows = [];
    for (let i = 0; i < MAX_GLOWS; i++) {
      const material = new THREE.SpriteMaterial({
        map: this.glowTexture,
        color: 0xe8fbff,
        transparent: true,
        opacity: 0.24,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const sprite = new THREE.Sprite(material);
      sprite.scale.set(1.05, 1.05, 1);
      sprite.visible = false;
      sprite.renderOrder = 4;
      scene.add(sprite);
      this.glows.push(sprite);
    }

    // A single expanding flash that marks a newly spawned pearl.
    this.pulse = new THREE.Sprite(new THREE.SpriteMaterial({
      map: this.glowTexture,
      color: 0xdff9ff,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }));
    this.pulse.visible = false;
    this.pulse.renderOrder = 6;
    scene.add(this.pulse);
    this.pulseLife = 0;
    this.pulseTtl = 1.2;

    // Foam: additive points along the waterline that only wake up near high water.
    const foamGeo = new THREE.BufferGeometry();
    this.foamPositions = new Float32Array(MAX_FOAM * 3);
    foamGeo.setAttribute('position', new THREE.BufferAttribute(this.foamPositions, 3));
    foamGeo.setDrawRange(0, 0);
    this.foamMaterial = new THREE.PointsMaterial({
      map: this.glowTexture,
      color: 0xd8fff4,
      size: 0.55,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      sizeAttenuation: true,
    });
    this.foam = new THREE.Points(foamGeo, this.foamMaterial);
    this.foam.renderOrder = 3;
    scene.add(this.foam);
    this.foamCount = 0;
    this.foamClock = 0;
    this.foamLevel = -1;
    this.foamVisible = 0;

    // Contact shadow under the player: a dark blurred disc, not a shadow map.
    const shadowGeo = new THREE.CircleGeometry(0.62, 24);
    shadowGeo.rotateX(-Math.PI / 2);
    this.shadow = new THREE.Mesh(shadowGeo, new THREE.MeshBasicMaterial({
      map: radialTexture([[0, 'rgba(2,22,26,.9)'], [0.55, 'rgba(2,22,26,.45)'], [1, 'rgba(2,22,26,0)']]),
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
      toneMapped: false,
    }));
    this.shadow.visible = false;
    this.shadow.renderOrder = 2;
    scene.add(this.shadow);

    this.time = 0;
  }

  setHighlight(target) {
    if (!target) {
      this.highlight.visible = false;
      return;
    }
    this.highlight.visible = true;
    this.highlight.position.set(target.x + 0.5, target.y + 0.5, target.z + 0.5);
  }

  /** Show a halo on every pearl the world currently holds. */
  setPearls(pearls) {
    for (let i = 0; i < this.glows.length; i++) {
      const pearl = pearls[i];
      const sprite = this.glows[i];
      sprite.visible = Boolean(pearl);
      if (pearl) sprite.position.set(pearl.x + 0.5, pearl.y + 0.5, pearl.z + 0.5);
    }
  }

  /** A soft light pulse at a freshly spawned pearl. */
  pulsePearl(x, y, z) {
    this.pulse.position.set(x + 0.5, y + 0.5, z + 0.5);
    this.pulse.visible = true;
    this.pulseLife = 0;
  }

  /** Rebuild the foam line where the sea meets solid, still-dry shore. */
  refreshFoam(world, level) {
    let count = 0;
    const p = this.foamPositions;
    for (let x = 1; x < world.size - 1 && count < MAX_FOAM; x++) {
      for (let z = 1; z < world.size - 1 && count < MAX_FOAM; z++) {
        const top = world.columnTop(x, z);
        if (top >= level || top < level - 1.1) continue;
        const above = world.columnTop(x + 1, z) >= level || world.columnTop(x - 1, z) >= level
          || world.columnTop(x, z + 1) >= level || world.columnTop(x, z - 1) >= level;
        if (!above) continue;
        p[count * 3] = x + 0.5;
        p[count * 3 + 1] = level + 0.07;
        p[count * 3 + 2] = z + 0.5;
        count++;
      }
    }
    this.foamCount = count;
    this.foam.geometry.setDrawRange(0, count);
    this.foam.geometry.attributes.position.needsUpdate = true;
    this.foam.geometry.computeBoundingSphere();
  }

  /** The foam lives only at high water; at low tide it is fully asleep. */
  updateFoam(dt, world, level, fraction) {
    const target = smoothstep(0.5, 0.88, fraction);
    this.foamVisible += (target - this.foamVisible) * Math.min(1, dt * 2.2);
    this.foamClock -= dt;
    if (this.foamVisible > 0.02 && (this.foamClock <= 0 || Math.abs(level - this.foamLevel) > 0.45)) {
      this.foamClock = 0.7;
      this.foamLevel = level;
      this.refreshFoam(world, level);
    }
    this.foam.visible = this.foamVisible > 0.02 && this.foamCount > 0;
    this.foamMaterial.opacity = 0.5 * this.foamVisible;
    if (!this.foam.visible) return;
    this.foamMaterial.size = 0.44 + Math.sin(this.time * 2.3) * 0.12;
  }

  /** Park the contact shadow on the ground directly beneath the player. */
  updatePlayerShadow(position, world, waterLevel, visible) {
    if (!visible) {
      this.shadow.visible = false;
      return;
    }
    const top = world.columnTop(Math.floor(position.x), Math.floor(position.z));
    const ground = top + 1.015;
    this.shadow.visible = waterLevel < ground + 0.15;
    if (!this.shadow.visible) return;
    this.shadow.position.set(position.x, ground, position.z);
    const gap = Math.max(0, position.y - ground);
    this.shadow.material.opacity = Math.max(0.08, 0.36 - gap * 0.05);
    this.shadow.scale.setScalar(1 + Math.min(0.8, gap * 0.08));
  }

  burst(x, y, z, color, count = 10) {
    for (let i = 0; i < count; i++) {
      const p = this.particles[this.cursor];
      this.cursor = (this.cursor + 1) % MAX_PARTICLES;
      p.mesh.visible = true;
      p.mesh.material.color.setHex(color);
      p.mesh.position.set(x + 0.2 + Math.random() * 0.6, y + 0.2 + Math.random() * 0.6, z + 0.2 + Math.random() * 0.6);
      p.mesh.scale.setScalar(0.1 + Math.random() * 0.13);
      p.mesh.rotation.set(Math.random() * 3, Math.random() * 3, 0);
      p.vel.set((Math.random() - 0.5) * 4.2, 2.4 + Math.random() * 3.4, (Math.random() - 0.5) * 4.2);
      p.life = 0;
      p.ttl = 0.55 + Math.random() * 0.5;
      p.spin = (Math.random() - 0.5) * 8;
    }
  }

  update(dt) {
    this.time += dt;
    for (const p of this.particles) {
      if (!p.mesh.visible) continue;
      p.life += dt;
      if (p.life >= p.ttl) {
        p.mesh.visible = false;
        continue;
      }
      p.vel.y -= 15 * dt;
      p.mesh.position.addScaledVector(p.vel, dt);
      p.mesh.rotation.x += p.spin * dt;
      p.mesh.rotation.z += p.spin * 0.6 * dt;
      const shrink = 1 - p.life / p.ttl;
      p.mesh.scale.setScalar(0.16 * Math.max(0.05, shrink));
    }
    if (this.highlight.visible) {
      const pulse = 0.7 + Math.sin(this.time * 5) * 0.18;
      this.highlight.material.opacity = pulse;
    }

    for (let i = 0; i < this.glows.length; i++) {
      const sprite = this.glows[i];
      if (!sprite.visible) continue;
      const beat = 0.22 + Math.sin(this.time * 2.4 + i * 1.7) * 0.06;
      sprite.material.opacity = beat;
      const s = 1.02 + Math.sin(this.time * 1.9 + i) * 0.1;
      sprite.scale.set(s, s, 1);
    }

    if (this.pulse.visible) {
      this.pulseLife += dt;
      const t = this.pulseLife / this.pulseTtl;
      if (t >= 1) {
        this.pulse.visible = false;
      } else {
        this.pulse.scale.setScalar(0.8 + t * 1.8);
        this.pulse.material.opacity = 0.4 * (1 - t) * (1 - t);
      }
    }
  }
}
