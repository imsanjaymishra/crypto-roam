/**
 * Full-screen atmospheric FX canvas overlay:
 * - Live falling snow in Rocky Mountains / Aspen
 * - Coastal mist in San Francisco & Seattle
 * - Hyperloop supersonic cyan warp-tube streaks
 * - Flight speed cloud streaks
 * - Floating "+BTC / +DOGE" golden pickup bursts
 */
export class WeatherFxOverlay {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.snowflakes = [];
    this.streaks = [];
    this.popups = [];
    this._resize();
    window.addEventListener('resize', () => this._resize());

    for (let i = 0; i < 110; i++) {
      this.snowflakes.push({
        x: Math.random() * this.w,
        y: Math.random() * this.h,
        r: 1.5 + Math.random() * 3.2,
        vy: 35 + Math.random() * 65,
        vx: -15 + Math.random() * 30,
      });
    }
    for (let i = 0; i < 42; i++) {
      this.streaks.push({
        angle: Math.random() * Math.PI * 2,
        dist: 60 + Math.random() * 480,
        speed: 450 + Math.random() * 650,
      });
    }
  }

  _resize() {
    this.w = window.innerWidth;
    this.h = window.innerHeight;
    this.canvas.width = this.w;
    this.canvas.height = this.h;
  }

  spawnPickupText(text, color = '#f7c348') {
    this.popups.push({
      text,
      color,
      x: this.w * 0.5 + (Math.random() - 0.5) * 80,
      y: this.h * 0.48,
      age: 0,
      maxAge: 1.6,
    });
  }

  update(dt, biome, modeId, speedRatio) {
    const ctx = this.ctx;
    ctx.clearRect(0, 0, this.w, this.h);

    // 1. Live Falling Snow in Rocky Mountains / Aspen
    if (biome === 'snow') {
      ctx.fillStyle = 'rgba(245, 252, 255, 0.85)';
      for (const s of this.snowflakes) {
        s.x += (s.vx + Math.sin(s.y * 0.015) * 18) * dt;
        s.y += s.vy * dt;
        if (s.y > this.h + 10) {
          s.y = -10;
          s.x = Math.random() * this.w;
        }
        if (s.x < -10) s.x = this.w + 10;
        if (s.x > this.w + 10) s.x = -10;
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // 2. Coastal Mist vignette in San Francisco / Seattle
    if (biome === 'fog') {
      const grad = ctx.createRadialGradient(
        this.w * 0.5,
        this.h * 0.5,
        this.w * 0.22,
        this.w * 0.5,
        this.h * 0.5,
        this.w * 0.72
      );
      grad.addColorStop(0, 'rgba(215, 232, 248, 0)');
      grad.addColorStop(1, 'rgba(205, 224, 245, 0.22)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, this.w, this.h);
    }

    // 3. Hyperloop Supersonic Cyan Maglev Warp Tunnel OR Flight Speed Lines
    if ((modeId === 'hyperloop' || modeId === 'flight') && speedRatio > 0.2) {
      const cx = this.w * 0.5;
      const cy = this.h * 0.46;
      const isHyper = modeId === 'hyperloop';
      ctx.strokeStyle = isHyper
        ? `rgba(56, 217, 255, ${0.22 + speedRatio * 0.45})`
        : `rgba(255, 255, 255, ${0.12 + speedRatio * 0.25})`;
      ctx.lineWidth = isHyper ? 2.4 : 1.5;

      for (const st of this.streaks) {
        st.dist += st.speed * (0.4 + speedRatio) * dt;
        if (st.dist > Math.max(this.w, this.h) * 0.75) {
          st.dist = 55 + Math.random() * 90;
          st.angle = Math.random() * Math.PI * 2;
        }
        const len = isHyper ? 65 + speedRatio * 90 : 35 + speedRatio * 55;
        const x1 = cx + Math.cos(st.angle) * st.dist;
        const y1 = cy + Math.sin(st.angle) * st.dist;
        const x2 = cx + Math.cos(st.angle) * (st.dist + len);
        const y2 = cy + Math.sin(st.angle) * (st.dist + len);
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();
      }
    }

    // 4. Floating Golden Crypto Pickup Popups
    for (let i = this.popups.length - 1; i >= 0; i--) {
      const p = this.popups[i];
      p.age += dt;
      if (p.age >= p.maxAge) {
        this.popups.splice(i, 1);
        continue;
      }
      const norm = p.age / p.maxAge;
      const alpha = 1 - norm * norm;
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.font = '800 18px -apple-system, BlinkMacSystemFont, Inter, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#08101e';
      ctx.fillText(p.text, p.x + 1.5, p.y - norm * 62 + 1.5);
      ctx.fillStyle = p.color;
      ctx.fillText(p.text, p.x, p.y - norm * 62);
      ctx.restore();
    }
  }
}
