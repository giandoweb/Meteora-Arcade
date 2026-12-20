export type CelestialKind =
  | 'luna'
  | 'marte'
  | 'venere'
  | 'mercurio'
  | 'giove'
  | 'saturno'
  | 'urano'
  | 'nettuno'
  | 'sole_corpo'
  | 'galassia';

export interface CelestialBodyDef {
  /** Level completed to unlock this body (e.g. 1 = Luna unlocked after clearing Level 1) */
  unlockAfterLevel: number;
  id: string;
  name: string;
  articleName: string;
  kind: CelestialKind;
  hp: number;
  splitCount: number;
  points: number;
  radius: number;
  speedFactor: number;
  primaryColor: string;
  secondaryColor: string;
  accentColor: string;
  hasRing?: boolean;
  isGalaxy?: boolean;
}

const BASE_BODIES: ReadonlyArray<Omit<CelestialBodyDef, 'unlockAfterLevel' | 'hp' | 'splitCount' | 'points' | 'radius' | 'speedFactor'>> = [
  // Ordered starting with Luna, then Marte & planets by progression from Earth, then Sole, then Galaxies
  {
    id: 'luna',
    name: 'Luna',
    articleName: 'la Luna',
    kind: 'luna',
    primaryColor: '#DDD9D0',
    secondaryColor: '#7A7770',
    accentColor: '#F4F1EA',
  },
  {
    id: 'marte',
    name: 'Marte',
    articleName: 'Marte',
    kind: 'marte',
    primaryColor: '#CF6E4E',
    secondaryColor: '#692C1A',
    accentColor: '#F59E72',
  },
  {
    id: 'venere',
    name: 'Venere',
    articleName: 'Venere',
    kind: 'venere',
    primaryColor: '#E8CB92',
    secondaryColor: '#9C733E',
    accentColor: '#FDE6B0',
  },
  {
    id: 'mercurio',
    name: 'Mercurio',
    articleName: 'Mercurio',
    kind: 'mercurio',
    primaryColor: '#A19B93',
    secondaryColor: '#4A4641',
    accentColor: '#D4CFC8',
  },
  {
    id: 'giove',
    name: 'Giove',
    articleName: 'Giove',
    kind: 'giove',
    primaryColor: '#D6A678',
    secondaryColor: '#7B4D30',
    accentColor: '#F3D7B6',
  },
  {
    id: 'saturno',
    name: 'Saturno',
    articleName: 'Saturno',
    kind: 'saturno',
    primaryColor: '#DEC28E',
    secondaryColor: '#8B6D41',
    accentColor: '#F7E3BA',
    hasRing: true,
  },
  {
    id: 'urano',
    name: 'Urano',
    articleName: 'Urano',
    kind: 'urano',
    primaryColor: '#96CEDB',
    secondaryColor: '#3C6C7B',
    accentColor: '#C8EEF5',
    hasRing: true,
  },
  {
    id: 'nettuno',
    name: 'Nettuno',
    articleName: 'Nettuno',
    kind: 'nettuno',
    primaryColor: '#4E79C2',
    secondaryColor: '#1E315C',
    accentColor: '#95B8F0',
  },
  {
    id: 'sole_corpo',
    name: 'Sole',
    articleName: 'il Sole',
    kind: 'sole_corpo',
    primaryColor: '#FDE047',
    secondaryColor: '#C2410C',
    accentColor: '#FEF3C7',
  },
  // Real & evocative galaxies after the Sun
  {
    id: 'andromeda',
    name: 'Andromeda',
    articleName: 'la Galassia di Andromeda',
    kind: 'galassia',
    primaryColor: '#C7D2FE',
    secondaryColor: '#4F46E5',
    accentColor: '#FDE68A',
    isGalaxy: true,
  },
  {
    id: 'triangolo',
    name: 'Triangolo',
    articleName: 'la Galassia del Triangolo',
    kind: 'galassia',
    primaryColor: '#A5F3FC',
    secondaryColor: '#0E7490',
    accentColor: '#F4F1EA',
    isGalaxy: true,
  },
  {
    id: 'sombrero',
    name: 'Sombrero',
    articleName: 'la Galassia Sombrero',
    kind: 'galassia',
    primaryColor: '#FDE68A',
    secondaryColor: '#92400E',
    accentColor: '#FFFBEB',
    isGalaxy: true,
  },
  {
    id: 'vortice',
    name: 'Vortice',
    articleName: 'la Galassia Vortice',
    kind: 'galassia',
    primaryColor: '#FBCFE8',
    secondaryColor: '#9D174D',
    accentColor: '#FDE68A',
    isGalaxy: true,
  },
  {
    id: 'girandola',
    name: 'Girandola',
    articleName: 'la Galassia Girandola',
    kind: 'galassia',
    primaryColor: '#BAE6FD',
    secondaryColor: '#1D4ED8',
    accentColor: '#FEF3C7',
    isGalaxy: true,
  },
  {
    id: 'centauro',
    name: 'Centauro A',
    articleName: 'Centauro A',
    kind: 'galassia',
    primaryColor: '#FED7AA',
    secondaryColor: '#9A3412',
    accentColor: '#FFEDD5',
    isGalaxy: true,
  },
  {
    id: 'magellano',
    name: 'Magellano',
    articleName: 'la Nube di Magellano',
    kind: 'galassia',
    primaryColor: '#DDD6FE',
    secondaryColor: '#5B21B6',
    accentColor: '#F5F3FF',
    isGalaxy: true,
  },
  {
    id: 'elysion',
    name: 'Elysion',
    articleName: 'la Galassia Elysion',
    kind: 'galassia',
    primaryColor: '#A7F3D0',
    secondaryColor: '#047857',
    accentColor: '#ECFDF5',
    isGalaxy: true,
  },
  {
    id: 'aurelia',
    name: 'Aurelia',
    articleName: 'la Galassia Aurelia',
    kind: 'galassia',
    primaryColor: '#FDE047',
    secondaryColor: '#A16207',
    accentColor: '#FEF9C3',
    isGalaxy: true,
  },
  {
    id: 'kestrel',
    name: 'Valkiria',
    articleName: 'la Galassia Valkiria',
    kind: 'galassia',
    primaryColor: '#FECACA',
    secondaryColor: '#991B1B',
    accentColor: '#FEF2F2',
    isGalaxy: true,
  },
];

const EXTRA_GALAXY_PALETTES = [
  { primary: '#C4B5FD', secondary: '#4C1D95', accent: '#EDE9FE' },
  { primary: '#FCD34D', secondary: '#78350F', accent: '#FEF3C7' },
  { primary: '#7DD3FC', secondary: '#0C4A6E', accent: '#E0F2FE' },
  { primary: '#FCA5A5', secondary: '#7F1D1D', accent: '#FEE2E2' },
];

/**
 * Returns the celestial body unlocked after completing `completedLevel`
 * (Level 1 -> Luna: 2 HP, splits into 2 meteors;
 *  Level 2 -> Marte: 3 HP, splits into 3 meteors; etc.)
 */
export function getCelestialForLevel(completedLevel: number): CelestialBodyDef {
  const safeLevel = Math.max(1, Math.floor(completedLevel));
  // Luna starts at 2 HP & 2 split meteors, Marte 3 HP & 3, Venere 4 & 4, etc.
  // Keep very high galaxy levels challenging yet fun (soft cap HP at 14, split meteors at 10)
  const hp = Math.min(14, safeLevel + 1);
  const splitCount = Math.min(10, safeLevel + 1);
  const points = 120 + safeLevel * 70 + (safeLevel >= 10 ? 150 : 0);

  if (safeLevel <= BASE_BODIES.length) {
    const base = BASE_BODIES[safeLevel - 1];
    const radius = base.kind === 'giove' || base.kind === 'saturno'
      ? 38
      : base.kind === 'sole_corpo'
      ? 36
      : base.isGalaxy
      ? 37
      : base.kind === 'luna' || base.kind === 'mercurio'
      ? 28
      : 32;
    const speedFactor = base.isGalaxy
      ? 0.62
      : base.kind === 'giove' || base.kind === 'saturno' || base.kind === 'sole_corpo'
      ? 0.56
      : base.kind === 'luna'
      ? 0.82
      : 0.72;

    return {
      ...base,
      unlockAfterLevel: safeLevel,
      hp,
      splitCount,
      points,
      radius,
      speedFactor,
    };
  }

  // Infinite procedural galaxies after all named ones are reached
  const extraIdx = safeLevel - BASE_BODIES.length;
  const pal = EXTRA_GALAXY_PALETTES[(extraIdx - 1) % EXTRA_GALAXY_PALETTES.length];
  return {
    unlockAfterLevel: safeLevel,
    id: `galassia_${extraIdx}`,
    name: `Nebula ${extraIdx}`,
    articleName: `la Galassia Nebula ${extraIdx}`,
    kind: 'galassia',
    hp,
    splitCount,
    points,
    radius: 37,
    speedFactor: 0.62,
    primaryColor: pal.primary,
    secondaryColor: pal.secondary,
    accentColor: pal.accent,
    isGalaxy: true,
  };
}

/**
 * All celestial bodies unlocked so far when playing `currentLevel`.
 * - Level 1: [] (only meteorites!)
 * - Level 2: [Luna]
 * - Level 3: [Luna, Marte]
 * - Level 4: [Luna, Marte, Venere] ...
 */
export function getUnlockedCelestials(currentLevel: number): CelestialBodyDef[] {
  const result: CelestialBodyDef[] = [];
  for (let lv = 1; lv < currentLevel; lv++) {
    result.push(getCelestialForLevel(lv));
  }
  return result;
}
