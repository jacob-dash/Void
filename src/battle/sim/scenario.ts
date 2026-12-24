// Battle setup: turns two lists of ships into deployed squadrons.
// Based on Voidline Armada's scenario code, minus the point-buy fleet builder:
// here the ships are whatever the strategy layer actually sent.

import {
  BATTLESHIP, CARRIER, CRUISER, DISPERSED, DREADNOUGHT, LINE_CLASSES, SHIP_DEFS, TITAN,
} from './defs.ts';
import { World, snapSquad } from './world.ts';
import { DT, step } from './step.ts';

export interface Deployment { id: string; name: string; blurb: string }

export const DEPLOYMENTS: Deployment[] = [
  { id: 'line', name: 'Line', blurb: 'Fleets abreast.' },
  { id: 'wedge', name: 'Spearhead', blurb: 'Centre forward, wings refused.' },
  { id: 'pincer', name: 'Pincer', blurb: 'Wings forward, centre held back.' },
  { id: 'oblique', name: 'Oblique', blurb: 'One wing leads, the other trails.' },
];

/** How far back (negative) a fleet at lateral position u sits for a given layout. */
function deployOffset(id: string, u: number): number {
  switch (id) {
    case 'wedge': return -Math.abs(u) * 700;
    case 'pincer': return -(1 - Math.abs(u)) * 700;
    case 'oblique': return -(u + 1) * 450;
    default: return 0;
  }
}

export interface Flank { name: string; ships: number[] }
export interface BattleSetup {
  /** Ships per class id for each side. */
  ships: [number[], number[]];
  deployments: [string, string];
  /** Damage multiplier per side: commander and supply. */
  power: [number, number];
  steady: [number, number];
  seed: number;
  /** Fleets that arrive from another system: they come in on a flank instead of joining the line. */
  flanks?: [Flank[], Flank[]];
  /** Both sides fight on their own. */
  auto?: boolean;
}

const FLEET_WIDTH = 1500;
const FLEET_PITCH = FLEET_WIDTH + 350;
const ARMY_GAP = 3000;
const ORDINALS = ['Centre', 'Left', 'Right', 'Reserve', 'Van', 'Rear', '7th', '8th', '9th', '10th'];

interface SquadSpec { cls: number; count: number; lx: number; ly: number }

function footprint(cls: number, count: number): { w: number; d: number } {
  const def = SHIP_DEFS[cls];
  if (def.formation === DISPERSED) {
    const r = def.spacing * 1.25 * Math.sqrt(count) * 2;
    return { w: r, d: r };
  }
  const cols = Math.ceil(count / def.ranks);
  return { w: cols * def.spacing, d: Math.ceil(count / cols) * def.spacing };
}

/** Lay a fleet out in ranks by class, front (lx = 0) to back (negative lx). Returns depth. */
function layoutFleet(specs: SquadSpec[]): number {
  let cursor = 0;
  for (const cls of LINE_CLASSES) {
    const group = specs.filter(s => s.cls === cls);
    let row: SquadSpec[] = [], rowW = 0;
    const flush = () => {
      if (!row.length) return;
      let depth = 0;
      let lat = -rowW / 2;
      for (const s of row) {
        const fp = footprint(s.cls, s.count);
        s.ly = lat + fp.w / 2 + 35;
        lat += fp.w + 70;
        depth = Math.max(depth, fp.d);
      }
      for (const s of row) s.lx = cursor - depth / 2;
      cursor -= depth + 90;
      row = []; rowW = 0;
    };
    for (const s of group) {
      const fw = footprint(s.cls, s.count).w + 70;
      if (row.length && rowW + fw > FLEET_WIDTH) flush();
      row.push(s); rowW += fw;
    }
    flush();
  }
  return -cursor;
}

/** Deal a side's ships into full squadrons plus one remainder, then into fleets. */
function planArmy(ships: number[]): { fleets: SquadSpec[][]; depth: number; craft: number; ships: number } {
  const all: SquadSpec[] = [];
  for (const cls of LINE_CLASSES) {
    const def = SHIP_DEFS[cls];
    let left = Math.round(ships[cls] ?? 0);
    while (left > 0) { const n = Math.min(left, def.squadSize); all.push({ cls, count: n, lx: 0, ly: 0 }); left -= n; }
  }
  const F = Math.max(1, Math.min(8, Math.round(all.length / 7)));
  const fleets: SquadSpec[][] = Array.from({ length: F }, () => []);
  all.forEach((s, i) => fleets[i % F].push(s));
  const depth = Math.max(0, ...fleets.map(layoutFleet));
  return {
    fleets, depth, ships: all.reduce((n, s) => n + s.count, 0),
    craft: all.reduce((n, s) => n + s.count * SHIP_DEFS[s.cls].hangar, 0),
  };
}

export function createBattle(setup: BattleSetup): World {
  const plans = setup.ships.map(planArmy);
  const sides = [0, 1].map(t => (setup.flanks?.[t] ?? []).map(f => ({ name: f.name, plan: planArmy(f.ships) })));
  const maxF = Math.max(...plans.map(p => p.fleets.length));
  const maxDepth = Math.max(...plans.map(p => p.depth));
  const echelons = maxF > 5 ? 2 : 1;
  const perEchelon = Math.ceil(maxF / echelons);
  const echelonPitch = maxDepth + 500;
  const width = Math.ceil(2 * echelons * echelonPitch + ARMY_GAP + 3600);
  const room = sides.some(l => l.length) ? 3600 : 0;
  const height = Math.ceil(perEchelon * FLEET_PITCH + 2200 + room);

  const w = new World([...plans, ...sides.flat().map(f => f.plan)].reduce((n, p) => n + p.ships + p.craft, 0) + 256, width, height, setup.seed);
  w.ai = [!!setup.auto, true];
  w.power = [setup.power[0], setup.power[1]];
  w.steady = [setup.steady[0], setup.steady[1]];
  w.deployLine = [width / 2 - ARMY_GAP / 2 + 200, width / 2 + ARMY_GAP / 2 - 200];
  w.deployment = [setup.deployments[0], setup.deployments[1]];

  for (let team = 0; team < 2; team++) {
    const plan = plans[team], F = plan.fleets.length;
    const facing = team === 0 ? 0 : Math.PI, fx = team === 0 ? 1 : -1;
    const frontX = width / 2 - fx * (ARMY_GAP / 2);
    for (let f = 0; f < F; f++) {
      const e = Math.floor(f / perEchelon);
      const inRow = e === Math.floor((F - 1) / perEchelon) ? F - e * perEchelon : perEchelon;
      const idx = (f % perEchelon) - (inRow - 1) / 2;
      const u = inRow > 1 ? idx / ((inRow - 1) / 2) : 0;
      const back = deployOffset(setup.deployments[team], u);
      const fleetId = w.fleets.length;
      w.fleets.push({ id: fleetId, team, name: ORDINALS[f] ?? `${f + 1}th`, squads: [], initial: 0, u });
      for (const s of plan.fleets[f]) {
        w.createSquad(team, fleetId, s.cls, s.count,
          frontX + fx * (s.lx - e * echelonPitch + back), height / 2 + fx * (idx * FLEET_PITCH + s.ly), facing);
      }
    }
    // Help from next door: above and below the line, angled in at the enemy.
    sides[team].forEach((h, k) => {
      const up = (k + team) % 2 ? 1 : -1, tier = Math.floor(k / 2);
      const reach = perEchelon * FLEET_PITCH / 2 + 300;
      h.plan.fleets.forEach((specs, f) => {
        const fleetId = w.fleets.length;
        w.fleets.push({ id: fleetId, team, name: h.plan.fleets.length > 1 ? `${h.name} ${f + 1}` : h.name, squads: [], initial: 0, u: 0, flank: true });
        const x = frontX + fx * (900 - tier * 1300 - f * 1900), y = height / 2 + up * reach, dir = Math.atan2(-up * 0.8, fx);
        const c = Math.cos(dir), n = Math.sin(dir);
        for (const s of specs) w.createSquad(team, fleetId, s.cls, s.count, Math.max(200, Math.min(width - 200, x + s.lx * c - s.ly * n)), Math.max(200, Math.min(height - 200, y + s.lx * n + s.ly * c)), dir);
      });
    });
    // The commander sails in the heaviest thing available.
    for (const c of [TITAN, DREADNOUGHT, BATTLESHIP, CARRIER, CRUISER]) {
      const sq = w.squads.find(q => q.team === team && q.cls === c);
      if (sq) { w.flag[team] = sq.id; break; }
    }
    if (w.flag[team] < 0) w.flag[team] = w.squads.find(q => q.team === team)?.id ?? -1;
  }
  return w;
}

/** Re-arrange a team's fleets into another layout (deployment phase only). */
export function applyDeployment(w: World, team: number, id: string): void {
  const old = w.deployment[team], fx = team === 0 ? 1 : -1;
  for (const f of w.fleets) {
    if (f.team !== team) continue;
    // Flank fleets keep their own place (u = 0 there means nothing to shift).
    if (f.flank) continue;
    const delta = deployOffset(id, f.u) - deployOffset(old, f.u);
    for (const sq of f.squads) { sq.x += fx * delta; snapSquad(w, sq); }
  }
  w.deployment[team] = id;
}

/** Keep a squadron's anchor inside its team's deployment zone. */
export function clampToDeployZone(w: World, sq: { team: number; x: number; y: number }): void {
  if (sq.team === 0) sq.x = Math.max(150, Math.min(w.deployLine[0], sq.x));
  else sq.x = Math.min(w.width - 150, Math.max(w.deployLine[1], sq.x));
  sq.y = Math.max(150, Math.min(w.height - 150, sq.y));
}

export interface BattleResult { winner: 0 | 1; left: [number[], number[]]; flag: [boolean, boolean]; time: number }

/** Ships that make it home. The beaten side is chased; interdictors make that worse. */
export function battleResult(w: World, orderly = false): BattleResult {
  const left: [number[], number[]] = [new Array(10).fill(0), new Array(10).fill(0)];
  for (const sq of w.squads) if (sq.alive) left[sq.team as 0 | 1][sq.cls] += sq.count;
  const win = (w.winner < 0 ? (w.nerve[0] >= w.nerve[1] ? 0 : 1) : w.winner) as 0 | 1;
  const lose = 1 - win;
  const nets = w.squads.some(q => q.alive && q.team === win && SHIP_DEFS[q.cls].interdictRadius > 0);
  const away = (orderly ? 0.82 : 0.72) - (nets ? 0.2 : 0);
  left[lose] = left[lose].map(n => n * away);
  return { winner: win, left, flag: [w.flagLost[0], w.flagLost[1]], time: w.time };
}

/** Fight it out with nobody at the controls. */
export function simulate(setup: BattleSetup, maxSeconds = 420): BattleResult {
  const w = createBattle({ ...setup, auto: true });
  for (let i = 0, n = Math.round(maxSeconds / DT); i < n && w.winner < 0; i++) step(w);
  return battleResult(w);
}
