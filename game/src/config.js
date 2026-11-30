// Emberfall Vale — every tuning number and colour in one place.
// The vale is a fixed 2400x1600 logical world; the renderer scales it to the
// window, so no rule below depends on the screen size.

export const WORLD = { width: 2400, height: 1600 };

/** The simulation's fixed step, in seconds: 60 updates a second whatever the display's rate. */
export const STEP = 1 / 60;

/** A full day is 150 s of light and 90 s of dark; survive 5 nights to win. */
export const DAY_SECONDS = 150;
export const NIGHT_SECONDS = 90;
export const NIGHTS_TO_WIN = 5;

export const PLAYER = {
  radius: 15,
  speed: 215,
  maxHealth: 100,
  maxHunger: 100,
  swingReach: 78,
  swingArc: 1.9,
  swingSeconds: 0.34,
  swingDamage: 12,
  gatherRange: 84,
  healByFire: 2.2,
  healByShelter: 4.5,
};

/** Hunger falls this fast (points per second); empty hunger eats health instead. */
export const HUNGER = { day: 0.22, night: 0.3, starveDamage: 2.5 };
/** Cold at night, away from fire or shelter; rain makes it bite harder. */
export const COLD = { drain: 1.4, rainDrain: 2.6 };

/** What each node gives, and how many hits it takes. */
export const NODE = {
  tree: { hits: 3, yield: { wood: 3 }, regrow: 90 },
  rock: { hits: 3, yield: { stone: 2 }, regrow: 120 },
  bush: { hits: 3, yield: { berry: 1 }, regrow: 45 },
  grass: { hits: 1, yield: { fiber: 2 }, regrow: 35 },
};

export const CRAFT = {
  campfire: { wood: 3, stone: 2, light: 150, heal: true },
  torch: { wood: 1, fiber: 1, light: 110 },
  shelter: { wood: 5, fiber: 3, light: 90, heal: true },
};

/** Wolves: 2 on night 1, +1 every other night, at most 5. */
export const WOLF = {
  radius: 17,
  health: 24,
  speed: 168,
  bite: 8,
  biteCooldown: 1.1,
  circleRadius: 165,
  meatDrop: 3,
};

export const FOOD = {
  berry: { hunger: 16, health: 2 },
  meat: { hunger: 34, health: 6 },
};

/** World population for a fresh seed-1 vale. */
export const POPULATION = { trees: 46, rocks: 26, bushes: 24, grass: 60 };

export const PALETTE = {
  ground: '#4a6b35',
  groundDark: '#3d5a2c',
  dirt: '#6b5433',
  pond: '#2e5f7a',
  pondEdge: '#4a7d99',
  treeTrunk: '#5d3a22',
  treeLeaf: '#c65a1e',
  treeLeafHot: '#e88030',
  rock: '#8a8d94',
  rockDark: '#6e7178',
  berryBush: '#2f6b2a',
  berry: '#d43d5e',
  grassBlade: '#7fae4e',
  player: '#e8b64c',
  playerDark: '#8a5a2e',
  wolf: '#5a5f6e',
  wolfDark: '#3c404c',
  fire: '#ff9a2e',
  fireHot: '#ffd23e',
  night: '#0a1230',
  hudPanel: 'rgba(12, 16, 10, 0.72)',
  hudText: '#f4ead2',
  hudMuted: '#c9bd9c',
  toast: '#ffe9a8',
};

export const FONT = '"Trebuchet MS", "Segoe UI", system-ui, sans-serif';
