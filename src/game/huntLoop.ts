import type { MonsterSpec } from "./monsters";
import { Rathalos3DRenderer } from "./rathalos3d";

export interface HuntLoopOptions {
  boss: MonsterSpec;
  roster: MonsterSpec[];
  audioEnabled: boolean;
  onScoreSubmit?: (score: number) =&gt; void;
  onSaveBestScore?: (bestScore: number) =&gt; void;
}

interface DamageNumber {
  x: number;
  y: number;
  value: number;
  isCrit: boolean;
  ttl: number;
}

interface TelegraphRing {
  x: number;
  y: number;
  radius: number;
  elapsed: number;
  duration: number;
  resolved: boolean;
}

export class HuntLoop {
  private readonly ctx: CanvasRenderingContext2D;
  private readonly options: HuntLoopOptions;
  private readonly rathalos3d: Rathalos3DRenderer;
  private width = 800;
  private height = 600;
  private dpr = 1;

  private rafId: number | null = null;
  private lastTs = 0;
  private elapsedTime = 0;
  private running = false;
  private paused = false;
  private audioEnabled: boolean;

  private boss: MonsterSpec;
  private bossX = 0;
  private bossY = 0;
  private bossHp: number;
  private bossEnraged = false;
  private bossRoarTimer = 0;
  private bossAttackCooldown = 1.6;

  private hunterX = 0;
  private hunterY = 140;
  private hunterHp = 100;
  private readonly hunterMaxHp = 100;
  private dodgeTimer = 0;
  private dodgeCooldown = 0;
  private comboStep = 0;
  private chargeTime = 0;
  private isCharging = false;

  private score = 0;
  private bestScore = 0;
  private victory = false;

  private readonly keys = new Set&lt;string&gt;();
  private readonly damageNumbers: DamageNumber[] = [];
  private readonly telegraphs: TelegraphRing[] = [];

  constructor(private readonly canvas: HTMLCanvasElement, options: HuntLoopOptions) {
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      throw new Error("Could not initialize 2D context for starter arena");
    }
    this.ctx = ctx;
    this.options = options;
    this.boss = options.boss;
    this.bossHp = options.boss.maxHp;
    this.audioEnabled = options.audioEnabled;
    this.rathalos3d = new Rathalos3DRenderer(280, 280);

    this.bindInput();
  }

  resize(width: number, height: number, dpr: number): void {
    this.width = width;
    this.height = height;
    this.dpr = dpr;
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  setAudioEnabled(enabled: boolean): void {
    this.audioEnabled = enabled;
  }

  setBestScore(bestScore: number): void {
    this.bestScore = Math.max(this.bestScore, bestScore);
  }

  start(): void {
    if (this.running) return;
    this.running = true;
    this.lastTs = performance.now();
    this.rafId = requestAnimationFrame(this.tick);
  }

  pause(): void {
    this.paused = true;
  }

  resume(): void {
    this.paused = false;
    this.lastTs = performance.now();
  }

  private bindInput(): void {
    window.addEventListener("keydown", (e) =&gt; {
      const key = e.key.toLowerCase();
      this.keys.add(key);
      if (key === " ") {
        this.performSlash();
      } else if (key === "shift") {
        this.performDodge();
      } else if (key === "e") {
        this.isCharging = true;
      }
    });

    window.addEventListener("keyup", (e) =&gt; {
      const key = e.key.toLowerCase();
      this.keys.delete(key);
      if (key === "e" &amp;&amp; this.isCharging) {
        this.releaseChargeAttack();
      }
    });
  }

  private performSlash(): void {
    if (this.victory || this.paused) return;
    const dist = Math.hypot(this.bossX - this.hunterX, this.bossY - this.hunterY);
    if (dist &lt;= 130) {
      this.comboStep = (this.comboStep % 3) + 1;
      const dmg = 34 + this.comboStep * 14;
      this.dealDamage(dmg, this.comboStep === 3);
    }
  }

  private releaseChargeAttack(): void {
    this.isCharging = false;
    const mult = Math.min(2.5, 1 + this.chargeTime);
    this.chargeTime = 0;
    const dist = Math.hypot(this.bossX - this.hunterX, this.bossY - this.hunterY);
    if (dist &lt;= 150) {
      this.dealDamage(Math.round(55 * mult), mult &gt;= 1.8);
    }
  }

  private performDodge(): void {
    if (this.dodgeCooldown &gt; 0 || this.victory || this.paused) return;
    this.dodgeTimer = 0.28;
    this.dodgeCooldown = 0.9;
  }

  private dealDamage(amount: number, isCrit: boolean): void {
    this.bossHp = Math.max(0, this.bossHp - amount);
    this.score += amount * (isCrit ? 2 : 1);
    this.damageNumbers.push({
      x: this.bossX + (Math.random() - 0.5) * 32,
      y: this.bossY - 24,
      value: amount,
      isCrit,
      ttl: 0.75,
    });

    if (!this.bossEnraged &amp;&amp; this.bossHp &lt;= this.boss.maxHp * this.boss.enrageThreshold) {
      this.bossEnraged = true;
      this.bossRoarTimer = 1.2;
    }

    if (this.bossHp === 0 &amp;&amp; !this.victory) {
      this.victory = true;
      this.score += this.hunterHp * 10;
      this.options.onScoreSubmit?.(this.score);
      if (this.score &gt; this.bestScore) {
        this.bestScore = this.score;
        this.options.onSaveBestScore?.(this.bestScore);
      }
    }
  }

  private readonly tick = (ts: number): void =&gt; {
    const dt = Math.min(0.05, Math.max(0, (ts - this.lastTs) / 1000));
    this.lastTs = ts;

    if (!this.paused) {
      this.update(dt);
    }
    this.render();

    if (this.running) {
      this.rafId = requestAnimationFrame(this.tick);
    }
  };

  private update(dt: number): void {
    this.elapsedTime += dt;
    this.bossRoarTimer = Math.max(0, this.bossRoarTimer - dt);

    const moveSpeed = 220;
    let dx = 0;
    let dy = 0;
    if (this.keys.has("w") || this.keys.has("arrowup")) dy -= 1;
    if (this.keys.has("s") || this.keys.has("arrowdown")) dy += 1;
    if (this.keys.has("a") || this.keys.has("arrowleft")) dx -= 1;
    if (this.keys.has("d") || this.keys.has("arrowright")) dx += 1;

    if (dx !== 0 || dy !== 0) {
      const len = Math.hypot(dx, dy);
      this.hunterX += (dx / len) * moveSpeed * dt;
      this.hunterY += (dy / len) * moveSpeed * dt;
    }

    this.dodgeTimer = Math.max(0, this.dodgeTimer - dt);
    this.dodgeCooldown = Math.max(0, this.dodgeCooldown - dt);
    if (this.isCharging) {
      this.chargeTime += dt;
    }

    if (!this.victory) {
      this.bossAttackCooldown -= dt * (this.bossEnraged ? 1.35 : 1);
      if (this.bossAttackCooldown &lt;= 0) {
        this.bossAttackCooldown = 2.4;
        this.bossRoarTimer = Math.max(this.bossRoarTimer, 0.55);
        this.telegraphs.push({
          x: this.hunterX,
          y: this.hunterY,
          radius: this.boss.telegraphRadius,
          elapsed: 0,
          duration: 1.0,
          resolved: false,
        });
      }
    }

    for (let i = this.telegraphs.length - 1; i &gt;= 0; i--) {
      const ring = this.telegraphs[i];
      ring.elapsed += dt;
      if (ring.elapsed &gt;= ring.duration &amp;&amp; !ring.resolved) {
        ring.resolved = true;
        const hitDist = Math.hypot(this.hunterX - ring.x, this.hunterY - ring.y);
        if (hitDist &lt;= ring.radius &amp;&amp; this.dodgeTimer &lt;= 0) {
          this.hunterHp = Math.max(0, this.hunterHp - this.boss.attackDamage);
        }
        this.telegraphs.splice(i, 1);
      }
    }

    for (let i = this.damageNumbers.length - 1; i &gt;= 0; i--) {
      const num = this.damageNumbers[i];
      num.y -= 36 * dt;
      num.ttl -= dt;
      if (num.ttl &lt;= 0) {
        this.damageNumbers.splice(i, 1);
      }
    }
  }

  render(): void {
    const ctx = this.ctx;
    ctx.clearRect(0, 0, this.width, this.height);

    // Arena background
    ctx.fillStyle = "#161b22";
    ctx.fillRect(0, 0, this.width, this.height);

    const cx = this.width / 2;
    const cy = this.height / 2;

    // Telegraph rings
    for (const ring of this.telegraphs) {
      const progress = Math.min(1, ring.elapsed / ring.duration);
      ctx.beginPath();
      ctx.arc(cx + ring.x, cy + ring.y, ring.radius, 0, Math.PI * 2);
      ctx.strokeStyle = "rgba(239, 68, 68, 0.85)";
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(cx + ring.x, cy + ring.y, ring.radius * progress, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(239, 68, 68, 0.2)";
      ctx.fill();
    }

    // 3D Rathalos Boss (WebGL offscreen render composited onto 2D arena)
    const yaw = Math.atan2(this.hunterX - this.bossX, this.hunterY - this.bossY);
    const roar = Math.min(1, this.bossRoarTimer / 0.8);
    const rathFrame = this.rathalos3d.renderFrame({
      time: this.elapsedTime,
      enraged: this.bossEnraged,
      roar,
      yaw,
      pitch: 0.16,
      width: 280,
      height: 280,
    });

    if (rathFrame) {
      const drawSize = 180;
      ctx.drawImage(
        rathFrame,
        cx + this.bossX - drawSize / 2,
        cy + this.bossY - drawSize / 2,
        drawSize,
        drawSize
      );
    } else {
      // Fallback if WebGL is unavailable
      ctx.beginPath();
      ctx.arc(cx + this.bossX, cy + this.bossY, 36, 0, Math.PI * 2);
      ctx.fillStyle = this.bossEnraged ? "#ff4500" : this.boss.accentColor;
      ctx.fill();
    }

    // Hunter placeholder
    ctx.beginPath();
    ctx.arc(cx + this.hunterX, cy + this.hunterY, 16, 0, Math.PI * 2);
    ctx.fillStyle = this.dodgeTimer &gt; 0 ? "#38bdf8" : "#f8fafc";
    ctx.fill();

    // Damage numbers
    ctx.font = "bold 16px system-ui, sans-serif";
    ctx.textAlign = "center";
    for (const num of this.damageNumbers) {
      ctx.fillStyle = num.isCrit ? "#facc15" : "#ffffff";
      ctx.fillText(String(num.value), cx + num.x, cy + num.y);
    }

    // Minimal HUD
    ctx.fillStyle = "#e2e8f0";
    ctx.textAlign = "left";
    ctx.font = "600 14px system-ui, sans-serif";
    ctx.fillText(
      `${this.boss.name}${this.bossEnraged ? " [ENRAGED]" : ""} — HP: ${this.bossHp}/${this.boss.maxHp}`,
      16,
      28
    );
    ctx.fillText(`Hunter HP: ${this.hunterHp}/${this.hunterMaxHp} | Score: ${this.score}`, 16, 50);
    ctx.fillText(`Audio: ${this.audioEnabled ? "ON" : "MUTED"}`, 16, 72);

    if (this.victory) {
      ctx.textAlign = "center";
      ctx.font = "bold 28px system-ui, sans-serif";
      ctx.fillStyle = "#facc15";
      ctx.fillText("HUNT COMPLETE!", cx, cy - 80);
    }
  }
}