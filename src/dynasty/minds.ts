// How a ruler goes to war: the same facts look different to a patient old fox behind a great
// wall and to a rich, proud fool with something to prove. The rash see only the world they came
// for, not the fleet standing next door, so they can be baited.

import { alive, clamp, enemiesOf, has, points, realmPower, ruler, type Char, type Realm, type State } from './core.ts';
import { garrCap, gate, shields } from './worlds.ts';

export interface Nature {
  /** -1 reckless to 1 wary. */
  care: number;
  /** What an enemy's strength looks like to them: 0.55 of the truth to 1.35 times it. */
  k: number;
  /** Does not look at what stands next door. */
  blind: boolean;
  /** What makes them so, for the player to read. */
  why: string[];
}

export const wealthy = (r: Realm) => r.credits > 180 && r.credits + r.alloy > 330;
export function nature(s: State, r: Realm, c: Char | undefined = ruler(s, r)): Nature {
  if (!alive(c)) return { care: 0, k: 1, blind: false, why: [] };
  const why: [number, string][] = [];
  let v = 0;
  const add = (n: number, t: string) => { v += n; if (Math.abs(n) >= 0.1) why.push([n, t]); };
  const wits = (c.skills.guile + c.skills.command - 11) * 0.045;
  add(wits, wits > 0 ? 'shrewd' : 'a poor judge of odds');
  if (has(c, 'patient')) add(0.3, 'patient');
  if (has(c, 'humble')) add(0.18, 'humble');
  if (has(c, 'content')) add(0.12, 'content');
  if (has(c, 'craven')) add(0.35, 'craven');
  if (has(c, 'proud')) add(-0.3, 'proud');
  if (has(c, 'bold')) add(-0.3, 'bold');
  if (has(c, 'wrathful')) add(-0.25, 'wrathful');
  if (has(c, 'ambitious')) add(-0.15, 'ambitious');
  if (c.motive === 'safety') add(0.25, 'wants a quiet life');
  if (c.motive === 'glory') add(-0.25, 'wants glory');
  if (c.motive === 'vengeance') add(-0.12, 'wants revenge');
  // Circumstances.
  if (wealthy(r) && (has(c, 'proud') || has(c, 'bold') || has(c, 'greedy') || has(c, 'ambitious'))) add(-0.3, 'rich enough to feel safe');
  let pts = 0;
  for (const f of s.fleets) if (f.realm === r.id && !f.levy) pts += points(f.ships);
  if (r.peak > 500 && pts < r.peak * 0.55) { if (has(c, 'wrathful') || c.motive === 'vengeance') add(-0.15, 'stung by losses'); else add(0.3, 'has lost too many ships'); }
  if (r.weary > 60) add(0.2, 'tired of war');
  if (s.systems[r.seat]?.occ) add(-0.35, 'has lost their home');
  v = clamp(v, -1, 1);
  const list = why.filter(x => (v < 0 ? x[0] < 0 : x[0] > 0)).sort((a, b) => Math.abs(b[0]) - Math.abs(a[0])).slice(0, 3).map(x => x[1]);
  return { care: v, k: v < 0 ? 1 + v * 0.45 : 1 + v * 0.35, blind: v < -0.35, why: list };
}

/** Our strongest closed gate (-1 = none). */
export function bestWall(s: State, r: Realm): number {
  let best = -1, bv = 0;
  for (const y of s.systems) {
    if (y.owner !== r.id || !gate(y)) continue;
    const v = y.garr + garrCap(y) * 0.3 + shields(s, r.id, y.id).length * 60;
    if (v > bv) { bv = v; best = y.id; }
  }
  return best;
}
/** The wall a wary ruler stays behind while the odds are not clearly theirs (-1 = they come out). */
export function sitsAt(s: State, r: Realm, n = nature(s, r)): number {
  if (n.care < 0.25) return -1;
  const foe = enemiesOf(s, r.id).reduce((k, id) => k + realmPower(s, id), 0);
  if (!foe || foe * n.k < realmPower(s, r.id) * 0.8) return -1;
  return bestWall(s, r);
}

export const natureName = (n: Nature) => (n.blind ? 'Reckless' : n.care < -0.12 ? 'Daring' : n.care < 0.25 ? 'Level-headed' : n.care < 0.55 ? 'Careful' : 'Very careful');
/** What that means for whoever fights them. */
export function natureText(s: State, r: Realm, n = nature(s, r)): string {
  const wall = bestWall(s, r), at = wall >= 0 ? s.systems[wall].name : '';
  if (n.blind) return 'Attacks against the odds and does not look at what stands next door. A weak-looking world with a fleet one jump behind it is bait they will take.';
  if (n.care < -0.12) return 'Takes chances others would not. An open border is an invitation.';
  if (n.care < 0.25) return 'Fights when the odds are fair and goes home when they are not.';
  return at ? `Stays behind the walls of ${at} until the odds are clearly good. You will have to go to them, wear them out, or make peace.` : 'Only fights when sure to win. Give them a fortress and they will not leave it.';
}
