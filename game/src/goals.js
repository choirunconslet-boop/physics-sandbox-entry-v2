// WreckWorks goals — the three +100 challenges and the score. Each goal
// watches the bodies its scene built and reports progress 0..1; when a goal
// completes it fires once and adds 100 points.

export class GoalTracker {
  constructor() {
    this.score = 0;
    this.done = new Set();
    this.progress = { tower: 0, bridge: 0, domino: 0 };
    this.message = '';
    this.messageTimer = 0;
    this.onWin = null; // (goalId) => void, wired by main.js for the chime
  }

  reset() {
    this.score = 0;
    this.done.clear();
    this.progress = { tower: 0, bridge: 0, domino: 0 };
    this.message = '';
    this.messageTimer = 0;
  }

  complete(goalId, text) {
    if (this.done.has(goalId)) return;
    this.done.add(goalId);
    this.score += 100;
    this.message = text;
    this.messageTimer = 4;
    if (this.onWin) this.onWin(goalId);
  }

  update(scene, width, groundY) {
    if (this.messageTimer > 0) this.messageTimer -= 1 / 60;
    if (!scene || !scene.goal) return;

    if (scene.goal === 'tower') {
      // A block counts as toppled when it lies mostly flat or has been
      // knocked off the pad sideways — 8 of 10 wins.
      const plat = scene.goalPlatform;
      let fallen = 0;
      for (const b of scene.goalBodies) {
        const flat = Math.abs(Math.sin(b.angle)) > 0.6;
        const offSide = Math.abs(b.x - plat.x) > plat.w / 2 + 20;
        if (flat || offSide) fallen++;
      }
      this.progress.tower = fallen / 8;
      if (fallen >= 8) this.complete('tower', 'Tower toppled! +100 — the platform is clear.');
    }

    if (scene.goal === 'domino') {
      // A domino counts as toppled when it lies mostly flat.
      let down = 0;
      for (const b of scene.goalBodies) {
        const tilt = Math.abs(Math.sin(b.angle));
        if (tilt > 0.7 || b.y > groundY - 20) down++;
      }
      this.progress.domino = down / scene.goalBodies.length;
      if (down >= scene.goalBodies.length) {
        this.complete('domino', 'Domino run complete! All 13 down. +100');
      }
    }

    if (scene.goal === 'bridge') {
      // The steel ball wins when it rests on (or past) the right cliff.
      const ball = scene.goalBall;
      const reached = ball.x > scene.goalX - 120 && ball.y < scene.goalY + 40 && Math.abs(ball.vx) < 120;
      const crossed = ball.x > scene.goalX - 40;
      this.progress.bridge = crossed ? 1 : Math.max(0, Math.min(1, (ball.x - 190) / (scene.goalX - 190)));
      if (reached || crossed) {
        this.complete('bridge', 'Bridge crossed! The steel ball made it over. +100');
      }
    }
  }

  statusLine(scene) {
    if (this.messageTimer > 0) return this.message;
    if (!scene || !scene.goal) return 'Free play — build anything, break everything.';
    if (scene.goal === 'tower') {
      const n = Math.round(this.progress.tower * 8);
      return `Topple the tower: ${n}/8 blocks off the platform.`;
    }
    if (scene.goal === 'domino') {
      const n = Math.round(this.progress.domino * 13);
      return `Domino run: ${n}/13 down.`;
    }
    if (scene.goal === 'bridge') {
      return `Bridge the gap: lay planks, roll the steel ball to the red flag. ${Math.round(this.progress.bridge * 100)}% across.`;
    }
    return '';
  }
}
