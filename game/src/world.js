// Emberfall Vale — the simulation. One fixed-step world: a seeded vale, a
// day/night clock, gathering and crafting, wolves at night, hunger and cold,
// and a win after five nights. Pure logic: it takes an input-like object with
// held(name) and consumeClick(), and pushes sound names into world.sfx and
// messages into world.toasts for the shell to play and show.

import {
  WORLD, DAY_SECONDS, NIGHT_SECONDS, NIGHTS_TO_WIN, PLAYER, HUNGER, COLD,
  NODE, CRAFT, WOLF, FOOD, POPULATION, STEP,
} from './config.js';
import { makeRng, randInt, randRange } from './random.js';

export const CYCLE_SECONDS = DAY_SECONDS + NIGHT_SECONDS;

/** The pond: an ellipse that blocks movement and holds no nodes. */
export const POND = { x: 1760, y: 1140, rx: 280, ry: 180 };

const PLAYER_START = { x: 1180, y: 760 };

export function isNight(world) {
  return (world.time % CYCLE_SECONDS) >= DAY_SECONDS;
}

export function dayNumber(world) {
  return Math.floor(world.time / CYCLE_SECONDS) + 1;
}

/** 0..1 through the current day (light) or night (dark). */
export function phaseProgress(world) {
  const t = world.time % CYCLE_SECONDS;
  return t < DAY_SECONDS ? t / DAY_SECONDS : (t - DAY_SECONDS) / NIGHT_SECONDS;
}

function inPond(x, y, margin) {
  const dx = (x - POND.x) / (POND.rx + margin);
  const dy = (y - POND.y) / (POND.ry + margin);
  return dx * dx + dy * dy < 1;
}

function clampWorld(x, y, radius) {
  return {
    x: Math.max(radius, Math.min(WORLD.width - radius, x)),
    y: Math.max(radius, Math.min(WORLD.height - radius, y)),
  };
}

/** Scatter one node kind across the vale, clear of the pond and each other. */
function scatterNodes(rng, kind, count, placed) {
  const nodes = [];
  for (let n = 0; n < count; n += 1) {
    let node = null;
    for (let attempt = 0; attempt < 60 && !node; attempt += 1) {
      const x = randRange(rng, 90, WORLD.width - 90);
      const y = randRange(rng, 90, WORLD.height - 90);
      if (inPond(x, y, 50)) continue;
      if (Math.hypot(x - PLAYER_START.x, y - PLAYER_START.y) < 150) continue;
      let clear = true;
      for (const other of placed) {
        if (Math.hypot(x - other.x, y - other.y) < 58) { clear = false; break; }
      }
      if (!clear) continue;
      node = {
        kind, x, y,
        hitsLeft: NODE[kind].hits,
        maxHits: NODE[kind].hits,
        alive: true,
        regrowT: 0,
        sway: rng() * Math.PI * 2,
        size: randRange(rng, 0.85, 1.2),
      };
    }
    if (node) {
      nodes.push(node);
      placed.push(node);
    }
  }
  return nodes;
}

export function createWorld(seed = 1) {
  const rng = makeRng(seed);
  const placed = [];
  const nodes = [
    ...scatterNodes(rng, 'tree', POPULATION.trees, placed),
    ...scatterNodes(rng, 'rock', POPULATION.rocks, placed),
    ...scatterNodes(rng, 'bush', POPULATION.bushes, placed),
    ...scatterNodes(rng, 'grass', POPULATION.grass, placed),
  ];
  // The rain schedule is drawn from the same seed, so every run matches.
  const rainPlan = [];
  let at = randRange(rng, 45, 110);
  while (at < CYCLE_SECONDS * NIGHTS_TO_WIN) {
    rainPlan.push({ start: at, end: at + randRange(rng, 22, 55) });
    at += randRange(rng, 90, 190);
  }
  return {
    seed,
    rng,
    time: 0,
    status: 'title',
    deathCause: null,
    player: {
      x: PLAYER_START.x, y: PLAYER_START.y,
      hp: PLAYER.maxHealth, hunger: PLAYER.maxHunger,
      facing: -Math.PI / 2, swingT: 0, swingHit: false,
      lantern: false, moving: false,
    },
    inv: { wood: 0, stone: 0, berry: 0, fiber: 0, meat: 0 },
    nodes,
    structures: [],
    wolves: [],
    particles: [],
    floaters: [],
    toasts: [],
    sfx: [],
    rainPlan,
    rain: false,
    nightSpawned: 0,
    crackleT: 0,
    stats: { gathered: 0, crafted: 0, slain: 0, eaten: 0 },
  };
}

export function resetWorld(world) {
  const fresh = createWorld(world.seed);
  for (const key of Object.keys(fresh)) world[key] = fresh[key];
}

function toast(world, text) {
  world.toasts.push({ text, ttl: 3.2 });
  if (world.toasts.length > 4) world.toasts.shift();
}

function floater(world, x, y, text, color) {
  world.floaters.push({ x, y, text, color: color || '#ffe9a8', ttl: 1.1 });
}

function burst(world, x, y, color, count, speed) {
  for (let i = 0; i < count; i += 1) {
    const angle = world.rng() * Math.PI * 2;
    const v = randRange(world.rng, speed * 0.4, speed);
    world.particles.push({
      x, y, vx: Math.cos(angle) * v, vy: Math.sin(angle) * v - 30,
      life: 0, maxLife: randRange(world.rng, 0.3, 0.7), color, size: randRange(world.rng, 2, 4.5),
    });
  }
}

function giveYield(world, node) {
  const spec = NODE[node.kind];
  const inv = world.inv;
  if (node.kind === 'tree') { inv.wood += 1; floater(world, node.x, node.y - 30, '+1 Wood', '#e8b64c'); }
  if (node.kind === 'rock') {
    if (node.hitsLeft === 2 || node.hitsLeft === 0) { inv.stone += 1; floater(world, node.x, node.y - 30, '+1 Stone', '#c9ccd4'); }
  }
  if (node.kind === 'bush') { inv.berry += 1; floater(world, node.x, node.y - 30, '+1 Berry', '#e86a8a'); }
  if (node.kind === 'grass') { inv.fiber += 2; floater(world, node.x, node.y - 20, '+2 Fiber', '#a8d878'); }
  world.stats.gathered += 1;
  return spec;
}

function nearestNode(world, x, y, maxDist) {
  let best = null;
  let bestDist = maxDist;
  for (const node of world.nodes) {
    if (!node.alive) continue;
    const d = Math.hypot(node.x - x, node.y - y);
    if (d < bestDist) { best = node; bestDist = d; }
  }
  return best;
}

function nearestWolf(world, x, y, maxDist) {
  let best = null;
  let bestDist = maxDist;
  for (const wolf of world.wolves) {
    const d = Math.hypot(wolf.x - x, wolf.y - y);
    if (d < bestDist) { best = wolf; bestDist = d; }
  }
  return best;
}

function nearestFire(world, x, y) {
  let best = null;
  let bestDist = Infinity;
  for (const s of world.structures) {
    if (s.kind !== 'campfire') continue;
    const d = Math.hypot(s.x - x, s.y - y);
    if (d < bestDist) { best = s; bestDist = d; }
  }
  return best ? { structure: best, dist: bestDist } : null;
}

function nearShelter(world, x, y) {
  for (const s of world.structures) {
    if (s.kind === 'shelter' && Math.hypot(s.x - x, s.y - y) < CRAFT.shelter.light + 40) return true;
  }
  return false;
}

/** The player's hatchet swing: a wolf in reach and arc first, else a node. */
function swing(world) {
  const p = world.player;
  p.swingT = PLAYER.swingSeconds;
  p.swingHit = false;
  const wolf = nearestWolf(world, p.x, p.y, PLAYER.swingReach + WOLF.radius);
  if (wolf) {
    const angle = Math.atan2(wolf.y - p.y, wolf.x - p.x);
    let diff = Math.abs(angle - p.facing);
    if (diff > Math.PI) diff = Math.PI * 2 - diff;
    if (diff < PLAYER.swingArc) {
      wolf.hp -= PLAYER.swingDamage;
      p.swingHit = true;
      world.sfx.push('chop');
      burst(world, wolf.x, wolf.y, '#ff5a4a', 8, 120);
      floater(world, wolf.x, wolf.y - 26, `-${PLAYER.swingDamage}`, '#ff8a7a');
      if (wolf.hp <= 0) {
        world.wolves.splice(world.wolves.indexOf(wolf), 1);
        world.inv.meat += WOLF.meatDrop;
        world.stats.slain += 1;
        world.sfx.push('wolfDie');
        floater(world, wolf.x, wolf.y - 40, `+${WOLF.meatDrop} Meat`, '#e8a87a');
        burst(world, wolf.x, wolf.y, '#8a8f9e', 14, 160);
      }
      return;
    }
  }
  const node = nearestNode(world, p.x, p.y, PLAYER.gatherRange);
  if (node) {
    p.facing = Math.atan2(node.y - p.y, node.x - p.x);
    node.hitsLeft -= 1;
    p.swingHit = true;
    world.sfx.push(node.kind === 'tree' || node.kind === 'rock' ? 'chop' : 'pickup');
    burst(world, node.x, node.y - 10, '#d8c890', 6, 90);
    giveYield(world, node);
    if (node.hitsLeft <= 0) {
      node.alive = false;
      node.regrowT = NODE[node.kind].regrow;
    }
    return;
  }
  world.sfx.push('chop');
}

export function canAfford(world, kind) {
  const cost = CRAFT[kind];
  return Object.entries(cost).every(([item, amount]) => {
    if (item === 'light' || item === 'heal') return true;
    return world.inv[item] >= amount;
  });
}

export function craft(world, kind) {
  if (kind === 'torch') {
    if (world.player.lantern) { toast(world, 'Torch already lit'); return false; }
    if (!canAfford(world, 'torch')) { toast(world, 'Need 1 wood + 1 fiber for a torch'); world.sfx.push('deny'); return false; }
    world.inv.wood -= CRAFT.torch.wood;
    world.inv.fiber -= CRAFT.torch.fiber;
    world.player.lantern = true;
    world.stats.crafted += 1;
    world.sfx.push('craft');
    toast(world, 'Torch lit — the dark keeps its distance');
    return true;
  }
  const cost = CRAFT[kind];
  if (!canAfford(world, kind)) {
    const need = Object.entries(cost)
      .filter(([item]) => item !== 'light' && item !== 'heal')
      .map(([item, amount]) => `${amount} ${item}`)
      .join(' + ');
    toast(world, `Need ${need} for a ${kind}`);
    world.sfx.push('deny');
    return false;
  }
  for (const [item, amount] of Object.entries(cost)) {
    if (item === 'light' || item === 'heal') continue;
    world.inv[item] -= amount;
  }
  const p = world.player;
  const at = clampWorld(p.x + Math.cos(p.facing) * 56, p.y + Math.sin(p.facing) * 56, 30);
  if (inPond(at.x, at.y, 30)) {
    toast(world, 'Too close to the pond — step back');
    for (const [item, amount] of Object.entries(cost)) {
      if (item === 'light' || item === 'heal') continue;
      world.inv[item] += amount;
    }
    world.sfx.push('deny');
    return false;
  }
  world.structures.push({ kind, x: at.x, y: at.y, builtAt: world.time });
  world.stats.crafted += 1;
  world.sfx.push('craft');
  burst(world, at.x, at.y, '#ffb84d', 16, 140);
  toast(world, kind === 'campfire' ? 'Campfire built — wolves fear its light' : 'Shelter raised — rest heals you faster');
  return true;
}

export function eatFood(world) {
  const p = world.player;
  if (p.hunger >= PLAYER.maxHunger && p.hp >= PLAYER.maxHealth) {
    toast(world, 'Already full and hale');
    return false;
  }
  if (world.inv.berry > 0) {
    world.inv.berry -= 1;
    p.hunger = Math.min(PLAYER.maxHunger, p.hunger + FOOD.berry.hunger);
    p.hp = Math.min(PLAYER.maxHealth, p.hp + FOOD.berry.health);
    world.stats.eaten += 1;
    world.sfx.push('eat');
    floater(world, p.x, p.y - 30, '+Berry', '#e86a8a');
    return true;
  }
  if (world.inv.meat > 0) {
    world.inv.meat -= 1;
    p.hunger = Math.min(PLAYER.maxHunger, p.hunger + FOOD.meat.hunger);
    p.hp = Math.min(PLAYER.maxHealth, p.hp + FOOD.meat.health);
    world.stats.eaten += 1;
    world.sfx.push('eat');
    floater(world, p.x, p.y - 30, '+Meat', '#e8a87a');
    return true;
  }
  toast(world, 'Nothing to eat — pick berries');
  world.sfx.push('deny');
  return false;
}

function spawnWolves(world) {
  const night = dayNumber(world);
  const count = Math.min(5, 2 + Math.floor((night - 1) / 2));
  for (let i = 0; i < count; i += 1) {
    const angle = world.rng() * Math.PI * 2;
    const dist = randRange(world.rng, 520, 760);
    const at = clampWorld(
      world.player.x + Math.cos(angle) * dist,
      world.player.y + Math.sin(angle) * dist,
      40,
    );
    world.wolves.push({
      x: at.x, y: at.y, hp: WOLF.health, biteT: 0,
      circleAngle: world.rng() * Math.PI * 2, state: 'chase',
    });
  }
  world.nightSpawned = night;
  world.sfx.push('howl');
  toast(world, `Night ${night} — wolves hunt in the dark`);
}

function stepWolves(world, dt) {
  const p = world.player;
  const fire = nearestFire(world, p.x, p.y);
  const playerSafe = fire && fire.dist < CRAFT.campfire.light;
  for (const wolf of world.wolves) {
    wolf.biteT = Math.max(0, wolf.biteT - dt);
    let tx;
    let ty;
    let speed = WOLF.speed;
    if (playerSafe && fire) {
      // Circle the firelight, snarling, never stepping into it.
      wolf.state = 'circle';
      wolf.circleAngle += dt * 0.45;
      tx = fire.structure.x + Math.cos(wolf.circleAngle) * WOLF.circleRadius;
      ty = fire.structure.y + Math.sin(wolf.circleAngle) * WOLF.circleRadius;
      speed = WOLF.speed * 0.62;
    } else {
      wolf.state = 'chase';
      tx = p.x;
      ty = p.y;
    }
    const dx = tx - wolf.x;
    const dy = ty - wolf.y;
    const d = Math.hypot(dx, dy);
    if (d > 4) {
      wolf.x += (dx / d) * speed * dt;
      wolf.y += (dy / d) * speed * dt;
    }
    const pd = Math.hypot(p.x - wolf.x, p.y - wolf.y);
    if (wolf.state === 'chase' && pd < PLAYER.radius + WOLF.radius + 6 && wolf.biteT <= 0) {
      wolf.biteT = WOLF.biteCooldown;
      p.hp -= WOLF.bite;
      world.sfx.push('hurt');
      burst(world, p.x, p.y, '#ff5a4a', 10, 130);
      floater(world, p.x, p.y - 32, `-${WOLF.bite}`, '#ff8a7a');
      if (p.hp <= 0) {
        p.hp = 0;
        world.status = 'lost';
        world.deathCause = 'wolves';
        world.sfx.push('lose');
      }
    }
  }
}

function stepPlayer(world, input, dt) {
  const p = world.player;
  let mx = 0;
  let my = 0;
  if (input.held('up')) my -= 1;
  if (input.held('down')) my += 1;
  if (input.held('left')) mx -= 1;
  if (input.held('right')) mx += 1;
  p.moving = mx !== 0 || my !== 0;
  if (p.moving) {
    const len = Math.hypot(mx, my);
    mx /= len;
    my /= len;
    p.facing = Math.atan2(my, mx);
    const nx = p.x + mx * PLAYER.speed * dt;
    const ny = p.y + my * PLAYER.speed * dt;
    // The pond blocks movement; slide along its edge instead of sticking.
    if (!inPond(nx, p.y, PLAYER.radius)) p.x = nx;
    if (!inPond(p.x, ny, PLAYER.radius)) p.y = ny;
    const at = clampWorld(p.x, p.y, PLAYER.radius + 4);
    p.x = at.x;
    p.y = at.y;
  }
  p.swingT = Math.max(0, p.swingT - dt);

  const click = input.consumeClick ? input.consumeClick() : null;
  if (click) p.facing = Math.atan2(click.y - p.y, click.x - p.x);
  if ((click || input.held('action') || input.mouseDown) && p.swingT <= 0) swing(world);
  // Eating and crafting fire once per press, not once per step while held.
  const prev = world._prevKeys || (world._prevKeys = { eat: false, craft1: false, craft2: false, craft3: false });
  if (input.held('eat') && !prev.eat) eatFood(world);
  if (input.held('craft1') && !prev.craft1) craft(world, 'campfire');
  if (input.held('craft2') && !prev.craft2) craft(world, 'torch');
  if (input.held('craft3') && !prev.craft3) craft(world, 'shelter');
  prev.eat = input.held('eat');
  prev.craft1 = input.held('craft1');
  prev.craft2 = input.held('craft2');
  prev.craft3 = input.held('craft3');
}

/** Advance the world one fixed step. No-ops unless status is 'play'. */
export function stepWorld(world, input, dt = STEP) {
  if (world.status !== 'play') return;
  world.time += dt;
  const p = world.player;
  const night = isNight(world);
  const day = dayNumber(world);

  // Rain follows the seeded plan.
  world.rain = world.rainPlan.some((slot) => world.time >= slot.start && world.time < slot.end);

  // Dusk: the wolves arrive. Dawn: the survivors are counted, the pack leaves.
  if (night && world.nightSpawned !== day) spawnWolves(world);
  if (!night && world.wolves.length > 0 && world.time % CYCLE_SECONDS < dt) {
    world.wolves.length = 0;
    toast(world, `Dawn of day ${day} — you lived through the night`);
  }

  // Hunger, cold and healing.
  p.hunger = Math.max(0, p.hunger - (night ? HUNGER.night : HUNGER.day) * dt);
  if (p.hunger <= 0) {
    p.hp -= HUNGER.starveDamage * dt;
    if (p.hp <= 0) {
      p.hp = 0;
      world.status = 'lost';
      world.deathCause = 'hunger';
      world.sfx.push('lose');
    }
  }
  if (night) {
    const fire = nearestFire(world, p.x, p.y);
    const sheltered = nearShelter(world, p.x, p.y);
    if (fire && fire.dist < CRAFT.campfire.light) {
      p.hp = Math.min(PLAYER.maxHealth, p.hp + PLAYER.healByFire * dt);
    } else if (sheltered) {
      p.hp = Math.min(PLAYER.maxHealth, p.hp + PLAYER.healByShelter * dt);
    } else {
      p.hp -= (world.rain ? COLD.rainDrain : COLD.drain) * dt;
      if (p.hp <= 0) {
        p.hp = 0;
        world.status = 'lost';
        world.deathCause = 'cold';
        world.sfx.push('lose');
      }
    }
  }

  // Campfire crackle and embers, about once a second per fire.
  world.crackleT -= dt;
  if (world.crackleT <= 0) {
    world.crackleT = 0.9;
    for (const s of world.structures) {
      if (s.kind !== 'campfire') continue;
      world.sfx.push('crackle');
      for (let i = 0; i < 2; i += 1) {
        world.particles.push({
          x: s.x + randRange(world.rng, -8, 8), y: s.y - 6,
          vx: randRange(world.rng, -6, 6), vy: randRange(world.rng, -55, -30),
          life: 0, maxLife: randRange(world.rng, 0.8, 1.6), color: '#ffb84d', size: randRange(world.rng, 1.5, 3),
        });
      }
    }
  }

  stepPlayer(world, input, dt);
  stepWolves(world, dt);

  // Nodes regrow so the vale never runs dry.
  for (const node of world.nodes) {
    if (!node.alive) {
      node.regrowT -= dt;
      if (node.regrowT <= 0) {
        node.alive = true;
        node.hitsLeft = node.maxHits;
      }
    }
  }

  // Particles and floating text age out.
  for (let i = world.particles.length - 1; i >= 0; i -= 1) {
    const pt = world.particles[i];
    pt.life += dt;
    pt.x += pt.vx * dt;
    pt.y += pt.vy * dt;
    if (pt.life >= pt.maxLife) world.particles.splice(i, 1);
  }
  for (let i = world.floaters.length - 1; i >= 0; i -= 1) {
    const f = world.floaters[i];
    f.ttl -= dt;
    f.y -= 26 * dt;
    if (f.ttl <= 0) world.floaters.splice(i, 1);
  }
  for (let i = world.toasts.length - 1; i >= 0; i -= 1) {
    world.toasts[i].ttl -= dt;
    if (world.toasts[i].ttl <= 0) world.toasts.splice(i, 1);
  }

  // Survived the fifth night: dawn of day six is the victory.
  if (world.time >= CYCLE_SECONDS * NIGHTS_TO_WIN) {
    world.status = 'won';
    world.sfx.push('win');
  }
}

/** How many nights the player has lived through (for the HUD objective). */
export function nightsSurvived(world) {
  return Math.min(NIGHTS_TO_WIN, Math.max(0, dayNumber(world) - 1));
}
