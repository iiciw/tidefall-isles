// The sea and the sky. One large faceted plane is the tide surface (its height is the tide), a gradient dome is the
// sky, and a handful of low cloud slabs give the horizon something to look at. Nothing here knows about blocks.

import * as THREE from 'three';
import { PALETTE } from './config.js';

const SEA_SIZE = 260;
const SEA_SEGMENTS = 60;

export class Ocean {
  constructor(scene) {
    this.scene = scene;
    this.level = 5;
    this.time = 0;

    const geo = new THREE.PlaneGeometry(SEA_SIZE, SEA_SIZE, SEA_SEGMENTS, SEA_SEGMENTS);
    geo.rotateX(-Math.PI / 2);
    this.base = Float32Array.from(geo.attributes.position.array);
    this.geometry = geo;
    this.material = new THREE.MeshPhongMaterial({
      color: PALETTE.seaShallow,
      specular: 0xbfeee4,
      shininess: 90,
      transparent: true,
      opacity: 0.84,
      flatShading: true,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.mesh = new THREE.Mesh(geo, this.material);
    this.mesh.renderOrder = 2;
    this.mesh.position.y = this.level;
    scene.add(this.mesh);

    // A deeper sheet just below the surface reads as depth without extra shading work.
    const underGeo = new THREE.PlaneGeometry(SEA_SIZE, SEA_SIZE);
    underGeo.rotateX(-Math.PI / 2);
    this.underMaterial = new THREE.MeshBasicMaterial({ color: PALETTE.seaDeep, transparent: true, opacity: 0.55, depthWrite: false });
    this.under = new THREE.Mesh(underGeo, this.underMaterial);
    this.under.renderOrder = 1;
    this.under.position.y = this.level - 1.2;
    scene.add(this.under);

    this.warmth = 0;
    this.skyTop = new THREE.Color(PALETTE.skyTop);
    this.skyHorizon = new THREE.Color(PALETTE.skyHorizon);
    this.warmTop = new THREE.Color(0x5e9fb4);
    this.warmHorizon = new THREE.Color(0xffad6b);
    this.buildSky();
    this.buildClouds();
  }

  buildSky() {
    const geo = new THREE.SphereGeometry(420, 32, 20);
    const material = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: {
        top: { value: new THREE.Color(PALETTE.skyTop) },
        horizon: { value: new THREE.Color(PALETTE.skyHorizon) },
        sunDir: { value: new THREE.Vector3(0.55, 0.42, -0.72).normalize() },
      },
      vertexShader: `
        varying vec3 vDir;
        void main() {
          vDir = normalize(position);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }`,
      fragmentShader: `
        uniform vec3 top; uniform vec3 horizon; uniform vec3 sunDir;
        varying vec3 vDir;
        void main() {
          float h = clamp(vDir.y * 1.35 + 0.08, 0.0, 1.0);
          vec3 col = mix(horizon, top, pow(h, 0.62));
          float sun = pow(max(dot(normalize(vDir), sunDir), 0.0), 220.0);
          float glow = pow(max(dot(normalize(vDir), sunDir), 0.0), 8.0) * 0.22;
          col += vec3(1.0, 0.91, 0.72) * (sun * 1.3 + glow);
          float below = smoothstep(0.0, -0.16, vDir.y);
          col = mix(col, vec3(0.09, 0.40, 0.44), below * 0.85);
          gl_FragColor = vec4(col, 1.0);
        }`,
    });
    this.sky = new THREE.Mesh(geo, material);
    this.sky.frustumCulled = false;
    this.scene.add(this.sky);
  }

  buildClouds() {
    this.clouds = new THREE.Group();
    const mat = new THREE.MeshLambertMaterial({ color: 0xfff8ea, transparent: true, opacity: 0.82, depthWrite: false });
    const geo = new THREE.BoxGeometry(1, 1, 1);
    let seed = 7;
    const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < 11; i++) {
      const cloud = new THREE.Group();
      const puffs = 2 + Math.floor(rand() * 4);
      for (let p = 0; p < puffs; p++) {
        const w = 8 + rand() * 14;
        const d = 6 + rand() * 10;
        const h = 2 + rand() * 2.6;
        const m = new THREE.Mesh(geo, mat);
        m.scale.set(w, h, d);
        m.position.set((rand() - 0.5) * 16, (rand() - 0.5) * 2, (rand() - 0.5) * 10);
        cloud.add(m);
      }
      cloud.position.set((rand() - 0.5) * 300, 57 + rand() * 22, (rand() - 0.5) * 300);
      cloud.userData.speed = 0.4 + rand() * 0.7;
      this.clouds.add(cloud);
    }
    this.scene.add(this.clouds);
  }

  setLevel(level) {
    this.level = level;
    this.mesh.position.y = level;
    this.under.position.y = level - 1.4;
    this.material.color.setHex(level > 9 ? 0x2fa5a3 : PALETTE.seaShallow);
    this.underMaterial.opacity = level > 9 ? 0.62 : 0.5;
  }

  /** 0 = cool midday sky, 1 = the gold the flood catches at high water. */
  setWarmth(warmth) {
    const w = Math.max(0, Math.min(1, warmth));
    if (Math.abs(w - this.warmth) < 0.002) return;
    this.warmth = w;
    const uniforms = this.sky.material.uniforms;
    uniforms.horizon.value.copy(this.skyHorizon).lerp(this.warmHorizon, w);
    uniforms.top.value.copy(this.skyTop).lerp(this.warmTop, w * 0.8);
  }

  update(dt) {
    this.time += dt;
    const pos = this.geometry.attributes.position;
    const arr = pos.array;
    for (let i = 0; i < arr.length; i += 3) {
      const x = this.base[i];
      const z = this.base[i + 2];
      const wave = Math.sin(x * 0.22 + this.time * 1.1) * 0.06
        + Math.sin(z * 0.31 - this.time * 0.8) * 0.05
        + Math.sin((x + z) * 0.11 + this.time * 0.45) * 0.07;
      arr[i + 1] = wave;
    }
    pos.needsUpdate = true;
    this.geometry.computeVertexNormals();
    for (const cloud of this.clouds.children) {
      cloud.position.x += cloud.userData.speed * dt;
      if (cloud.position.x > 180) cloud.position.x = -180;
    }
  }
}
