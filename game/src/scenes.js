// WreckWorks materials and scenes — what things are made of, and the five
// yards the player can build in. Every scene is built from the same Body
// primitives the player spawns, so nothing in a scene is special-cased.

import { Body } from './engine.js';

export const MATERIALS = {
  wood:   { density: 0.0016, restitution: 0.12, friction: 0.6,  color: '#b07a3f', dark: '#8a5c2b', label: 'Wood' },
  steel:  { density: 0.0042, restitution: 0.08, friction: 0.45, color: '#8d9aa8', dark: '#5d6b7a', label: 'Steel' },
  rubber: { density: 0.0011, restitution: 0.82, friction: 0.9,  color: '#d84a4a', dark: '#a52f2f', label: 'Rubber' },
  ice:    { density: 0.0013, restitution: 0.25, friction: 0.05, color: '#a8d8e8', dark: '#6fb3c9', label: 'Ice' },
  stone:  { density: 0.0030, restitution: 0.05, friction: 0.7,  color: '#9a938a', dark: '#6f6862', label: 'Stone' },
};

export function makeBall(x, y, r, material = 'rubber') {
  const m = MATERIALS[material];
  return new Body({ kind: 'circle', x, y, radius: r, density: m.density, restitution: m.restitution, friction: m.friction, material, color: m.color });
}

export function makeCrate(x, y, w, h, material = 'wood', angle = 0) {
  const m = MATERIALS[material];
  return new Body({ kind: 'box', x, y, w, h, angle, density: m.density, restitution: m.restitution, friction: m.friction, material, color: m.color });
}

export function makePlank(x, y, len, material = 'wood', angle = 0) {
  return makeCrate(x, y, len, 14, material, angle);
}

export function makeBalloon(x, y, r = 26) {
  // A balloon floats: negative gravity, big wind response, tiny mass.
  const b = new Body({
    kind: 'circle', x, y, radius: r, density: 0.00025,
    restitution: 0.5, friction: 0.2, material: 'balloon', color: '#e86aa8',
    gravityScale: -0.05, windScale: 6, damping: 1.2,
  });
  b.userData.balloon = true;
  return b;
}

export function makeGround(world, width, height) {
  const groundY = height - 46;
  world.add(new Body({ kind: 'box', x: width / 2, y: groundY + 40, w: width + 400, h: 80, static: true, material: 'stone', color: '#6b5a44', userData: { ground: true } }));
  world.add(new Body({ kind: 'box', x: -20, y: height / 2, w: 40, h: height, static: true, material: 'stone', color: '#6b5a44', userData: { wall: true } }));
  world.add(new Body({ kind: 'box', x: width + 20, y: height / 2, w: 40, h: height, static: true, material: 'stone', color: '#6b5a44', userData: { wall: true } }));
  return groundY;
}

export const SCENES = [
  { id: 'lot', name: 'Open Lot', hint: 'Free play — spawn parts, grab them, knock things over.' },
  { id: 'tower', name: 'Tower Topple', hint: 'Knock 8 of the 10 tower blocks off the platform. +100 pts' },
  { id: 'bridge', name: 'Gap Bridge', hint: 'Lay planks across both gaps, then roll the steel ball over. +100 pts' },
  { id: 'domino', name: 'Domino Run', hint: 'Topple all 13 dominoes in one run. +100 pts' },
  { id: 'avalanche', name: 'Avalanche Slope', hint: 'The slope is loaded. One good shove starts the slide.' },
];

// Build a scene into the world. Returns { groundY, goal } — goal is null for
// free-play scenes, otherwise a goal id the goals module watches.
export function buildScene(world, sceneId, width, height) {
  const groundY = makeGround(world, width, height);
  const cx = width / 2;

  if (sceneId === 'lot') {
    // A starter pile: a pyramid of crates, two balls, a plank leaning on it.
    const sizes = [64, 64, 64];
    for (let row = 0; row < 3; row++) {
      for (let i = 0; i < 3 - row; i++) {
        const x = cx - 90 + row * 32 + i * 64 + 32;
        const y = groundY - 32 - row * 64;
        world.add(makeCrate(x, y, 60, 60, row === 0 ? 'wood' : row === 1 ? 'steel' : 'rubber'));
      }
    }
    world.add(makeBall(cx - 220, groundY - 30, 30, 'rubber'));
    world.add(makeBall(cx + 230, groundY - 24, 24, 'steel'));
    const plank = makePlank(cx + 130, groundY - 90, 170, 'wood', 0.5);
    world.add(plank);
    world.add(makeBalloon(cx - 320, 200, 26));
    return { groundY, goal: null };
  }

  if (sceneId === 'tower') {
    // A 10-block tower (5 x 2) on a pad painted on the ground. The pad is
    // visual only (world.pad): a physical step, even 8px tall, stops a
    // rolling ball at its side face before it ever reaches the tower.
    world.pad = { x: cx - 150, y: groundY - 8, w: 300, h: 8, color: '#7a6a52' };
    const plat = { x: cx, w: 300 }; // goal reference, not a body
    const top = groundY;
    const blocks = [];
    for (let row = 0; row < 5; row++) {
      for (let col = 0; col < 2; col++) {
        const b = makeCrate(cx - 34 + col * 68, top - 29 - row * 60, 64, 58, row % 2 ? 'steel' : 'wood');
        b.userData.towerBlock = true;
        world.add(b);
        blocks.push(b);
      }
    }
    // The wrecking ball rests on the ground to the left, ready to roll in.
    world.add(makeBall(cx - 340, groundY - 40, 42, 'steel'));
    return { groundY, goal: 'tower', goalBodies: blocks, goalPlatform: plat };
  }

  if (sceneId === 'bridge') {
    // Two cliffs with a mid pier; each gap is 180px. A plank bridges a gap
    // by resting on LEDGES set 14px below the cliff tops, so the plank's
    // top ends up flush with the cliff tops: a plank laid flat on top of
    // the cliffs sits 14px proud, and a ball rolling at 200–400 px/s bounces
    // off that 14px step instead of climbing it (measured: only 500+ px/s
    // climbs it). The ledges are small stone brackets on the gap faces.
    const cliffY = groundY - 130;
    const left = new Body({ kind: 'box', x: 195, y: cliffY + 65, w: 390, h: 130, static: true, material: 'stone', color: '#7a6a52', userData: { cliff: true } });
    const pier = new Body({ kind: 'box', x: cx, y: cliffY + 65, w: 140, h: 130, static: true, material: 'stone', color: '#7a6a52', userData: { pier: true } });
    const right = new Body({ kind: 'box', x: width - 195, y: cliffY + 65, w: 390, h: 130, static: true, material: 'stone', color: '#7a6a52', userData: { cliff: true } });
    world.add(left); world.add(pier); world.add(right);
    // Ledges: tops 14px below the cliff tops (plank thickness), protruding
    // 20px into each gap from the faces.
    for (const lx of [397, 563, 717, 883]) {
      world.add(new Body({ kind: 'box', x: lx, y: cliffY + 24, w: 26, h: 20, static: true, material: 'stone', color: '#5d6b7a', userData: { ledge: true } }));
    }
    const ball = makeBall(190, cliffY - 30, 26, 'steel');
    ball.userData.bridgeBall = true;
    world.add(ball);
    // A few spare planks lying on the left cliff to get started.
    world.add(makePlank(190, cliffY - 8, 180, 'wood', 0.04));
    world.add(makePlank(210, cliffY - 26, 180, 'wood', -0.03));
    const flag = new Body({ kind: 'box', x: width - 190, y: cliffY - 60, w: 10, h: 90, static: true, material: 'wood', color: '#d84a4a', userData: { flag: true } });
    world.add(flag);
    const plankY = cliffY + 7; // plank top flush with the cliff tops
    return {
      groundY, goal: 'bridge', goalBall: ball, goalX: width - 190, goalY: cliffY,
      cliffY, gaps: [{ x: 480, y: plankY }, { x: 800, y: plankY }],
    };
  }

  if (sceneId === 'domino') {
    // 13 dominoes in a gentle S-curve across the yard. Each one sits with
    // its lowest corner exactly on the ground: a domino spawned sunk into
    // the floor flips the SAT axis and falls straight through it.
    const dominoes = [];
    for (let i = 0; i < 13; i++) {
      const t = i / 12;
      const x = 180 + t * (width - 360);
      const angle = Math.sin(t * Math.PI * 1.6 + 0.6) * 0.1;
      const halfDrop = 44 * Math.cos(angle) + 8 * Math.abs(Math.sin(angle));
      const y = groundY - halfDrop - 1;
      const d = makeCrate(x, y, 16, 88, i % 3 === 0 ? 'rubber' : 'wood', angle);
      d.userData.domino = true;
      d.userData.dominoIndex = i;
      world.add(d);
      dominoes.push(d);
    }
    // A starter ball to knock the first one over.
    const starter = makeBall(110, groundY - 26, 26, 'steel');
    starter.vx = 430;
    world.add(starter);
    return { groundY, goal: 'domino', goalBodies: dominoes };
  }

  if (sceneId === 'avalanche') {
    // A slope of planks with a loaded pile of crates at the top. Each crate
    // sits ON the slope surface (its centre offset along the surface
    // normal): the first draft placed the pile by absolute height, so the
    // bottom row spawned sunk 30px into the slope and exploded. The slope
    // is 18 degrees — steep enough to slide when shoved, shallow enough
    // that the pile holds at rest (balls would roll off on their own, so
    // the pile is crates only).
    const slopeAngle = 0.32;
    const slope = new Body({ kind: 'box', x: width * 0.32, y: groundY - 120, w: 560, h: 22, angle: slopeAngle, static: true, material: 'wood', color: '#8a5c2b', userData: { slope: true } });
    world.add(slope);
    const lip = new Body({ kind: 'box', x: width * 0.58, y: groundY - 8, w: 26, h: 90, static: true, material: 'stone', color: '#7a6a52', userData: { lip: true } });
    world.add(lip);
    const slopeY = (x) => (groundY - 120) + Math.tan(slopeAngle) * (x - width * 0.32);
    const nx = -Math.sin(slopeAngle), ny = -Math.cos(slopeAngle); // up-normal
    const pile = [];
    const cols = [225, 290, 355];
    for (let row = 0; row < 2; row++) {
      for (let col = 0; col < 3; col++) {
        const sx = cols[col];
        const px = sx + nx * (29 + row * 60);
        const py = slopeY(sx) + ny * (29 + row * 60);
        const b = makeCrate(px, py, 58, 58, ['wood', 'steel', 'rubber'][(row + col) % 3], slopeAngle);
        pile.push(b); world.add(b);
      }
    }
    return { groundY, goal: 'avalanche', goalBodies: pile, goalY: groundY };
  }

  return { groundY, goal: null };
}
