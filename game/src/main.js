// Emberfall Vale — boot and game loop. A fixed-step simulation (60 Hz) with
// a requestAnimationFrame renderer; ?shot=day|night|shelter|title stages a
// screenshot scene instead of starting play.

import { STEP } from './config.js';
import { createWorld, stepWorld, resetWorld, isNight } from './world.js';
import { createRenderer, SCREEN_TITLE, SCREEN_PLAY, SCREEN_OVER, SCREEN_WIN } from './render.js';
import { createInput } from './input.js';
import { createAudio } from './audio.js';
import { stageShot } from './shots.js';

const canvas = document.getElementById('game');
const statusEl = document.getElementById('status');
const params = new URLSearchParams(window.location.search);
const shotName = params.get('shot');
const seed = Number(params.get('seed') || 1) || 1;

const world = createWorld(seed);
const renderer = createRenderer(canvas);
const input = createInput(canvas);
const audio = createAudio();
input.toWorld = (sx, sy) => renderer.toWorld(sx, sy);

let screen = SCREEN_TITLE;
let paused = false;

if (shotName) {
  screen = stageShot(shotName, world);
  renderer.resize();
  renderer.draw(world, screen);
} else {
  renderer.resize();
}

window.addEventListener('resize', () => renderer.resize());
window.addEventListener('keydown', () => audio.ensure(), { once: true });
canvas.addEventListener('mousedown', () => audio.ensure(), { once: true });

function setStatus(text) {
  if (statusEl) statusEl.textContent = text;
}

function startGame() {
  resetWorld(world);
  world.status = 'play';
  screen = SCREEN_PLAY;
  paused = false;
  setStatus('Emberfall Vale: gather by day, survive the night.');
}

function beginIfTitle() {
  if (screen === SCREEN_TITLE) startGame();
}

canvas.addEventListener('mousedown', beginIfTitle);

let last = performance.now();
let accumulator = 0;

function frame(now) {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  if (!shotName) {
    if (input.takePressed('start')) {
      if (screen === SCREEN_TITLE) startGame();
      else if (screen === SCREEN_OVER || screen === SCREEN_WIN) startGame();
    }
    if (input.takePressed('pause') && screen === SCREEN_PLAY) {
      paused = !paused;
      setStatus(paused ? 'Paused.' : 'Playing.');
    }
    if (input.takePressed('mute')) {
      audio.ensure();
      audio.setMuted(!audio.muted);
    }
    if (!paused && screen === SCREEN_PLAY) {
      accumulator += dt;
      let guard = 0;
      while (accumulator >= STEP && guard < 8) {
        stepWorld(world, input, STEP);
        accumulator -= STEP;
        guard += 1;
      }
      if (guard >= 8) accumulator = 0;
      if (world.status === 'won') screen = SCREEN_WIN;
      if (world.status === 'lost') screen = SCREEN_OVER;
    }
    audio.isNight = () => isNight(world);
    for (const name of world.sfx.splice(0)) {
      if (typeof audio[name] === 'function') audio[name]();
    }
  }
  renderer.draw(world, screen);
  if (paused && screen === SCREEN_PLAY) {
    const g = renderer.ctx;
    g.fillStyle = 'rgba(8, 10, 18, 0.6)';
    g.fillRect(0, 0, renderer.viewW, renderer.viewH);
    g.fillStyle = '#f4ead2';
    g.font = 'bold 40px "Trebuchet MS", system-ui, sans-serif';
    g.textAlign = 'center';
    g.fillText('PAUSED', renderer.viewW / 2, renderer.viewH / 2);
    g.font = '16px "Trebuchet MS", system-ui, sans-serif';
    g.fillText('Press P to carry on', renderer.viewW / 2, renderer.viewH / 2 + 34);
  }
  requestAnimationFrame(frame);
}

requestAnimationFrame(frame);
