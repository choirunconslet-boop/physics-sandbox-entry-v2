// WreckWorks physics engine — a small 2D rigid-body engine written for this game.
// Circles and boxes, gravity, SAT collision with a two-point contact manifold,
// sequential-impulse solving with friction, restitution and warm starting, plus
// sleeping bodies and radial blasts. No libraries.

export const GRAVITY = 980; // px / s^2, scaled by the world's gravity slider

export function vec(x = 0, y = 0) { return { x, y }; }
export function add(a, b) { return { x: a.x + b.x, y: a.y + b.y }; }
export function sub(a, b) { return { x: a.x - b.x, y: a.y - b.y }; }
export function scale(a, s) { return { x: a.x * s, y: a.y * s }; }
export function dot(a, b) { return a.x * b.x + a.y * b.y; }
export function cross(a, b) { return a.x * b.y - a.y * b.x; }
export function crossScalarVec(s, v) { return { x: -s * v.y, y: s * v.x }; }
export function length(a) { return Math.hypot(a.x, a.y); }
export function normalize(a) {
  const l = length(a);
  return l > 1e-9 ? { x: a.x / l, y: a.y / l } : { x: 0, y: 0 };
}
export function rotate(v, angle) {
  const c = Math.cos(angle), s = Math.sin(angle);
  return { x: v.x * c - v.y * s, y: v.x * s + v.y * c };
}
export function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }

let nextBodyId = 1;

export class Body {
  constructor(opts) {
    this.id = nextBodyId++;
    this.kind = opts.kind; // 'circle' | 'box'
    this.x = opts.x; this.y = opts.y;
    this.angle = opts.angle || 0;
    this.vx = opts.vx || 0; this.vy = opts.vy || 0;
    this.angVel = opts.angVel || 0;
    this.radius = opts.radius || 0; // circle
    this.w = opts.w || 0; this.h = opts.h || 0; // box
    this.density = opts.density ?? 1;
    this.restitution = opts.restitution ?? 0.15;
    this.friction = opts.friction ?? 0.55;
    this.material = opts.material || 'wood';
    this.color = opts.color || '#b07a3f';
    this.label = opts.label || '';
    this.static = !!opts.static;
    this.gravityScale = opts.gravityScale ?? 1; // balloons use a negative scale
    this.windScale = opts.windScale ?? 1;
    this.damping = opts.damping ?? 0.15; // exponential velocity damping /s
    this.sleeping = false;
    this.sleepTimer = 0;
    this.userData = opts.userData || {};
    this.flash = 0; // impact flash, 0..1, drawn by the renderer
    if (this.static) {
      this.invMass = 0; this.invInertia = 0; this.mass = Infinity;
    } else if (this.kind === 'circle') {
      this.mass = Math.PI * this.radius * this.radius * this.density;
      this.invMass = 1 / this.mass;
      this.inertia = 0.5 * this.mass * this.radius * this.radius;
      this.invInertia = 1 / this.inertia;
    } else {
      this.mass = this.w * this.h * this.density;
      this.invMass = 1 / this.mass;
      this.inertia = (this.mass * (this.w * this.w + this.h * this.h)) / 12;
      this.invInertia = 1 / this.inertia;
    }
  }

  corners() {
    const hw = this.w / 2, hh = this.h / 2;
    const c = Math.cos(this.angle), s = Math.sin(this.angle);
    const local = [
      { x: -hw, y: -hh }, { x: hw, y: -hh },
      { x: hw, y: hh }, { x: -hw, y: hh },
    ];
    return local.map((p) => ({
      x: this.x + p.x * c - p.y * s,
      y: this.y + p.x * s + p.y * c,
    }));
  }

  axes() {
    const c = Math.cos(this.angle), s = Math.sin(this.angle);
    return [{ x: c, y: s }, { x: -s, y: c }];
  }

  // World-space AABB, used by the broadphase.
  aabb() {
    if (this.kind === 'circle') {
      return { minX: this.x - this.radius, maxX: this.x + this.radius, minY: this.y - this.radius, maxY: this.y + this.radius };
    }
    const cs = this.corners();
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (const p of cs) {
      minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x);
      minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y);
    }
    return { minX, maxX, minY, maxY };
  }

  pointVelocity(px, py) {
    const r = { x: px - this.x, y: py - this.y };
    const t = crossScalarVec(this.angVel, r);
    return { x: this.vx + t.x, y: this.vy + t.y };
  }

  applyImpulse(ix, iy, px, py) {
    if (this.static) return;
    this.vx += ix * this.invMass;
    this.vy += iy * this.invMass;
    const r = { x: px - this.x, y: py - this.y };
    this.angVel += this.invInertia * cross(r, { x: ix, y: iy });
  }

  wake() { this.sleeping = false; this.sleepTimer = 0; }
}

export class World {
  constructor() {
    this.bodies = [];
    this.gravity = GRAVITY;
    this.wind = 0; // px / s^2 sideways push, scaled per body by windScale
    this.contacts = new Map(); // pair key -> { points: [{x, y, nx, ny, pen, jn, jt, warm}] }
    this.impactListeners = [];
    this.stepCount = 0;
    this.pad = null; // visual-only pad rect {x, y, w, h, color}, drawn by the renderer
  }

  add(body) { this.bodies.push(body); return body; }
  remove(body) {
    const i = this.bodies.indexOf(body);
    if (i >= 0) this.bodies.splice(i, 1);
    for (const key of [...this.contacts.keys()]) {
      if (key.startsWith(body.id + ':') || key.endsWith(':' + body.id)) this.contacts.delete(key);
    }
  }
  clearDynamic() {
    this.bodies = this.bodies.filter((b) => b.static);
    this.contacts.clear();
  }

  onImpact(fn) { this.impactListeners.push(fn); }

  pairKey(a, b) { return a.id < b.id ? `${a.id}:${b.id}` : `${b.id}:${a.id}`; }

  step(dt) {
    this.stepCount++;
    const sub = 2;
    const h = dt / sub;
    for (let s = 0; s < sub; s++) this.substep(h);
  }

  substep(dt) {
    // Integrate forces.
    for (const b of this.bodies) {
      if (b.static || b.sleeping) continue;
      b.vy += this.gravity * b.gravityScale * dt;
      b.vx += this.wind * b.windScale * b.invMass * 900 * dt;
      // Exponential damping so chaos settles instead of jittering forever.
      // Angular damping is light: a ball must be free to spin up and ROLL,
      // or sliding friction at its contact eats all of its speed.
      const damp = Math.exp(-b.damping * dt);
      b.vx *= damp;
      b.vy *= damp;
      b.angVel *= Math.exp(-0.15 * dt);
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.angle += b.angVel * dt;
      if (b.flash > 0) b.flash = Math.max(0, b.flash - dt * 3);
    }

    // Broadphase: sweep the AABBs.
    const pairs = [];
    const list = this.bodies;
    for (let i = 0; i < list.length; i++) {
      const a = list[i];
      const aa = a.aabb();
      for (let j = i + 1; j < list.length; j++) {
        const b = list[j];
        if (a.static && b.static) continue;
        if (a.sleeping && b.sleeping) continue;
        const bb = b.aabb();
        if (aa.maxX < bb.minX || bb.maxX < aa.minX || aa.maxY < bb.minY || bb.maxY < aa.minY) continue;
        pairs.push([a, b]);
      }
    }

    // Narrowphase: build this step's contact manifolds.
    const fresh = new Map();
    for (const [a, b] of pairs) {
      const pts = collide(a, b);
      if (!pts.length) continue;
      const key = this.pairKey(a, b);
      const old = this.contacts.get(key);
      const kept = [];
      for (const p of pts) {
        // Match a point to the previous step's nearest point so warm
        // starting carries the accumulated impulse forward.
        let warm = null;
        if (old) {
          let best = Infinity;
          for (const o of old.points) {
            const d = (o.x - p.x) ** 2 + (o.y - p.y) ** 2;
            if (d < best) { best = d; warm = o; }
          }
          if (best > 900) warm = null; // farther than 30px: a new contact
        }
        kept.push({ ...p, jn: warm ? warm.jn : 0, jt: warm ? warm.jt : 0 });
      }
      fresh.set(key, { a, b, points: kept });
    }

    // Solve: warm start, then velocity iterations, then position correction.
    for (const c of fresh.values()) applyWarmStart(c);
    const ITER = 10;
    for (let it = 0; it < ITER; it++) {
      for (const c of fresh.values()) solveContact(c, dt);
    }
    for (const c of fresh.values()) correctPositions(c);
    this.contacts = fresh;

    // Sleep: a body that barely moves for a while goes to sleep.
    for (const b of this.bodies) {
      if (b.static) continue;
      const speed = Math.hypot(b.vx, b.vy) + Math.abs(b.angVel) * 20;
      if (speed < 6) {
        b.sleepTimer += dt;
        if (b.sleepTimer > 0.6) {
          b.sleeping = true;
          b.vx = b.vy = b.angVel = 0;
        }
      } else {
        b.sleepTimer = 0;
        b.sleeping = false;
      }
    }
  }

  // Radial explosion: shove bodies away from (x, y) and wake them.
  blast(x, y, radius, power) {
    for (const b of this.bodies) {
      if (b.static) continue;
      const dx = b.x - x, dy = b.y - y;
      const d = Math.hypot(dx, dy);
      if (d > radius + 40) continue;
      const fall = 1 - Math.min(1, d / radius);
      const n = d > 1 ? { x: dx / d, y: dy / d } : { x: 0, y: -1 };
      const imp = power * fall * (0.4 + 0.6 * fall);
      b.wake();
      b.vx += n.x * imp * b.invMass * 60;
      b.vy += n.y * imp * b.invMass * 60 - 60 * fall;
      b.angVel += (Math.random() - 0.5) * 6 * fall;
      b.flash = 1;
    }
    return this.bodies.filter((b) => !b.static && Math.hypot(b.x - x, b.y - y) < radius + 40).length;
  }

  kineticEnergy() {
    let e = 0;
    for (const b of this.bodies) {
      if (b.static || b.sleeping) continue;
      e += 0.5 * b.mass * (b.vx * b.vx + b.vy * b.vy) + 0.5 * b.inertia * b.angVel * b.angVel;
    }
    return e;
  }
}

// ---- narrowphase ----

function collide(a, b) {
  if (a.kind === 'circle' && b.kind === 'circle') return collideCircleCircle(a, b);
  // collideCircleBox returns the normal from the box to the circle. The
  // manifold normal must point from A to B, so flip it only when the circle
  // is A (box-to-circle then points B-to-A); when the box is A it already
  // points A-to-B.
  if (a.kind === 'circle' && b.kind === 'box') {
    return collideCircleBox(a, b).map((p) => ({ ...p, nx: -p.nx, ny: -p.ny }));
  }
  if (a.kind === 'box' && b.kind === 'circle') return collideCircleBox(b, a);
  return collideBoxBox(a, b);
}

function collideCircleCircle(a, b) {
  const dx = b.x - a.x, dy = b.y - a.y;
  const d = Math.hypot(dx, dy);
  const r = a.radius + b.radius;
  if (d >= r || d < 1e-9) return [];
  const n = { x: dx / d, y: dy / d };
  const px = a.x + n.x * a.radius, py = a.y + n.y * a.radius;
  return [{ x: px, y: py, nx: n.x, ny: n.y, pen: r - d }];
}

function collideCircleBox(circle, box) {
  // Closest point on the box to the circle centre, in the box's local frame.
  const c = Math.cos(-box.angle), s = Math.sin(-box.angle);
  const dx = circle.x - box.x, dy = circle.y - box.y;
  const lx = dx * c - dy * s, ly = dx * s + dy * c;
  const hw = box.w / 2, hh = box.h / 2;
  const cx = clamp(lx, -hw, hw), cy = clamp(ly, -hh, hh);
  const inside = lx >= -hw && lx <= hw && ly >= -hh && ly <= hh;
  let localNx, localNy, pen;
  if (inside) {
    // Centre inside the box: push out along the least-penetration axis.
    const px = hw - Math.abs(lx), py = hh - Math.abs(ly);
    if (px < py) {
      localNx = lx >= 0 ? 1 : -1; localNy = 0; pen = px + circle.radius;
    } else {
      localNx = 0; localNy = ly >= 0 ? 1 : -1; pen = py + circle.radius;
    }
  } else {
    const ddx = lx - cx, ddy = ly - cy;
    const d = Math.hypot(ddx, ddy);
    if (d >= circle.radius) return [];
    localNx = ddx / d; localNy = ddy / d; pen = circle.radius - d;
  }
  // Normal must point from the closest point on the box back to the circle
  // centre — flipped, the ball gets no support and wedges under things.
  const cw = Math.cos(box.angle), sw = Math.sin(box.angle);
  const nx = localNx * cw - localNy * sw;
  const ny = localNx * sw + localNy * cw;
  const px = circle.x - nx * circle.radius;
  const py = circle.y - ny * circle.radius;
  return [{ x: px, y: py, nx, ny, pen }];
}

function projectBox(box, axis) {
  const cs = box.corners();
  let min = Infinity, max = -Infinity;
  for (const p of cs) {
    const d = dot(p, axis);
    min = Math.min(min, d); max = Math.max(max, d);
  }
  return { min, max };
}

function collideBoxBox(a, b) {
  const axes = [...a.axes(), ...b.axes()];
  let bestOverlap = Infinity;
  let bestAxis = null;
  for (const axis of axes) {
    const pa = projectBox(a, axis), pb = projectBox(b, axis);
    const overlap = Math.min(pa.max, pb.max) - Math.max(pa.min, pb.min);
    if (overlap <= 0) return [];
    if (overlap < bestOverlap) { bestOverlap = overlap; bestAxis = axis; }
  }
  // Make the axis point from A to B.
  const toB = { x: b.x - a.x, y: b.y - a.y };
  if (!bestAxis || !Number.isFinite(bestOverlap)) return []; // a body with a non-finite position: no contact
  if (dot(bestAxis, toB) < 0) bestAxis = { x: -bestAxis.x, y: -bestAxis.y };
  return clipManifold(a, b, bestAxis, bestOverlap);
}

function supportFace(box, dir) {
  // The face of the box whose outward normal is most aligned with dir.
  // All four face normals count: with only +x/+y the -x/-y faces could
  // never be picked, and the clip below would return no contacts at all.
  const axes = box.axes();
  const normals = [
    axes[0], { x: -axes[0].x, y: -axes[0].y },
    axes[1], { x: -axes[1].x, y: -axes[1].y },
  ];
  let best = -Infinity, bestAxis = normals[0];
  for (const ax of normals) {
    const d = dot(ax, dir);
    if (d > best) { best = d; bestAxis = ax; }
  }
  const c = box.corners();
  let bestDot = -Infinity;
  for (const p of c) {
    const d = dot(p, bestAxis);
    if (d > bestDot) bestDot = d;
  }
  const face = c.filter((p) => Math.abs(dot(p, bestAxis) - bestDot) < 0.01);
  return { points: face, normal: bestAxis };
}

function clipSegment(points, normal, offset) {
  // Keep the part of the segment on the negative side of the plane.
  const out = [];
  if (points.length < 2) return points;
  const d0 = dot(points[0], normal) - offset;
  const d1 = dot(points[1], normal) - offset;
  if (d0 <= 0) out.push(points[0]);
  if (d1 <= 0) out.push(points[1]);
  if (d0 * d1 < 0) {
    const t = d0 / (d0 - d1);
    out.push({
      x: points[0].x + (points[1].x - points[0].x) * t,
      y: points[0].y + (points[1].y - points[0].y) * t,
    });
  }
  return out;
}

function clipManifold(a, b, axis, overlap) {
  // Reference face on the box whose face is most square to the axis,
  // incident face on the other, clipped to the reference face's sides.
  const faceA = supportFace(a, axis);
  const faceB = supportFace(b, { x: -axis.x, y: -axis.y });
  const alignA = dot(faceA.normal, axis);
  const alignB = dot(faceB.normal, { x: -axis.x, y: -axis.y });
  let ref, inc, refAxis = axis;
  if (alignA >= alignB) { ref = faceA; inc = faceB; }
  else { ref = faceB; inc = faceA; refAxis = { x: -axis.x, y: -axis.y }; }
  const refCenter = {
    x: (ref.points[0].x + ref.points[1].x) / 2,
    y: (ref.points[0].y + ref.points[1].y) / 2,
  };
  const tangent = { x: -refAxis.y, y: refAxis.x };
  const refOffset = dot(refCenter, refAxis);
  const tA = dot(ref.points[0], tangent);
  const tB = dot(ref.points[1], tangent);
  const tLo = Math.min(tA, tB), tHi = Math.max(tA, tB);
  let pts = clipSegment(inc.points, { x: -tangent.x, y: -tangent.y }, -tLo);
  pts = clipSegment(pts, tangent, tHi);
  // Keep the clipped points that sit behind the reference face plane
  // (inside the reference box): penetration is how far behind the plane
  // they are, capped at the SAT overlap. A single corner contact spins a
  // resting box off its stack, so keep at most the two deepest points.
  const out = [];
  for (const p of pts) {
    const sep = refOffset - dot(p, refAxis);
    if (sep >= -0.5) {
      out.push({ x: p.x, y: p.y, nx: axis.x, ny: axis.y, pen: clamp(sep, 0.5, overlap) });
    }
  }
  out.sort((p, q) => q.pen - p.pen);
  return out.slice(0, 2);
}

// ---- solver ----

function contactMass(a, b, p, nx, ny) {
  const ra = { x: p.x - a.x, y: p.y - a.y };
  const rb = { x: p.x - b.x, y: p.y - b.y };
  const rnA = cross(ra, { x: nx, y: ny });
  const rnB = cross(rb, { x: nx, y: ny });
  const k = a.invMass + b.invMass + a.invInertia * rnA * rnA + b.invInertia * rnB * rnB;
  return k > 1e-9 ? 1 / k : 0;
}

function applyWarmStart(c) {
  const { a, b } = c;
  for (const p of c.points) {
    if (p.jn === 0 && p.jt === 0) continue;
    const tx = -p.ny, ty = p.nx;
    const ix = p.nx * p.jn + tx * p.jt;
    const iy = p.ny * p.jn + ty * p.jt;
    a.applyImpulse(-ix, -iy, p.x, p.y);
    b.applyImpulse(ix, iy, p.x, p.y);
  }
}

function solveContact(c, dt) {
  const { a, b } = c;
  const restitution = Math.min(a.restitution, b.restitution);
  const friction = Math.sqrt(a.friction * b.friction);
  for (const p of c.points) {
    const va = a.pointVelocity(p.x, p.y);
    const vb = b.pointVelocity(p.x, p.y);
    const rv = { x: vb.x - va.x, y: vb.y - va.y };
    const vn = dot(rv, { x: p.nx, y: p.ny });

    const kn = contactMass(a, b, p, p.nx, p.ny);
    // Restitution only kicks in above a small impact speed, so resting
    // contacts do not jitter.
    const bias = vn < -40 ? -restitution * vn : 0;
    let djn = (bias - vn) * kn;
    const oldJn = p.jn;
    p.jn = Math.max(0, oldJn + djn);
    djn = p.jn - oldJn;

    const tx = -p.ny, ty = p.nx;
    const vt = dot(rv, { x: tx, y: ty });
    const kt = contactMass(a, b, p, tx, ty);
    let djt = -vt * kt;
    const maxFriction = friction * p.jn;
    const oldJt = p.jt;
    p.jt = clamp(oldJt + djt, -maxFriction, maxFriction);
    djt = p.jt - oldJt;

    const ix = p.nx * djn + tx * djt;
    const iy = p.ny * djn + ty * djt;
    a.applyImpulse(-ix, -iy, p.x, p.y);
    b.applyImpulse(ix, iy, p.x, p.y);

    if (djn > 900 && a.onImpact) a.onImpact?.(p, djn);
    if (djn > 900 && b.onImpact) b.onImpact?.(p, djn);
    // Wake a sleeping body that just took a real hit.
    if (djn > 300) { a.wake(); b.wake(); }
  }
}

function correctPositions(c) {
  const { a, b } = c;
  const slop = 0.5;
  const percent = 0.6;
  for (const p of c.points) {
    const corr = Math.max(0, p.pen - slop) * percent;
    if (corr <= 0) continue;
    const totalInv = a.invMass + b.invMass;
    if (totalInv <= 0) continue;
    const ax = -p.nx * corr * (a.invMass / totalInv);
    const ay = -p.ny * corr * (a.invMass / totalInv);
    const bx = p.nx * corr * (b.invMass / totalInv);
    const by = p.ny * corr * (b.invMass / totalInv);
    a.x += ax; a.y += ay;
    b.x += bx; b.y += by;
  }
}
