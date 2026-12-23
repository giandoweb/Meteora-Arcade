import { SoundEngine } from './audio';
import {
  CelestialBodyDef,
  getCelestialForLevel,
  getUnlockedCelestials,
} from './celestial';
import {
  BONUS_SUN_CONFIG,
  GameState,
  HudSnapshot,
  LEVEL_DURATION_SEC,
  METEOR_TIERS,
  MeteorSize,
  STARTING_LIVES,
  STORAGE_KEYS,
  TRIPLE_CANNON_DURATION_SEC,
} from './types';

interface Star {
  x: number;
  y: number;
  size: number;
  speed: number;
  alpha: number;
  twinklePhase: number;
  tint: string;
}

interface Bullet {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  trailLen: number;
  power: boolean;
}

interface Crater {
  x: number;
  y: number;
  r: number;
}

interface MeteorGlow {
  color: string;
  haloColor: string;
  coreTint: string;
  pulsePhase: number;
}

const METEOR_GLOW_PALETTE: ReadonlyArray<Omit<MeteorGlow, 'pulsePhase'>> = [
  { color: '#F59E0B', haloColor: 'rgba(245, 158, 11, 0.36)', coreTint: 'rgba(253, 230, 138, 0.28)' },
  { color: '#38BDF8', haloColor: 'rgba(56, 189, 248, 0.34)', coreTint: 'rgba(186, 230, 253, 0.28)' },
  { color: '#A78BFA', haloColor: 'rgba(167, 139, 250, 0.34)', coreTint: 'rgba(221, 214, 254, 0.26)' },
  { color: '#34D399', haloColor: 'rgba(52, 211, 153, 0.32)', coreTint: 'rgba(167, 243, 208, 0.26)' },
  { color: '#FBBF24', haloColor: 'rgba(251, 191, 36, 0.36)', coreTint: 'rgba(254, 243, 199, 0.28)' },
  { color: '#FB7185', haloColor: 'rgba(251, 113, 133, 0.32)', coreTint: 'rgba(254, 205, 211, 0.26)' },
];

interface Meteor {
  id: number;
  tier: MeteorSize;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  rotation: number;
  rotSpeed: number;
  hp: number;
  maxHp: number;
  points: number;
  vertices: Array<{ angle: number; dist: number }>;
  craters: Crater[];
  veinAngle: number;
  hitFlash: number;
  squash: number;
  warningActive: boolean;
  fromSplit: boolean;
  glow: MeteorGlow | null;
}

interface CelestialEntity {
  id: number;
  def: CelestialBodyDef;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  hp: number;
  maxHp: number;
  points: number;
  rotation: number;
  hitFlash: number;
  squash: number;
  warningActive: boolean;
}

interface BonusSun {
  id: number;
  x: number;
  y: number;
  baseX: number;
  vy: number;
  radius: number;
  hp: number;
  maxHp: number;
  points: number;
  phase: number;
  waveAmp: number;
  rotation: number;
  hitFlash: number;
  squash: number;
  tailTimer: number;
}

interface Particle {
  active: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  alpha: number;
  life: number;
  maxLife: number;
  rot: number;
  rotSpeed: number;
  kind: 'spark' | 'shard' | 'dust';
}

interface Shockwave {
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  color: string;
  lineWidth: number;
  life: number;
  maxLife: number;
}

interface FloatingText {
  x: number;
  y: number;
  vy: number;
  text: string;
  color: string;
  scale: number;
  life: number;
  maxLife: number;
}

interface BreachImpact {
  x: number;
  y: number;
  meteorId: number;
  timer: number;
}

const MAX_PARTICLES = 300;

export class MeteoraEngine {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private sound: SoundEngine;
  private onHudUpdate: (snapshot: HudSnapshot) => void;

  private width = 1280;
  private height = 720;
  private dpr = 1;
  private dangerY = 660;
  private shipY = 634;

  private rafId: number | null = null;
  private resizeObserver: ResizeObserver | null = null;
  private lastTime = 0;
  private hudEmitTimer = 0;

  private state: GameState = 'TITLE_MENU';
  private allowStart = true;
  private score = 0;
  private highScore = 0;
  private isNewRecord = false;
  private lives = STARTING_LIVES;
  private level = 1;
  private levelElapsedSec = 0;
  private speedMultiplier = 1;
  private maxSpeedMultiplier = 1;
  private elapsedSec = 0;
  private destroyed = 0;
  private destroyedByTier: Record<MeteorSize, number> = {
    colosso: 0,
    grande: 0,
    medio: 0,
    piccolo: 0,
  };
  private destroyedCelestials = 0;
  private destroyedSuns = 0;

  private justReachedBody: CelestialBodyDef | null = null;
  private levelRewardedLife = false;
  private levelCompleteLockedUntil = 0;
  private lifeLostLockedUntil = 0;

  private levelBanner: string | null = null;
  private levelBannerTone: 'amber' | 'bonus' = 'amber';
  private levelBannerTimer = 0;
  private dangerActive = false;
  private lifeLostFlashTimer = 0;
  private extraLifeFlashTimer = 0;
  private tripleCannonTimer = 0;

  // Ship state
  private shipX = 640;
  private shipVx = 0;
  private shipTilt = 0;
  private shipRecoil = 0;
  private muzzleFlash = 0;
  private fireCooldown = 0;
  private fireBuffer = 0;

  // Juice / timing
  private hitstopTimer = 0;
  private shakeMag = 0;
  private lineFlash = 0;
  private spawnTimer = 0.8;
  private celestialSpawnTimer = 6;
  private sunSpawnTimer = 95;
  private nextEntityId = 1;
  private gameOverLockedUntil = 0;
  private breachImpact: BreachImpact | null = null;
  private titleClock = 0;

  // Entities
  private stars: Star[] = [];
  private bullets: Bullet[] = [];
  private meteors: Meteor[] = [];
  private celestials: CelestialEntity[] = [];
  private bonusSun: BonusSun | null = null;
  private ambientMeteors: Meteor[] = [];
  private particles: Particle[] = [];
  private shockwaves: Shockwave[] = [];
  private popups: FloatingText[] = [];

  // Input state
  private heldKeys = new Set<string>();
  private pointerActive = false;
  private pointerId: number | null = null;
  private pointerTargetX: number | null = null;

  constructor(
    canvas: HTMLCanvasElement,
    onHudUpdate: (snapshot: HudSnapshot) => void
  ) {
    this.canvas = canvas;
    const context = canvas.getContext('2d');
    if (!context) {
      throw new Error('Could not initialize 2D canvas context');
    }
    this.ctx = context;
    this.onHudUpdate = onHudUpdate;

    this.highScore = this.readNumberStorage(STORAGE_KEYS.highScore, 0);
    const savedMuted = this.readBooleanStorage(STORAGE_KEYS.muted, false);
    this.sound = new SoundEngine(savedMuted);

    for (let i = 0; i < MAX_PARTICLES; i++) {
      this.particles.push({
        active: false,
        x: 0,
        y: 0,
        vx: 0,
        vy: 0,
        size: 2,
        color: '#F59E0B',
        alpha: 1,
        life: 0,
        maxLife: 1,
        rot: 0,
        rotSpeed: 0,
        kind: 'spark',
      });
    }

    this.resize();
    this.initStars();
    this.initAmbientMeteors();
    this.bindEvents();
    this.emitHud();
  }

  private readNumberStorage(key: string, fallback: number): number {
    try {
      const raw = window.localStorage.getItem(key);
      if (!raw) return fallback;
      const val = Number(raw);
      return Number.isFinite(val) && val >= 0 ? Math.floor(val) : fallback;
    } catch {
      return fallback;
    }
  }

  private readBooleanStorage(key: string, fallback: boolean): boolean {
    try {
      const raw = window.localStorage.getItem(key);
      if (raw === null) return fallback;
      return raw === '1';
    } catch {
      return fallback;
    }
  }

  private writeStorage(key: string, value: string): void {
    try {
      window.localStorage.setItem(key, value);
    } catch {
      // Ignore storage errors
    }
  }

  public start(): void {
    if (this.rafId !== null) return;
    this.lastTime = performance.now();
    const tick = (now: number) => {
      const rawDt = (now - this.lastTime) / 1000;
      this.lastTime = now;
      const dt = Math.min(Math.max(rawDt, 0), 0.05);

      this.update(dt);
      this.render();

      this.rafId = window.requestAnimationFrame(tick);
    };
    this.rafId = window.requestAnimationFrame(tick);
  }

  public destroy(): void {
    if (this.rafId !== null) {
      window.cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.unbindEvents();
    if (this.resizeObserver) {
      this.resizeObserver.disconnect();
      this.resizeObserver = null;
    }
  }

  public setAllowStart(allowed: boolean): void {
    this.allowStart = allowed;
  }

  public startGame(): void {
    this.sound.unlock();
    this.resetRun();
    this.state = 'PLAYING';
    this.emitHud();
  }

  public pauseGame(): void {
    if (this.state !== 'PLAYING' || this.breachImpact) return;
    this.state = 'PAUSED';
    this.clearInputs();
    this.emitHud();
  }

  public resumeGame(): void {
    if (this.state !== 'PAUSED') return;
    this.sound.unlock();
    this.state = 'PLAYING';
    this.lastTime = performance.now();
    this.emitHud();
  }

  public advanceToNextLevel(): void {
    if (this.state !== 'LEVEL_COMPLETE') return;
    this.sound.unlock();

    const newlyUnlocked = this.justReachedBody;
    this.level += 1;
    this.levelElapsedSec = 0;
    this.justReachedBody = null;
    this.levelRewardedLife = false;
    this.speedMultiplier = this.computeTargetSpeed(this.level, 0);
    if (this.speedMultiplier > this.maxSpeedMultiplier) {
      this.maxSpeedMultiplier = this.speedMultiplier;
    }

    // Clear bullets and push any low threats safely away for a fair start
    this.bullets = [];
    this.dangerActive = false;
    this.spawnTimer = 1.2;
    this.celestialSpawnTimer = 3.8; // Showcase the newly unlocked planet/galaxy promptly!

    // Trim meteors that were already near the bottom line so resuming feels fair
    this.meteors = this.meteors.filter((m) => m.y < this.dangerY - 120);
    this.celestials = this.celestials.filter((c) => c.y < this.dangerY - 140);

    if (newlyUnlocked) {
      this.levelBanner = `Livello ${this.level} · Attivo: ${newlyUnlocked.name}`;
      this.levelBannerTone = 'bonus';
      this.levelBannerTimer = 2.8;
    }

    this.clearInputs();
    this.state = 'PLAYING';
    this.lastTime = performance.now();
    this.emitHud();
  }

  public resumeAfterLifeLost(): void {
    if (this.state !== 'LIFE_LOST') return;
    this.sound.unlock();

    // Keep same level, score, lives, and remaining time; clear the playfield so meteors start from the top
    this.meteors = [];
    this.celestials = [];
    this.bullets = [];
    this.bonusSun = null;
    this.dangerActive = false;
    this.tripleCannonTimer = 0;
    this.lineFlash = 0;
    this.hitstopTimer = 0;
    this.shakeMag = 0;
    this.fireCooldown = 0;
    this.fireBuffer = 0;
    this.shipX = this.width / 2;
    this.shipVx = 0;
    this.shipTilt = 0;
    this.spawnTimer = 0.65;
    this.celestialSpawnTimer = this.level >= 2 ? 4.2 : 6;
    this.speedMultiplier = this.computeTargetSpeed(
      this.level,
      Math.min(1, this.levelElapsedSec / LEVEL_DURATION_SEC)
    );

    this.levelBanner = `Livello ${this.level} · Ripresa`;
    this.levelBannerTone = 'amber';
    this.levelBannerTimer = 2.0;

    this.clearInputs();
    this.state = 'PLAYING';
    this.lastTime = performance.now();
    this.emitHud();
  }

  public returnToMenu(): void {
    this.clearInputs();
    this.resetRun();
    this.state = 'TITLE_MENU';
    this.initAmbientMeteors();
    this.emitHud();
  }

  public toggleMute(): void {
    this.sound.unlock();
    const next = !this.sound.isMuted();
    this.sound.setMuted(next);
    this.writeStorage(STORAGE_KEYS.muted, next ? '1' : '0');
    this.emitHud();
  }

  private computeTargetSpeed(level: number, inLevelFraction: number): number {
    return Math.min(3.1, 1 + (level - 1) * 0.14 + inLevelFraction * 0.08);
  }

  private resetRun(): void {
    this.score = 0;
    this.isNewRecord = false;
    this.lives = STARTING_LIVES;
    this.level = 1;
    this.levelElapsedSec = 0;
    this.speedMultiplier = 1;
    this.maxSpeedMultiplier = 1;
    this.elapsedSec = 0;
    this.destroyed = 0;
    this.destroyedByTier = {
      colosso: 0,
      grande: 0,
      medio: 0,
      piccolo: 0,
    };
    this.destroyedCelestials = 0;
    this.destroyedSuns = 0;
    this.justReachedBody = null;
    this.levelRewardedLife = false;
    this.levelBanner = null;
    this.levelBannerTone = 'amber';
    this.levelBannerTimer = 0;
    this.dangerActive = false;
    this.lifeLostFlashTimer = 0;
    this.extraLifeFlashTimer = 0;
    this.tripleCannonTimer = 0;

    this.shipX = this.width / 2;
    this.shipVx = 0;
    this.shipTilt = 0;
    this.shipRecoil = 0;
    this.muzzleFlash = 0;
    this.fireCooldown = 0;
    this.fireBuffer = 0;

    this.hitstopTimer = 0;
    this.shakeMag = 0;
    this.lineFlash = 0;
    this.breachImpact = null;
    this.spawnTimer = 0.7;
    this.celestialSpawnTimer = 5.5;
    // Random bonus mini-sun strictly between 1 minute (60s) and 3 minutes (180s)
    this.sunSpawnTimer = 60 + Math.random() * 120;

    this.bullets = [];
    this.meteors = [];
    this.celestials = [];
    this.bonusSun = null;
    this.shockwaves = [];
    this.popups = [];
    for (const p of this.particles) p.active = false;
    this.clearInputs();

    // Level 1 starts purely with meteorites (no planets yet!)
    this.spawnMeteor('grande', this.width * 0.28, -50);
    this.spawnMeteor('medio', this.width * 0.56, -135);
    this.spawnMeteor('piccolo', this.width * 0.74, -220);
  }

  private clearInputs(): void {
    this.heldKeys.clear();
    this.pointerActive = false;
    this.pointerId = null;
    this.pointerTargetX = null;
  }

  private resize(): void {
    const parent = this.canvas.parentElement;
    const rect = parent
      ? parent.getBoundingClientRect()
      : { width: window.innerWidth, height: window.innerHeight };

    this.width = Math.max(320, Math.floor(rect.width));
    this.height = Math.max(320, Math.floor(rect.height));
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);

    this.canvas.width = Math.floor(this.width * this.dpr);
    this.canvas.height = Math.floor(this.height * this.dpr);
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);

    const bottomMargin = this.height < 600 ? 48 : 58;
    this.dangerY = this.height - bottomMargin;
    this.shipY = this.dangerY - 24;
    this.shipX = Math.max(36, Math.min(this.width - 36, this.shipX || this.width / 2));
  }

  private initStars(): void {
    this.stars = [];
    const count = Math.min(115, Math.floor((this.width * this.height) / 10800));
    const tints = ['#F4F1EA', '#E2D8C8', '#C8D3E0', '#FDE68A'];
    for (let i = 0; i < count; i++) {
      const layer = Math.random();
      this.stars.push({
        x: Math.random() * this.width,
        y: Math.random() * this.height,
        size: layer < 0.7 ? 1.1 : layer < 0.94 ? 1.7 : 2.3,
        speed: 10 + layer * 32,
        alpha: 0.25 + layer * 0.55,
        twinklePhase: Math.random() * Math.PI * 2,
        tint: tints[Math.floor(Math.random() * tints.length)],
      });
    }
  }

  private initAmbientMeteors(): void {
    this.ambientMeteors = [];
    const presets: Array<{ tier: MeteorSize; xFrac: number; yFrac: number }> = [
      { tier: 'colosso', xFrac: 0.14, yFrac: 0.24 },
      { tier: 'grande', xFrac: 0.86, yFrac: 0.18 },
      { tier: 'medio', xFrac: 0.78, yFrac: 0.62 },
      { tier: 'piccolo', xFrac: 0.22, yFrac: 0.68 },
      { tier: 'medio', xFrac: 0.08, yFrac: 0.76 },
      { tier: 'grande', xFrac: 0.91, yFrac: 0.79 },
      { tier: 'piccolo', xFrac: 0.34, yFrac: 0.12 },
    ];
    for (const p of presets) {
      const m = this.createMeteor(p.tier, this.width * p.xFrac, this.height * p.yFrac, false);
      m.vy = 14 + Math.random() * 18;
      m.vx = (Math.random() - 0.5) * 10;
      this.ambientMeteors.push(m);
    }
  }

  private handleKeyDown = (e: KeyboardEvent): void => {
    const target = e.target as HTMLElement | null;
    if (
      target &&
      (target.tagName === 'INPUT' ||
        target.tagName === 'TEXTAREA' ||
        target.isContentEditable)
    ) {
      return;
    }

    const code = e.code;
    if (
      code === 'ArrowLeft' ||
      code === 'ArrowRight' ||
      code === 'ArrowUp' ||
      code === 'ArrowDown' ||
      code === 'Space'
    ) {
      e.preventDefault();
    }

    if (e.repeat) return;

    if (code === 'Escape' || code === 'KeyP') {
      if (this.state === 'PLAYING') {
        this.pauseGame();
      } else if (this.state === 'PAUSED') {
        this.resumeGame();
      }
      return;
    }

    if (code === 'KeyM') {
      this.toggleMute();
      return;
    }

    if (this.state === 'LEVEL_COMPLETE') {
      if (
        (code === 'Enter' || code === 'Space') &&
        performance.now() >= this.levelCompleteLockedUntil
      ) {
        this.advanceToNextLevel();
      }
      return;
    }

    if (this.state === 'LIFE_LOST') {
      if (
        (code === 'Enter' || code === 'Space') &&
        performance.now() >= this.lifeLostLockedUntil
      ) {
        this.resumeAfterLifeLost();
      }
      return;
    }

    if (this.state === 'TITLE_MENU') {
      if (
        this.allowStart &&
        (code === 'Enter' || code === 'Space') &&
        !document.querySelector('[role="dialog"]')
      ) {
        this.startGame();
      }
      return;
    }

    if (this.state === 'GAME_OVER') {
      if (
        (code === 'Enter' || code === 'Space') &&
        performance.now() >= this.gameOverLockedUntil &&
        !document.querySelector('[role="dialog"]')
      ) {
        this.startGame();
      }
      return;
    }

    if (this.state === 'PLAYING') {
      this.sound.unlock();
      this.heldKeys.add(code);
      if (code === 'Space' || code === 'ArrowUp' || code === 'KeyW') {
        this.fireBuffer = 0.12;
      }
    }
  };

  private handleKeyUp = (e: KeyboardEvent): void => {
    this.heldKeys.delete(e.code);
  };

  private handleBlur = (): void => {
    this.clearInputs();
    if (this.state === 'PLAYING' && !this.breachImpact) {
      this.pauseGame();
    }
  };

  private handleVisibilityChange = (): void => {
    if (document.hidden) {
      this.clearInputs();
      if (this.state === 'PLAYING' && !this.breachImpact) {
        this.pauseGame();
      }
    }
  };

  private handlePointerDown = (e: PointerEvent): void => {
    if (this.state !== 'PLAYING' || this.breachImpact) return;
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    this.sound.unlock();
    const rect = this.canvas.getBoundingClientRect();
    this.pointerActive = true;
    this.pointerId = e.pointerId;
    this.pointerTargetX = e.clientX - rect.left;
    this.fireBuffer = 0.12;
    try {
      this.canvas.setPointerCapture(e.pointerId);
    } catch {
      // Ignore capture errors
    }
  };

  private handlePointerMove = (e: PointerEvent): void => {
    if (!this.pointerActive || e.pointerId !== this.pointerId) return;
    const rect = this.canvas.getBoundingClientRect();
    this.pointerTargetX = e.clientX - rect.left;
  };

  private handlePointerUp = (e: PointerEvent): void => {
    if (e.pointerId !== this.pointerId) return;
    this.pointerActive = false;
    this.pointerId = null;
    this.pointerTargetX = null;
  };

  private bindEvents(): void {
    window.addEventListener('keydown', this.handleKeyDown, { passive: false });
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('blur', this.handleBlur);
    document.addEventListener('visibilitychange', this.handleVisibilityChange);

    this.canvas.addEventListener('pointerdown', this.handlePointerDown);
    window.addEventListener('pointermove', this.handlePointerMove);
    window.addEventListener('pointerup', this.handlePointerUp);
    window.addEventListener('pointercancel', this.handlePointerUp);

    this.resizeObserver = new ResizeObserver(() => {
      this.resize();
    });
    if (this.canvas.parentElement) {
      this.resizeObserver.observe(this.canvas.parentElement);
    }
  }

  private unbindEvents(): void {
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('blur', this.handleBlur);
    document.removeEventListener('visibilitychange', this.handleVisibilityChange);

    this.canvas.removeEventListener('pointerdown', this.handlePointerDown);
    window.removeEventListener('pointermove', this.handlePointerMove);
    window.removeEventListener('pointerup', this.handlePointerUp);
    window.removeEventListener('pointercancel', this.handlePointerUp);
  }

  private update(dt: number): void {
    this.titleClock += dt;

    const starSpeedFactor =
      this.state === 'PLAYING'
        ? this.breachImpact
          ? 0.25
          : 1 + (this.speedMultiplier - 1) * 0.65
        : this.state === 'TITLE_MENU' ||
          this.state === 'LEVEL_COMPLETE' ||
          this.state === 'LIFE_LOST'
        ? 0.35
        : 0;

    for (const s of this.stars) {
      s.y += s.speed * starSpeedFactor * dt;
      if (s.y > this.height + 4) {
        s.y = -4;
        s.x = Math.random() * this.width;
      }
    }

    if (this.state === 'TITLE_MENU') {
      this.updateAmbientMeteors(dt);
      this.shipX += (this.width / 2 - this.shipX) * Math.min(1, dt * 6);
      this.shipTilt *= Math.pow(0.05, dt);
      return;
    }

    if (
      this.state === 'PAUSED' ||
      this.state === 'LEVEL_COMPLETE' ||
      this.state === 'LIFE_LOST' ||
      this.state === 'GAME_OVER'
    ) {
      this.updateParticles(dt * 0.35);
      this.updateShockwaves(dt * 0.45);
      this.shakeMag *= Math.pow(0.01, dt);
      return;
    }

    if (this.breachImpact) {
      this.breachImpact.timer -= dt;
      this.shakeMag *= Math.pow(0.04, dt);
      this.lineFlash = Math.max(0, this.lineFlash - dt * 1.4);
      this.updateParticles(dt * 0.55);
      this.updateShockwaves(dt * 0.7);
      this.updatePopups(dt * 0.5);

      if (this.breachImpact.timer <= 0) {
        this.breachImpact = null;
        if (this.lives <= 0) {
          this.state = 'GAME_OVER';
          this.gameOverLockedUntil = performance.now() + 450;
        } else {
          this.state = 'LIFE_LOST';
          this.lifeLostLockedUntil = performance.now() + 450;
        }
        this.clearInputs();
        this.emitHud();
      }
      return;
    }

    if (this.hitstopTimer > 0) {
      this.hitstopTimer = Math.max(0, this.hitstopTimer - dt);
      this.shakeMag *= Math.pow(0.02, dt);
      return;
    }

    this.elapsedSec += dt;
    this.levelElapsedSec += dt;
    this.shakeMag *= Math.pow(0.008, dt);
    this.lineFlash = Math.max(0, this.lineFlash - dt * 2.2);
    this.muzzleFlash = Math.max(0, this.muzzleFlash - dt * 16);
    this.shipRecoil = Math.max(0, this.shipRecoil - dt * 38);
    this.lifeLostFlashTimer = Math.max(0, this.lifeLostFlashTimer - dt);
    this.extraLifeFlashTimer = Math.max(0, this.extraLifeFlashTimer - dt);
    this.tripleCannonTimer = Math.max(0, this.tripleCannonTimer - dt);

    // Check 60-second level completion -> pause and ask user to confirm next level!
    if (this.levelElapsedSec >= LEVEL_DURATION_SEC) {
      this.triggerLevelComplete();
      return;
    }

    // Smooth speed ramp inside current level
    const inLevelFraction = this.levelElapsedSec / LEVEL_DURATION_SEC;
    const targetSpeed = this.computeTargetSpeed(this.level, inLevelFraction);
    this.speedMultiplier += (targetSpeed - this.speedMultiplier) * Math.min(1, dt * 2.5);
    if (this.speedMultiplier > this.maxSpeedMultiplier) {
      this.maxSpeedMultiplier = this.speedMultiplier;
    }

    if (this.levelBannerTimer > 0) {
      this.levelBannerTimer -= dt;
      if (this.levelBannerTimer <= 0) {
        this.levelBanner = null;
        this.emitHud();
      }
    }

    // Random bonus mini-sun every 60–180 seconds (3 hits -> 5s triple cannon)
    this.sunSpawnTimer -= dt;
    if (this.sunSpawnTimer <= 0) {
      if (!this.bonusSun) {
        this.spawnBonusSun();
      }
      this.sunSpawnTimer = 60 + Math.random() * 120;
    }

    this.updateShip(dt);

    // Update bullets
    for (let i = this.bullets.length - 1; i >= 0; i--) {
      const b = this.bullets[i];
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.life -= dt;
      if (b.y < -28 || b.x < -30 || b.x > this.width + 30 || b.life <= 0) {
        this.bullets.splice(i, 1);
      }
    }

    // Spawn descending meteorites
    this.spawnTimer -= dt;
    if (this.spawnTimer <= 0) {
      const activeCap = Math.min(18, 9 + Math.floor(this.level * 0.8));
      if (this.meteors.length < activeCap) {
        this.spawnWaveMeteor();
      }
      const baseInterval = Math.max(0.82, 2.15 - (this.speedMultiplier - 1) * 0.52);
      this.spawnTimer = baseInterval * (0.85 + Math.random() * 0.34);
    }

    // Spawn unlocked celestial bodies (Level 1: none; Level 2: Luna; Level 3: Luna + Marte; ...)
    const unlockedBodies = getUnlockedCelestials(this.level);
    if (unlockedBodies.length > 0) {
      this.celestialSpawnTimer -= dt;
      if (this.celestialSpawnTimer <= 0) {
        const maxCelestials = Math.min(3, 1 + Math.floor(unlockedBodies.length / 3));
        if (this.celestials.length < maxCelestials) {
          // Slightly favor more recently unlocked planets while keeping all earlier ones in rotation
          const pick =
            Math.random() < 0.45
              ? unlockedBodies[unlockedBodies.length - 1]
              : unlockedBodies[Math.floor(Math.random() * unlockedBodies.length)];
          this.spawnCelestial(pick);
        }
        const interval = Math.max(5.8, 12.5 - unlockedBodies.length * 0.7);
        this.celestialSpawnTimer = interval * (0.8 + Math.random() * 0.4);
      }
    }

    // Update meteorites & check bottom breach
    let anyDanger = false;
    let closestBottom = 0;

    for (let i = this.meteors.length - 1; i >= 0; i--) {
      const m = this.meteors[i];
      m.x += m.vx * dt;
      m.y += m.vy * dt;
      m.rotation += m.rotSpeed * dt;
      m.hitFlash = Math.max(0, m.hitFlash - dt * 11);
      m.squash += (1 - m.squash) * Math.min(1, dt * 14);

      const margin = m.radius + 8;
      if (m.x < margin) {
        m.x = margin;
        m.vx = Math.abs(m.vx) * 0.85;
      } else if (m.x > this.width - margin) {
        m.x = this.width - margin;
        m.vx = -Math.abs(m.vx) * 0.85;
      }

      const bottomEdge = m.y + m.radius * 0.72;
      m.warningActive = bottomEdge >= this.dangerY * 0.68;
      if (m.warningActive) {
        anyDanger = true;
        if (bottomEdge > closestBottom) closestBottom = bottomEdge;
      }

      if (bottomEdge >= this.dangerY) {
        const fatal = this.handleBreach(m.x, m.radius, m.id, 'meteor', i);
        if (fatal) return;
      }
    }

    // Update unlocked celestial planet/galaxy bodies & check bottom breach
    for (let i = this.celestials.length - 1; i >= 0; i--) {
      const c = this.celestials[i];
      c.x += c.vx * dt;
      c.y += c.vy * dt;
      c.rotation += (c.def.isGalaxy ? 0.55 : 0.25) * dt;
      c.hitFlash = Math.max(0, c.hitFlash - dt * 11);
      c.squash += (1 - c.squash) * Math.min(1, dt * 14);

      const margin = c.radius + 14;
      if (c.x < margin) {
        c.x = margin;
        c.vx = Math.abs(c.vx);
      } else if (c.x > this.width - margin) {
        c.x = this.width - margin;
        c.vx = -Math.abs(c.vx);
      }

      const bottomEdge = c.y + c.radius * 0.74;
      c.warningActive = bottomEdge >= this.dangerY * 0.68;
      if (c.warningActive) {
        anyDanger = true;
        if (bottomEdge > closestBottom) closestBottom = bottomEdge;
      }

      if (bottomEdge >= this.dangerY) {
        const fatal = this.handleBreach(c.x, c.radius, c.id, 'celestial', i);
        if (fatal) return;
      }
    }

    // Update random bonus mini-sun (passes harmlessly if missed)
    if (this.bonusSun) {
      const s = this.bonusSun;
      s.phase += dt;
      s.y += s.vy * dt;
      s.rotation += dt * 0.9;
      s.hitFlash = Math.max(0, s.hitFlash - dt * 11);
      s.squash += (1 - s.squash) * Math.min(1, dt * 14);
      const targetX = s.baseX + Math.sin(s.phase * 1.15) * s.waveAmp;
      s.x = Math.max(s.radius + 20, Math.min(this.width - s.radius - 20, targetX));
      s.tailTimer -= dt;
      if (s.tailTimer <= 0) {
        s.tailTimer = 0.08;
        const a = Math.random() * Math.PI * 2;
        this.spawnParticle({
          x: s.x + Math.cos(a) * s.radius,
          y: s.y + Math.sin(a) * s.radius,
          vx: Math.cos(a) * 28,
          vy: Math.sin(a) * 28 - 10,
          size: 2.2,
          color: '#FDE68A',
          maxLife: 0.35,
          kind: 'spark',
        });
      }
      if (s.y - s.radius > this.height + 24) {
        this.bonusSun = null;
      }
    }

    if (anyDanger && !this.dangerActive) {
      this.sound.playDangerTick();
    } else if (anyDanger && closestBottom >= this.dangerY - 105) {
      this.sound.playDangerTick();
    }
    this.dangerActive = anyDanger;

    this.resolveCollisions();

    this.updateParticles(dt);
    this.updateShockwaves(dt);
    this.updatePopups(dt);

    this.hudEmitTimer += dt;
    if (this.hudEmitTimer >= 0.1) {
      this.hudEmitTimer = 0;
      this.emitHud();
    }
  }

  private triggerLevelComplete(): void {
    const reached = getCelestialForLevel(this.level);
    this.justReachedBody = reached;
    const rewardedLife = this.level % 5 === 0;
    this.levelRewardedLife = rewardedLife;
    if (rewardedLife) {
      this.lives += 1;
      this.extraLifeFlashTimer = 1.6;
    }

    this.sound.playCelestialArrival(rewardedLife);
    this.clearInputs();
    this.levelCompleteLockedUntil = performance.now() + 450;
    this.state = 'LEVEL_COMPLETE';
    this.emitHud();
  }

  private updateAmbientMeteors(dt: number): void {
    for (const m of this.ambientMeteors) {
      m.x += m.vx * dt;
      m.y += m.vy * dt;
      m.rotation += m.rotSpeed * 0.45 * dt;

      if (m.y - m.radius > this.height + 24) {
        m.y = -m.radius - 20;
        m.x = 60 + Math.random() * Math.max(120, this.width - 120);
      }
      if (m.x < -m.radius - 20) m.x = this.width + m.radius;
      if (m.x > this.width + m.radius + 20) m.x = -m.radius;
    }
  }

  private updateShip(dt: number): void {
    const moveLeft =
      this.heldKeys.has('ArrowLeft') || this.heldKeys.has('KeyA');
    const moveRight =
      this.heldKeys.has('ArrowRight') || this.heldKeys.has('KeyD');
    const keyboardDir = (moveRight ? 1 : 0) - (moveLeft ? 1 : 0);

    const maxShipSpeed = Math.min(760, Math.max(520, this.width * 0.62));
    const shipPadding = 30;

    if (keyboardDir !== 0) {
      this.pointerTargetX = null;
      const targetVx = keyboardDir * maxShipSpeed;
      this.shipVx += (targetVx - this.shipVx) * Math.min(1, dt * 18);
      this.shipX += this.shipVx * dt;
    } else if (this.pointerActive && this.pointerTargetX !== null) {
      const clampedTarget = Math.max(
        shipPadding,
        Math.min(this.width - shipPadding, this.pointerTargetX)
      );
      const diff = clampedTarget - this.shipX;
      const desiredVx = diff * 18;
      this.shipVx = Math.max(-maxShipSpeed * 1.45, Math.min(maxShipSpeed * 1.45, desiredVx));
      this.shipX += this.shipVx * dt;
    } else {
      this.shipVx *= Math.pow(0.0005, dt);
      this.shipX += this.shipVx * dt;
    }

    if (this.shipX < shipPadding) {
      this.shipX = shipPadding;
      this.shipVx = 0;
    } else if (this.shipX > this.width - shipPadding) {
      this.shipX = this.width - shipPadding;
      this.shipVx = 0;
    }

    const targetTilt = Math.max(-0.24, Math.min(0.24, this.shipVx / 2200));
    this.shipTilt += (targetTilt - this.shipTilt) * Math.min(1, dt * 14);

    this.fireCooldown = Math.max(0, this.fireCooldown - dt);
    this.fireBuffer = Math.max(0, this.fireBuffer - dt);
    const holdingFire =
      this.heldKeys.has('Space') ||
      this.heldKeys.has('ArrowUp') ||
      this.heldKeys.has('KeyW') ||
      this.pointerActive;

    if ((holdingFire || this.fireBuffer > 0) && this.fireCooldown <= 0) {
      this.fireBullet();
      this.fireBuffer = 0;
      this.fireCooldown = 0.145;
    }
  }

  private fireBullet(): void {
    const bulletSpeed = Math.max(820, this.height * 1.25);
    const isTriple = this.tripleCannonTimer > 0;

    if (isTriple) {
      const shots = [
        { ox: 0, oy: -24, vx: 0, vy: -bulletSpeed },
        { ox: -16, oy: -10, vx: -130, vy: -bulletSpeed * 0.97 },
        { ox: 16, oy: -10, vx: 130, vy: -bulletSpeed * 0.97 },
      ];
      for (const s of shots) {
        this.bullets.push({
          x: this.shipX + s.ox,
          y: this.shipY + s.oy,
          vx: s.vx,
          vy: s.vy,
          life: 1.5,
          trailLen: 30,
          power: true,
        });
      }
    } else {
      this.bullets.push({
        x: this.shipX,
        y: this.shipY - 22,
        vx: 0,
        vy: -bulletSpeed,
        life: 1.5,
        trailLen: 26,
        power: false,
      });
    }

    if (this.score > 0) {
      this.score = Math.max(0, this.score - 1);
    }

    this.shipRecoil = isTriple ? 6.5 : 5.5;
    this.muzzleFlash = 1;
    this.sound.playShoot();

    for (let i = 0; i < (isTriple ? 6 : 4); i++) {
      this.spawnParticle({
        x: this.shipX + (Math.random() - 0.5) * (isTriple ? 30 : 6),
        y: this.shipY - 22,
        vx: (Math.random() - 0.5) * 120,
        vy: -140 - Math.random() * 140,
        size: 1.5 + Math.random() * 1.5,
        color: isTriple || i % 2 === 0 ? '#FEF3C7' : '#F59E0B',
        maxLife: 0.1 + Math.random() * 0.08,
        kind: 'spark',
      });
    }
  }

  private spawnWaveMeteor(): void {
    const tier = this.pickRandomTier();
    const cfg = METEOR_TIERS[tier];
    const radius = cfg.maxRadius;
    const minX = radius + 24;
    const maxX = Math.max(minX + 10, this.width - radius - 24);

    let chosenX = minX + Math.random() * (maxX - minX);
    for (let attempt = 0; attempt < 6; attempt++) {
      const candidate = minX + Math.random() * (maxX - minX);
      const overlaps = this.meteors.some(
        (m) => m.y < 140 && Math.abs(m.x - candidate) < m.radius + radius + 26
      );
      if (!overlaps) {
        chosenX = candidate;
        break;
      }
    }

    this.spawnMeteor(tier, chosenX, -radius - 16);

    if (this.level >= 4 && Math.random() < Math.min(0.24, (this.level - 3) * 0.04)) {
      const sideTier: MeteorSize = Math.random() < 0.5 ? 'piccolo' : 'medio';
      const offset = (Math.random() < 0.5 ? -1 : 1) * (140 + Math.random() * 170);
      const twinX = Math.max(36, Math.min(this.width - 36, chosenX + offset));
      if (Math.abs(twinX - chosenX) > 95) {
        this.spawnMeteor(sideTier, twinX, -75 - Math.random() * 55);
      }
    }
  }

  private spawnCelestial(def: CelestialBodyDef): void {
    const heightScale = Math.max(0.8, Math.min(1.18, this.height / 760));
    const baseFallSpeed = 46 * heightScale;
    const margin = def.radius + 44;
    const safeWidth = Math.max(80, this.width - margin * 2);
    const x = margin + Math.random() * safeWidth;
    const vy = baseFallSpeed * def.speedFactor * this.speedMultiplier;
    const vx = (Math.random() < 0.5 ? -1 : 1) * (14 + Math.random() * 18);

    this.celestials.push({
      id: this.nextEntityId++,
      def,
      x,
      y: -def.radius - 30,
      vx,
      vy,
      radius: def.radius,
      hp: def.hp,
      maxHp: def.hp,
      points: def.points,
      rotation: Math.random() * Math.PI * 2,
      hitFlash: 0,
      squash: 1,
      warningActive: false,
    });
  }

  private spawnBonusSun(): void {
    const cfg = BONUS_SUN_CONFIG;
    const heightScale = Math.max(0.8, Math.min(1.18, this.height / 760));
    const baseFallSpeed = 46 * heightScale;
    const margin = cfg.radius + 46;
    const safeWidth = Math.max(80, this.width - margin * 2);
    const x = margin + Math.random() * safeWidth;

    this.bonusSun = {
      id: this.nextEntityId++,
      x,
      y: -cfg.radius - 30,
      baseX: x,
      vy: baseFallSpeed * cfg.speedFactor * this.speedMultiplier,
      radius: cfg.radius,
      hp: cfg.hp,
      maxHp: cfg.hp,
      points: cfg.points,
      phase: Math.random() * Math.PI * 2,
      waveAmp: Math.min(64, Math.max(28, this.width * 0.05)),
      rotation: 0,
      hitFlash: 0,
      squash: 1,
      tailTimer: 0,
    };
  }

  private pickRandomTier(): MeteorSize {
    const r = Math.random();
    const piccoloBoost = Math.min(0.12, (this.level - 1) * 0.015);
    if (r < 0.16 + piccoloBoost) return 'piccolo';
    if (r < 0.49 + piccoloBoost * 0.5) return 'medio';
    if (r < 0.79) return 'grande';
    return 'colosso';
  }

  private spawnMeteor(tier: MeteorSize, x: number, y: number, fromSplit = false): Meteor {
    const meteor = this.createMeteor(tier, x, y, fromSplit);
    this.meteors.push(meteor);
    return meteor;
  }

  private createMeteor(
    tier: MeteorSize,
    x: number,
    y: number,
    fromSplit: boolean
  ): Meteor {
    const cfg = METEOR_TIERS[tier];
    const radius =
      cfg.minRadius + Math.random() * (cfg.maxRadius - cfg.minRadius);

    const heightScale = Math.max(0.8, Math.min(1.18, this.height / 760));
    const baseFallSpeed = 48 * heightScale;
    const speedJitter = 0.88 + Math.random() * 0.22;
    const vy = baseFallSpeed * cfg.speedFactor * this.speedMultiplier * speedJitter;

    const lateralMax = tier === 'piccolo' ? 48 : tier === 'medio' ? 30 : 18;
    const vx = (Math.random() - 0.5) * lateralMax * 2;

    const vertexCount =
      tier === 'colosso' ? 12 : tier === 'grande' ? 11 : tier === 'medio' ? 10 : 8;
    const vertices: Array<{ angle: number; dist: number }> = [];
    for (let i = 0; i < vertexCount; i++) {
      const baseAngle = (i / vertexCount) * Math.PI * 2;
      const angle = baseAngle + (Math.random() - 0.5) * 0.22;
      const roughness = tier === 'piccolo' ? 0.26 : 0.2;
      const dist = radius * (1 - roughness * 0.5 + Math.random() * roughness);
      vertices.push({ angle, dist });
    }

    const craters: Crater[] = [];
    const craterCount =
      tier === 'colosso' ? 4 : tier === 'grande' ? 3 : tier === 'medio' ? 2 : 0;
    for (let i = 0; i < craterCount; i++) {
      const ca = Math.random() * Math.PI * 2;
      const cd = Math.random() * radius * 0.48;
      craters.push({
        x: Math.cos(ca) * cd,
        y: Math.sin(ca) * cd,
        r: radius * (0.14 + Math.random() * 0.14),
      });
    }

    const hasRandomGlow = Math.random() < 0.38;
    const glowPreset = hasRandomGlow
      ? METEOR_GLOW_PALETTE[Math.floor(Math.random() * METEOR_GLOW_PALETTE.length)]
      : null;

    return {
      id: this.nextEntityId++,
      tier,
      x,
      y,
      vx,
      vy,
      radius,
      rotation: Math.random() * Math.PI * 2,
      rotSpeed:
        (Math.random() - 0.5) *
        (tier === 'piccolo' ? 2.8 : tier === 'medio' ? 1.8 : 0.9),
      hp: cfg.hp,
      maxHp: cfg.hp,
      points: cfg.points,
      vertices,
      craters,
      veinAngle: Math.random() * Math.PI * 2,
      hitFlash: 0,
      squash: 1,
      warningActive: false,
      fromSplit,
      glow: glowPreset
        ? {
            ...glowPreset,
            pulsePhase: Math.random() * Math.PI * 2,
          }
        : null,
    };
  }

  private resolveCollisions(): void {
    for (let bi = this.bullets.length - 1; bi >= 0; bi--) {
      const b = this.bullets[bi];
      let hit = false;

      // Bonus mini-sun collision
      if (this.bonusSun) {
        const s = this.bonusSun;
        const dx = b.x - s.x;
        const dy = b.y - s.y;
        const hitDist = s.radius + 7;
        if (dx * dx + dy * dy <= hitDist * hitDist) {
          hit = true;
          s.hp -= 1;
          s.hitFlash = 1;
          s.squash = 1.15;
          for (let k = 0; k < 8; k++) {
            this.spawnParticle({
              x: b.x,
              y: b.y,
              vx: (Math.random() - 0.5) * 230,
              vy: 40 + Math.random() * 140,
              size: 1.8 + Math.random() * 2.2,
              color: k % 2 === 0 ? '#FFFFFF' : '#FDE047',
              maxLife: 0.18 + Math.random() * 0.12,
              kind: 'spark',
            });
          }
          if (s.hp <= 0) {
            this.destroyBonusSun();
          } else {
            this.sound.playRockHit();
            s.y = Math.max(-s.radius, s.y - 4);
            this.shakeMag = Math.max(this.shakeMag, 3);
          }
        }
      }

      if (hit) {
        this.bullets.splice(bi, 1);
        continue;
      }

      // Celestial planet/galaxy bodies collision
      for (let ci = this.celestials.length - 1; ci >= 0; ci--) {
        const c = this.celestials[ci];
        const dx = b.x - c.x;
        const dy = b.y - c.y;
        const hitDist = c.radius + 6;
        if (dx * dx + dy * dy <= hitDist * hitDist) {
          hit = true;
          c.hp -= 1;
          c.hitFlash = 1;
          c.squash = 1.12;
          for (let k = 0; k < 7; k++) {
            this.spawnParticle({
              x: b.x,
              y: b.y,
              vx: (Math.random() - 0.5) * 220,
              vy: 40 + Math.random() * 140,
              size: 1.7 + Math.random() * 2.2,
              color: k % 2 === 0 ? '#FEF3C7' : c.def.accentColor,
              maxLife: 0.18 + Math.random() * 0.14,
              kind: 'spark',
            });
          }
          if (c.hp <= 0) {
            this.destroyCelestial(ci);
          } else {
            this.sound.playRockHit();
            c.y = Math.max(-c.radius, c.y - 3);
            this.shakeMag = Math.max(this.shakeMag, 2.8);
          }
          break;
        }
      }

      if (hit) {
        this.bullets.splice(bi, 1);
        continue;
      }

      // Meteorite collisions
      for (let mi = this.meteors.length - 1; mi >= 0; mi--) {
        const m = this.meteors[mi];
        const dx = b.x - m.x;
        const dy = b.y - m.y;
        const hitDist = m.radius + 5;
        if (dx * dx + dy * dy <= hitDist * hitDist) {
          hit = true;
          m.hp -= 1;
          m.hitFlash = 1;
          m.squash = 1.14;

          for (let s = 0; s < 6; s++) {
            this.spawnParticle({
              x: b.x,
              y: b.y,
              vx: (Math.random() - 0.5) * 220,
              vy: 40 + Math.random() * 140,
              size: 1.5 + Math.random() * 2.2,
              color: s % 2 === 0 ? '#FEF3C7' : '#F59E0B',
              maxLife: 0.16 + Math.random() * 0.12,
              kind: 'spark',
            });
          }

          if (m.hp <= 0) {
            this.destroyMeteor(mi);
          } else {
            this.sound.playRockHit();
            m.y = Math.max(-m.radius, m.y - 4);
            this.shakeMag = Math.max(this.shakeMag, 2.2);
          }
          break;
        }
      }

      if (hit) {
        this.bullets.splice(bi, 1);
      }
    }
  }

  private destroyBonusSun(): void {
    const s = this.bonusSun;
    if (!s) return;
    this.bonusSun = null;

    this.score += s.points;
    this.destroyed += 1;
    this.destroyedSuns += 1;
    this.recordBestScore();

    this.sound.playSpecialBreak('sole');
    this.shakeMag = Math.max(this.shakeMag, BONUS_SUN_CONFIG.shake);
    this.hitstopTimer = BONUS_SUN_CONFIG.hitstopSec;

    this.shockwaves.push({
      x: s.x,
      y: s.y,
      radius: s.radius * 0.5,
      maxRadius: s.radius * 3.1,
      color: '#FDE047',
      lineWidth: 3.5,
      life: 0.48,
      maxLife: 0.48,
    });

    for (let i = 0; i < BONUS_SUN_CONFIG.particleCount; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 75 + Math.random() * 260;
      this.spawnParticle({
        x: s.x + Math.cos(ang) * s.radius * 0.25,
        y: s.y + Math.sin(ang) * s.radius * 0.25,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        size: i % 3 === 0 ? 4 + Math.random() * 4 : 2 + Math.random() * 2.5,
        color: i % 2 === 0 ? '#FEF08A' : '#F59E0B',
        maxLife: 0.42 + Math.random() * 0.45,
        kind: i % 3 === 0 ? 'shard' : 'spark',
      });
    }

    this.tripleCannonTimer = TRIPLE_CANNON_DURATION_SEC;
    this.levelBanner = 'Triplo cannone attivo · 5s';
    this.levelBannerTone = 'bonus';
    this.levelBannerTimer = 2.6;

    this.popups.push({
      x: s.x,
      y: s.y,
      vy: -68,
      text: `Triplo cannone · +${s.points}`,
      color: '#FDE047',
      scale: 1.42,
      life: 1.45,
      maxLife: 1.45,
    });

    this.emitHud();
  }

  private destroyCelestial(index: number): void {
    const c = this.celestials[index];
    this.celestials.splice(index, 1);

    this.score += c.points;
    this.destroyed += 1;
    this.destroyedCelestials += 1;
    this.recordBestScore();

    this.sound.playCelestialBreak(Boolean(c.def.isGalaxy));
    this.shakeMag = Math.max(this.shakeMag, 12);
    this.hitstopTimer = 0.048;

    this.shockwaves.push({
      x: c.x,
      y: c.y,
      radius: c.radius * 0.5,
      maxRadius: c.radius * 2.7,
      color: c.def.accentColor,
      lineWidth: 3.2,
      life: 0.42,
      maxLife: 0.42,
    });

    const pCount = Math.min(44, 24 + c.def.splitCount * 2);
    for (let i = 0; i < pCount; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 65 + Math.random() * 240;
      this.spawnParticle({
        x: c.x + Math.cos(ang) * c.radius * 0.3,
        y: c.y + Math.sin(ang) * c.radius * 0.3,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        size: i % 3 === 0 ? 4 + Math.random() * 3.5 : 2 + Math.random() * 2.5,
        color:
          i % 3 === 0
            ? c.def.accentColor
            : i % 2 === 0
            ? c.def.primaryColor
            : c.def.secondaryColor,
        maxLife: 0.4 + Math.random() * 0.44,
        kind: i % 3 === 0 ? 'shard' : 'spark',
      });
    }

    this.popups.push({
      x: c.x,
      y: c.y,
      vy: -66,
      text: `${c.def.name} · +${c.points}`,
      color: c.def.accentColor,
      scale: 1.32,
      life: 1.15,
      maxLife: 1.15,
    });

    // Split into exact `splitCount` meteors (Luna -> 2, Marte -> 3, Venere -> 4, ...)
    const count = c.def.splitCount;
    const safeY = Math.min(c.y, this.dangerY - 210);
    for (let i = 0; i < count; i++) {
      const frac = count === 1 ? 0 : i / (count - 1) - 0.5; // -0.5 .. +0.5
      const spreadX = frac * Math.min(this.width * 0.38, Math.max(90, count * 42));
      const spawnX = Math.max(36, Math.min(this.width - 36, c.x + spreadX));
      const spawnY = Math.max(-24, safeY - Math.abs(frac) * 28);
      // Mix high-value piccolo fragments with occasional medio for exciting chain-reactions
      const childTier: MeteorSize = i % 3 === 0 && count <= 5 ? 'medio' : 'piccolo';
      const child = this.spawnMeteor(childTier, spawnX, spawnY, true);
      child.vx = frac * 140 + (Math.random() - 0.5) * 28;
      child.vy = Math.min(child.vy, 66 * this.speedMultiplier);
    }

    this.emitHud();
  }

  private destroyMeteor(index: number): void {
    const m = this.meteors[index];
    this.meteors.splice(index, 1);
    const cfg = METEOR_TIERS[m.tier];

    this.score += m.points;
    this.destroyed += 1;
    this.destroyedByTier[m.tier] += 1;
    this.recordBestScore();

    this.sound.playMeteorBreak(m.tier);
    this.shakeMag = Math.max(this.shakeMag, cfg.shake);
    if (cfg.hitstopSec > 0) {
      this.hitstopTimer = cfg.hitstopSec;
    }

    this.shockwaves.push({
      x: m.x,
      y: m.y,
      radius: m.radius * 0.45,
      maxRadius: m.radius * (m.tier === 'piccolo' ? 2.8 : 2.1),
      color: m.glow ? m.glow.color : m.tier === 'piccolo' ? '#FBBF24' : cfg.rimHighlight,
      lineWidth: m.tier === 'colosso' ? 3 : 2,
      life: m.tier === 'colosso' ? 0.36 : 0.24,
      maxLife: m.tier === 'colosso' ? 0.36 : 0.24,
    });

    for (let i = 0; i < cfg.particleCount; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 45 + Math.random() * (m.tier === 'colosso' ? 240 : 185);
      const isShard = i % 3 === 0;
      const isSpark = m.tier === 'piccolo' ? i % 2 === 0 : i % 4 === 0;
      this.spawnParticle({
        x: m.x + Math.cos(ang) * m.radius * 0.35,
        y: m.y + Math.sin(ang) * m.radius * 0.35,
        vx: Math.cos(ang) * spd + m.vx * 0.4,
        vy: Math.sin(ang) * spd + m.vy * 0.35,
        size: isShard ? 3.5 + Math.random() * 4.5 : 1.8 + Math.random() * 2.8,
        color: isSpark
          ? m.glow
            ? m.glow.color
            : m.tier === 'piccolo'
            ? '#FDE68A'
            : '#F59E0B'
          : i % 2 === 0
          ? cfg.fillBase
          : cfg.rimHighlight,
        maxLife: 0.32 + Math.random() * 0.42,
        kind: isShard ? 'shard' : isSpark ? 'spark' : 'dust',
      });
    }

    this.popups.push({
      x: m.x,
      y: m.y,
      vy: -62,
      text: `+${m.points}`,
      color:
        m.tier === 'piccolo'
          ? '#FBBF24'
          : m.tier === 'medio'
          ? '#F4F1EA'
          : '#D6CEBF',
      scale: m.tier === 'piccolo' ? 1.32 : m.tier === 'medio' ? 1.08 : 0.92,
      life: m.tier === 'piccolo' ? 0.95 : 0.72,
      maxLife: m.tier === 'piccolo' ? 0.95 : 0.72,
    });

    if (cfg.splitInto && cfg.splitCount > 0) {
      const safeY = Math.min(m.y, this.dangerY - 190);
      for (let i = 0; i < cfg.splitCount; i++) {
        const dir = i === 0 ? -1 : 1;
        const spreadX = dir * (m.radius * 0.48 + 10);
        const childX = Math.max(36, Math.min(this.width - 36, m.x + spreadX));
        const child = this.spawnMeteor(cfg.splitInto, childX, Math.max(-20, safeY), true);
        child.vx = dir * (48 + Math.random() * 36);
        child.vy = Math.min(child.vy, 72 * this.speedMultiplier);
        child.y -= 12;
      }
    }

    this.emitHud();
  }

  private recordBestScore(): void {
    if (this.score > this.highScore) {
      this.highScore = this.score;
      this.isNewRecord = true;
      this.writeStorage(STORAGE_KEYS.highScore, String(this.highScore));
    }
  }

  private handleBreach(
    x: number,
    radius: number,
    id: number,
    source: 'meteor' | 'celestial',
    index: number
  ): boolean {
    this.lives = Math.max(0, this.lives - 1);
    this.lineFlash = this.lives === 0 ? 1 : 0.75;
    this.dangerActive = true;

    this.shockwaves.push({
      x,
      y: this.dangerY,
      radius: 12,
      maxRadius: this.lives === 0 ? 220 : 140,
      color: '#EF4444',
      lineWidth: this.lives === 0 ? 4 : 3,
      life: this.lives === 0 ? 0.65 : 0.42,
      maxLife: this.lives === 0 ? 0.65 : 0.42,
    });

    const sparkCount = this.lives === 0 ? 42 : 24;
    for (let i = 0; i < sparkCount; i++) {
      const ang = -Math.PI * Math.random();
      const spd = 75 + Math.random() * (this.lives === 0 ? 340 : 240);
      this.spawnParticle({
        x: x + (Math.random() - 0.5) * radius,
        y: this.dangerY - 2,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        size: 2.2 + Math.random() * 3.8,
        color: i % 3 === 0 ? '#EF4444' : i % 3 === 1 ? '#F59E0B' : '#F4F1EA',
        maxLife: 0.4 + Math.random() * 0.45,
        kind: i % 2 === 0 ? 'spark' : 'shard',
      });
    }

    if (this.lives <= 0) {
      this.sound.playGameOver();
      this.shakeMag = 20;
      this.breachImpact = {
        x,
        y: this.dangerY,
        meteorId: id,
        timer: 0.56,
      };
      this.recordBestScore();
      this.emitHud();
      return true;
    }

    this.sound.playLifeLost();
    this.shakeMag = 14;
    this.lifeLostFlashTimer = 0.8;
    this.breachImpact = {
      x,
      y: this.dangerY,
      meteorId: id,
      timer: 0.44,
    };

    this.popups.push({
      x: Math.max(54, Math.min(this.width - 54, x)),
      y: this.dangerY - 36,
      vy: -54,
      text: '-1 vita',
      color: '#F87171',
      scale: 1.25,
      life: 1.05,
      maxLife: 1.05,
    });

    this.emitHud();
    // Return true to immediately halt checking further breaches on this frame
    return true;
  }

  private spawnParticle(cfg: {
    x: number;
    y: number;
    vx: number;
    vy: number;
    size: number;
    color: string;
    maxLife: number;
    kind: 'spark' | 'shard' | 'dust';
  }): void {
    for (let i = 0; i < this.particles.length; i++) {
      const p = this.particles[i];
      if (!p.active) {
        p.active = true;
        p.x = cfg.x;
        p.y = cfg.y;
        p.vx = cfg.vx;
        p.vy = cfg.vy;
        p.size = cfg.size;
        p.color = cfg.color;
        p.alpha = 1;
        p.life = cfg.maxLife;
        p.maxLife = cfg.maxLife;
        p.rot = Math.random() * Math.PI * 2;
        p.rotSpeed = (Math.random() - 0.5) * 9;
        p.kind = cfg.kind;
        return;
      }
    }
  }

  private updateParticles(dt: number): void {
    for (let i = 0; i < this.particles.length; i++) {
      const p = this.particles[i];
      if (!p.active) continue;
      p.life -= dt;
      if (p.life <= 0) {
        p.active = false;
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= Math.pow(0.28, dt);
      p.vy *= Math.pow(0.32, dt);
      p.rot += p.rotSpeed * dt;
      p.alpha = Math.max(0, p.life / p.maxLife);
    }
  }

  private updateShockwaves(dt: number): void {
    for (let i = this.shockwaves.length - 1; i >= 0; i--) {
      const sw = this.shockwaves[i];
      sw.life -= dt;
      if (sw.life <= 0) {
        this.shockwaves.splice(i, 1);
        continue;
      }
      const progress = 1 - sw.life / sw.maxLife;
      sw.radius = sw.maxRadius * (1 - Math.pow(1 - progress, 3));
    }
  }

  private updatePopups(dt: number): void {
    for (let i = this.popups.length - 1; i >= 0; i--) {
      const pop = this.popups[i];
      pop.life -= dt;
      if (pop.life <= 0) {
        this.popups.splice(i, 1);
        continue;
      }
      pop.y += pop.vy * dt;
      pop.vy *= Math.pow(0.18, dt);
    }
  }

  private emitHud(): void {
    const remaining = Math.max(
      0,
      Math.ceil(LEVEL_DURATION_SEC - this.levelElapsedSec)
    );
    this.onHudUpdate({
      state: this.state,
      score: this.score,
      highScore: this.highScore,
      isNewRecord: this.isNewRecord,
      lives: this.lives,
      level: this.level,
      currentDestination: getCelestialForLevel(this.level),
      justReachedBody: this.justReachedBody,
      levelRewardedLife: this.levelRewardedLife,
      nextLevelSpeed: this.computeTargetSpeed(this.level + 1, 0),
      levelTimeRemainingSec: remaining,
      levelProgress: Math.min(1, this.levelElapsedSec / LEVEL_DURATION_SEC),
      speedMultiplier: this.speedMultiplier,
      maxSpeedMultiplier: this.maxSpeedMultiplier,
      tripleCannonSec: this.tripleCannonTimer,
      destroyed: this.destroyed,
      destroyedByTier: { ...this.destroyedByTier },
      destroyedCelestials: this.destroyedCelestials,
      destroyedSuns: this.destroyedSuns,
      elapsedSec: this.elapsedSec,
      levelBanner: this.levelBanner,
      levelBannerTone: this.levelBannerTone,
      muted: this.sound.isMuted(),
      dangerActive: this.dangerActive,
      lifeLostFlash: this.lifeLostFlashTimer > 0,
      extraLifeFlash: this.extraLifeFlashTimer > 0,
    });
  }

  // ------------------------- RENDERING -------------------------

  private render(): void {
    const ctx = this.ctx;
    ctx.clearRect(0, 0, this.width, this.height);

    ctx.save();
    if (this.shakeMag > 0.2) {
      const sx = (Math.random() - 0.5) * this.shakeMag * 2;
      const sy = (Math.random() - 0.5) * this.shakeMag * 2;
      ctx.translate(sx, sy);
    }

    this.renderStars(ctx);
    if (this.state !== 'TITLE_MENU') {
      this.renderDestinationBackdrop(ctx);
    }
    this.renderOrbitalFrame(ctx);
    this.renderDefenseLine(ctx);

    if (this.state === 'TITLE_MENU') {
      for (const m of this.ambientMeteors) {
        this.renderMeteor(ctx, m, false);
      }
      this.renderShip(ctx, true);
    } else {
      this.renderDangerTelegraphs(ctx);
      this.renderBullets(ctx);

      for (const m of this.meteors) {
        const isBreaching =
          this.breachImpact !== null && this.breachImpact.meteorId === m.id;
        this.renderMeteor(ctx, m, isBreaching);
      }

      for (const c of this.celestials) {
        const isBreaching =
          this.breachImpact !== null && this.breachImpact.meteorId === c.id;
        this.renderCelestial(ctx, c, isBreaching);
      }

      if (this.bonusSun) {
        this.renderBonusSun(ctx, this.bonusSun);
      }

      this.renderShip(ctx, false);
      this.renderShockwaves(ctx);
      this.renderParticles(ctx);
      this.renderPopups(ctx);
    }

    if (this.lineFlash > 0.01) {
      const grad = ctx.createLinearGradient(0, this.dangerY - 140, 0, this.height);
      grad.addColorStop(0, 'rgba(239, 68, 68, 0)');
      grad.addColorStop(1, `rgba(239, 68, 68, ${this.lineFlash * 0.35})`);
      ctx.fillStyle = grad;
      ctx.fillRect(0, this.dangerY - 140, this.width, this.height - (this.dangerY - 140));
    }

    ctx.restore();
  }

  private renderStars(ctx: CanvasRenderingContext2D): void {
    for (const s of this.stars) {
      const twinkle = 0.78 + Math.sin(this.titleClock * 2.2 + s.twinklePhase) * 0.22;
      ctx.globalAlpha = s.alpha * twinkle;
      ctx.fillStyle = s.tint;
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.size * 0.65, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  private renderOrbitalFrame(ctx: CanvasRenderingContext2D): void {
    if (this.state === 'PLAYING' && !this.breachImpact) {
      const grad = ctx.createLinearGradient(0, this.shipY - 30, 0, Math.max(80, this.shipY - 360));
      grad.addColorStop(0, 'rgba(245, 158, 11, 0.22)');
      grad.addColorStop(1, 'rgba(245, 158, 11, 0)');
      ctx.strokeStyle = grad;
      ctx.lineWidth = 1;
      ctx.setLineDash([4, 8]);
      ctx.beginPath();
      ctx.moveTo(this.shipX, this.shipY - 30);
      ctx.lineTo(this.shipX, Math.max(80, this.shipY - 360));
      ctx.stroke();
      ctx.setLineDash([]);
    }

    ctx.strokeStyle = 'rgba(244, 241, 234, 0.08)';
    ctx.lineWidth = 1;
    const step = 64;
    for (let y = 96; y < this.dangerY - 24; y += step) {
      const major = (y - 96) % (step * 2) === 0;
      const len = major ? 10 : 5;
      ctx.beginPath();
      ctx.moveTo(14, y);
      ctx.lineTo(14 + len, y);
      ctx.moveTo(this.width - 14, y);
      ctx.lineTo(this.width - 14 - len, y);
      ctx.stroke();
    }
  }

  private renderDefenseLine(ctx: CanvasRenderingContext2D): void {
    const deckGrad = ctx.createLinearGradient(0, this.dangerY, 0, this.height);
    deckGrad.addColorStop(0, this.dangerActive ? 'rgba(239, 68, 68, 0.12)' : 'rgba(245, 158, 11, 0.05)');
    deckGrad.addColorStop(1, 'rgba(11, 14, 20, 0.88)');
    ctx.fillStyle = deckGrad;
    ctx.fillRect(0, this.dangerY, this.width, this.height - this.dangerY);

    ctx.strokeStyle =
      this.breachImpact || this.lineFlash > 0.2
        ? 'rgba(239, 68, 68, 0.95)'
        : this.dangerActive
        ? 'rgba(239, 68, 68, 0.65)'
        : 'rgba(244, 241, 234, 0.24)';
    ctx.lineWidth = this.dangerActive ? 1.8 : 1.2;
    ctx.beginPath();
    ctx.moveTo(0, this.dangerY);
    ctx.lineTo(this.width, this.dangerY);
    ctx.stroke();

    ctx.strokeStyle = this.dangerActive
      ? 'rgba(239, 68, 68, 0.3)'
      : 'rgba(244, 241, 234, 0.1)';
    ctx.lineWidth = 1;
    for (let x = 24; x < this.width; x += 48) {
      ctx.beginPath();
      ctx.moveTo(x, this.dangerY + 1);
      ctx.lineTo(x, this.dangerY + 7);
      ctx.stroke();
    }
  }

  private renderDangerTelegraphs(ctx: CanvasRenderingContext2D): void {
    const drawTelegraph = (x: number, y: number, radius: number) => {
      const dist = Math.max(0, this.dangerY - (y + radius * 0.72));
      const urgency = 1 - Math.min(1, dist / (this.dangerY * 0.34));
      const pulse = 0.65 + Math.sin(this.titleClock * 16) * 0.35;
      const markerWidth = Math.max(24, radius * 1.6);
      const markerGrad = ctx.createLinearGradient(
        x - markerWidth / 2,
        this.dangerY,
        x + markerWidth / 2,
        this.dangerY
      );
      const alpha = (0.28 + urgency * 0.68) * pulse;
      markerGrad.addColorStop(0, 'rgba(239, 68, 68, 0)');
      markerGrad.addColorStop(0.5, `rgba(239, 68, 68, ${alpha})`);
      markerGrad.addColorStop(1, 'rgba(239, 68, 68, 0)');
      ctx.fillStyle = markerGrad;
      ctx.fillRect(x - markerWidth / 2, this.dangerY - 3, markerWidth, 6);

      ctx.strokeStyle = `rgba(239, 68, 68, ${urgency * 0.35})`;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x, y + radius * 0.85);
      ctx.lineTo(x, this.dangerY);
      ctx.stroke();
    };

    for (const m of this.meteors) {
      if (m.warningActive) drawTelegraph(m.x, m.y, m.radius);
    }
    for (const c of this.celestials) {
      if (c.warningActive) drawTelegraph(c.x, c.y, c.radius);
    }
  }

  private renderBullets(ctx: CanvasRenderingContext2D): void {
    for (const b of this.bullets) {
      const len = Math.hypot(b.vx, b.vy) || 1;
      const tx = b.x - (b.vx / len) * b.trailLen;
      const ty = b.y - (b.vy / len) * b.trailLen;

      const trailGrad = ctx.createLinearGradient(b.x, b.y, tx, ty);
      trailGrad.addColorStop(0, b.power ? 'rgba(255, 251, 235, 0.98)' : 'rgba(254, 243, 199, 0.95)');
      trailGrad.addColorStop(0.35, b.power ? 'rgba(251, 191, 36, 0.9)' : 'rgba(245, 158, 11, 0.8)');
      trailGrad.addColorStop(1, 'rgba(245, 158, 11, 0)');

      ctx.strokeStyle = trailGrad;
      ctx.lineWidth = b.power ? 3.8 : 3.2;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(b.x, b.y);
      ctx.lineTo(tx, ty);
      ctx.stroke();

      ctx.fillStyle = '#FFFBEB';
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.power ? 2.6 : 2.3, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  private renderMeteor(
    ctx: CanvasRenderingContext2D,
    m: Meteor,
    isBreaching: boolean
  ): void {
    const cfg = METEOR_TIERS[m.tier];

    ctx.save();
    ctx.translate(m.x, m.y);

    // Soft outer cosmic aura on randomly glowing meteors (fast radial gradient, zero shadowBlur lag)
    if (m.glow && !isBreaching) {
      const pulse = 0.88 + Math.sin(this.titleClock * 3.1 + m.glow.pulsePhase) * 0.14;
      const auraR = m.radius * 2.05 * pulse;
      const aura = ctx.createRadialGradient(0, 0, m.radius * 0.4, 0, 0, auraR);
      aura.addColorStop(0, m.glow.haloColor);
      aura.addColorStop(0.55, m.glow.coreTint);
      aura.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = aura;
      ctx.beginPath();
      ctx.arc(0, 0, auraR, 0, Math.PI * 2);
      ctx.fill();
    } else if (!isBreaching) {
      // Subtle starlight lift on regular meteors so every rock reads crisply against deep space
      const subtleR = m.radius * 1.48;
      const subtle = ctx.createRadialGradient(0, 0, m.radius * 0.55, 0, 0, subtleR);
      subtle.addColorStop(0, 'rgba(244, 241, 234, 0.09)');
      subtle.addColorStop(1, 'rgba(244, 241, 234, 0)');
      ctx.fillStyle = subtle;
      ctx.beginPath();
      ctx.arc(0, 0, subtleR, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.rotate(m.rotation);
    ctx.scale(m.squash, 2 - m.squash);

    ctx.beginPath();
    m.vertices.forEach((v, i) => {
      const px = Math.cos(v.angle) * v.dist;
      const py = Math.sin(v.angle) * v.dist;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    ctx.closePath();

    const grad = ctx.createRadialGradient(
      -m.radius * 0.35,
      -m.radius * 0.35,
      m.radius * 0.08,
      0,
      0,
      m.radius * 1.15
    );
    if (isBreaching) {
      grad.addColorStop(0, '#FCA5A5');
      grad.addColorStop(0.5, '#DC2626');
      grad.addColorStop(1, '#450A0A');
    } else if (m.hitFlash > 0.25) {
      grad.addColorStop(0, '#FFFBEB');
      grad.addColorStop(0.6, '#F59E0B');
      grad.addColorStop(1, cfg.fillBase);
    } else {
      grad.addColorStop(0, m.glow ? m.glow.color : '#D8D2C6');
      grad.addColorStop(0.24, cfg.rimHighlight);
      grad.addColorStop(0.55, cfg.fillBase);
      grad.addColorStop(1, cfg.fillShade);
    }
    ctx.fillStyle = grad;
    ctx.fill();

    if ((m.tier === 'piccolo' || m.glow) && !isBreaching && this.state === 'PLAYING') {
      ctx.shadowColor = m.glow ? m.glow.color : 'rgba(245, 158, 11, 0.55)';
      ctx.shadowBlur = m.glow ? 11 : 9;
    }

    ctx.strokeStyle = isBreaching
      ? '#FCA5A5'
      : m.hitFlash > 0.25
      ? '#FEF3C7'
      : m.warningActive
      ? '#EF4444'
      : m.glow
      ? m.glow.color
      : cfg.stroke;
    ctx.lineWidth = m.glow ? 2 : m.tier === 'piccolo' ? 1.8 : 1.5;
    ctx.stroke();
    ctx.shadowBlur = 0;

    for (const c of m.craters) {
      ctx.beginPath();
      ctx.arc(c.x, c.y, c.r, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(11, 14, 20, 0.36)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(244, 241, 234, 0.1)';
      ctx.lineWidth = 0.8;
      ctx.stroke();
    }

    if (cfg.accentVein) {
      ctx.strokeStyle = cfg.accentVein;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(
        Math.cos(m.veinAngle) * m.radius * 0.55,
        Math.sin(m.veinAngle) * m.radius * 0.55
      );
      ctx.lineTo(0, 0);
      ctx.lineTo(
        Math.cos(m.veinAngle + 2.6) * m.radius * 0.45,
        Math.sin(m.veinAngle + 2.6) * m.radius * 0.45
      );
      ctx.stroke();
    }

    if (m.hp < m.maxHp) {
      const damageStages = m.maxHp - m.hp;
      ctx.strokeStyle = 'rgba(251, 191, 36, 0.88)';
      ctx.lineWidth = 1.6;
      for (let d = 0; d < damageStages; d++) {
        const a = d * 2.1 + 0.4;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * m.radius * 0.1, Math.sin(a) * m.radius * 0.1);
        ctx.lineTo(
          Math.cos(a + 0.28) * m.radius * 0.52,
          Math.sin(a + 0.28) * m.radius * 0.52
        );
        ctx.lineTo(
          Math.cos(a - 0.1) * m.radius * 0.82,
          Math.sin(a - 0.1) * m.radius * 0.82
        );
        ctx.stroke();
      }
    }

    ctx.restore();
  }

  private renderDestinationBackdrop(ctx: CanvasRenderingContext2D): void {
    const dest = getCelestialForLevel(this.level);
    const progress =
      this.state === 'LEVEL_COMPLETE'
        ? 1
        : Math.max(0, Math.min(1, this.levelElapsedSec / LEVEL_DURATION_SEC));
    const eased = Math.pow(progress, 1.18);

    const minDim = Math.min(this.width, this.height);
    const ringFactor = dest.hasRing ? 0.8 : 1;
    const minRadius = Math.max(24, minDim * 0.07) * ringFactor;
    const maxRadius = Math.min(250, minDim * 0.34) * ringFactor;
    const radius = minRadius + (maxRadius - minRadius) * eased;

    // Alternate sides between levels and slide gently inward from the outer edge
    const side = this.level % 2 === 1 ? 1 : -1;
    const startOffset = radius * 0.85;
    const endOffset = radius * 0.22;
    const edgeOffset = startOffset + (endOffset - startOffset) * eased;
    const cx = side > 0 ? this.width + edgeOffset : -edgeOffset;
    const cy = this.height * 0.36;

    // Very soft transparency so it stays clearly distinct from active targets
    const alpha = 0.025 + eased * 0.065;
    const rotation =
      this.titleClock * (dest.isGalaxy ? 0.07 : dest.kind === 'sole_corpo' ? 0.035 : 0.02);

    ctx.save();
    ctx.translate(cx, cy);
    ctx.globalAlpha = alpha;

    const aura = ctx.createRadialGradient(0, 0, radius * 0.3, 0, 0, radius * 1.85);
    aura.addColorStop(0, `${dest.primaryColor}28`);
    aura.addColorStop(0.55, `${dest.secondaryColor}12`);
    aura.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = aura;
    ctx.beginPath();
    ctx.arc(0, 0, radius * 1.85, 0, Math.PI * 2);
    ctx.fill();

    this.drawCelestialArtwork(ctx, dest, radius, rotation, {
      isBreaching: false,
      hitFlash: 0,
      warningActive: false,
      cracks: 0,
      ringScale: Math.max(1, radius / 36),
    });

    ctx.restore();
  }

  private drawCelestialArtwork(
    ctx: CanvasRenderingContext2D,
    def: CelestialBodyDef,
    radius: number,
    rotation: number,
    opts: {
      isBreaching: boolean;
      hitFlash: number;
      warningActive: boolean;
      cracks: number;
      ringScale: number;
    }
  ): void {
    const { isBreaching, hitFlash, warningActive, cracks, ringScale } = opts;

    if (def.isGalaxy) {
      // Swirling spiral galaxy disk
      ctx.save();
      ctx.rotate(rotation);

      const halo = ctx.createRadialGradient(0, 0, radius * 0.1, 0, 0, radius * 1.35);
      halo.addColorStop(0, def.accentColor);
      halo.addColorStop(0.35, `${def.primaryColor}88`);
      halo.addColorStop(0.7, `${def.secondaryColor}44`);
      halo.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(0, 0, radius * 1.35, 0, Math.PI * 2);
      ctx.fill();

      // 3 spiral arms
      ctx.lineWidth = Math.max(3, 4.5 * Math.min(2.6, ringScale));
      ctx.lineCap = 'round';
      for (let arm = 0; arm < 3; arm++) {
        ctx.save();
        ctx.rotate((arm * Math.PI * 2) / 3);
        ctx.strokeStyle = hitFlash > 0.25 ? '#FFFFFF' : def.primaryColor;
        ctx.beginPath();
        for (let t = 0; t <= 16; t++) {
          const frac = t / 16;
          const ang = frac * 2.2;
          const r = radius * 0.12 + frac * (radius * 0.95);
          const px = Math.cos(ang) * r;
          const py = Math.sin(ang) * r;
          if (t === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.stroke();
        ctx.restore();
      }

      // Bright galactic nucleus
      ctx.fillStyle = isBreaching ? '#FCA5A5' : '#FFFBEB';
      ctx.beginPath();
      ctx.arc(0, 0, radius * 0.28, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      if (warningActive) {
        ctx.strokeStyle = '#EF4444';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(0, 0, radius * 1.05, 0, Math.PI * 2);
        ctx.stroke();
      }
      return;
    }

    const ringTilt = def.kind === 'urano' ? 1.15 : -0.32;
    const ringLineWidth = (def.kind === 'urano' ? 3.5 : 7) * ringScale;

    // Back half of ring (Saturno / Urano)
    if (def.hasRing) {
      ctx.save();
      ctx.rotate(ringTilt);
      ctx.strokeStyle = warningActive ? 'rgba(239,68,68,0.68)' : `${def.accentColor}99`;
      ctx.lineWidth = ringLineWidth;
      ctx.beginPath();
      ctx.ellipse(0, 0, radius * 1.56, radius * 0.38, 0, Math.PI, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Solar prominence rays if Sole planet body
    if (def.kind === 'sole_corpo') {
      ctx.save();
      ctx.rotate(rotation);
      ctx.fillStyle = hitFlash > 0.25 ? '#FFFFFF' : def.primaryColor;
      for (let r = 0; r < 12; r++) {
        const a = (r / 12) * Math.PI * 2;
        const rLen = r % 2 === 0 ? radius * 1.38 : radius * 1.2;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a - 0.14) * radius * 0.9, Math.sin(a - 0.14) * radius * 0.9);
        ctx.lineTo(Math.cos(a) * rLen, Math.sin(a) * rLen);
        ctx.lineTo(Math.cos(a + 0.14) * radius * 0.9, Math.sin(a + 0.14) * radius * 0.9);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    }

    // Clipped sphere with custom planetary details
    ctx.save();
    ctx.beginPath();
    ctx.arc(0, 0, radius, 0, Math.PI * 2);
    ctx.clip();

    const grad = ctx.createRadialGradient(
      -radius * 0.34,
      -radius * 0.34,
      radius * 0.08,
      0,
      0,
      radius * 1.1
    );
    if (isBreaching) {
      grad.addColorStop(0, '#FCA5A5');
      grad.addColorStop(1, '#7F1D1D');
    } else if (hitFlash > 0.25) {
      grad.addColorStop(0, '#FFFFFF');
      grad.addColorStop(1, '#FBBF24');
    } else {
      grad.addColorStop(0, def.accentColor);
      grad.addColorStop(0.45, def.primaryColor);
      grad.addColorStop(1, def.secondaryColor);
    }
    ctx.fillStyle = grad;
    ctx.fillRect(-radius, -radius, radius * 2, radius * 2);

    // Surface artwork per planet
    if (def.kind === 'luna' || def.kind === 'mercurio') {
      ctx.fillStyle = 'rgba(20, 20, 24, 0.24)';
      ctx.beginPath();
      ctx.arc(-radius * 0.3, -radius * 0.18, radius * 0.24, 0, Math.PI * 2);
      ctx.arc(radius * 0.32, radius * 0.22, radius * 0.22, 0, Math.PI * 2);
      ctx.arc(radius * 0.1, -radius * 0.42, radius * 0.14, 0, Math.PI * 2);
      ctx.fill();
    } else if (def.kind === 'marte') {
      ctx.fillStyle = 'rgba(244, 241, 234, 0.52)';
      ctx.beginPath();
      ctx.ellipse(0, -radius * 0.82, radius * 0.42, radius * 0.18, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(77, 30, 18, 0.32)';
      ctx.fillRect(-radius, -radius * 0.1, radius * 2, radius * 0.26);
    } else if (def.kind === 'giove') {
      ctx.rotate(0.18);
      ctx.fillStyle = 'rgba(243, 215, 182, 0.36)';
      ctx.fillRect(-radius, -radius * 0.5, radius * 2, radius * 0.22);
      ctx.fillStyle = 'rgba(123, 77, 48, 0.38)';
      ctx.fillRect(-radius, -radius * 0.12, radius * 2, radius * 0.24);
      ctx.fillStyle = 'rgba(180, 83, 57, 0.88)';
      ctx.beginPath();
      ctx.ellipse(radius * 0.28, radius * 0.26, radius * 0.26, radius * 0.14, 0, 0, Math.PI * 2);
      ctx.fill();
    } else if (
      def.kind === 'venere' ||
      def.kind === 'saturno' ||
      def.kind === 'nettuno' ||
      def.kind === 'urano'
    ) {
      ctx.rotate(0.22);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.14)';
      ctx.fillRect(-radius, -radius * 0.42, radius * 2, radius * 0.22);
      ctx.fillStyle = 'rgba(15, 23, 42, 0.18)';
      ctx.fillRect(-radius, radius * 0.14, radius * 2, radius * 0.24);
    }

    // Glowing cracks as HP drops
    if (cracks > 0) {
      ctx.strokeStyle = 'rgba(254, 240, 138, 0.9)';
      ctx.lineWidth = 1.6;
      for (let d = 0; d < cracks; d++) {
        const a = d * 1.25 + 0.4;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(Math.cos(a) * radius * 0.58, Math.sin(a) * radius * 0.58);
        ctx.lineTo(Math.cos(a + 0.2) * radius * 0.96, Math.sin(a + 0.2) * radius * 0.96);
        ctx.stroke();
      }
    }
    ctx.restore();

    // Sphere border
    ctx.strokeStyle = isBreaching
      ? '#FCA5A5'
      : warningActive
      ? '#EF4444'
      : def.accentColor;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(0, 0, radius, 0, Math.PI * 2);
    ctx.stroke();

    // Front half of ring
    if (def.hasRing) {
      ctx.save();
      ctx.rotate(ringTilt);
      ctx.strokeStyle = warningActive ? 'rgba(248,113,113,0.85)' : def.accentColor;
      ctx.lineWidth = ringLineWidth;
      ctx.beginPath();
      ctx.ellipse(0, 0, radius * 1.56, radius * 0.38, 0, 0, Math.PI);
      ctx.stroke();
      ctx.restore();
    }
  }

  private renderCelestial(
    ctx: CanvasRenderingContext2D,
    c: CelestialEntity,
    isBreaching: boolean
  ): void {
    const { def, radius } = c;
    ctx.save();
    ctx.translate(c.x, c.y);
    ctx.scale(c.squash, 2 - c.squash);

    this.drawCelestialArtwork(ctx, def, radius, c.rotation, {
      isBreaching,
      hitFlash: c.hitFlash,
      warningActive: c.warningActive,
      cracks: c.hp < c.maxHp ? Math.min(5, c.maxHp - c.hp) : 0,
      ringScale: 1,
    });

    // Crisp remaining-hits indicator beneath the planet/galaxy
    const labelY = radius + 13;
    if (c.maxHp <= 6) {
      const gap = 8;
      const startX = -((c.maxHp - 1) * gap) / 2;
      for (let h = 0; h < c.maxHp; h++) {
        ctx.beginPath();
        ctx.arc(startX + h * gap, labelY, 2.4, 0, Math.PI * 2);
        ctx.fillStyle = h < c.hp ? def.accentColor : 'rgba(244, 241, 234, 0.2)';
        ctx.fill();
      }
    } else {
      ctx.font = '600 11px "IBM Plex Mono", monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = 'rgba(11, 14, 20, 0.72)';
      ctx.fillText(`${c.hp}/${c.maxHp}`, 1, labelY + 1);
      ctx.fillStyle = def.accentColor;
      ctx.fillText(`${c.hp}/${c.maxHp}`, 0, labelY);
    }

    ctx.restore();
  }

  private renderBonusSun(ctx: CanvasRenderingContext2D, s: BonusSun): void {
    ctx.save();
    ctx.translate(s.x, s.y);
    ctx.scale(s.squash, 2 - s.squash);

    const pulse = 1 + Math.sin(this.titleClock * 7) * 0.06;
    const aura = ctx.createRadialGradient(0, 0, s.radius * 0.5, 0, 0, s.radius * 2.15 * pulse);
    aura.addColorStop(0, 'rgba(253, 224, 71, 0.62)');
    aura.addColorStop(0.45, 'rgba(245, 158, 11, 0.24)');
    aura.addColorStop(1, 'rgba(245, 158, 11, 0)');
    ctx.fillStyle = aura;
    ctx.beginPath();
    ctx.arc(0, 0, s.radius * 2.15 * pulse, 0, Math.PI * 2);
    ctx.fill();

    ctx.save();
    ctx.rotate(s.rotation);
    const rays = 12;
    ctx.fillStyle = s.hitFlash > 0.25 ? '#FFFFFF' : '#FBBF24';
    for (let r = 0; r < rays; r++) {
      const a = (r / rays) * Math.PI * 2;
      const rayLen = r % 2 === 0 ? s.radius * 1.48 : s.radius * 1.28;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a - 0.16) * (s.radius * 0.88), Math.sin(a - 0.16) * (s.radius * 0.88));
      ctx.lineTo(Math.cos(a) * rayLen, Math.sin(a) * rayLen);
      ctx.lineTo(Math.cos(a + 0.16) * (s.radius * 0.88), Math.sin(a + 0.16) * (s.radius * 0.88));
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();

    const sunGrad = ctx.createRadialGradient(
      -s.radius * 0.25,
      -s.radius * 0.25,
      s.radius * 0.1,
      0,
      0,
      s.radius
    );
    if (s.hitFlash > 0.25) {
      sunGrad.addColorStop(0, '#FFFFFF');
      sunGrad.addColorStop(1, '#FEF08A');
    } else {
      sunGrad.addColorStop(0, '#FFFBEB');
      sunGrad.addColorStop(0.42, '#FDE047');
      sunGrad.addColorStop(0.85, '#F59E0B');
      sunGrad.addColorStop(1, '#C2410C');
    }
    ctx.fillStyle = sunGrad;
    ctx.beginPath();
    ctx.arc(0, 0, s.radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#FEF3C7';
    ctx.lineWidth = 1.6;
    ctx.stroke();

    // Compact "3×" power-up cue inside core
    ctx.font = '700 12px "IBM Plex Mono", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#451A03';
    ctx.fillText('3×', 0, 1);

    // 3-hit dots beneath
    const pipGap = 10;
    const startX = -((s.maxHp - 1) * pipGap) / 2;
    for (let h = 0; h < s.maxHp; h++) {
      ctx.beginPath();
      ctx.arc(startX + h * pipGap, s.radius + 14, 2.8, 0, Math.PI * 2);
      ctx.fillStyle = h < s.hp ? '#FEF08A' : 'rgba(244, 241, 234, 0.2)';
      ctx.fill();
    }

    ctx.restore();
  }

  private renderShip(ctx: CanvasRenderingContext2D, isIdleTitle: boolean): void {
    ctx.save();
    const bobY = isIdleTitle ? Math.sin(this.titleClock * 2.4) * 2.5 : 0;
    ctx.translate(this.shipX, this.shipY + this.shipRecoil + bobY);
    ctx.rotate(this.shipTilt);

    const flicker = 0.78 + Math.random() * 0.44;
    const thrustBoost = Math.min(1, Math.abs(this.shipVx) / 420);
    const flameLen = (isIdleTitle ? 10 : 12 + thrustBoost * 10) * flicker;
    const flameGrad = ctx.createLinearGradient(0, 12, 0, 12 + flameLen);
    flameGrad.addColorStop(0, '#FEF3C7');
    flameGrad.addColorStop(0.45, '#F59E0B');
    flameGrad.addColorStop(1, 'rgba(245, 158, 11, 0)');

    ctx.fillStyle = flameGrad;
    ctx.beginPath();
    ctx.moveTo(-6, 12);
    ctx.lineTo(0, 12 + flameLen);
    ctx.lineTo(6, 12);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#2A313D';
    ctx.strokeStyle = '#9BA5B4';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(-22, 11);
    ctx.lineTo(-10, -4);
    ctx.lineTo(-7, 12);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(22, 11);
    ctx.lineTo(10, -4);
    ctx.lineTo(7, 12);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#F4F1EA';
    ctx.strokeStyle = '#1C222D';
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.moveTo(0, -24);
    ctx.lineTo(13, 10);
    ctx.lineTo(6, 13);
    ctx.lineTo(0, 9);
    ctx.lineTo(-6, 13);
    ctx.lineTo(-13, 10);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#F59E0B';
    ctx.beginPath();
    ctx.moveTo(-12, 7);
    ctx.lineTo(-8, 1);
    ctx.lineTo(-5, 9);
    ctx.closePath();
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(12, 7);
    ctx.lineTo(8, 1);
    ctx.lineTo(5, 9);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#1E293B';
    ctx.beginPath();
    ctx.moveTo(0, -11);
    ctx.lineTo(4, 1);
    ctx.lineTo(0, 3);
    ctx.lineTo(-4, 1);
    ctx.closePath();
    ctx.fill();

    if (this.tripleCannonTimer > 0 && !isIdleTitle) {
      ctx.fillStyle = '#FDE047';
      ctx.beginPath();
      ctx.arc(-16, -6, 3.6, 0, Math.PI * 2);
      ctx.arc(16, -6, 3.6, 0, Math.PI * 2);
      ctx.fill();
    }

    if (this.muzzleFlash > 0.05) {
      ctx.globalAlpha = this.muzzleFlash;
      ctx.fillStyle = '#FEF3C7';
      ctx.beginPath();
      ctx.arc(0, -25, 8 * this.muzzleFlash, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
    }

    ctx.restore();
  }

  private renderShockwaves(ctx: CanvasRenderingContext2D): void {
    for (const sw of this.shockwaves) {
      const alpha = Math.max(0, sw.life / sw.maxLife);
      ctx.save();
      ctx.globalAlpha = alpha * 0.85;
      ctx.strokeStyle = sw.color;
      ctx.lineWidth = sw.lineWidth * alpha;
      ctx.beginPath();
      ctx.arc(sw.x, sw.y, sw.radius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
  }

  private renderParticles(ctx: CanvasRenderingContext2D): void {
    for (let i = 0; i < this.particles.length; i++) {
      const p = this.particles[i];
      if (!p.active) continue;
      ctx.save();
      ctx.globalAlpha = p.alpha;
      ctx.fillStyle = p.color;
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      if (p.kind === 'shard') {
        ctx.beginPath();
        ctx.moveTo(-p.size * 0.6, -p.size * 0.4);
        ctx.lineTo(p.size * 0.7, 0);
        ctx.lineTo(-p.size * 0.3, p.size * 0.6);
        ctx.closePath();
        ctx.fill();
      } else {
        ctx.beginPath();
        ctx.arc(0, 0, p.size * 0.6, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  private renderPopups(ctx: CanvasRenderingContext2D): void {
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const pop of this.popups) {
      const alpha = Math.min(1, (pop.life / pop.maxLife) * 1.6);
      ctx.globalAlpha = alpha;
      ctx.font = `600 ${Math.round(16 * pop.scale)}px "IBM Plex Mono", monospace`;
      ctx.fillStyle = 'rgba(11, 14, 20, 0.75)';
      ctx.fillText(pop.text, pop.x + 1, pop.y + 1);
      ctx.fillStyle = pop.color;
      ctx.fillText(pop.text, pop.x, pop.y);
    }
    ctx.restore();
  }
}
