// Ship + weapon definitions. Everything about a class lives here; the simulation
// reads the flattened typed-array tables (D, W, PREF) built at the bottom.
// Adding a new hull = add an id, a ShipDef entry, and a silhouette in render/shaders.

export const FIGHTER = 0;
export const FRIGATE = 1;
export const DESTROYER = 2;
export const CRUISER = 3;
export const BATTLESHIP = 4;
export const DREADNOUGHT = 5;
export const TITAN = 6;
export const CARRIER = 7;
export const INTERDICTOR = 8;
export const TENDER = 9;
export const NUM_CLASSES = 10;

// Formations
export const LINE = 0;
export const COLUMN = 1;
export const WEDGE = 2;
export const DISPERSED = 3;
export const FORMATION_NAMES = ['Line', 'Column', 'Wedge', 'Dispersed'];

// Weapon visual kinds
export const FX_BOLT = 0;
export const FX_BEAM = 1;
export const FX_MISSILE = 2;

export interface WeaponDef {
  name: string;
  range: number;
  damage: number;
  cooldown: number;
  /** Smallest hull radius this weapon hits reliably. Hit chance = targetRadius / track (capped at 1). */
  track: number;
  /** Fraction of target armor ignored. */
  pierce: number;
  /** Damage multiplier against shields. */
  vsShield: number;
  /** Splash radius (0 = single target). */
  aoe: number;
  /** Firing arc half-angle in degrees off the bow. 180 = turret, fires any direction. */
  arc: number;
  fx: number;
  color: [number, number, number];
  width: number;
}

export interface ShipDef {
  id: number;
  name: string;
  plural: string;
  tag: string;
  role: string;
  radius: number;
  hull: number;
  shield: number;
  armor: number;
  speed: number;
  accel: number;
  turn: number;
  /** Ships per squadron and default formation shape. */
  squadSize: number;
  ranks: number;
  spacing: number;
  formation: number;
  /** Distance a squadron closes to before holding the line. */
  engage: number;
  /** Backs away if the enemy gets well inside engage range. */
  standoff: boolean;
  /** Front-to-back deployment order (lower = closer to the enemy). */
  lineOrder: number;
  weapons: WeaponDef[];
  /** Strike craft carried per ship (0 = none). */
  hangar: number;
  launchInterval: number;
  strikeRange: number;
  /** Interdiction field: slows enemy squadrons and blocks/pulls their jumps. */
  interdictRadius: number;
  interdictSlow: number;
  /** Command aura: friendly squadrons inside fire faster. */
  auraRadius: number;
  jumpRange: number;
  /** Repair ship: hull/shield restored per pulse to the most damaged friendly ship in range. */
  repair?: number;
  repairRange?: number;
  repairInterval?: number;
  /** Seconds between tactical jumps. */
  jumpCooldown: number;
  flanker: boolean;
  capital: boolean;
  /** Share of a fleet's ship count (frigates take the remainder). */
  share: number;
  /** Target preference multipliers on distance; lower = more attractive. */
  prefer: Partial<Record<number, number>>;
}

const KIN: [number, number, number] = [1.0, 0.92, 0.7];
const LAS: [number, number, number] = [0.6, 1.0, 0.9];
const MIS: [number, number, number] = [1.0, 0.75, 0.45];
const LAN: [number, number, number] = [0.9, 0.7, 1.0];

function wpn(
  name: string, range: number, damage: number, cooldown: number, track: number,
  o: Partial<WeaponDef> = {},
): WeaponDef {
  return { name, range, damage, cooldown, track, pierce: 0, vsShield: 1, aoe: 0, arc: 180, fx: FX_BOLT, color: KIN, width: 0.8, ...o };
}

const CAPS = { [CRUISER]: 0.85, [BATTLESHIP]: 0.7, [DREADNOUGHT]: 0.7, [TITAN]: 0.75, [CARRIER]: 0.65 };

export const SHIP_DEFS: ShipDef[] = [
  {
    id: FIGHTER, name: 'Strike Craft', plural: 'Strike Craft', tag: 'SC', role: 'Carrier-launched bombers. Shred capitals, die to flak.',
    radius: 2, hull: 40, shield: 0, armor: 0, speed: 250, accel: 6, turn: 3.6,
    squadSize: 0, ranks: 1, spacing: 6, formation: DISPERSED, engage: 100, standoff: false, lineOrder: 9,
    weapons: [wpn('Micro-torpedo', 150, 34, 1.7, 12, { pierce: 0.6, fx: FX_MISSILE, color: MIS, width: 0.5 })],
    hangar: 0, launchInterval: 0, strikeRange: 0, interdictRadius: 0, interdictSlow: 1, auraRadius: 0, jumpRange: 0, jumpCooldown: 60,
    flanker: false, capital: false, share: 0,
    prefer: { ...CAPS, [FIGHTER]: 2.5, [FRIGATE]: 1.5, [DESTROYER]: 1.6 },
  },
  {
    id: FRIGATE, name: 'Frigate', plural: 'Frigates', tag: 'FF', role: 'Fast torpedo swarm. Jump behind capitals; avoid destroyers.',
    radius: 5, hull: 500, shield: 160, armor: 1, speed: 118, accel: 2.2, turn: 2.4,
    squadSize: 80, ranks: 3, spacing: 16, formation: LINE, engage: 210, standoff: false, lineOrder: 0,
    weapons: [
      wpn('Autocannon', 260, 9, 0.45, 4),
      wpn('Torpedo', 330, 170, 7, 16, { arc: 60, pierce: 0.6, fx: FX_MISSILE, color: MIS, width: 0.9 }),
    ],
    hangar: 0, launchInterval: 0, strikeRange: 0, interdictRadius: 0, interdictSlow: 1, auraRadius: 0, jumpRange: 5200, jumpCooldown: 60,
    flanker: true, capital: false, share: 0,
    prefer: { ...CAPS, [FIGHTER]: 3, [DESTROYER]: 1.25 },
  },
  {
    id: DESTROYER, name: 'Destroyer', plural: 'Destroyers', tag: 'DD', role: 'Screen. Flak wrecks frigates and strike craft.',
    radius: 7, hull: 1000, shield: 380, armor: 3, speed: 98, accel: 1.8, turn: 1.9,
    squadSize: 48, ranks: 3, spacing: 22, formation: LINE, engage: 290, standoff: false, lineOrder: 1,
    weapons: [
      wpn('Flak battery', 350, 15, 0.3, 2, { width: 0.5 }),
      wpn('Rail gun', 390, 36, 1.1, 6, { width: 0.9 }),
    ],
    hangar: 0, launchInterval: 0, strikeRange: 0, interdictRadius: 0, interdictSlow: 1, auraRadius: 0, jumpRange: 4600, jumpCooldown: 60,
    flanker: false, capital: false, share: 0.22,
    prefer: { [FIGHTER]: 0.6, [FRIGATE]: 0.6, [INTERDICTOR]: 0.8, [BATTLESHIP]: 1.4, [DREADNOUGHT]: 1.6, [TITAN]: 1.8 },
  },
  {
    id: CRUISER, name: 'Cruiser', plural: 'Cruisers', tag: 'CA', role: 'Line generalist. Lasers and missiles, solid everywhere.',
    radius: 11, hull: 2600, shield: 1000, armor: 6, speed: 80, accel: 1.4, turn: 1.3,
    squadSize: 30, ranks: 2, spacing: 34, formation: LINE, engage: 430, standoff: false, lineOrder: 2,
    weapons: [
      wpn('Laser battery', 520, 62, 1.0, 9, { arc: 110, fx: FX_BEAM, color: LAS, width: 0.9, vsShield: 0.8, pierce: 0.3 }),
      wpn('Missile rack', 620, 125, 4, 13, { fx: FX_MISSILE, color: MIS, width: 1.0, pierce: 0.4 }),
    ],
    hangar: 0, launchInterval: 0, strikeRange: 0, interdictRadius: 0, interdictSlow: 1, auraRadius: 0, jumpRange: 4200, jumpCooldown: 60,
    flanker: false, capital: false, share: 0.14,
    prefer: { [FIGHTER]: 2.5, [DESTROYER]: 0.8, [CRUISER]: 0.85 },
  },
  {
    id: BATTLESHIP, name: 'Battleship', plural: 'Battleships', tag: 'BB', role: 'Long-range artillery. Poor tracking against small hulls.',
    radius: 18, hull: 4200, shield: 1500, armor: 12, speed: 56, accel: 1.0, turn: 0.8,
    squadSize: 14, ranks: 2, spacing: 56, formation: LINE, engage: 800, standoff: false, lineOrder: 4,
    weapons: [
      wpn('Heavy artillery', 950, 430, 3.2, 20, { arc: 55, aoe: 30, width: 1.8, pierce: 0.5, vsShield: 1.2 }),
      wpn('Secondary guns', 400, 30, 0.8, 6),
    ],
    hangar: 0, launchInterval: 0, strikeRange: 0, interdictRadius: 0, interdictSlow: 1, auraRadius: 0, jumpRange: 3600, jumpCooldown: 60,
    flanker: false, capital: true, share: 0.07,
    prefer: { [FIGHTER]: 6, [FRIGATE]: 1.7, [DESTROYER]: 1.3, [CRUISER]: 0.8, [BATTLESHIP]: 0.7, [DREADNOUGHT]: 0.7, [TITAN]: 0.75, [CARRIER]: 0.7 },
  },
  {
    id: DREADNOUGHT, name: 'Dreadnought', plural: 'Dreadnoughts', tag: 'DN', role: 'Siege brawler. Enormous armor and a capital-killing cannon.',
    radius: 28, hull: 12000, shield: 4500, armor: 20, speed: 43, accel: 0.8, turn: 0.55,
    squadSize: 5, ranks: 1, spacing: 92, formation: LINE, engage: 950, standoff: false, lineOrder: 5,
    weapons: [
      wpn('Siege cannon', 1150, 1150, 4.5, 28, { arc: 45, aoe: 46, width: 2.6, pierce: 0.7, vsShield: 1.2 }),
      wpn('Broadside battery', 520, 60, 0.7, 8, { width: 1.0 }),
    ],
    hangar: 0, launchInterval: 0, strikeRange: 0, interdictRadius: 0, interdictSlow: 1, auraRadius: 0, jumpRange: 3200, jumpCooldown: 60,
    flanker: false, capital: true, share: 0.02,
    prefer: { [FIGHTER]: 8, [FRIGATE]: 2, [DESTROYER]: 1.5, [BATTLESHIP]: 0.7, [DREADNOUGHT]: 0.65, [TITAN]: 0.6, [CARRIER]: 0.75 },
  },
  {
    id: TITAN, name: 'Titan', plural: 'Titans', tag: 'TT', role: 'Flagship. Splash lance, fire-rate aura, and a fast-cycling jump drive.',
    radius: 60, hull: 60000, shield: 25000, armor: 35, speed: 34, accel: 0.6, turn: 0.35,
    squadSize: 1, ranks: 1, spacing: 160, formation: LINE, engage: 1350, standoff: false, lineOrder: 6,
    weapons: [
      wpn('Titan lance', 1750, 9000, 9, 30, { arc: 35, fx: FX_BEAM, color: LAN, width: 7, pierce: 1, vsShield: 1, aoe: 95 }),
      wpn('Point batteries', 600, 85, 0.35, 8, { width: 1.0 }),
    ],
    hangar: 0, launchInterval: 0, strikeRange: 0, interdictRadius: 0, interdictSlow: 1, auraRadius: 1500, jumpRange: 4800, jumpCooldown: 22,
    flanker: false, capital: true, share: 0.002,
    prefer: { [FIGHTER]: 10, [FRIGATE]: 2.5, [DESTROYER]: 1.8, [BATTLESHIP]: 0.6, [DREADNOUGHT]: 0.5, [TITAN]: 0.5, [CARRIER]: 0.7 },
  },
  {
    id: CARRIER, name: 'Carrier', plural: 'Carriers', tag: 'CV', role: 'Stands off and launches strike craft at long range.',
    radius: 22, hull: 9500, shield: 4500, armor: 15, speed: 52, accel: 0.9, turn: 0.6,
    squadSize: 6, ranks: 1, spacing: 76, formation: LINE, engage: 2400, standoff: true, lineOrder: 8,
    weapons: [wpn('Point defense', 360, 17, 0.28, 2, { width: 0.5 }), wpn('Defense battery', 420, 40, 1.0, 6, { width: 0.9 })],
    hangar: 10, launchInterval: 1.1, strikeRange: 3800, interdictRadius: 0, interdictSlow: 1, auraRadius: 0, jumpRange: 3600, jumpCooldown: 60,
    flanker: false, capital: true, share: 0.025,
    prefer: { [FIGHTER]: 0.5, [FRIGATE]: 0.7 },
  },
  {
    id: INTERDICTOR, name: 'Interdictor', plural: 'Interdictors', tag: 'IN', role: 'Projects a field that slows enemies and blocks their jumps.',
    radius: 9, hull: 1800, shield: 1400, armor: 4, speed: 92, accel: 1.6, turn: 1.6,
    squadSize: 4, ranks: 1, spacing: 60, formation: DISPERSED, engage: 720, standoff: true, lineOrder: 3,
    weapons: [wpn('Pulse gun', 370, 24, 0.9, 6, { fx: FX_BEAM, color: LAS, width: 0.6 })],
    hangar: 0, launchInterval: 0, strikeRange: 0, interdictRadius: 1050, interdictSlow: 0.5, auraRadius: 0, jumpRange: 4200, jumpCooldown: 60,
    flanker: false, capital: false, share: 0.012,
    prefer: { [FIGHTER]: 2 },
  },
  {
    id: TENDER, name: 'Repair Tender', plural: 'Repair Tenders', tag: 'RT', role: 'Rapid repairs plus a shield relay for squadrons in range. Fragile; keep it behind the line.',
    radius: 10, hull: 1700, shield: 1300, armor: 4, speed: 86, accel: 1.5, turn: 1.4,
    squadSize: 6, ranks: 1, spacing: 60, formation: LINE, engage: 900, standoff: true, lineOrder: 7,
    weapons: [wpn('Point defense', 300, 11, 0.4, 2, { width: 0.5 })],
    hangar: 0, launchInterval: 0, strikeRange: 0, interdictRadius: 0, interdictSlow: 1, auraRadius: 0, jumpRange: 4200, jumpCooldown: 60,
    repair: 300, repairRange: 800, repairInterval: 0.5,
    flanker: false, capital: false, share: 0,
    prefer: { [FIGHTER]: 0.6, [FRIGATE]: 0.8 },
  },
];

/** Fleet-builder price of one squadron of each class, in points. */
export const SQUAD_COST: number[] = [];
SQUAD_COST[FRIGATE] = 88;
SQUAD_COST[DESTROYER] = 112;
SQUAD_COST[CRUISER] = 148;
SQUAD_COST[BATTLESHIP] = 196;
SQUAD_COST[DREADNOUGHT] = 236;
SQUAD_COST[TITAN] = 330;
SQUAD_COST[CARRIER] = 128;
SQUAD_COST[INTERDICTOR] = 42;
SQUAD_COST[TENDER] = 160;

/** Classes that form squadrons, in front-to-back deployment order. */
export const LINE_CLASSES = SHIP_DEFS.filter(d => d.squadSize > 0).sort((a, b) => a.lineOrder - b.lineOrder).map(d => d.id);

// ---- Flattened tables for the hot loops -------------------------------------

const f32 = (fn: (d: ShipDef) => number) => Float32Array.from(SHIP_DEFS, fn);

export const D = {
  radius: f32(d => d.radius),
  hull: f32(d => d.hull),
  shield: f32(d => d.shield),
  shieldRegen: f32(d => d.shield * 0.008),
  armor: f32(d => d.armor),
  speed: f32(d => d.speed),
  accel: f32(d => d.accel),
  turn: f32(d => d.turn),
  maxRange: f32(d => Math.max(...d.weapons.map(w => w.range))),
  hangar: f32(d => d.hangar),
  repair: f32(d => d.repair ?? 0),
};

/** Global lethality dial: lower = longer battles. */
export const DAMAGE_SCALE = 0.6;

export const WEAPON_SLOTS = 2;
const wtab = (fn: (w: WeaponDef) => number) => {
  const a = new Float32Array(NUM_CLASSES * WEAPON_SLOTS);
  for (const d of SHIP_DEFS) d.weapons.forEach((w, k) => { a[d.id * WEAPON_SLOTS + k] = fn(w); });
  return a;
};

/** Weapon tables indexed by cls * WEAPON_SLOTS + slot. range == 0 means the slot is empty. */
export const W = {
  range: wtab(w => w.range),
  damage: wtab(w => w.damage * DAMAGE_SCALE),
  cooldown: wtab(w => w.cooldown),
  track: wtab(w => w.track),
  pierce: wtab(w => w.pierce),
  vsShield: wtab(w => w.vsShield),
  aoe: wtab(w => w.aoe),
  /** cos(arc); -2 means unrestricted. */
  arcCos: wtab(w => (w.arc >= 180 ? -2 : Math.cos((w.arc * Math.PI) / 180))),
  fx: wtab(w => w.fx),
  r: wtab(w => w.color[0]),
  g: wtab(w => w.color[1]),
  b: wtab(w => w.color[2]),
  width: wtab(w => w.width),
};

/** PREF[attackerCls * NUM_CLASSES + targetCls] */
export const PREF = new Float32Array(NUM_CLASSES * NUM_CLASSES).fill(1);
for (const d of SHIP_DEFS) {
  for (const k in d.prefer) PREF[d.id * NUM_CLASSES + Number(k)] = d.prefer[k]!;
}

// Raiders and strike craft go for the healers.
PREF[FRIGATE * NUM_CLASSES + TENDER] = 0.75;
PREF[FIGHTER * NUM_CLASSES + TENDER] = 0.7;
PREF[CRUISER * NUM_CLASSES + TENDER] = 0.9;

export const TEAM_COLORS: [number, number, number][] = [
  [0.3, 0.72, 1.0],
  [1.0, 0.42, 0.24],
];
