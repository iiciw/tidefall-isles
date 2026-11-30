// Staged scenes for the entry screenshots (?shot=title|play|tide|win&seed=7), so each render is reproducible and
// shows a real frame of the running game: the title over the live isles, a low-tide pearl on the sand, the stilt
// hut standing over the flood, and the win card.

import { WORLD, BLOCK, HOTBAR, START_STOCK } from './config.js';

function faceTowards(player, target) {
  const eyeY = player.position.y + 1.58;
  const dx = target.x - player.position.x;
  const dz = target.z - player.position.z;
  const dy = target.y - eyeY;
  player.yaw = Math.atan2(-dx, -dz);
  player.pitch = Math.atan2(dy, Math.hypot(dx, dz));
}

export function setupShot(name, game) {
  game.shotMode = true;
  const player = game.player;

  if (name === 'title') {
    const world = game.world;
    game.setState('title');
    game.tide.time = 14;
    game.tide.level = 5.4;
    game.ocean.setLevel(5.4);
    const hut = world.hut ?? { x: 36, z: 26, platformY: 14 };
    game.titleCamera = {
      pos: { x: hut.x + 20, y: 20.5, z: hut.z + 22 },
      look: { x: hut.x - 2, y: 10.5, z: hut.z - 2 },
    };
    game.hud.toast('');
    return;
  }

  if (name === 'play') {
    game.startRun(false);
    const world = game.world;
    game.tide.time = 6;
    game.tide.level = WORLD.seaLow;
    game.ocean.setLevel(WORLD.seaLow);
    game.hud.screen('playing');

    // Find a dry beach shelf near the home island, face the sea, and leave one pearl glinting at arm's length.
    let spot = null;
    for (let radius = 4; radius < 26 && !spot; radius++) {
      for (let a = 0; a < 20 && !spot; a++) {
        const ang = (a / 20) * Math.PI * 2;
        const x = Math.floor(world.spawn.x + Math.cos(ang) * radius);
        const z = Math.floor(world.spawn.z + Math.sin(ang) * radius);
        const top = world.columnTop(x, z);
        if (top >= 6 && top <= 7 && world.get(x, top, z) === BLOCK.SAND) spot = { x, z, top };
      }
    }
    if (!spot) {
      const x = Math.floor(world.spawn.x) + 3;
      const z = Math.floor(world.spawn.z) + 1;
      spot = { x, z, top: world.columnTop(x, z) };
    }
    player.position.set(spot.x + 0.5, spot.top + 1.02, spot.z + 0.5);
    player.velocity.set(0, 0, 0);

    // Put the pearl in an open low pool that the player can actually see: scan rings around the player and keep
    // only targets whose centre passes a voxel line-of-sight raycast, preferring water beyond the pearl.
    const eye = { x: spot.x + 0.5, y: spot.top + 1.02 + 1.58, z: spot.z + 0.5 };
    let target = null;
    let bestScore = -Infinity;
    for (let a = 0; a < 32; a++) {
      const ang = (a / 32) * Math.PI * 2;
      const dx = Math.cos(ang);
      const dz = Math.sin(ang);
      for (let dist = 3; dist <= 6; dist++) {
        const tx = Math.floor(spot.x + 0.5 + dx * dist);
        const tz = Math.floor(spot.z + 0.5 + dz * dist);
        const top = world.columnTop(tx, tz);
        if (top < 3 || top > spot.top) continue;
        const ground = world.get(tx, top, tz);
        if (ground !== BLOCK.SAND && ground !== BLOCK.ROCK && ground !== BLOCK.CORAL) continue;
        if (world.get(tx, top + 1, tz) !== BLOCK.AIR) continue;
        const qx = tx + 0.5;
        const qy = top + 1.5;
        const qz = tz + 0.5;
        const vx = qx - eye.x;
        const vy = qy - eye.y;
        const vz = qz - eye.z;
        const length = Math.hypot(vx, vy, vz);
        if (length < 2.5) continue;
        if (world.raycast(eye, { x: vx / length, y: vy / length, z: vz / length }, length - 0.4)) continue;
        let water = 0;
        for (let k = 2; k <= 10; k += 2) {
          const wx = Math.floor(qx + dx * k);
          const wz = Math.floor(qz + dz * k);
          if (wx > 1 && wx < world.size - 1 && wz > 1 && wz < world.size - 1 && world.columnTop(wx, wz) < WORLD.seaLow) water++;
        }
        const score = water * 3 + (spot.top - top) + (6 - dist) * 0.2;
        if (score > bestScore) {
          bestScore = score;
          target = { x: tx, z: tz, top };
        }
      }
    }
    if (!target) target = { x: spot.x - 3, z: spot.z - 4, top: world.columnTop(spot.x - 3, spot.z - 4) };
    const pearly = target.top + 1;
    world.placeScenePearl(target.x, pearly, target.z);
    game.effects.setPearls(world.pearls);
    game.effects.pulsePearl(target.x, pearly, target.z);
    faceTowards(player, { x: target.x + 0.5, y: pearly + 0.5, z: target.z + 0.5 });
    player.pitch = Math.min(-0.08, player.pitch + 0.06);
    game.pearls = 0;
    game.inventory = { ...START_STOCK };
    game.selected = 0;
    game.cameraOverride = null;
    return;
  }

  if (name === 'tide') {
    game.startRun(false);
    const world = game.world;
    const hut = world.hut ?? { x: 36, z: 26, platformY: 14 };
    game.tide.time = 84;
    game.tide.level = WORLD.seaHigh - 0.15;
    game.ocean.setLevel(WORLD.seaHigh - 0.15);
    // Let the flood eat the low shore for a while so the screenshot shows the tide's work.
    for (let i = 0; i < 26; i++) world.update(0.5, WORLD.seaHigh);
    game.mesher.buildAll();
    player.position.set(hut.x + 0.5, hut.platformY + 1.02, hut.z + 0.5);
    player.velocity.set(0, 0, 0);
    player.yaw = 0.7;
    player.pitch = -0.12;
    game.cameraOverride = {
      pos: { x: hut.x + 16, y: hut.platformY + 5.5, z: hut.z + 16 },
      look: { x: hut.x, y: hut.platformY + 1.6, z: hut.z },
    };
    game.pearls = 2;
    game.hud.screen('playing');
    game.hud.toast('The flood is here. Sand and soil will not hold.', 3.2);
    // Let the staged frame open at full foam and full golden light instead of easing in.
    game.effects.updateFoam(1, world, WORLD.seaHigh, 1);
    return;
  }

  if (name === 'win') {
    game.startRun(false);
    game.tide.time = 196;
    game.tide.info = game.tide.describe();
    game.tide.level = 10.6;
    game.ocean.setLevel(10.6);
    game.elapsed = 161;
    game.pearls = 6;
    game.inventory = { ...START_STOCK };
    game.win();
    return;
  }

  if (name === 'lose') {
    game.startRun(false);
    game.lose('drowned');
  }
}
