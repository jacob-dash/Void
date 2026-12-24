// World state. Ships are stored structure-of-arrays so 20k+ of them stay cache
// friendly; squadrons and fleets (a few hundred objects) are plain objects.
// Nothing in src/sim touches the DOM, so the sim can run headless or in a worker.

import { D, SHIP_DEFS, LINE, DISPERSED } from './defs.ts';

export const ORDER_IDLE = 0;
export const ORDER_MOVE = 1;
export const ORDER_ATTACK = 2;

export const STANCE_AGGRESSIVE = 0;
export const STANCE_HOLD = 1;

export const CELL = 256;
export const SHOT_CAP = 32768;
export const SHOT_STRIDE = 12;
export const BOOM_CAP = 8192;
export const BOOM_STRIDE = 8;

export interface Squad {
  id: number;
  team: number;
  fleet: number;
  cls: number;
  members: Int32Array;
  count: number;
  initial: number;
  /** Formation anchor: ships steer toward slots laid out around this point. */
  x: number;
  y: number;
  facing: number;
  wantFacing: number;
  formation: number;
  cols: number;
  spacing: number;
  offs: Float32Array;
  layoutN: number;
  dirty: boolean;
  halfW: number;
  halfD: number;
  order: number;
  tx: number;
  ty: number;
  tfacing: number;
  targetSquad: number;
  stance: number;
  /** Measured centroid / extent of the actual ships (updated every tick). */
  cx: number;
  cy: number;
  radius: number;
  health: number;
  alive: boolean;
  interdicted: boolean;
  inspired: boolean;
  /** Inside a friendly repair tender's shield relay: shields regenerate much faster. */
  supported: boolean;
  attackers: number;
  /** Too close to the edge of the field: gas and debris eat at shields and every hit bites deeper. */
  fringe: boolean;
  /** How far ahead of its own army it is, seen from the enemy (AI fleets wait for each other). */
  lead: number;
  strike: boolean;
  strikeX: number;
  strikeY: number;
  jumpCd: number;
  jumpCharge: number;
  jumpX: number;
  jumpY: number;
  aiTimer: number;
  selected: boolean;
}

export interface Fleet {
  id: number;
  team: number;
  name: string;
  squads: Squad[];
  initial: number;
  /** Lateral position in the army, -1 (one wing) to 1 (the other). */
  u: number;
  /** Came from a neighbouring system, on the flank. */
  flank?: boolean;
}

export class World {
  readonly cap: number;
  /** High-water mark: ship ids are in [0, n). Check alive[i]. */
  n = 0;

  alive: Uint8Array;
  team: Uint8Array;
  cls: Uint8Array;
  retarget: Uint8Array;
  craft: Uint8Array;
  x: Float32Array;
  y: Float32Array;
  px: Float32Array;
  py: Float32Array;
  vx: Float32Array;
  vy: Float32Array;
  heading: Float32Array;
  hp: Float32Array;
  shield: Float32Array;
  cd0: Float32Array;
  cd1: Float32Array;
  flash: Float32Array;
  launchCd: Float32Array;
  /** Repairs this ship can still take this second. */
  mend: Float32Array;
  target: Int32Array;
  squad: Int32Array;
  slot: Int32Array;
  parent: Int32Array;

  private free: Int32Array;
  private freeCount = 0;
  deaths: Int32Array;
  deathCount = 0;

  squads: Squad[] = [];
  fleets: Fleet[] = [];

  readonly width: number;
  readonly height: number;
  time = 0;
  tick = 0;
  /** Which teams are fully AI controlled. */
  ai: [boolean, boolean] = [false, true];
  /** Living squadron ships (strike craft are counted separately). */
  teamShips: [number, number] = [0, 0];
  teamInitial: [number, number] = [0, 0];
  teamCraft: [number, number] = [0, 0];
  losses: [number, number] = [0, 0];
  winner = -1;
  /** Damage multiplier per team: commander skill and supply, set by the strategy layer. */
  power: [number, number] = [1, 1];
  /** 0-100. A side whose nerve reaches 0 breaks and the battle ends. */
  nerve: [number, number] = [100, 100];
  /** Steadiness bonus per team (home ground, bold commander). */
  steady: [number, number] = [0, 0];
  /** Squadron carrying the commander. */
  flag: [number, number] = [-1, -1];
  flagLost: [boolean, boolean] = [false, false];
  startStrength: [number, number] = [0, 0];
  /** The losing side ran rather than died. */
  broke = false;
  /** Set once the first shot lands; AI fleets stop holding the slow approach pace. */
  contact = false;
  /** Deployment: each team may only set up on its own side of this x. */
  deployLine: [number, number] = [0, 0];
  deployment: [string, string] = ['line', 'line'];

  // Spatial hash, one per team so target searches only touch enemies.
  readonly gw: number;
  readonly gh: number;
  cellStart: [Int32Array, Int32Array];
  cellItems: [Int32Array, Int32Array];
  cellCursor: Int32Array;
  cellOf: Int32Array;

  // Visual effect ring buffers. Entries are immutable once written; the
  // renderer uploads only the new range and the shaders animate by time.
  shots = new Float32Array(SHOT_CAP * SHOT_STRIDE);
  shotHead = 0;
  booms = new Float32Array(BOOM_CAP * BOOM_STRIDE);
  boomHead = 0;

  private rngState: number;

  constructor(cap: number, width: number, height: number, seed = 1337) {
    this.cap = cap;
    this.width = width;
    this.height = height;
    this.rngState = seed | 0 || 1;
    this.alive = new Uint8Array(cap);
    this.team = new Uint8Array(cap);
    this.cls = new Uint8Array(cap);
    this.retarget = new Uint8Array(cap);
    this.craft = new Uint8Array(cap);
    const f = () => new Float32Array(cap);
    this.x = f(); this.y = f(); this.px = f(); this.py = f(); this.vx = f(); this.vy = f();
    this.heading = f(); this.hp = f(); this.shield = f(); this.cd0 = f(); this.cd1 = f();
    this.flash = f().fill(-10); this.launchCd = f(); this.mend = f();
    const i = () => new Int32Array(cap);
    this.target = i(); this.squad = i(); this.slot = i(); this.parent = i();
    this.free = i();
    this.deaths = i();
    this.gw = Math.ceil(width / CELL);
    this.gh = Math.ceil(height / CELL);
    const cells = this.gw * this.gh + 1;
    this.cellStart = [new Int32Array(cells), new Int32Array(cells)];
    this.cellItems = [i(), i()];
    this.cellCursor = new Int32Array(cells);
    this.cellOf = i();
  }

  /** xorshift32 -> [0, 1). Deterministic per seed. */
  rnd(): number {
    let s = this.rngState;
    s ^= s << 13; s ^= s >>> 17; s ^= s << 5;
    this.rngState = s;
    return (s >>> 0) / 4294967296;
  }

  spawnShip(cls: number, team: number, x: number, y: number, heading: number, squad: number, slot: number): number {
    let i: number;
    if (this.freeCount > 0) i = this.free[--this.freeCount];
    else if (this.n < this.cap) i = this.n++;
    else return -1;
    this.alive[i] = 1;
    this.team[i] = team;
    this.cls[i] = cls;
    this.x[i] = this.px[i] = x;
    this.y[i] = this.py[i] = y;
    this.vx[i] = 0; this.vy[i] = 0;
    this.heading[i] = heading;
    this.hp[i] = D.hull[cls];
    this.shield[i] = D.shield[cls];
    this.cd0[i] = this.rnd() * 2;
    this.cd1[i] = this.rnd() * 4;
    this.flash[i] = -10;
    this.launchCd[i] = this.rnd() * 3;
    this.target[i] = -1;
    this.retarget[i] = (this.rnd() * 30) | 0;
    this.squad[i] = squad;
    this.slot[i] = slot;
    this.parent[i] = -1;
    this.craft[i] = 0;
    return i;
  }

  releaseId(i: number): void {
    this.free[this.freeCount++] = i;
  }

  createSquad(team: number, fleet: number, cls: number, count: number, x: number, y: number, facing: number): Squad {
    const def = SHIP_DEFS[cls];
    const sq: Squad = {
      id: this.squads.length, team, fleet, cls,
      members: new Int32Array(count), count: 0, initial: count,
      x, y, facing, wantFacing: facing,
      formation: def.formation, cols: Math.max(1, Math.ceil(count / def.ranks)), spacing: def.spacing,
      offs: new Float32Array(count * 2), layoutN: -1, dirty: true, halfW: 0, halfD: 0,
      order: ORDER_IDLE, tx: x, ty: y, tfacing: facing, targetSquad: -1,
      stance: STANCE_AGGRESSIVE,
      cx: x, cy: y, radius: 0, health: 1, alive: true,
      interdicted: false, inspired: false, supported: false, attackers: 0,
      fringe: false, lead: 0, strike: false, strikeX: 0, strikeY: 0,
      jumpCd: 0, jumpCharge: 0, jumpX: 0, jumpY: 0,
      aiTimer: (this.rnd() * 40) | 0,
      selected: false,
    };
    this.squads.push(sq);
    sq.count = count;
    computeLayout(sq);
    const cf = Math.cos(facing), sf = Math.sin(facing);
    for (let m = 0; m < count; m++) {
      const ox = sq.offs[m * 2], oy = sq.offs[m * 2 + 1];
      const id = this.spawnShip(cls, team, x + ox * cf - oy * sf, y + ox * sf + oy * cf, facing, sq.id, m);
      sq.members[m] = id;
    }
    sq.radius = Math.hypot(sq.halfW, sq.halfD) + def.radius;
    this.teamShips[team] += count;
    this.teamInitial[team] += count;
    this.fleets[fleet].squads.push(sq);
    this.fleets[fleet].initial += count;
    return sq;
  }

  shot(x0: number, y0: number, x1: number, y1: number, dur: number, r: number, g: number, b: number, width: number, kind: number): void {
    const s = this.shots;
    const o = (this.shotHead++ % SHOT_CAP) * SHOT_STRIDE;
    s[o] = x0; s[o + 1] = y0; s[o + 2] = x1; s[o + 3] = y1;
    s[o + 4] = this.time; s[o + 5] = dur; s[o + 6] = width; s[o + 7] = kind;
    s[o + 8] = r; s[o + 9] = g; s[o + 10] = b;
  }

  boom(x: number, y: number, size: number, dur: number, r: number, g: number, b: number): void {
    const s = this.booms;
    const o = (this.boomHead++ % BOOM_CAP) * BOOM_STRIDE;
    s[o] = x; s[o + 1] = y; s[o + 2] = this.time; s[o + 3] = dur;
    s[o + 4] = size; s[o + 5] = r; s[o + 6] = g; s[o + 7] = b;
  }
}

/** Fill sq.offs with slot offsets (forward, lateral) for the current count/formation. */
export function computeLayout(sq: Squad): void {
  const n = sq.count, sp = sq.spacing, o = sq.offs;
  let hw = 0, hd = 0;
  if (sq.formation === LINE || sq.formation === 1 /* COLUMN */) {
    let cols = sq.formation === LINE ? sq.cols : Math.max(1, Math.round(Math.sqrt(n) * 0.55));
    cols = Math.max(1, Math.min(cols, n));
    const rows = Math.ceil(n / cols);
    for (let i = 0; i < n; i++) {
      const row = (i / cols) | 0;
      const col = i - row * cols;
      const inRow = row === rows - 1 ? n - row * cols : cols;
      o[i * 2] = ((rows - 1) / 2 - row) * sp;
      o[i * 2 + 1] = (col - (inRow - 1) / 2) * sp;
    }
  } else if (sq.formation === DISPERSED) {
    for (let i = 0; i < n; i++) {
      const r = n === 1 ? 0 : sp * 1.25 * Math.sqrt(i + 0.35);
      const a = i * 2.399963;
      o[i * 2] = Math.cos(a) * r;
      o[i * 2 + 1] = Math.sin(a) * r;
    }
  } else {
    // Wedge: a filled triangle, tip forward.
    const rows = Math.ceil(Math.sqrt(n));
    for (let i = 0; i < n; i++) {
      const row = Math.floor(Math.sqrt(i));
      const k = i - row * row;
      o[i * 2] = ((rows - 1) / 2 - row) * sp;
      o[i * 2 + 1] = (k - row) * sp * 0.8;
    }
  }
  for (let i = 0; i < n; i++) {
    const ax = Math.abs(o[i * 2]), ay = Math.abs(o[i * 2 + 1]);
    if (ax > hd) hd = ax;
    if (ay > hw) hw = ay;
  }
  sq.halfW = hw;
  sq.halfD = hd;
  sq.layoutN = n;
  sq.dirty = false;
}

/** Teleport a squadron's ships onto their formation slots (deployment, setup). */
export function snapSquad(w: World, sq: Squad): void {
  computeLayout(sq);
  const cf = Math.cos(sq.facing), sf = Math.sin(sq.facing);
  for (let m = 0; m < sq.count; m++) {
    const i = sq.members[m];
    const ox = sq.offs[m * 2], oy = sq.offs[m * 2 + 1];
    w.x[i] = w.px[i] = sq.x + ox * cf - oy * sf;
    w.y[i] = w.py[i] = sq.y + ox * sf + oy * cf;
    w.vx[i] = 0; w.vy[i] = 0;
    w.heading[i] = sq.facing;
  }
  sq.cx = sq.x; sq.cy = sq.y;
  sq.wantFacing = sq.tfacing = sq.facing;
  sq.radius = Math.hypot(sq.halfW, sq.halfD) + SHIP_DEFS[sq.cls].radius;
}
