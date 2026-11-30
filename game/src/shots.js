// The screenshot scenes behind ?shot=day|night|shelter|title. Each one plays
// the real rules forward from a fresh world (seed 1) with a scripted
// autopilot — walking, gathering, crafting, eating — then stages the final
// frame, so every screenshot is what a short game really looks like and the
// same seed always gives the same frame.

import { STEP, DAY_SECONDS } from './config.js';
import { createWorld, resetWorld, stepWorld, canAfford, CYCLE_SECONDS } from './world.js';
import { SCREEN_TITLE, SCREEN_PLAY } from './render.js';

/** An input-shaped object the autopilot steers one step at a time. */
function pilotInput() {
  const keys = new Set();
  return {
    keys,
    held: (name) => keys.has(name),
    consumeClick: () => null,
    mouseDown: false,
    set(names) {
      keys.clear();
      for (const name of names) keys.add(name);
    },
  };
}

function nearestNodeOf(world, kinds) {
  const p = world.player;
  let best = null;
  let bestDist = Infinity;
  for (const node of world.nodes) {
    if (!node.alive || !kinds.includes(node.kind)) continue;
    const d = Math.hypot(node.x - p.x, node.y - p.y);
    if (d < bestDist) { best = node; bestDist = d; }
  }
  return best;
}

function hasStructure(world, kind) {
  return world.structures.some((s) => s.kind === kind);
}

/**
 * One autopilot decision: gather what the build still needs, craft the moment
 * it is affordable, eat when hungry, and stand by the fire once night falls.
 * Returns the key names to hold this step.
 */
export function autopilotKeys(world) {
  const p = world.player;
  const inv = world.inv;
  const night = (world.time % CYCLE_SECONDS) >= DAY_SECONDS;
  if (night) {
    const fire = world.structures.find((s) => s.kind === 'campfire');
    if (fire) {
      const d = Math.hypot(fire.x - p.x, fire.y - p.y);
      if (p.hunger < 55 && (inv.berry > 0 || inv.meat > 0)) return ['eat'];
      if (d > 60) return moveToward(world, fire.x, fire.y);
      const wolf = world.wolves[0];
      if (wolf && Math.hypot(wolf.x - p.x, wolf.y - p.y) < 90) return ['action'];
      return [];
    }
  }
  if (!hasStructure(world, 'campfire') && canAfford(world, 'campfire')) return ['craft1'];
  if (!hasStructure(world, 'shelter') && canAfford(world, 'shelter')) return ['craft3'];
  if (!p.lantern && canAfford(world, 'torch')) return ['craft2'];
  if (p.hunger < 55 && (inv.berry > 0 || inv.meat > 0)) return ['eat'];
  let target = null;
  if (inv.wood < 14) target = nearestNodeOf(world, ['tree']);
  else if (inv.stone < 8) target = nearestNodeOf(world, ['rock']);
  else if (inv.fiber < 6) target = nearestNodeOf(world, ['grass']);
  else if (inv.berry < 8) target = nearestNodeOf(world, ['bush']);
  else target = nearestNodeOf(world, ['tree', 'bush']);
  if (!target) return [];
  const d = Math.hypot(target.x - p.x, target.y - p.y);
  if (d < 72) return ['action'];
  return moveToward(world, target.x, target.y);
}

function moveToward(world, x, y) {
  const p = world.player;
  const dx = x - p.x;
  const dy = y - p.y;
  const keys = [];
  if (dy < -12) keys.push('up');
  if (dy > 12) keys.push('down');
  if (dx < -12) keys.push('left');
  if (dx > 12) keys.push('right');
  return keys;
}

/** Run the autopilot for up to `seconds`, or until `done(world)` is true. */
export function runAutopilot(world, seconds, done) {
  const input = pilotInput();
  const steps = Math.floor(seconds / STEP);
  for (let i = 0; i < steps; i += 1) {
    if (world.status !== 'play') break;
    if (done && done(world)) break;
    input.set(autopilotKeys(world));
    stepWorld(world, input, STEP);
  }
}

function cleanStage(world) {
  world.sfx.length = 0;
  world.toasts.length = 0;
  world.floaters.length = 0;
  world.particles.length = 0;
}

function nearestCampfire(world) {
  return world.structures.find((s) => s.kind === 'campfire');
}

function placeByFire(world, fire, dist) {
  const p = world.player;
  const angle = Math.PI * 0.35;
  p.x = fire.x + Math.cos(angle) * dist;
  p.y = fire.y + Math.sin(angle) * dist + 30;
}

/** Pull the shelter next to the campfire so one frame holds the whole camp. */
function pullShelterToFire(world, fire) {
  const shelter = world.structures.find((s) => s.kind === 'shelter');
  if (!shelter) return;
  shelter.x = Math.max(60, Math.min(2340, fire.x - 110));
  shelter.y = Math.max(60, Math.min(1540, fire.y - 45));
}

/**
 * Set `world` to the named scene (day, night, shelter or title) and return
 * the screen to draw over it.
 */
export function stageShot(name, world) {
  resetWorld(world);
  if (name !== 'day' && name !== 'night' && name !== 'shelter') {
    world.time = 40;
    world.status = 'title';
    cleanStage(world);
    return SCREEN_TITLE;
  }
  world.status = 'play';
  if (name === 'day') {
    runAutopilot(world, 130, (w) => hasStructure(w, 'campfire') && hasStructure(w, 'shelter') && w.inv.wood >= 10);
    const fire = nearestCampfire(world);
    world.time = 55;
    if (fire) {
      pullShelterToFire(world, fire);
      let tree = null;
      let best = Infinity;
      for (const node of world.nodes) {
        if (!node.alive || node.kind !== 'tree') continue;
        const d = Math.hypot(node.x - fire.x, node.y - fire.y);
        if (d < best) { best = d; tree = node; }
      }
      if (tree) {
        const p = world.player;
        const dx = tree.x - fire.x;
        const dy = tree.y - fire.y;
        const len = Math.hypot(dx, dy) || 1;
        p.x = tree.x - (dx / len) * 62;
        p.y = tree.y - (dy / len) * 62;
        p.facing = Math.atan2(tree.y - p.y, tree.x - p.x);
        p.swingT = 0.17;
      }
    }
    cleanStage(world);
    return SCREEN_PLAY;
  }
  if (name === 'night') {
    runAutopilot(world, 130, (w) => hasStructure(w, 'campfire') && w.inv.stone >= 4 && w.inv.fiber >= 2);
    const fire = nearestCampfire(world);
    world.time = DAY_SECONDS + 25;
    world.nightSpawned = 1;
    if (fire) {
      placeByFire(world, fire, 55);
      world.player.lantern = true;
      world.wolves.length = 0;
      for (let i = 0; i < 3; i += 1) {
        const angle = (i / 3) * Math.PI * 2 + 0.6;
        world.wolves.push({
          x: fire.x + Math.cos(angle) * 175,
          y: fire.y + Math.sin(angle) * 175,
          hp: 24, biteT: 0, circleAngle: angle, state: 'circle',
        });
      }
    }
    cleanStage(world);
    return SCREEN_PLAY;
  }
  // shelter: day 2, five seconds before dusk, rain falling, Ash by the fire.
  runAutopilot(world, 145, (w) => hasStructure(w, 'campfire') && hasStructure(w, 'shelter') && w.inv.fiber >= 2 && w.inv.berry >= 2);
  const fire = nearestCampfire(world);
  world.time = CYCLE_SECONDS + DAY_SECONDS - 5;
  world.nightSpawned = 1;
  world.rainPlan.push({ start: world.time - 1, end: world.time + 120 });
  world.rain = true;
  if (fire) {
    pullShelterToFire(world, fire);
    placeByFire(world, fire, 60);
  }
  world.player.swingT = 0;
  cleanStage(world);
  return SCREEN_PLAY;
}

export { createWorld };
