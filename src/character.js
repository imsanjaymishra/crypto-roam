/**
 * 60 FPS Animated 3rd-Person Character & 7-Vehicle Renderer for Crypto Roam.
 * Draws a real articulated walking/running traveler (swinging legs, arms, backpack, head bob, footstep dust),
 * pedaling cyclist, leaning superbike, sports car with LED taillights, bullet train,
 * glowing Hyperloop maglev pod, and banking private jet with wingtip contrails!
 */
export class CharacterRig {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.size = 150;
    this.canvas.width = this.size * this.dpr;
    this.canvas.height = this.size * this.dpr;
    this.canvas.style.width = `${this.size}px`;
    this.canvas.style.height = `${this.size}px`;
    this.ctx.scale(this.dpr, this.dpr);

    this.phase = 0;
    this.lean = 0;
    this.dust = [];
  }

  _spawnDust(x, y, vx, vy, color = 'rgba(235, 228, 212, 0.55)', r = 3.5) {
    if (this.dust.length > 26) return;
    this.dust.push({ x, y, vx, vy, r, age: 0, maxAge: 0.45 + Math.random() * 0.25, color });
  }

  update(dt, modeId, speedKmh, maxKmh, steerDir, isBoost) {
    const ctx = this.ctx;
    const w = this.size;
    const h = this.size;
    ctx.clearRect(0, 0, w, h);

    const speedRatio = Math.min(1.4, Math.abs(speedKmh) / Math.max(maxKmh, 1));
    const isMoving = Math.abs(speedKmh) > 0.35;

    // Advance animation gait/wheel phase proportional to actual speed
    if (isMoving) {
      const rate = modeId === 'walk' ? 7.5 + speedRatio * 5.5 : 8.0 + speedRatio * 10.0;
      this.phase += dt * rate;
    } else {
      this.phase += dt * 2.2; // gentle idle breathing
    }

    // Smooth banking/leaning into left/right turns
    const targetLean = steerDir * (modeId === 'flight' ? 0.38 : modeId === 'motorbike' ? 0.3 : 0.16);
    this.lean += (targetLean - this.lean) * Math.min(1, dt * 10);

    // Update & draw dust / exhaust / contrail particles behind character
    for (let i = this.dust.length - 1; i >= 0; i--) {
      const p = this.dust[i];
      p.age += dt;
      if (p.age >= p.maxAge) {
        this.dust.splice(i, 1);
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      const alpha = 1 - p.age / p.maxAge;
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r * (0.7 + (p.age / p.maxAge) * 1.1), 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    ctx.save();
    ctx.translate(w / 2, h / 2 + 12);

    if (modeId === 'walk') {
      this._drawWalker(ctx, isMoving, speedRatio, isBoost);
    } else if (modeId === 'bicycle') {
      this._drawBicycle(ctx, isMoving, speedRatio);
    } else if (modeId === 'motorbike') {
      this._drawMotorbike(ctx, isMoving, speedRatio, isBoost);
    } else if (modeId === 'car') {
      this._drawCar(ctx, isMoving, speedRatio, isBoost);
    } else if (modeId === 'train') {
      this._drawTrain(ctx, isMoving, speedRatio);
    } else if (modeId === 'hyperloop') {
      this._drawHyperloop(ctx, isMoving, speedRatio, isBoost);
    } else if (modeId === 'flight') {
      this._drawJet(ctx, isMoving, speedRatio, isBoost);
    }

    ctx.restore();
  }

  _drawWalker(ctx, isMoving, speedRatio, isBoost) {
    const stride = isMoving ? Math.sin(this.phase) : 0;
    const strideOpp = isMoving ? Math.sin(this.phase + Math.PI) : 0;
    const liftL = isMoving ? Math.max(0, Math.cos(this.phase)) * 7.5 : 0;
    const liftR = isMoving ? Math.max(0, Math.cos(this.phase + Math.PI)) * 7.5 : 0;
    const bob = isMoving ? Math.abs(Math.sin(this.phase)) * (isBoost ? 5.5 : 3.5) : Math.sin(this.phase) * 1.2;

    // Footstep dust puffs on heel strike
    if (isMoving && Math.abs(Math.cos(this.phase)) < 0.12) {
      this._spawnDust(75 + (stride > 0 ? -7 : 7), 114, (Math.random() - 0.5) * 14, 18, 'rgba(240, 232, 215, 0.5)', 3.2);
    }

    // Ground contact shadow
    ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
    ctx.beginPath();
    ctx.ellipse(0, 26, 17 - bob * 0.4, 6.5, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.rotate(this.lean * 0.55);
    ctx.translate(0, -bob);

    // Legs (dark jeans + white/crimson sneakers)
    const drawLeg = (hipX, swing, lift) => {
      const footY = 23 - lift + swing * 4.5;
      const kneeY = 11 - lift * 0.5 + swing * 2;
      ctx.strokeStyle = '#1f2e47';
      ctx.lineWidth = 6.2;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(hipX, 2);
      ctx.lineTo(hipX * 1.05, kneeY);
      ctx.lineTo(hipX * 1.08, footY - 2);
      ctx.stroke();

      // Sneaker
      ctx.fillStyle = '#f8fafc';
      ctx.beginPath();
      ctx.ellipse(hipX * 1.08, footY, 4.6, 3.0, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ff5b37';
      ctx.fillRect(hipX * 1.08 - 3.2, footY - 1.5, 6.4, 1.6);
    };

    // Draw back leg first for depth
    if (stride > 0) {
      drawLeg(-5.5, stride, liftL);
      drawLeg(5.5, strideOpp, liftR);
    } else {
      drawLeg(5.5, strideOpp, liftR);
      drawLeg(-5.5, stride, liftL);
    }

    // Swinging Arms (opposite to legs!)
    const drawArm = (shX, swing) => {
      ctx.strokeStyle = '#e04f33';
      ctx.lineWidth = 4.6;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(shX, -15);
      ctx.lineTo(shX + (shX > 0 ? 2.5 : -2.5), -4 + swing * 6.5);
      ctx.stroke();
      ctx.fillStyle = '#f3c6a5';
      ctx.beginPath();
      ctx.arc(shX + (shX > 0 ? 2.5 : -2.5), -2 + swing * 6.5, 2.7, 0, Math.PI * 2);
      ctx.fill();
    };
    drawArm(-11, strideOpp);
    drawArm(11, stride);

    // Torso (vibrant explorer crimson-orange jacket)
    const torsoGrad = ctx.createLinearGradient(0, -18, 0, 4);
    torsoGrad.addColorStop(0, '#ff6842');
    torsoGrad.addColorStop(1, '#c93822');
    ctx.fillStyle = torsoGrad;
    ctx.beginPath();
    ctx.roundRect(-10.5, -18, 21, 22, 7);
    ctx.fill();

    // Explorer Backpack (seen from behind — sells the 3rd-person "Walk Across USA" vibe!)
    ctx.fillStyle = '#25354d';
    ctx.beginPath();
    ctx.roundRect(-7.5, -15, 15, 17, 5);
    ctx.fill();
    ctx.fillStyle = '#f7c348';
    ctx.fillRect(-5.5, -11, 11, 2.6);
    ctx.fillStyle = '#38d9ff';
    ctx.fillRect(-4.5, -4, 9, 2.2);

    // Head & Traveler Cap
    ctx.fillStyle = '#f3c6a5';
    ctx.beginPath();
    ctx.arc(0, -25, 7.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#1b283d';
    ctx.beginPath();
    ctx.arc(0, -27, 7.6, Math.PI, 0);
    ctx.fill();
    ctx.fillStyle = '#f7c348';
    ctx.fillRect(-7.5, -27.5, 15, 2.2);
  }

  _drawBicycle(ctx, isMoving, speedRatio) {
    const pedal = isMoving ? Math.sin(this.phase) : 0;
    const bob = isMoving ? Math.abs(Math.sin(this.phase)) * 2.2 : 0;

    ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
    ctx.beginPath();
    ctx.ellipse(0, 26, 13, 20, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.rotate(this.lean);
    ctx.translate(0, -bob);

    // Rear wheel
    ctx.fillStyle = '#1a202c';
    ctx.beginPath();
    ctx.roundRect(-3, 8, 6, 19, 3);
    ctx.fill();
    ctx.strokeStyle = '#38d9ff';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(0, 14);
    ctx.lineTo(0, -6);
    ctx.stroke();

    // Handlebars
    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(-13, -10);
    ctx.lineTo(13, -10);
    ctx.stroke();

    // Pumping knees
    ctx.strokeStyle = '#1f2e47';
    ctx.lineWidth = 5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-5, 4);
    ctx.lineTo(-7, 13 + pedal * 4);
    ctx.moveTo(5, 4);
    ctx.lineTo(7, 13 - pedal * 4);
    ctx.stroke();

    // Cyclist jersey + helmet
    ctx.fillStyle = '#ff5b37';
    ctx.beginPath();
    ctx.roundRect(-9, -15, 18, 19, 6);
    ctx.fill();
    ctx.fillStyle = '#f7c348';
    ctx.beginPath();
    ctx.arc(0, -21, 7, 0, Math.PI * 2);
    ctx.fill();
  }

  _drawMotorbike(ctx, isMoving, speedRatio, isBoost) {
    if (isMoving && (isBoost || speedRatio > 0.6)) {
      this._spawnDust(75, 114, (Math.random() - 0.5) * 10, 42, isBoost ? '#38d9ff' : '#ff8c42', isBoost ? 4.5 : 3);
    }

    ctx.fillStyle = 'rgba(0, 0, 0, 0.5)';
    ctx.beginPath();
    ctx.ellipse(0, 24, 15, 24, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.rotate(this.lean);

    // Wide rear racing tire
    ctx.fillStyle = '#11161f';
    ctx.beginPath();
    ctx.roundRect(-5.5, 8, 11, 20, 4);
    ctx.fill();

    // Sleek crimson-carbon fairing
    ctx.fillStyle = '#d93626';
    ctx.beginPath();
    ctx.moveTo(0, -26);
    ctx.quadraticCurveTo(13, -8, 9, 14);
    ctx.lineTo(-9, 14);
    ctx.quadraticCurveTo(-13, -8, 0, -26);
    ctx.fill();

    // Glowing LED tail light
    ctx.fillStyle = '#ff3838';
    ctx.shadowColor = '#ff3838';
    ctx.shadowBlur = 10;
    ctx.fillRect(-5, 11, 10, 3);
    ctx.shadowBlur = 0;

    // Rider jacket & aero helmet
    ctx.fillStyle = '#1d2738';
    ctx.beginPath();
    ctx.roundRect(-9, -12, 18, 18, 6);
    ctx.fill();
    ctx.fillStyle = '#f8fafc';
    ctx.beginPath();
    ctx.arc(0, -17, 7.5, 0, Math.PI * 2);
    ctx.fill();
  }

  _drawCar(ctx, isMoving, speedRatio, isBoost) {
    if (isMoving && isBoost) {
      this._spawnDust(64, 116, -4, 48, '#38d9ff', 4.5);
      this._spawnDust(86, 116, 4, 48, '#38d9ff', 4.5);
    }

    ctx.fillStyle = 'rgba(0, 0, 0, 0.52)';
    ctx.beginPath();
    ctx.roundRect(-22, -26, 44, 58, 14);
    ctx.fill();

    ctx.rotate(this.lean * 0.7);

    // Car body (metallic crimson grand tourer)
    const bodyGrad = ctx.createLinearGradient(-20, -28, 20, 28);
    bodyGrad.addColorStop(0, '#ff5238');
    bodyGrad.addColorStop(0.5, '#d62f1e');
    bodyGrad.addColorStop(1, '#8c1a12');
    ctx.fillStyle = bodyGrad;
    ctx.beginPath();
    ctx.roundRect(-19, -29, 38, 56, 11);
    ctx.fill();

    // Racing stripes
    ctx.fillStyle = 'rgba(255, 255, 255, 0.82)';
    ctx.fillRect(-4.5, -28, 3, 54);
    ctx.fillRect(1.5, -28, 3, 54);

    // Tinted glass cabin
    ctx.fillStyle = '#142033';
    ctx.beginPath();
    ctx.roundRect(-14, -14, 28, 26, 7);
    ctx.fill();

    // Glowing twin LED taillights
    ctx.fillStyle = '#ff2e2e';
    ctx.shadowColor = '#ff2e2e';
    ctx.shadowBlur = 12;
    ctx.fillRect(-16, 22, 9, 3.5);
    ctx.fillRect(7, 22, 9, 3.5);
    ctx.shadowBlur = 0;
  }

  _drawTrain(ctx, isMoving, speedRatio) {
    ctx.fillStyle = 'rgba(0, 0, 0, 0.48)';
    ctx.beginPath();
    ctx.roundRect(-15, -36, 30, 74, 10);
    ctx.fill();

    ctx.rotate(this.lean * 0.35);

    // Aerodynamic silver-and-cobalt bullet train
    const grad = ctx.createLinearGradient(-13, 0, 13, 0);
    grad.addColorStop(0, '#cbd5e1');
    grad.addColorStop(0.5, '#f8fafc');
    grad.addColorStop(1, '#94a3b8');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.roundRect(-12, -38, 24, 72, 12);
    ctx.fill();

    // Cobalt racing stripe & cockpit glass
    ctx.fillStyle = '#1d4ed8';
    ctx.fillRect(-12, -16, 24, 6);
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.roundRect(-9, -32, 18, 12, 6);
    ctx.fill();

    // Glowing headlight beam
    if (isMoving) {
      ctx.fillStyle = 'rgba(255, 244, 196, 0.32)';
      ctx.beginPath();
      ctx.moveTo(-7, -38);
      ctx.lineTo(7, -38);
      ctx.lineTo(18, -64);
      ctx.lineTo(-18, -64);
      ctx.closePath();
      ctx.fill();
    }
  }

  _drawHyperloop(ctx, isMoving, speedRatio, isBoost) {
    if (isMoving) {
      this._spawnDust(75, 118, (Math.random() - 0.5) * 16, 65, '#38d9ff', 5.5);
    }

    // Glowing translucent maglev tube rings
    ctx.strokeStyle = 'rgba(56, 217, 255, 0.55)';
    ctx.lineWidth = 2;
    for (let y = -28; y <= 28; y += 18) {
      ctx.beginPath();
      ctx.ellipse(0, y + ((this.phase * 9) % 18) - 9, 20, 6, 0, 0, Math.PI * 2);
      ctx.stroke();
    }

    ctx.rotate(this.lean * 0.4);

    // Titanium Hyperloop capsule
    ctx.fillStyle = '#e2f1ff';
    ctx.shadowColor = '#38d9ff';
    ctx.shadowBlur = 18;
    ctx.beginPath();
    ctx.roundRect(-10, -34, 20, 62, 10);
    ctx.fill();
    ctx.shadowBlur = 0;

    // Cyan plasma core strip
    ctx.fillStyle = '#38d9ff';
    ctx.fillRect(-2.5, -26, 5, 48);
  }

  _drawJet(ctx, isMoving, speedRatio, isBoost) {
    if (isMoving) {
      this._spawnDust(54, 108, -6, 52, 'rgba(255,255,255,0.6)', 3.2);
      this._spawnDust(96, 108, 6, 52, 'rgba(255,255,255,0.6)', 3.2);
      if (isBoost) {
        this._spawnDust(75, 114, 0, 65, '#ff9f43', 5);
      }
    }

    // Distant shadow far below on the ground
    ctx.fillStyle = 'rgba(0, 0, 0, 0.25)';
    ctx.beginPath();
    ctx.ellipse(12, 40, 24, 12, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.rotate(this.lean);

    // Swept jet wings
    ctx.fillStyle = '#e2e8f0';
    ctx.beginPath();
    ctx.moveTo(0, -14);
    ctx.lineTo(44, 14);
    ctx.lineTo(42, 20);
    ctx.lineTo(0, 6);
    ctx.lineTo(-42, 20);
    ctx.lineTo(-44, 14);
    ctx.closePath();
    ctx.fill();

    // Tail stabilizers
    ctx.beginPath();
    ctx.moveTo(0, 18);
    ctx.lineTo(18, 30);
    ctx.lineTo(16, 34);
    ctx.lineTo(0, 26);
    ctx.lineTo(-16, 34);
    ctx.lineTo(-18, 30);
    ctx.closePath();
    ctx.fill();

    // Sleek fuselage
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.ellipse(0, 0, 6.5, 32, 0, 0, Math.PI * 2);
    ctx.fill();

    // Gold stripe & cockpit glass
    ctx.fillStyle = '#f7c348';
    ctx.fillRect(-2, -14, 4, 38);
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.ellipse(0, -18, 4.2, 6.5, 0, 0, Math.PI * 2);
    ctx.fill();
  }
}
