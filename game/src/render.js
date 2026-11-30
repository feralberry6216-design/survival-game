// Emberfall Vale — the renderer. One canvas, one camera, one pre-rendered
// terrain: the vale is painted once per seed into an offscreen canvas, then
// each frame draws the terrain, Y-sorted things, night light, rain, vignette
// and the HUD. All animation is driven by world.time, so a staged frame is
// the same on every run.

import { WORLD, PLAYER, CRAFT, WOLF, PALETTE, FONT, DAY_SECONDS } from './config.js';
import { CYCLE_SECONDS, POND, dayNumber, isNight, phaseProgress, nightsSurvived } from './world.js';
import { makeRng, randRange } from './random.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_OVER = 'over';
export const SCREEN_WIN = 'win';

const VIEW_W = 1280;
const VIEW_H = 800;

function hash(n) {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
}

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  const renderer = {
    canvas, ctx,
    terrain: null,
    terrainSeed: null,
    lightCanvas: document.createElement('canvas'),
    camX: 0,
    camY: 0,
    zoom: 1,
    viewW: VIEW_W,
    viewH: VIEW_H,
  };

  renderer.resize = function resize() {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = canvas.clientWidth || window.innerWidth;
    const h = canvas.clientHeight || window.innerHeight;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    renderer.dpr = dpr;
    renderer.viewW = w;
    renderer.viewH = h;
    renderer.zoom = Math.max(0.62, Math.min(w / VIEW_W, h / VIEW_H));
    renderer.lightCanvas.width = Math.round(w * dpr);
    renderer.lightCanvas.height = Math.round(h * dpr);
  };

  /** Paint the vale floor once per seed: mottled ground, dirt, the pond. */
  renderer.buildTerrain = function buildTerrain(world) {
    if (renderer.terrain && renderer.terrainSeed === world.seed) return;
    renderer.terrainSeed = world.seed;
    const rng = makeRng(world.seed * 7919 + 13);
    const off = document.createElement('canvas');
    off.width = WORLD.width;
    off.height = WORLD.height;
    const g = off.getContext('2d');
    g.fillStyle = PALETTE.ground;
    g.fillRect(0, 0, WORLD.width, WORLD.height);
    for (let i = 0; i < 2600; i += 1) {
      const x = rng() * WORLD.width;
      const y = rng() * WORLD.height;
      const r = randRange(rng, 14, 70);
      g.fillStyle = rng() < 0.5 ? PALETTE.groundDark : 'rgba(122, 158, 74, 0.5)';
      g.globalAlpha = randRange(rng, 0.12, 0.3);
      g.beginPath();
      g.arc(x, y, r, 0, Math.PI * 2);
      g.fill();
    }
    g.globalAlpha = 1;
    for (let i = 0; i < 46; i += 1) {
      const x = rng() * WORLD.width;
      const y = rng() * WORLD.height;
      g.fillStyle = PALETTE.dirt;
      g.globalAlpha = randRange(rng, 0.2, 0.45);
      g.beginPath();
      g.ellipse(x, y, randRange(rng, 40, 130), randRange(rng, 26, 70), rng() * Math.PI, 0, Math.PI * 2);
      g.fill();
    }
    g.globalAlpha = 1;
    // The pond, with a pale edge and a darker heart.
    g.fillStyle = PALETTE.pondEdge;
    g.beginPath();
    g.ellipse(POND.x, POND.y, POND.rx + 12, POND.ry + 12, 0, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = PALETTE.pond;
    g.beginPath();
    g.ellipse(POND.x, POND.y, POND.rx, POND.ry, 0, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = 'rgba(190, 225, 240, 0.35)';
    g.lineWidth = 3;
    g.beginPath();
    g.ellipse(POND.x, POND.y, POND.rx - 26, POND.ry - 18, 0, 0.4, 2.4);
    g.stroke();
    renderer.terrain = off;
  };

  renderer.toWorld = function toWorld(sx, sy) {
    return {
      x: renderer.camX + sx / renderer.zoom,
      y: renderer.camY + sy / renderer.zoom,
    };
  };

  function drawTree(g, node, t) {
    const sway = Math.sin(t * 1.3 + node.sway) * 3;
    const s = node.size;
    if (!node.alive) {
      g.fillStyle = '#4a3018';
      g.fillRect(node.x - 5 * s, node.y - 8 * s, 10 * s, 8 * s);
      g.fillStyle = '#7fae4e';
      g.beginPath();
      g.arc(node.x, node.y - 10 * s, 5 * s, 0, Math.PI * 2);
      g.fill();
      return;
    }
    g.fillStyle = PALETTE.treeTrunk;
    g.fillRect(node.x - 4 * s, node.y - 14 * s, 8 * s, 16 * s);
    const leaves = node.hitsLeft;
    g.fillStyle = PALETTE.treeLeaf;
    g.beginPath();
    g.arc(node.x + sway, node.y - 34 * s, 20 * s, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = PALETTE.treeLeafHot;
    g.beginPath();
    g.arc(node.x + sway - 12 * s, node.y - 24 * s, 13 * s, 0, Math.PI * 2);
    g.arc(node.x + sway + 12 * s, node.y - 26 * s, 12 * s, 0, Math.PI * 2);
    g.fill();
    if (leaves < 3) {
      g.fillStyle = 'rgba(60, 40, 20, 0.5)';
      g.beginPath();
      g.arc(node.x + sway, node.y - 34 * s, 20 * s, 0, Math.PI * 2);
      g.fill();
    }
    // Hit marks: the trunk cracks as it is chopped.
    if (leaves < 3) {
      g.strokeStyle = '#2e1c0c';
      g.lineWidth = 2;
      g.beginPath();
      g.moveTo(node.x - 4 * s, node.y - 12 * s);
      g.lineTo(node.x + 2 * s, node.y - 4 * s);
      g.stroke();
    }
  }

  function drawRock(g, node) {
    const s = node.size;
    if (!node.alive) {
      g.fillStyle = PALETTE.rockDark;
      g.beginPath();
      g.ellipse(node.x, node.y, 12 * s, 7 * s, 0, 0, Math.PI * 2);
      g.fill();
      return;
    }
    g.fillStyle = PALETTE.rockDark;
    g.beginPath();
    g.ellipse(node.x, node.y + 3, 22 * s, 15 * s, 0, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = PALETTE.rock;
    g.beginPath();
    g.moveTo(node.x - 20 * s, node.y + 6);
    g.lineTo(node.x - 8 * s, node.y - 18 * s);
    g.lineTo(node.x + 12 * s, node.y - 14 * s);
    g.lineTo(node.x + 20 * s, node.y + 6);
    g.closePath();
    g.fill();
    g.fillStyle = 'rgba(255,255,255,0.25)';
    g.beginPath();
    g.moveTo(node.x - 8 * s, node.y - 18 * s);
    g.lineTo(node.x + 2 * s, node.y - 16 * s);
    g.lineTo(node.x - 2 * s, node.y - 2 * s);
    g.closePath();
    g.fill();
  }

  function drawBush(g, node) {
    const s = node.size;
    if (!node.alive) {
      g.strokeStyle = '#2f6b2a';
      g.lineWidth = 3;
      for (let i = -1; i <= 1; i += 1) {
        g.beginPath();
        g.moveTo(node.x + i * 7 * s, node.y);
        g.lineTo(node.x + i * 9 * s, node.y - 10 * s);
        g.stroke();
      }
      return;
    }
    g.fillStyle = PALETTE.berryBush;
    g.beginPath();
    g.arc(node.x, node.y - 6 * s, 18 * s, 0, Math.PI * 2);
    g.arc(node.x - 12 * s, node.y, 12 * s, 0, Math.PI * 2);
    g.arc(node.x + 12 * s, node.y, 12 * s, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = PALETTE.berry;
    for (let i = 0; i < node.hitsLeft; i += 1) {
      const a = (i / 3) * Math.PI * 2 + 0.5;
      g.beginPath();
      g.arc(node.x + Math.cos(a) * 11 * s, node.y - 6 * s + Math.sin(a) * 8 * s, 4 * s, 0, Math.PI * 2);
      g.fill();
    }
  }

  function drawGrass(g, node, t) {
    const s = node.size;
    if (!node.alive) return;
    const sway = Math.sin(t * 2 + node.sway) * 2;
    g.strokeStyle = PALETTE.grassBlade;
    g.lineWidth = 2.5;
    for (let i = -2; i <= 2; i += 1) {
      g.beginPath();
      g.moveTo(node.x + i * 5 * s, node.y);
      g.quadraticCurveTo(node.x + i * 5 * s + sway, node.y - 10 * s, node.x + i * 6 * s + sway * 1.6, node.y - 16 * s);
      g.stroke();
    }
  }

  function drawCampfire(g, s, t) {
    const flick = Math.sin(t * 9 + s.x) * 0.5 + Math.sin(t * 13.7 + s.y) * 0.5;
    g.fillStyle = '#7a7d84';
    for (let i = 0; i < 6; i += 1) {
      const a = (i / 6) * Math.PI * 2;
      g.beginPath();
      g.arc(s.x + Math.cos(a) * 16, s.y + Math.sin(a) * 10, 5, 0, Math.PI * 2);
      g.fill();
    }
    g.strokeStyle = '#5d3a22';
    g.lineWidth = 5;
    g.beginPath();
    g.moveTo(s.x - 12, s.y + 2);
    g.lineTo(s.x + 12, s.y - 4);
    g.moveTo(s.x - 12, s.y - 4);
    g.lineTo(s.x + 12, s.y + 2);
    g.stroke();
    const h = 26 + flick * 4;
    g.fillStyle = PALETTE.fire;
    g.beginPath();
    g.moveTo(s.x - 11, s.y);
    g.quadraticCurveTo(s.x - 8, s.y - h, s.x, s.y - h - 8);
    g.quadraticCurveTo(s.x + 8, s.y - h, s.x + 11, s.y);
    g.closePath();
    g.fill();
    g.fillStyle = PALETTE.fireHot;
    g.beginPath();
    g.moveTo(s.x - 6, s.y);
    g.quadraticCurveTo(s.x - 4, s.y - h * 0.6, s.x, s.y - h * 0.6 - 4);
    g.quadraticCurveTo(s.x + 4, s.y - h * 0.6, s.x + 6, s.y);
    g.closePath();
    g.fill();
  }

  function drawShelter(g, s) {
    g.fillStyle = '#6b4a26';
    g.beginPath();
    g.moveTo(s.x - 34, s.y + 10);
    g.lineTo(s.x, s.y - 34);
    g.lineTo(s.x + 34, s.y + 10);
    g.closePath();
    g.fill();
    g.fillStyle = '#8a6238';
    g.beginPath();
    g.moveTo(s.x - 22, s.y + 10);
    g.lineTo(s.x, s.y - 22);
    g.lineTo(s.x + 22, s.y + 10);
    g.closePath();
    g.fill();
    g.fillStyle = '#2e1c0c';
    g.beginPath();
    g.moveTo(s.x - 10, s.y + 10);
    g.lineTo(s.x, s.y - 8);
    g.lineTo(s.x + 10, s.y + 10);
    g.closePath();
    g.fill();
    g.strokeStyle = '#4a3018';
    g.lineWidth = 3;
    g.beginPath();
    g.moveTo(s.x - 34, s.y + 10);
    g.lineTo(s.x + 34, s.y + 10);
    g.stroke();
  }

  function drawWolf(g, wolf, t, night) {
    const s = 1.15;
    const moving = wolf.state === 'chase';
    const bob = moving ? Math.sin(t * 10 + wolf.x) * 2 : Math.sin(t * 2 + wolf.x) * 1;
    const dir = wolf.state === 'chase' ? 1 : -1;
    g.save();
    g.translate(wolf.x, wolf.y + bob);
    g.fillStyle = PALETTE.wolf;
    g.beginPath();
    g.ellipse(0, 0, 24 * s, 13 * s, 0, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = PALETTE.wolfDark;
    g.beginPath();
    g.arc(20 * s * dir, -6 * s, 11 * s, 0, Math.PI * 2);
    g.fill();
    // Ears.
    g.beginPath();
    g.moveTo(14 * s * dir, -14 * s);
    g.lineTo(18 * s * dir, -24 * s);
    g.lineTo(23 * s * dir, -13 * s);
    g.closePath();
    g.fill();
    // Tail.
    g.strokeStyle = PALETTE.wolfDark;
    g.lineWidth = 5 * s;
    g.beginPath();
    g.moveTo(-22 * s, -2);
    g.quadraticCurveTo(-32 * s, -10 + bob, -30 * s, 2);
    g.stroke();
    // Legs.
    g.strokeStyle = PALETTE.wolfDark;
    g.lineWidth = 4 * s;
    const step = moving ? Math.sin(t * 12 + wolf.y) * 4 : 0;
    for (const lx of [-14, -6, 8, 16]) {
      g.beginPath();
      g.moveTo(lx * s, 8);
      g.lineTo(lx * s + step * (lx < 0 ? 1 : -1), 16);
      g.stroke();
    }
    // Eyes: red at night, amber by day.
    g.fillStyle = night ? '#ff3b30' : '#ffb84d';
    g.beginPath();
    g.arc(23 * s * dir, -8 * s, 2.6 * s, 0, Math.PI * 2);
    g.fill();
    g.restore();
    if (wolf.hp < WOLF.health) {
      const w = 40;
      g.fillStyle = 'rgba(0,0,0,0.5)';
      g.fillRect(wolf.x - w / 2, wolf.y - 34, w, 5);
      g.fillStyle = '#e5534b';
      g.fillRect(wolf.x - w / 2, wolf.y - 34, w * (wolf.hp / WOLF.health), 5);
    }
  }

  function drawPlayer(g, world, t) {
    const p = world.player;
    const s = 1.25;
    const bob = p.moving ? Math.sin(t * 11) * 2 : Math.sin(t * 2) * 1;
    g.save();
    g.translate(p.x, p.y + bob);
    // Shadow.
    g.fillStyle = 'rgba(0,0,0,0.3)';
    g.beginPath();
    g.ellipse(0, 14, 15 * s, 6 * s, 0, 0, Math.PI * 2);
    g.fill();
    // Cloak.
    g.fillStyle = PALETTE.playerDark;
    g.beginPath();
    g.moveTo(-13 * s, 12);
    g.quadraticCurveTo(-15 * s, -6, 0, -10);
    g.quadraticCurveTo(15 * s, -6, 13 * s, 12);
    g.closePath();
    g.fill();
    // Hood and face.
    g.fillStyle = PALETTE.player;
    g.beginPath();
    g.arc(0, -12 * s, 11 * s, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#f4ead2';
    const fx = Math.cos(p.facing) * 4;
    const fy = Math.sin(p.facing) * 4;
    g.beginPath();
    g.arc(fx, -12 * s + fy, 6.5 * s, 0, Math.PI * 2);
    g.fill();
    // Hatchet, raised mid-swing.
    const swingK = p.swingT > 0 ? 1 - p.swingT / 0.34 : 0;
    const armAngle = p.facing + (p.swingT > 0 ? -1.2 + swingK * 2.2 : 0.5);
    const hx = Math.cos(armAngle) * 20 * s;
    const hy = Math.sin(armAngle) * 20 * s - 4;
    g.strokeStyle = '#8a5a2e';
    g.lineWidth = 3.5;
    g.beginPath();
    g.moveTo(Math.cos(p.facing) * 10, -4);
    g.lineTo(hx, hy);
    g.stroke();
    g.fillStyle = '#c9ccd4';
    g.beginPath();
    g.arc(hx, hy, 6 * s, 0, Math.PI * 2);
    g.fill();
    // Lantern glow in hand when the torch is lit.
    if (p.lantern) {
      g.fillStyle = '#ffd23e';
      g.beginPath();
      g.arc(-Math.cos(p.facing) * 12, 2, 4.5, 0, Math.PI * 2);
      g.fill();
    }
    g.restore();
    if (p.swingT > 0) {
      g.strokeStyle = 'rgba(255, 233, 168, 0.75)';
      g.lineWidth = 4;
      g.beginPath();
      g.arc(p.x, p.y - 4, 44, p.facing - 1.1 + swingK * 1.6, p.facing + 0.4 + swingK * 1.6);
      g.stroke();
    }
  }

  function drawLighting(g, world) {
    const w = renderer.viewW;
    const h = renderer.viewH;
    const night = isNight(world);
    const t = world.time % CYCLE_SECONDS;
    let darkness = 0;
    if (night) {
      darkness = t < DAY_SECONDS + 12 ? (t - DAY_SECONDS) / 12 : 1;
      darkness = Math.min(1, darkness) * 0.82;
      if (t > CYCLE_SECONDS - 12) darkness *= (CYCLE_SECONDS - t) / 12;
    } else if (t > DAY_SECONDS - 12) {
      darkness = ((t - (DAY_SECONDS - 12)) / 12) * 0.35;
    }
    if (darkness <= 0.01) return;
    const lg = renderer.lightCanvas.getContext('2d');
    const dpr = renderer.dpr || 1;
    lg.setTransform(dpr, 0, 0, dpr, 0, 0);
    lg.globalCompositeOperation = 'source-over';
    lg.clearRect(0, 0, w, h);
    lg.fillStyle = `rgba(8, 12, 34, ${darkness})`;
    lg.fillRect(0, 0, w, h);
    lg.globalCompositeOperation = 'destination-out';
    const punch = (wx, wy, radius, strength) => {
      const sx = (wx - renderer.camX) * renderer.zoom;
      const sy = (wy - renderer.camY) * renderer.zoom;
      if (sx < -radius || sx > w + radius || sy < -radius || sy > h + radius) return;
      const r = radius * renderer.zoom;
      const grad = lg.createRadialGradient(sx, sy, 0, sx, sy, r);
      grad.addColorStop(0, `rgba(0,0,0,${strength})`);
      grad.addColorStop(0.7, `rgba(0,0,0,${strength * 0.55})`);
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      lg.fillStyle = grad;
      lg.beginPath();
      lg.arc(sx, sy, r, 0, Math.PI * 2);
      lg.fill();
    };
    for (const s of world.structures) {
      if (s.kind === 'campfire') punch(s.x, s.y - 8, CRAFT.campfire.light + 40, 0.96);
      if (s.kind === 'shelter') punch(s.x, s.y, CRAFT.shelter.light + 30, 0.8);
    }
    if (world.player.lantern) punch(world.player.x, world.player.y, 130, 0.9);
    punch(world.player.x, world.player.y, 70, 0.55);
    g.save();
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.drawImage(renderer.lightCanvas, 0, 0);
    g.restore();
  }

  function drawRain(g, world) {
    if (!world.rain) return;
    const w = renderer.viewW;
    const h = renderer.viewH;
    const t = world.time;
    g.strokeStyle = 'rgba(174, 194, 224, 0.4)';
    g.lineWidth = 1.5;
    g.beginPath();
    for (let i = 0; i < 90; i += 1) {
      const x = (hash(i * 3.7) * (w + 200) + t * 260) % (w + 200) - 100;
      const y = (hash(i * 9.1) * (h + 200) + t * 620) % (h + 200) - 100;
      g.moveTo(x, y);
      g.lineTo(x - 7, y + 22);
    }
    g.stroke();
  }

  function drawVignette(g) {
    const w = renderer.viewW;
    const h = renderer.viewH;
    const grad = g.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.36, w / 2, h / 2, Math.max(w, h) * 0.72);
    grad.addColorStop(0, 'rgba(0,0,0,0)');
    grad.addColorStop(1, 'rgba(0,0,0,0.34)');
    g.fillStyle = grad;
    g.fillRect(0, 0, w, h);
  }

  function bar(g, x, y, w, h, frac, fill, label, text) {
    g.fillStyle = 'rgba(0,0,0,0.55)';
    g.fillRect(x, y, w, h);
    g.fillStyle = fill;
    g.fillRect(x + 2, y + 2, (w - 4) * Math.max(0, Math.min(1, frac)), h - 4);
    g.strokeStyle = 'rgba(244,234,210,0.7)';
    g.lineWidth = 1.5;
    g.strokeRect(x, y, w, h);
    g.fillStyle = PALETTE.hudText;
    g.font = `bold 13px ${FONT}`;
    g.textAlign = 'left';
    g.textBaseline = 'middle';
    g.fillText(label, x + 8, y + h / 2 + 0.5);
    g.textAlign = 'right';
    g.fillText(text, x + w - 8, y + h / 2 + 0.5);
  }

  function drawHud(g, world) {
    const w = renderer.viewW;
    const h = renderer.viewH;
    const p = world.player;
    const night = isNight(world);
    const day = dayNumber(world);
    // Health and hunger, top left.
    bar(g, 16, 16, 250, 24, p.hp / PLAYER.maxHealth, p.hp > 30 ? '#7fae4e' : '#e5534b', 'HEALTH', `${Math.ceil(p.hp)}`);
    bar(g, 16, 46, 250, 24, p.hunger / PLAYER.maxHunger, '#e8a33d', 'HUNGER', `${Math.ceil(p.hunger)}`);
    // Objective, top centre.
    g.fillStyle = PALETTE.hudText;
    g.font = `bold 16px ${FONT}`;
    g.textAlign = 'center';
    g.textBaseline = 'alphabetic';
    const objective = world.status === 'play'
      ? (night ? `Night ${day} — stay by the fire` : `Day ${day} — gather before dark`)
      : '';
    g.fillText(objective, w / 2, 30);
    g.font = `13px ${FONT}`;
    g.fillStyle = PALETTE.hudMuted;
    g.fillText(`Survive 5 nights  •  ${nightsSurvived(world)} / 5 nights lived`, w / 2, 50);
    // Day dial, top right: a sun/moon arc with a dark cap (alpha 0.88, opaque enough to read).
    const cx = w - 52;
    const cy = 40;
    const r = 30;
    g.fillStyle = PALETTE.hudPanel;
    g.beginPath();
    g.arc(cx, cy, r + 8, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = 'rgba(244,234,210,0.7)';
    g.lineWidth = 1.5;
    g.stroke();
    const prog = phaseProgress(world);
    const angle = -Math.PI / 2 + prog * Math.PI;
    g.fillStyle = night ? '#dfe6ff' : '#ffd23e';
    g.beginPath();
    g.arc(cx + Math.cos(angle) * 18, cy + Math.sin(angle) * 18, 8, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = 'rgba(10, 18, 48, 0.88)';
    g.beginPath();
    g.arc(cx, cy, r, 0, Math.PI * 2);
    g.fill();
    g.save();
    g.beginPath();
    g.arc(cx, cy, r, 0, Math.PI * 2);
    g.clip();
    g.fillStyle = night ? '#16224d' : '#f7c948';
    g.beginPath();
    g.arc(cx, cy, r, Math.PI, Math.PI + prog * Math.PI);
    g.lineTo(cx, cy);
    g.closePath();
    g.fill();
    g.restore();
    g.fillStyle = PALETTE.hudText;
    g.font = `bold 13px ${FONT}`;
    g.textAlign = 'center';
    g.fillText(night ? `NIGHT ${day}` : `DAY ${day}`, cx, cy + r + 22);
    // Inventory, bottom left: five slots.
    const slots = [
      ['Wood', world.inv.wood, '#e8b64c'],
      ['Stone', world.inv.stone, '#c9ccd4'],
      ['Berry', world.inv.berry, '#e86a8a'],
      ['Fiber', world.inv.fiber, '#a8d878'],
      ['Meat', world.inv.meat, '#e8a87a'],
    ];
    const slotW = 74;
    const slotH = 52;
    const sy = h - slotH - 16;
    g.textAlign = 'center';
    slots.forEach(([name, count, color], i) => {
      const sx = 16 + i * (slotW + 8);
      g.fillStyle = PALETTE.hudPanel;
      g.fillRect(sx, sy, slotW, slotH);
      g.strokeStyle = 'rgba(244,234,210,0.45)';
      g.lineWidth = 1.5;
      g.strokeRect(sx, sy, slotW, slotH);
      g.fillStyle = color;
      g.beginPath();
      g.arc(sx + slotW / 2, sy + 17, 8, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = PALETTE.hudText;
      g.font = `bold 15px ${FONT}`;
      g.fillText(`${count}`, sx + slotW / 2, sy + 40);
      g.font = `11px ${FONT}`;
      g.fillStyle = PALETTE.hudMuted;
      g.fillText(name, sx + slotW / 2, sy + 50);
      void name;
    });
    // Craft hints, bottom right: light up when affordable.
    const crafts = [
      ['1', 'Campfire', '3 wood · 2 stone', world.structures.some((s) => s.kind === 'campfire') || (world.inv.wood >= 3 && world.inv.stone >= 2)],
      ['2', 'Torch', '1 wood · 1 fiber', world.player.lantern || (world.inv.wood >= 1 && world.inv.fiber >= 1)],
      ['3', 'Shelter', '5 wood · 3 fiber', world.structures.some((s) => s.kind === 'shelter') || (world.inv.wood >= 5 && world.inv.fiber >= 3)],
    ];
    g.textAlign = 'right';
    crafts.forEach(([key, name, cost, ok], i) => {
      const cy2 = h - 22 - i * 24;
      g.fillStyle = ok ? '#ffe9a8' : 'rgba(201,189,156,0.75)';
      g.font = `bold 14px ${FONT}`;
      g.fillText(`[${key}] ${name} — ${cost}`, w - 16, cy2);
    });
    g.font = `12px ${FONT}`;
    g.fillStyle = PALETTE.hudMuted;
    g.fillText('Q eat  •  Click / Space gather & fight  •  P pause  •  M mute', w - 16, h - 22 - 3 * 24 - 6);
    // Toasts, centre, under the objective.
    g.textAlign = 'center';
    world.toasts.forEach((toast, i) => {
      g.globalAlpha = Math.min(1, toast.ttl);
      g.fillStyle = PALETTE.toast;
      g.font = `bold 15px ${FONT}`;
      g.fillText(toast.text, w / 2, 84 + i * 22);
      g.globalAlpha = 1;
    });
    // Floating combat/gather text is drawn in world space; HUD done.
  }

  function drawFloaters(g) {
    // Called with the world transform already applied.
    return (world) => {
      g.textAlign = 'center';
      g.font = `bold 14px ${FONT}`;
      for (const f of world.floaters) {
        g.globalAlpha = Math.min(1, f.ttl * 1.4);
        g.fillStyle = f.color;
        g.fillText(f.text, f.x, f.y);
      }
      g.globalAlpha = 1;
    };
  }
  const floatersDrawer = drawFloaters(ctx);

  function overlay(g, title, lines, accent) {
    const w = renderer.viewW;
    const h = renderer.viewH;
    g.fillStyle = 'rgba(8, 10, 18, 0.72)';
    g.fillRect(0, 0, w, h);
    g.textAlign = 'center';
    g.fillStyle = accent || PALETTE.hudText;
    g.font = `bold 44px ${FONT}`;
    g.fillText(title, w / 2, h / 2 - 70);
    g.font = `17px ${FONT}`;
    g.fillStyle = PALETTE.hudText;
    lines.forEach((line, i) => g.fillText(line, w / 2, h / 2 - 28 + i * 26));
  }

  renderer.draw = function draw(world, screen) {
    const g = ctx;
    const dpr = renderer.dpr || 1;
    const t = world.time;
    renderer.buildTerrain(world);
    // Camera follows the player, clamped to the vale.
    const p = world.player;
    const vw = renderer.viewW / renderer.zoom;
    const vh = renderer.viewH / renderer.zoom;
    renderer.camX = Math.max(0, Math.min(WORLD.width - vw, p.x - vw / 2));
    renderer.camY = Math.max(0, Math.min(WORLD.height - vh, p.y - vh / 2));
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.fillStyle = '#1a2412';
    g.fillRect(0, 0, renderer.viewW, renderer.viewH);
    g.save();
    g.scale(renderer.zoom, renderer.zoom);
    g.translate(-renderer.camX, -renderer.camY);
    g.drawImage(renderer.terrain, 0, 0);
    // Y-sorted things: nodes, structures, wolves, the player.
    const drawables = [];
    for (const node of world.nodes) drawables.push({ y: node.y, fn: () => {
      if (node.kind === 'tree') drawTree(g, node, t);
      if (node.kind === 'rock') drawRock(g, node);
      if (node.kind === 'bush') drawBush(g, node);
      if (node.kind === 'grass') drawGrass(g, node, t);
    } });
    for (const s of world.structures) drawables.push({ y: s.y, fn: () => {
      if (s.kind === 'campfire') drawCampfire(g, s, t);
      else drawShelter(g, s);
    } });
    for (const wolf of world.wolves) drawables.push({ y: wolf.y, fn: () => drawWolf(g, wolf, t, isNight(world)) });
    drawables.push({ y: p.y, fn: () => drawPlayer(g, world, t) });
    drawables.sort((a, b) => a.y - b.y);
    for (const d of drawables) d.fn();
    // Particles.
    for (const pt of world.particles) {
      g.globalAlpha = Math.max(0, 1 - pt.life / pt.maxLife);
      g.fillStyle = pt.color;
      g.beginPath();
      g.arc(pt.x, pt.y, pt.size, 0, Math.PI * 2);
      g.fill();
    }
    g.globalAlpha = 1;
    floatersDrawer(world);
    g.restore();
    drawLighting(g, world);
    drawRain(g, world);
    drawVignette(g);
    if (screen === SCREEN_TITLE) {
      g.fillStyle = 'rgba(8, 10, 18, 0.55)';
      g.fillRect(0, 0, renderer.viewW, renderer.viewH);
      const w = renderer.viewW;
      const h = renderer.viewH;
      g.textAlign = 'center';
      g.fillStyle = '#ffb84d';
      g.font = `bold 58px ${FONT}`;
      g.fillText('EMBERFALL VALE', w / 2, h / 2 - 130);
      g.fillStyle = PALETTE.hudText;
      g.font = `20px ${FONT}`;
      g.fillText('Gather by day. Build a fire before dark. Survive five nights.', w / 2, h / 2 - 92);
      g.font = `16px ${FONT}`;
      g.fillStyle = PALETTE.hudMuted;
      const lines = [
        'WASD / arrows — walk      Click / Space — gather & fight      Q — eat',
        '1 — campfire (3 wood, 2 stone)      2 — torch (1 wood, 1 fiber)      3 — shelter (5 wood, 3 fiber)',
        'Wolves hunt at night and fear firelight. Hunger and cold will kill you just as surely.',
        'Chop ember trees, mine stone, pick berries, cut grass — the vale regrows, so it never runs dry.',
      ];
      lines.forEach((line, i) => g.fillText(line, w / 2, h / 2 - 40 + i * 26));
      g.fillStyle = '#ffe9a8';
      g.font = `bold 19px ${FONT}`;
      const pulse = 0.65 + Math.sin(t * 2.4) * 0.35;
      g.globalAlpha = pulse;
      g.fillText('Click or press Enter to begin', w / 2, h / 2 + 110);
      g.globalAlpha = 1;
    } else if (screen === SCREEN_PLAY || screen === SCREEN_OVER || screen === SCREEN_WIN) {
      drawHud(g, world);
      if (screen === SCREEN_OVER) {
        const cause = world.deathCause === 'wolves' ? 'The wolves took you in the dark.'
          : world.deathCause === 'hunger' ? 'Hunger hollowed you out.'
          : 'The cold night took you.';
        overlay(g, 'THE VALE CLAIMS YOU', [
          cause,
          `You lived ${nightsSurvived(world)} of 5 nights  •  gathered ${world.stats.gathered} times  •  felled ${world.stats.slain} wolves`,
          '',
          'Press Enter to try again',
        ], '#ff8a7a');
      } else if (screen === SCREEN_WIN) {
        overlay(g, 'FIVE DAWNS SURVIVED', [
          'Ash walks out of Emberfall Vale at first light, hale and fed.',
          `Gathered ${world.stats.gathered} times  •  built ${world.stats.crafted} things  •  felled ${world.stats.slain} wolves`,
          '',
          'Press Enter to play again',
        ], '#ffd23e');
      }
    }
  };

  return renderer;
}
