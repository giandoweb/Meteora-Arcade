export type GameState = 'TITLE_MENU' | 'PLAYING' | 'PAUSED' | 'GAME_OVER';

export type MeteorSize = 'colosso' | 'grande' | 'medio' | 'piccolo';

export interface MeteorTierConfig {
  id: MeteorSize;
  label: string;
  points: number;
  minRadius: number;
  maxRadius: number;
  hp: number;
  speedFactor: number;
  fillBase: string;
  fillShade: string;
  stroke: string;
  rimHighlight: string;
  accentVein: string | null;
  hitstopSec: number;
  shake: number;
  particleCount: number;
  splitInto: MeteorSize | null;
  splitCount: number;
}

export const METEOR_TIERS: Record<MeteorSize, MeteorTierConfig> = {
  colosso: {
    id: 'colosso',
    label: 'Gigante',
    points: 20,
    minRadius: 46,
    maxRadius: 56,
    hp: 3,
    speedFactor: 0.62,
    fillBase: '#3A3532',
    fillShade: '#201D1B',
    stroke: '#5E554F',
    rimHighlight: '#8B7B6B',
    accentVein: null,
    hitstopSec: 0.048,
    shake: 11,
    particleCount: 28,
    splitInto: 'grande',
    splitCount: 2,
  },
  grande: {
    id: 'grande',
    label: 'Grande',
    points: 50,
    minRadius: 31,
    maxRadius: 39,
    hp: 2,
    speedFactor: 0.8,
    fillBase: '#4A4038',
    fillShade: '#2A231E',
    stroke: '#756455',
    rimHighlight: '#A78B71',
    accentVein: null,
    hitstopSec: 0.032,
    shake: 7,
    particleCount: 20,
    splitInto: 'medio',
    splitCount: 2,
  },
  medio: {
    id: 'medio',
    label: 'Medio',
    points: 100,
    minRadius: 20,
    maxRadius: 25,
    hp: 1,
    speedFactor: 1.0,
    fillBase: '#4E5763',
    fillShade: '#282E36',
    stroke: '#8290A2',
    rimHighlight: '#B8C4D4',
    accentVein: null,
    hitstopSec: 0.0,
    shake: 4,
    particleCount: 14,
    splitInto: null,
    splitCount: 0,
  },
  piccolo: {
    id: 'piccolo',
    label: 'Piccolo',
    points: 250,
    minRadius: 11,
    maxRadius: 15,
    hp: 1,
    speedFactor: 1.24,
    fillBase: '#634E34',
    fillShade: '#322618',
    stroke: '#D99B38',
    rimHighlight: '#FBBF24',
    accentVein: '#F59E0B',
    hitstopSec: 0.0,
    shake: 3,
    particleCount: 16,
    splitInto: null,
    splitCount: 0,
  },
};

export type SpecialKind = 'cometa' | 'navicella' | 'pianeta' | 'sole';

export type TargetKind = MeteorSize | SpecialKind;

export interface SpecialTierConfig {
  id: SpecialKind;
  label: string;
  unlockLevel: number;
  points: number;
  radius: number;
  hp: number;
  speedFactor: number;
  accent: string;
  hitstopSec: number;
  shake: number;
  particleCount: number;
}

export const SPECIAL_TIERS: Record<SpecialKind, SpecialTierConfig> = {
  cometa: {
    id: 'cometa',
    label: 'Cometa',
    unlockLevel: 5,
    points: 350,
    radius: 22,
    hp: 1,
    speedFactor: 1.38,
    accent: '#93C5FD',
    hitstopSec: 0.025,
    shake: 6,
    particleCount: 24,
  },
  navicella: {
    id: 'navicella',
    label: 'Navicella',
    unlockLevel: 10,
    points: 500,
    radius: 24,
    hp: 2,
    speedFactor: 0.96,
    accent: '#F87171',
    hitstopSec: 0.04,
    shake: 9,
    particleCount: 28,
  },
  pianeta: {
    id: 'pianeta',
    label: 'Planetoide',
    unlockLevel: 15,
    points: 750,
    radius: 42,
    hp: 5,
    speedFactor: 0.56,
    accent: '#E0A96D',
    hitstopSec: 0.06,
    shake: 14,
    particleCount: 40,
  },
  sole: {
    id: 'sole',
    label: 'Sole',
    unlockLevel: 1,
    points: 400,
    radius: 28,
    hp: 3,
    speedFactor: 0.72,
    accent: '#FCD34D',
    hitstopSec: 0.055,
    shake: 12,
    particleCount: 38,
  },
};

export const LEVEL_DURATION_SEC = 60;
export const STARTING_LIVES = 3;
export const TRIPLE_CANNON_DURATION_SEC = 5;

export const METEOR_LEGEND: ReadonlyArray<{
  id: MeteorSize;
  label: string;
  points: number;
  previewPx: number;
  accent: string;
}> = [
  { id: 'colosso', label: 'Gigante', points: 20, previewPx: 22, accent: '#8B7B6B' },
  { id: 'grande', label: 'Grande', points: 50, previewPx: 17, accent: '#A78B71' },
  { id: 'medio', label: 'Medio', points: 100, previewPx: 13, accent: '#B8C4D4' },
  { id: 'piccolo', label: 'Piccolo', points: 250, previewPx: 9, accent: '#FBBF24' },
];

export interface HudSnapshot {
  state: GameState;
  score: number;
  highScore: number;
  isNewRecord: boolean;
  lives: number;
  level: number;
  levelTimeRemainingSec: number;
  levelProgress: number;
  speedMultiplier: number;
  maxSpeedMultiplier: number;
  tripleCannonSec: number;
  destroyed: number;
  destroyedByTier: Record<MeteorSize, number>;
  destroyedSpecials: Record<SpecialKind, number>;
  elapsedSec: number;
  levelBanner: string | null;
  levelBannerTone: 'amber' | 'bonus';
  muted: boolean;
  dangerActive: boolean;
  lifeLostFlash: boolean;
  extraLifeFlash: boolean;
}

export const STORAGE_KEYS = {
  highScore: 'meteora_highscore_v1',
  muted: 'meteora_muted_v1',
  player: 'meteora_player_v1',
} as const;
