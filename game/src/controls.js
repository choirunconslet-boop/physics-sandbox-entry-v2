// WreckWorks controls — mouse grab-and-fling, slingshot spawning, erase and
// bombs, plus keyboard shortcuts. The controls object owns no game state; it
// calls back into main.js through the hooks it is given.

import { makeBall, makeCrate, makePlank, makeBalloon, MATERIALS } from './scenes.js';

export const TOOLS = [
  { id: 'grab', name: 'Grab', key: '1', hint: 'Drag parts around, fling to throw' },
  { id: 'ball', name: 'Ball', key: '2', hint: 'Drag to aim, release to throw a ball' },
  { id: 'crate', name: 'Crate', key: '3', hint: 'Drag to aim, release to throw a crate' },
  { id: 'plank', name: 'Plank', key: '4', hint: 'Drag to aim, release to throw a plank' },
  { id: 'balloon', name: 'Balloon', key: '5', hint: 'Click to release a floating balloon' },
  { id: 'bomb', name: 'Bomb', key: '6', hint: 'Click to blast parts apart' },
  { id: 'erase', name: 'Erase', key: '7', hint: 'Click a part to remove it' },
];

export class Controls {
  constructor(canvas, hooks) {
    this.canvas = canvas;
    this.hooks = hooks; // { world, spawnSize, material, onSpawn, onBomb, onErase, onGrab }
    this.tool = 'grab';
    this.material = 'wood';
    this.size = 1; // 0.6..1.8, wheel changes it
    this.dragging = null; // { body, offsetX, offsetY, lastX, lastY, velX, velY }
    this.aimStart = null; // { x, y } for slingshot spawns
    this.aim = null; // live aim vector for the renderer
    this.mouse = { x: 0, y: 0 };
    this.bind();
  }

  setTool(id) {
    this.tool = id;
    this.cancelDrag();
    this.hooks.onToolChange?.(id);
  }

  setMaterial(m) { this.material = m; }

  posOf(e) {
    const r = this.canvas.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }

  pickBody(x, y) {
    const bodies = this.hooks.world.bodies;
    for (let i = bodies.length - 1; i >= 0; i--) {
      const b = bodies[i];
      if (b.static) continue;
      if (b.kind === 'circle') {
        if (Math.hypot(x - b.x, y - b.y) <= b.radius + 4) return b;
      } else {
        const c = Math.cos(-b.angle), s = Math.sin(-b.angle);
        const dx = x - b.x, dy = y - b.y;
        const lx = dx * c - dy * s, ly = dx * s + dy * c;
        if (Math.abs(lx) <= b.w / 2 + 4 && Math.abs(ly) <= b.h / 2 + 4) return b;
      }
    }
    return null;
  }

  bind() {
    const canvas = this.canvas;
    canvas.addEventListener('mousedown', (e) => {
      const p = this.posOf(e);
      this.hooks.onInteract?.();
      if (this.tool === 'grab') {
        const b = this.pickBody(p.x, p.y);
        if (b) {
          b.wake();
          this.dragging = { body: b, ox: b.x - p.x, oy: b.y - p.y, lastX: p.x, lastY: p.y, vx: 0, vy: 0, t: performance.now() };
          this.hooks.onGrab?.(b);
        }
      } else if (this.tool === 'bomb') {
        this.hooks.onBomb?.(p.x, p.y);
      } else if (this.tool === 'erase') {
        const b = this.pickBody(p.x, p.y);
        if (b) this.hooks.onErase?.(b);
      } else if (this.tool === 'balloon') {
        const b = makeBalloon(p.x, p.y, 24 * this.size);
        this.hooks.world.add(b);
        this.hooks.onSpawn?.(b);
      } else {
        // Ball / crate / plank: slingshot — drag back to aim, release to throw.
        this.aimStart = p;
        this.aim = { x: p.x, y: p.y, vx: 0, vy: 0 };
      }
    });

    canvas.addEventListener('mousemove', (e) => {
      const p = this.posOf(e);
      this.mouse = p;
      if (this.dragging) {
        const now = performance.now();
        const dt = Math.max(1, now - this.dragging.t) / 1000;
        this.dragging.vx = (p.x - this.dragging.lastX) / dt;
        this.dragging.vy = (p.y - this.dragging.lastY) / dt;
        this.dragging.lastX = p.x; this.dragging.lastY = p.y;
        this.dragging.t = now;
      }
      if (this.aimStart) {
        // Pull back from the start point: the throw goes the other way.
        const vx = (this.aimStart.x - p.x) * 6;
        const vy = (this.aimStart.y - p.y) * 6;
        this.aim = { x: this.aimStart.x, y: this.aimStart.y, vx, vy };
      }
    });

    const release = (e) => {
      if (this.aimStart) {
        const p = this.posOf(e);
        const vx = (this.aimStart.x - p.x) * 6;
        const vy = (this.aimStart.y - p.y) * 6;
        const speed = Math.hypot(vx, vy);
        if (speed > 40) this.spawnThrown(this.aimStart.x, this.aimStart.y, vx, vy);
        this.aimStart = null;
        this.aim = null;
      }
      if (this.dragging) {
        // Fling: hand the body the mouse's last velocity, capped.
        const b = this.dragging.body;
        const cap = 1400;
        b.vx = Math.max(-cap, Math.min(cap, this.dragging.vx));
        b.vy = Math.max(-cap, Math.min(cap, this.dragging.vy));
        b.angVel += (Math.random() - 0.5) * 2;
        this.dragging = null;
      }
    };
    canvas.addEventListener('mouseup', release);
    canvas.addEventListener('mouseleave', () => {
      if (this.dragging) { this.dragging = null; }
      if (this.aimStart) { this.aimStart = null; this.aim = null; }
    });

    canvas.addEventListener('wheel', (e) => {
      e.preventDefault();
      this.size = Math.max(0.6, Math.min(1.8, this.size + (e.deltaY < 0 ? 0.1 : -0.1)));
      this.hooks.onSizeChange?.(this.size);
    }, { passive: false });

    canvas.addEventListener('contextmenu', (e) => e.preventDefault());

    window.addEventListener('keydown', (e) => {
      if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT')) return;
      const tool = TOOLS.find((t) => t.key === e.key);
      if (tool) { this.setTool(tool.id); return; }
      const k = e.key.toLowerCase();
      if (k === ' ') { e.preventDefault(); this.hooks.onPauseToggle?.(); }
      else if (k === 'g') this.hooks.onGravityCycle?.();
      else if (k === 'c') this.hooks.onClear?.();
      else if (k === 'r') this.hooks.onReset?.();
      else if (k === 'm') this.hooks.onMuteToggle?.();
    });
  }

  spawnThrown(x, y, vx, vy) {
    const s = this.size;
    let b;
    if (this.tool === 'ball') b = makeBall(x, y, 26 * s, this.material === 'wood' ? 'rubber' : this.material);
    else if (this.tool === 'crate') b = makeCrate(x, y, 56 * s, 56 * s, this.material);
    else b = makePlank(x, y, 180 * s, this.material);
    b.vx = vx; b.vy = vy;
    b.angVel = (Math.random() - 0.5) * 4;
    this.hooks.world.add(b);
    this.hooks.onSpawn?.(b);
    return b;
  }

  // Called every frame while a body is grabbed: spring it toward the mouse.
  updateGrab(dt) {
    if (!this.dragging) return null;
    const b = this.dragging.body;
    const tx = this.mouse.x + this.dragging.ox;
    const ty = this.mouse.y + this.dragging.oy;
    const k = 0.12;
    b.vx += (tx - b.x) * k * 60 * dt * 8;
    b.vy += (ty - b.y) * k * 60 * dt * 8;
    b.vx *= 0.82; b.vy *= 0.82;
    b.angVel *= 0.9;
    return { x: this.mouse.x, y: this.mouse.y, bx: b.x, by: b.y };
  }

  cancelDrag() {
    this.dragging = null;
    this.aimStart = null;
    this.aim = null;
  }
}
