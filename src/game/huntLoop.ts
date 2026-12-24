<pre>import type { MonsterSpec } from "./monsters";
import { Rathalos3DRenderer } from "./rathalos3d";
export interface HuntLoopOptions {
boss: MonsterSpec;
roster: MonsterSpec[];
audioEnabled: boolean;
onScoreSubmit?: (score: number) => void;
onSaveBestScore?: (bestScore: number) => void;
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
private readonly keys = new Set<string>();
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
window.addEventListener("keydown", (e) => {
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
}
private performSlash(): void {
if (this.victory || this.paused) return;
const dist = Math.hypot(this.bossX - this.hunterX, this.bossY - this.hunterY);
if (dist <= 130) {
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
if (dist <= 150) {
this.dealDamage(Math.round(55 * mult), mult >= 1.8);
}
}
private performDodge(): void {
if (this.dodgeCooldown > 0 || this.victory || this.paused) return;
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
}
private readonly tick = (ts: number): void => {
const dt = Math.min(0.05, Math.max(0, (ts - this.lastTs) / 1000));
this.lastTs = ts;
};
private update(dt: number): void {
this.elapsedTime += dt;
this.bossRoarTimer = Math.max(0, this.bossRoarTimer - dt);
}
render(): void {
const ctx = this.ctx;
ctx.clearRect(0, 0, this.width, this.height);
}
}
</pre>
