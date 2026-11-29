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
  const world = game.world;
  const player = game.player;

  if (name === 'title') {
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
    const px = spot.x - 3;
    const pz = spot.z - 4;
    const ptop = world.columnTop(px, pz);
    const pearlY = ptop + 1;
    world.placeScenePearl(px, pearlY, pz);
    // A second, brighter treat: a pearl on a coral shelf just offshore.
    faceTowards(player, { x: px + 0.5, y: pearlY + 0.3, z: pz + 0.5 });
    player.pitch = -0.22;
    game.pearls = 0;
    game.inventory = { ...START_STOCK };
    game.selected = 0;
    game.cameraOverride = null;
    return;
  }

  if (name === 'tide') {
    game.startRun(false);
    const hut = world.hut ?? { x: 36, z: 26, platformY: 14 };
    game.tide.time = 84;
    game.tide.level = WORLD.seaHigh - 0.15;
    game.ocean.setLevel(WORLD.seaHigh - 0.15);
    // Let the flood eat the low shore for a while so the screenshot shows the tide's work.
    for (let i = 0; i < 26; i++) world.update(0.5, WORLD.seaHigh);
    game.mesher.rebuildAround(hut.x, hut.z);
    game.mesher.rebuildAround(world.spawn.x | 0, world.spawn.z | 0);
    game.mesher.buildAll();
    player.position.set(hut.x + 0.5, hut.platformY + 1.02, hut.z + 0.5);
    player.velocity.set(0, 0, 0);
    player.yaw = 0.7;
    player.pitch = -0.12;
    game.cameraOverride = {
      pos: { x: hut.x + 12.5, y: hut.platformY + 3.4, z: hut.z + 13.5 },
      look: { x: hut.x, y: hut.platformY + 2.2, z: hut.z },
    };
    game.pearls = 2;
    game.hud.screen('playing');
    return;
  }

  if (name === 'win') {
    game.startRun(false);
    game.tide.time = 70;
    game.tide.level = 10.6;
    game.ocean.setLevel(10.6);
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
