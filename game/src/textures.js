// Every texture is painted at load time into one canvas atlas: no image files, no network. 32px tiles, nearest
// filtering, muted warm sand against a cool teal sea. The same atlas is sampled by the chunk mesher.

import * as THREE from 'three';
import { makeRng } from './noise.js';

const TILE = 32;
const COLS = 8;
const ROWS = 4;

export const TILE_NAMES = [
  'grassTop', 'grassSide', 'soil', 'sand', 'rock', 'woodSide', 'woodTop', 'leaf',
  'coral', 'pearl', 'plank', 'none',
];

function shade(hex, amount) {
  const r = Math.min(255, Math.max(0, ((hex >> 16) & 255) + amount));
  const g = Math.min(255, Math.max(0, ((hex >> 8) & 255) + amount));
  const b = Math.min(255, Math.max(0, (hex & 255) + amount));
  return `rgb(${r},${g},${b})`;
}

function fill(ctx, x, y, color) {
  ctx.fillStyle = color;
  ctx.fillRect(x, y, TILE, TILE);
}

function speckle(ctx, x, y, rng, colors, count, size = 2, alpha = 1) {
  ctx.globalAlpha = alpha;
  for (let i = 0; i < count; i++) {
    ctx.fillStyle = colors[Math.floor(rng() * colors.length)];
    const s = size + Math.floor(rng() * size);
    ctx.fillRect(x + Math.floor(rng() * TILE), y + Math.floor(rng() * TILE), s, s);
  }
  ctx.globalAlpha = 1;
}

function paintTile(ctx, name, tx, ty, rng) {
  const x = tx * TILE;
  const y = ty * TILE;
  switch (name) {
    case 'grassTop': {
      fill(ctx, x, y, '#74a84c');
      speckle(ctx, x, y, rng, ['#64963f', '#87b95b', '#5a8a3c', '#93c168'], 90, 2);
      for (let i = 0; i < 12; i++) {
        ctx.fillStyle = '#a5cf78';
        ctx.fillRect(x + Math.floor(rng() * 30), y + Math.floor(rng() * 30), 1, 3);
      }
      break;
    }
    case 'grassSide': {
      fill(ctx, x, y, '#7c5b3a');
      speckle(ctx, x, y, rng, ['#6c4d30', '#8a6743', '#5c4128'], 55, 2);
      ctx.fillStyle = '#6f9e46';
      ctx.fillRect(x, y, TILE, 9);
      for (let i = 0; i < 16; i++) {
        const w = 2 + Math.floor(rng() * 4);
        ctx.fillRect(x + Math.floor(rng() * (TILE - w)), y + 9, w, 1 + Math.floor(rng() * 4));
      }
      break;
    }
    case 'soil': {
      fill(ctx, x, y, '#7a5737');
      speckle(ctx, x, y, rng, ['#684727', '#8b6541', '#5c3f24', '#916f49'], 70, 2);
      for (let i = 0; i < 7; i++) {
        ctx.fillStyle = '#9b7a52';
        ctx.fillRect(x + Math.floor(rng() * 26), y + Math.floor(rng() * 26), 3, 2);
      }
      break;
    }
    case 'sand': {
      fill(ctx, x, y, '#ecd49b');
      speckle(ctx, x, y, rng, ['#e2c88b', '#f4dfaf', '#d6ba7c', '#f7e8c2'], 80, 2);
      for (let i = 0; i < 8; i++) {
        ctx.fillStyle = '#c9ad72';
        ctx.fillRect(x + Math.floor(rng() * 29), y + Math.floor(rng() * 29), 2, 1);
      }
      break;
    }
    case 'rock': {
      fill(ctx, x, y, '#8d9390');
      speckle(ctx, x, y, rng, ['#7c8280', '#9ba19d', '#6e7472'], 65, 3);
      ctx.strokeStyle = '#666c6a';
      ctx.lineWidth = 1;
      for (let i = 0; i < 4; i++) {
        ctx.beginPath();
        ctx.moveTo(x + rng() * TILE, y + rng() * TILE);
        ctx.lineTo(x + rng() * TILE, y + rng() * TILE);
        ctx.stroke();
      }
      break;
    }
    case 'woodSide': {
      fill(ctx, x, y, '#94693f');
      for (let i = 0; i < 8; i++) {
        ctx.fillStyle = i % 2 ? '#835c35' : '#a27648';
        ctx.fillRect(x + i * 4, y, 2, TILE);
      }
      speckle(ctx, x, y, rng, ['#6f4d2a', '#b08452'], 28, 2);
      break;
    }
    case 'woodTop': {
      fill(ctx, x, y, '#a07547');
      ctx.strokeStyle = '#7c5732';
      ctx.lineWidth = 2;
      for (let r = 4; r < 18; r += 5) {
        ctx.beginPath();
        ctx.arc(x + 16, y + 16, r, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.fillStyle = '#6b4a28';
      ctx.beginPath();
      ctx.arc(x + 16, y + 16, 2, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 'leaf': {
      fill(ctx, x, y, '#4f9357');
      speckle(ctx, x, y, rng, ['#3f7d48', '#65a96b', '#356b3d', '#7cba7c'], 95, 3);
      for (let i = 0; i < 10; i++) {
        ctx.fillStyle = '#2e5f36';
        ctx.fillRect(x + Math.floor(rng() * 30), y + Math.floor(rng() * 30), 1, 4);
      }
      break;
    }
    case 'coral': {
      fill(ctx, x, y, '#ef8069');
      for (let i = 0; i < 12; i++) {
        const bx = x + 3 + Math.floor(rng() * 26);
        const by = y + 3 + Math.floor(rng() * 20);
        ctx.strokeStyle = rng() < 0.5 ? '#ff9f86' : '#d15f52';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(bx, by);
        ctx.lineTo(bx + (rng() - 0.5) * 8, by + 6 + rng() * 6);
        ctx.stroke();
      }
      speckle(ctx, x, y, rng, ['#ffb09b', '#c8564b'], 24, 2);
      break;
    }
    case 'pearl': {
      const g = ctx.createLinearGradient(x, y, x + TILE, y + TILE);
      g.addColorStop(0, '#f8f4ff');
      g.addColorStop(0.35, '#d9e9ff');
      g.addColorStop(0.6, '#f3dcf6');
      g.addColorStop(1, '#bfe4e2');
      ctx.fillStyle = g;
      ctx.fillRect(x, y, TILE, TILE);
      ctx.strokeStyle = 'rgba(255,255,255,.9)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(x + 16, y + 16, 10, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,.95)';
      ctx.beginPath();
      ctx.arc(x + 12, y + 12, 3, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 'plank': {
      fill(ctx, x, y, '#b08452');
      for (let i = 0; i < 4; i++) {
        ctx.fillStyle = '#94693f';
        ctx.fillRect(x, y + i * 8, TILE, 1);
      }
      speckle(ctx, x, y, rng, ['#a07547', '#c09562'], 20, 2);
      break;
    }
    default:
      fill(ctx, x, y, '#ff00ff');
  }
}

export function buildAtlas() {
  const canvas = document.createElement('canvas');
  canvas.width = COLS * TILE;
  canvas.height = ROWS * TILE;
  const ctx = canvas.getContext('2d');
  const rng = makeRng(90210);

  const tiles = {};
  TILE_NAMES.forEach((name, i) => {
    const tx = i % COLS;
    const ty = Math.floor(i / COLS);
    paintTile(ctx, name, tx, ty, rng);
    tiles[name] = {
      u0: tx / COLS,
      u1: (tx + 1) / COLS,
      v1: 1 - ty / ROWS,       // three.js UVs start at the bottom of the image
      v0: 1 - (ty + 1) / ROWS,
    };
  });

  const texture = new THREE.CanvasTexture(canvas);
  texture.magFilter = THREE.NearestFilter;
  texture.minFilter = THREE.NearestFilter;
  texture.generateMipmaps = false;
  texture.colorSpace = THREE.SRGBColorSpace;
  return { texture, tiles, canvas };
}
