// WreckWorks main — game loop, toolbar wiring, scene management and the
// screenshot mode the bounty screenshots are taken in (?shot=...).

import { World, GRAVITY } from './engine.js';
import { SCENES, MATERIALS, buildScene } from './scenes.js';
import { GoalTracker } from './goals.js';
import { Renderer } from './render.js';
import { SoundBank } from './sound.js';
import { Controls, TOOLS } from './controls.js';

const VIEW_W = 1280;
const VIEW_H = 720;

const canvas = document.getElementById('yard');
const renderer = new Renderer(canvas);
renderer.resize(VIEW_W, VIEW_H);
const sound = new SoundBank();
const goals = new GoalTracker();
const world = new World();

let sceneId = 'lot';
let scene = null;
let groundY = VIEW_H - 46;
let paused = false;
let gravityMul = 1;
let windVal = 0;
let partsSpawned = 0;

// Impact feedback: every body gets an onImpact hook the engine calls when a
// contact impulse spikes (a real hit, not a resting contact).
const origAdd = world.add.bind(world);
world.add = (b) => {
  b.onImpact = (p, imp) => {
    if (imp < 1200) return;
    sound.thud(imp);
    renderer.spawnDust(p.x, p.y, imp > 4000 ? 6 : 3);
    if (imp > 6000) renderer.addShake(Math.min(6, imp / 2500));
  };
  return origAdd(b);
};

const controls = new Controls(canvas, {
  world,
  onInteract: () => sound.unlock(),
  onSpawn: (b) => { partsSpawned++; sound.pop(); updateHud(); },
  onBomb: (x, y) => {
    const hit = world.blast(x, y, 200, 900);
    renderer.addShake(9);
    renderer.spawnSparks(x, y, 22);
    renderer.spawnDust(x, y, 14);
    sound.boom();
    updateHud();
  },
  onErase: (b) => { world.remove(b); sound.pop(); updateHud(); },
  onGrab: () => sound.unlock(),
  onPauseToggle: () => setPaused(!paused),
  onGravityCycle: () => {
    gravityMul = gravityMul === 1 ? 0.35 : gravityMul === 0.35 ? 1.6 : 1;
    document.getElementById('gravity').value = String(gravityMul);
    document.getElementById('gravityVal').textContent = gravityMul.toFixed(2) + '×';
    world.gravity = GRAVITY * gravityMul;
    updateHud();
  },
  onClear: () => { world.clearDynamic(); updateHud(); },
  onReset: () => loadScene(sceneId),
  onMuteToggle: () => {
    const muted = sound.toggleMute();
    document.getElementById('muteBtn').textContent = muted ? '🔇 Muted' : '🔊 Sound';
  },
  onSizeChange: (s) => {
    document.getElementById('sizeVal').textContent = Math.round(s * 100) + '%';
  },
  onToolChange: (id) => syncToolbar(),
});

goals.onWin = () => {
  sound.chime();
  renderer.spawnConfetti(VIEW_W / 2, 180, 90);
  renderer.addShake(4);
};

// ---- toolbar ----

function buildToolbar() {
  const sceneBar = document.getElementById('sceneBar');
  for (const s of SCENES) {
    const btn = document.createElement('button');
    btn.textContent = s.name;
    btn.dataset.scene = s.id;
    btn.title = s.hint;
    btn.addEventListener('click', () => loadScene(s.id));
    sceneBar.appendChild(btn);
  }
  const toolBar = document.getElementById('toolBar');
  for (const t of TOOLS) {
    const btn = document.createElement('button');
    btn.textContent = `${t.name} (${t.key})`;
    btn.dataset.tool = t.id;
    btn.title = t.hint;
    btn.addEventListener('click', () => controls.setTool(t.id));
    toolBar.appendChild(btn);
  }
  const matBar = document.getElementById('matBar');
  for (const [id, m] of Object.entries(MATERIALS)) {
    if (id === 'stone') continue;
    const btn = document.createElement('button');
    btn.textContent = m.label;
    btn.dataset.mat = id;
    btn.style.setProperty('--swatch', m.color);
    btn.addEventListener('click', () => {
      controls.setMaterial(id);
      syncToolbar();
    });
    matBar.appendChild(btn);
  }
  document.getElementById('gravity').addEventListener('input', (e) => {
    gravityMul = parseFloat(e.target.value);
    document.getElementById('gravityVal').textContent = gravityMul.toFixed(2) + '×';
    world.gravity = GRAVITY * gravityMul;
  });
  document.getElementById('wind').addEventListener('input', (e) => {
    windVal = parseFloat(e.target.value);
    document.getElementById('windVal').textContent = (windVal > 0 ? '+' : '') + windVal.toFixed(1);
    world.wind = windVal * 220;
  });
  document.getElementById('pauseBtn').addEventListener('click', () => setPaused(!paused));
  document.getElementById('resetBtn').addEventListener('click', () => loadScene(sceneId));
  document.getElementById('clearBtn').addEventListener('click', () => { world.clearDynamic(); updateHud(); });
  document.getElementById('muteBtn').addEventListener('click', () => {
    const muted = sound.toggleMute();
    document.getElementById('muteBtn').textContent = muted ? '🔇 Muted' : '🔊 Sound';
  });
}

function syncToolbar() {
  document.querySelectorAll('#toolBar button').forEach((b) => {
    b.classList.toggle('active', b.dataset.tool === controls.tool);
  });
  document.querySelectorAll('#matBar button').forEach((b) => {
    b.classList.toggle('active', b.dataset.mat === controls.material);
  });
  document.querySelectorAll('#sceneBar button').forEach((b) => {
    b.classList.toggle('active', b.dataset.scene === sceneId);
  });
  document.getElementById('toolHint').textContent =
    TOOLS.find((t) => t.id === controls.tool).hint;
}

function setPaused(p) {
  paused = p;
  document.getElementById('pauseBtn').textContent = paused ? '▶ Resume' : '⏸ Pause';
}

function updateHud() {
  document.getElementById('score').textContent = `Score ${goals.score}`;
  document.getElementById('parts').textContent = `${world.bodies.filter((b) => !b.static).length} parts · ${partsSpawned} spawned`;
  document.getElementById('status').textContent = goals.statusLine(scene);
}

// ---- scenes ----

function loadScene(id) {
  sceneId = id;
  world.bodies = [];
  world.contacts.clear();
  world.pad = null;
  controls.cancelDrag();
  goals.reset();
  partsSpawned = 0;
  scene = buildScene(world, id, VIEW_W, VIEW_H);
  groundY = scene.groundY;
  setPaused(false);
  syncToolbar();
  updateHud();
}

// ---- main loop ----

let last = performance.now();
let acc = 0;
const STEP = 1 / 60;

function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (!paused) {
    acc += dt;
    while (acc >= STEP) {
      controls.updateGrab(STEP);
      world.step(STEP);
      goals.update(scene, VIEW_W, groundY);
      acc -= STEP;
    }
    if (goals.messageTimer > 0) updateHud();
  }
  const grab = controls.updateGrab(0);
  renderer.draw(world, groundY, { aim: controls.aim, grab });
  requestAnimationFrame(frame);
}

// ---- screenshot mode ----
// ?shot=cover|tower|bridge|domino&seed=N — builds a scene, runs it forward a
// fixed amount of simulated time, renders one frame and freezes. The shots
// script waits for window.__shotReady, then captures the canvas.

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function runShot(kind, seed) {
  const rng = mulberry32(seed || 1);
  const realRandom = Math.random;
  Math.random = rng; // deterministic scene setup + blasts
  try {
    if (kind === 'cover') {
      loadScene('lot');
      // Toss a handful of parts into the air, then detonate a bomb at the
      // pyramid so the cover shows the sandbox at its most alive: parts
      // mid-flight, a blast going off, and the tower coming apart.
      const balls = world.bodies.filter((x) => !x.static && x.kind === 'circle' && !x.userData.balloon);
      const crates = world.bodies.filter((x) => !x.static && x.kind === 'box');
      const tossed = [...balls, ...crates.slice(0, 3)];
      tossed.forEach((b, i) => {
        b.x = 280 + rng() * 720; b.y = 110 + rng() * 180;
        b.vx = (rng() - 0.5) * 520; b.vy = -80 - rng() * 280;
        b.wake();
      });
      stepFor(0.7);
      world.blast(VIEW_W / 2, groundY - 120, 200, 900);
      renderer.addShake(9);
      renderer.spawnSparks(VIEW_W / 2, groundY - 120, 22);
      stepFor(0.4);
    } else if (kind === 'tower') {
      loadScene('tower');
      // Arc the steel ball into the tower's middle rows: a rolling hit at
      // the base just shoves against the whole tower's ground friction,
      // while a mid-height hit topples it.
      const ball = world.bodies.find((b) => b.kind === 'circle' && b.material === 'steel');
      ball.x = 300; ball.y = 560; ball.vx = 650; ball.vy = -300; ball.wake();
      stepFor(2.5);
    } else if (kind === 'bridge') {
      loadScene('bridge');
      // Lay the two spare planks across the gaps, then roll the ball over.
      const planks = world.bodies.filter((b) => b.kind === 'box' && !b.static && b.material === 'wood' && b.h === 14);
      scene.gaps.forEach((gap, i) => {
        if (planks[i]) {
          planks[i].x = gap.x; planks[i].y = gap.y;
          planks[i].angle = i === 0 ? 0.02 : -0.02;
          planks[i].wake();
        }
      });
      const ball = world.bodies.find((b) => b.userData.bridgeBall);
      ball.x = 370; ball.y = scene.cliffY - 26; ball.vx = 320; ball.wake();
      stepFor(3.2);
    } else if (kind === 'domino') {
      loadScene('domino');
      stepFor(6); // the wave takes ~6s to run all 13 dominoes
    } else {
      loadScene('lot');
    }
  } finally {
    Math.random = realRandom;
  }
  updateHud();
  renderer.draw(world, groundY, { aim: null, grab: null });
  window.__shotReady = true;
}

function stepFor(seconds) {
  const n = Math.round(seconds / STEP);
  for (let i = 0; i < n; i++) {
    world.step(STEP);
    goals.update(scene, VIEW_W, groundY);
  }
}

// ---- boot ----

buildToolbar();
const params = new URLSearchParams(location.search);
const shot = params.get('shot');
if (shot) {
  runShot(shot, parseInt(params.get('seed') || '1', 10));
} else {
  loadScene('lot');
  requestAnimationFrame(frame);
}
