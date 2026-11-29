// Feedback for every hit: a pool of little cubes flies out of broken blocks, a wireframe box frames the block under
// the crosshair, and the tide leaves a puff where the shore gives way.

import * as THREE from 'three';

const MAX_PARTICLES = 90;

export class Effects {
  constructor(scene) {
    this.scene = scene;
    this.group = new THREE.Group();
    scene.add(this.group);
    const geo = new THREE.BoxGeometry(1, 1, 1);
    this.particles = [];
    const materials = new Map();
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
  }
}
