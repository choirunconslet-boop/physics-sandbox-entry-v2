// WreckWorks renderer — everything on screen is drawn in code: sky, hills,
// yard, material textures, particles and screen shake. No image assets.

import { MATERIALS } from './scenes.js';

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.particles = [];
    this.shake = 0;
    this.width = canvas.width;
    this.height = canvas.height;
    this.time = 0;
  }

  resize(width, height) {
    this.canvas.width = width;
    this.canvas.height = height;
    this.width = width;
    this.height = height;
  }

  addShake(amount) { this.shake = Math.min(14, this.shake + amount); }

  spawnDust(x, y, n, color = '#c9b896') {
    for (let i = 0; i < n; i++) {
      this.particles.push({
        x, y,
        vx: (Math.random() - 0.5) * 160,
        vy: -Math.random() * 120 - 20,
        life: 0.5 + Math.random() * 0.5,
        max: 1,
        size: 3 + Math.random() * 5,
        color,
        kind: 'dust',
      });
    }
  }

  spawnSparks(x, y, n) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = 120 + Math.random() * 260;
      this.particles.push({
        x, y,
        vx: Math.cos(a) * sp, vy: Math.sin(a) * sp,
        life: 0.25 + Math.random() * 0.3, max: 0.55,
        size: 2 + Math.random() * 3,
        color: ['#ffd34d', '#ff9a3d', '#fff3b0'][i % 3],
        kind: 'spark',
      });
    }
  }

  spawnConfetti(x, y, n) {
    const colors = ['#d84a4a', '#4a90d8', '#4ad87a', '#ffd34d', '#e86aa8'];
    for (let i = 0; i < n; i++) {
      this.particles.push({
        x, y,
        vx: (Math.random() - 0.5) * 420,
        vy: -Math.random() * 380 - 60,
        life: 1 + Math.random() * 0.8, max: 1.8,
        size: 4 + Math.random() * 4,
        color: colors[i % colors.length],
        kind: 'confetti',
        spin: (Math.random() - 0.5) * 12,
        angle: Math.random() * Math.PI,
      });
    }
  }

  draw(world, groundY, ui) {
    const ctx = this.ctx;
    const W = this.width, H = this.height;
    this.time += 1 / 60;
    ctx.save();
    if (this.shake > 0.3) {
      ctx.translate((Math.random() - 0.5) * this.shake, (Math.random() - 0.5) * this.shake);
      this.shake *= 0.88;
    } else {
      this.shake = 0;
    }

    // Sky.
    const sky = ctx.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0, '#7ec3ee');
    sky.addColorStop(0.55, '#a8d8f0');
    sky.addColorStop(1, '#e8f3d8');
    ctx.fillStyle = sky;
    ctx.fillRect(-20, -20, W + 40, H + 40);

    // Sun + drifting clouds.
    ctx.fillStyle = '#ffd94d';
    ctx.beginPath(); ctx.arc(W - 120, 84, 34, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    for (let i = 0; i < 3; i++) {
      const cx = ((this.time * 6 + i * 430) % (W + 300)) - 150;
      const cy = 70 + i * 46;
      ctx.beginPath();
      ctx.ellipse(cx, cy, 62, 18, 0, 0, Math.PI * 2);
      ctx.ellipse(cx + 34, cy + 6, 44, 14, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // Distant hills.
    ctx.fillStyle = '#8fbf7a';
    ctx.beginPath();
    ctx.moveTo(-20, groundY);
    for (let x = -20; x <= W + 20; x += 40) {
      ctx.lineTo(x, groundY - 46 - Math.sin(x * 0.008 + 1.2) * 34 - Math.sin(x * 0.021) * 12);
    }
    ctx.lineTo(W + 20, groundY);
    ctx.closePath(); ctx.fill();

    // Ground: dirt with a grass lip.
    ctx.fillStyle = '#6b5a44';
    ctx.fillRect(-20, groundY, W + 40, H - groundY + 20);
    ctx.fillStyle = '#5d9b4a';
    ctx.fillRect(-20, groundY - 6, W + 40, 12);
    ctx.fillStyle = 'rgba(0,0,0,0.12)';
    for (let x = 10; x < W; x += 46) {
      ctx.fillRect(x, groundY + 16 + (x % 92 === 10 ? 8 : 0), 22, 4);
    }

    // Painted pad (tower scene): a visual strip, not a physics body.
    if (world.pad) {
      ctx.fillStyle = world.pad.color;
      ctx.fillRect(world.pad.x, world.pad.y, world.pad.w, world.pad.h);
      ctx.fillStyle = 'rgba(255,255,255,0.25)';
      ctx.fillRect(world.pad.x, world.pad.y, world.pad.w, 2);
    }

    // Bodies.
    for (const b of world.bodies) this.drawBody(b);

    // Particles.
    const dt = 1 / 60;
    this.particles = this.particles.filter((p) => (p.life -= dt) > 0);
    for (const p of this.particles) {
      p.x += p.vx * dt; p.y += p.vy * dt;
      p.vy += (p.kind === 'confetti' ? 500 : 160) * dt;
      if (p.kind === 'confetti') p.angle += p.spin * dt;
      ctx.globalAlpha = Math.max(0, p.life / p.max);
      ctx.fillStyle = p.color;
      if (p.kind === 'confetti') {
        ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.angle);
        ctx.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2);
        ctx.restore();
      } else {
        ctx.beginPath(); ctx.arc(p.x, p.y, p.size * (p.life / p.max), 0, Math.PI * 2); ctx.fill();
      }
    }
    ctx.globalAlpha = 1;

    // Aim preview: dotted arc from the spawn point while dragging.
    if (ui.aim) {
      ctx.strokeStyle = 'rgba(255,255,255,0.9)';
      ctx.fillStyle = 'rgba(255,255,255,0.9)';
      ctx.lineWidth = 2;
      const steps = 14;
      for (let i = 0; i < steps; i++) {
        const t = i / steps;
        const px = ui.aim.x + ui.aim.vx * t * 0.9;
        const py = ui.aim.y + ui.aim.vy * t * 0.9 + 0.5 * 980 * (t * 0.9) ** 2 * 0.4;
        ctx.beginPath(); ctx.arc(px, py, i === 0 ? 5 : 3, 0, Math.PI * 2); ctx.fill();
      }
    }

    // Mouse grab line.
    if (ui.grab) {
      ctx.strokeStyle = 'rgba(40,40,40,0.55)';
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 6]);
      ctx.beginPath();
      ctx.moveTo(ui.grab.x, ui.grab.y);
      ctx.lineTo(ui.grab.bx, ui.grab.by);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    ctx.restore();
  }

  drawBody(b) {
    const ctx = this.ctx;
    ctx.save();
    ctx.translate(b.x, b.y);
    ctx.rotate(b.angle);
    const flash = b.flash > 0 ? b.flash : 0;
    if (b.kind === 'circle') {
      const r = b.radius;
      ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.fillStyle = b.color; ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = 'rgba(0,0,0,0.28)';
      ctx.stroke();
      if (b.material === 'balloon') {
        ctx.fillStyle = 'rgba(255,255,255,0.5)';
        ctx.beginPath(); ctx.arc(-r * 0.35, -r * 0.4, r * 0.28, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = 'rgba(60,40,50,0.5)';
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(0, r); ctx.quadraticCurveTo(6, r + 16, 0, r + 26); ctx.stroke();
      } else {
        // A spoke so spin is visible.
        ctx.strokeStyle = 'rgba(255,255,255,0.55)';
        ctx.lineWidth = 3;
        ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(r * 0.8, 0); ctx.stroke();
        ctx.fillStyle = 'rgba(255,255,255,0.35)';
        ctx.beginPath(); ctx.arc(-r * 0.3, -r * 0.35, r * 0.22, 0, Math.PI * 2); ctx.fill();
      }
      if (b.userData.bridgeBall) {
        ctx.fillStyle = '#fff';
        ctx.font = 'bold 13px sans-serif';
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText('★', 0, 1);
      }
    } else {
      const w = b.w, h = b.h;
      ctx.fillStyle = b.color;
      ctx.fillRect(-w / 2, -h / 2, w, h);
      ctx.lineWidth = 3;
      ctx.strokeStyle = 'rgba(0,0,0,0.28)';
      ctx.strokeRect(-w / 2, -h / 2, w, h);
      const mat = MATERIALS[b.material];
      ctx.strokeStyle = 'rgba(0,0,0,0.18)';
      ctx.lineWidth = 1.5;
      if (b.material === 'wood') {
        for (let i = 1; i < 3; i++) {
          ctx.beginPath();
          ctx.moveTo(-w / 2 + 4, -h / 2 + (h * i) / 3);
          ctx.lineTo(w / 2 - 4, -h / 2 + (h * i) / 3);
          ctx.stroke();
        }
        ctx.fillStyle = 'rgba(0,0,0,0.25)';
        ctx.beginPath(); ctx.arc(-w / 2 + 8, -h / 2 + 8, 2.5, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.arc(w / 2 - 8, h / 2 - 8, 2.5, 0, Math.PI * 2); ctx.fill();
      } else if (b.material === 'steel') {
        ctx.fillStyle = 'rgba(255,255,255,0.4)';
        ctx.fillRect(-w / 2 + 3, -h / 2 + 3, w - 6, 5);
        ctx.fillStyle = 'rgba(0,0,0,0.3)';
        ctx.beginPath(); ctx.arc(-w / 2 + 9, -h / 2 + 9, 2.5, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.arc(w / 2 - 9, -h / 2 + 9, 2.5, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.arc(-w / 2 + 9, h / 2 - 9, 2.5, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.arc(w / 2 - 9, h / 2 - 9, 2.5, 0, Math.PI * 2); ctx.fill();
      } else if (b.material === 'ice') {
        ctx.fillStyle = 'rgba(255,255,255,0.55)';
        ctx.beginPath();
        ctx.moveTo(-w / 2 + 6, -h / 2 + 4);
        ctx.lineTo(w / 2 - 14, -h / 2 + 4);
        ctx.lineTo(-w / 2 + 6, h / 2 - 4);
        ctx.closePath(); ctx.fill();
      } else if (b.material === 'rubber') {
        ctx.fillStyle = 'rgba(255,255,255,0.3)';
        ctx.fillRect(-w / 2 + 4, -h / 2 + 4, w - 8, 6);
      }
      if (b.userData.domino) {
        ctx.fillStyle = '#fff';
        ctx.beginPath(); ctx.arc(0, -h / 4, 3, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.arc(0, h / 4, 3, 0, Math.PI * 2); ctx.fill();
      }
      if (b.userData.flag) {
        ctx.fillStyle = '#d84a4a';
        ctx.beginPath();
        ctx.moveTo(0, -h / 2);
        ctx.lineTo(34, -h / 2 + 14);
        ctx.lineTo(0, -h / 2 + 28);
        ctx.closePath(); ctx.fill();
      }
      if (b.userData.slope) {
        ctx.fillStyle = 'rgba(255,255,255,0.25)';
        ctx.font = 'bold 12px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('▼ AVALANCHE SLOPE ▼', 0, -14);
      }
    }
    if (flash > 0) {
      ctx.globalAlpha = flash * 0.6;
      ctx.fillStyle = '#fff';
      if (b.kind === 'circle') {
        ctx.beginPath(); ctx.arc(0, 0, b.radius, 0, Math.PI * 2); ctx.fill();
      } else {
        ctx.fillRect(-b.w / 2, -b.h / 2, b.w, b.h);
      }
      ctx.globalAlpha = 1;
    }
    if (b.sleeping) {
      ctx.globalAlpha = 0.5;
      ctx.fillStyle = '#fff';
      ctx.font = 'bold 11px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('z', b.kind === 'circle' ? b.radius * 0.7 : b.w / 2 - 8, b.kind === 'circle' ? -b.radius * 0.7 : -b.h / 2 + 12);
      ctx.globalAlpha = 1;
    }
    ctx.restore();
  }
}
