// Auto build for the player's realm: worlds and ships, each switched on by itself.
// It does nothing the player could not do by hand, at the same prices, and always leaves a reserve.

import { CLS_NAME, COURTS, TITAN, WING_COST, direct, enemiesOf, fullName, grip, held, jumps, log, near, type Build, type Realm, type State, type Sys } from './core.ts';
import { haulersNeeded, queueWing, storeCap, wingPrice } from './economy.ts';
import { wantedClass } from './gen.ts';
import { appoint } from './politics.ts';
import { COMPANY, aboard, beds, berths } from './station.ts';
import { RESERVE, buildBlock, buildCost, count, levelOf, maxOf, nameOf, nextStep, opener, purpose, selfBuilt, startBuild, waiting, zoneFor } from './worlds.ts';

export type Kind = 'worlds' | 'ships';
export const KINDS: Kind[] = ['worlds', 'ships'];
/** What it leaves in the store. */
export const KEEP = { alloy: RESERVE, credits: 30 };

/** The next thing it wants, what that costs, and how to start it. `text` alone means nothing to do, and why. */
export interface Step { text: string; alloy: number; credits: number; start?: () => string }
const idle = (text: string): Step => ({ text, alloy: 0, credits: 0 });

// ---- Worlds ------------------------------------------------------------------

export { purpose };
/** What the whole realm is short of ('' = nothing), and why. */
export function realmNeeds(s: State, r: Realm): [Build, string][] {
  const cap = storeCap(s, r), pop = aboard(s).length, have = (k: Build) => count(s, r.id, k), flow = r.flow ?? { food: 0, ore: 0, fuel: 0, alloy: 0 };
  const list: [boolean, Build, string][] = [
    [!have('yard'), 'yard', 'you have no shipyard'],
    [!have('foundry'), 'foundry', 'nothing smelts ore'],
    [r.food < 70 && flow.food < 0.1, 'farm', 'food is short'],
    [berths(s) < 26 && haulersNeeded(s, r) > berths(s) + 0.4, 'port', 'haulers need berths'],
    [have('commons') * COMPANY < pop, 'commons', 'people have nowhere to go'],
    [r.ore > cap * 0.55 && flow.ore > 0.2, 'foundry', 'ore is piling up'],
    [have('court') < COURTS && direct(s, r.id).length >= grip(s, r), 'court', 'you rule all you can manage'],
    [!have('clinic'), 'clinic', 'there is no doctor'],
    [!have('watch'), 'watch', 'nobody keeps watch'],
    [pop >= beds(s) && pop < 48, 'city', 'every home is taken'],
    [have('store') < 6 && (['food', 'ore', 'fuel'] as const).some(g => r[g] > cap * 0.93), 'store', 'the stores are full'],
  ];
  return list.filter(x => x[0]).map(x => [x[1], x[2]]);
}
const SUITS: Partial<Record<Build, Sys['kind']>> = { farm: 'food', foundry: 'ore', exchange: 'trade' };
/** The best of these worlds for a building, and what has to be built there first if it is full. */
export function bestSite(s: State, r: Realm, k: Build, list: Sys[]): { y: Sys; k: Build } | null {
  let best: { y: Sys; k: Build } | null = null, bv = -Infinity;
  for (const y of list) {
    if (y.job || y.occ || y.siege || levelOf(y, k) >= maxOf(y, k)) continue;
    const full = !!buildBlock(s, r, y, k, true), more = opener(zoneFor(k));
    if (full && buildBlock(s, r, y, more, true)) continue;
    const v = (SUITS[k] === y.kind ? 3 : 0) + (y.id === r.seat ? 1.5 : 0) + (levelOf(y, k) ? 1 : 0) - (full ? 2 : 0) - (y.plan === 'fortress' ? 3 : 0) - (y.unrest ?? 0) / 25 + (k === 'port' ? near(s, y.id).length * 0.8 : 0) - jumps(s, r.seat, y.id) * 0.2;
    if (v > bv) { bv = v; best = { y, k: full ? more : k }; }
  }
  return best;
}
function worldStep(s: State, r: Realm): Step {
  const all = direct(s, r.id), mine = all.filter(y => selfBuilt(s, y)), busy = all.filter(y => y.job).length;
  let best: { y: Sys; k: Build; v: number } | null = null, why = '';
  for (const y of mine) {
    if (y.occ || y.siege || y.job) continue;
    const plan = purpose(s, y), k = nextStep(s, y, plan);
    if (!k || buildBlock(s, r, y, k, true)) continue;
    const c = buildCost(y, k);
    if (c.alloy + KEEP.alloy > storeCap(s, r) * 2.5) continue;
    // Your own plans first, then gates that shut something off, then whatever is cheapest.
    const v = (y.plan ? 400 : 0) + (plan === 'fortress' && y.bastion < 2 ? 200 : 0) - c.alloy;
    if (!best || v > best.v) best = { y, k, v };
  }
  // What the realm lacks comes before making good worlds better.
  if (!best || best.v < 100) for (const [k, reason] of realmNeeds(s, r)) {
    if (all.some(y => y.job && (y.job.kind === k || y.job.kind === opener(zoneFor(k))))) continue;
    const at = bestSite(s, r, k, mine);
    if (at) { best = { ...at, v: 0 }; why = reason; break; }
  }
  if (!best) return idle(busy ? `Building on ${busy} world${busy > 1 ? 's' : ''}` : 'Every world is built up');
  const { y, k } = best;
  return { text: `${nameOf(y, k, levelOf(y, k) + 1)} on ${y.name}${why ? `, because ${why}` : ''}`, ...pick(buildCost(y, k)), start: () => startBuild(s, r, y, k) };
}
const pick = (c: { alloy: number; credits: number }) => ({ alloy: c.alloy, credits: c.credits });

// ---- Ships ---------------------------------------------------------------------

/** Fleet a realm of this size can keep: the same rule the other houses build by. */
export const fleetGoal = (s: State, r: Realm) => { const n = direct(s, r.id).length; return (450 + 230 * n + 80 * (held(s, r.id).length - n)) * (enemiesOf(s, r.id).length ? 1.35 : 1); };
function wingsOf(s: State, r: Realm): number[] {
  const n = new Array(10).fill(0);
  for (const f of s.fleets) if (f.realm === r.id && !f.levy && !f.fort) f.wings.forEach((k, c) => { n[c] += k; });
  for (const q of r.queue) n[q.cls]++;
  return n;
}
const worth = (w: number[]) => w.reduce((n, k, c) => n + k * (WING_COST[c] || 0), 0);
function shipStep(s: State, r: Realm): Step {
  if (s.systems[r.seat].occ) return idle('Your home station is occupied');
  if (r.orders.length) return idle('Your own orders come first');
  // With full stores there is no reason to hold back.
  const plenty = r.alloy > storeCap(s, r) * 1.75 && r.credits > 400;
  const w = wingsOf(s, r), room = fleetGoal(s, r) * (plenty ? 1.5 : 1) - worth(w);
  if (room < 110) return idle('Big enough for a realm this size');
  if (r.queue.length) return idle(`A ${CLS_NAME[r.queue[0].cls].toLowerCase()} wing is in the yard`);
  if (r.food < 25 || r.fuel < 25) return idle('Waiting for food and fuel to feed more ships');
  let c = wantedClass(r.doctrine, w, room);
  // It never saves up for a titan. That is a decision for you, or for full stores.
  if (c === TITAN) { const p = wingPrice(s, r, c); if (r.alloy < p.alloy + KEEP.alloy || r.credits < p.credits + 200) c = wantedClass(r.doctrine, w, Math.min(room, WING_COST[TITAN] - 1)); }
  return { text: `${CLS_NAME[c]} wing`, ...pick(wingPrice(s, r, c)), start: () => queueWing(s, r, c) };
}

const STEP: Record<Kind, (s: State, r: Realm) => Step> = { worlds: worldStep, ships: shipStep };
export const nextUp = (s: State, k: Kind): Step => STEP[k](s, s.realms[s.player]);
/** What is still short for a step, reserve included ('' = nothing). */
export function short(r: Realm, d: Step): string {
  if (!d.start) return '';
  if (r.alloy < d.alloy + KEEP.alloy) return `needs ${d.alloy + KEEP.alloy} alloy`;
  return r.credits < d.credits + KEEP.credits ? `needs ${d.credits + KEEP.credits} credits` : '';
}
/** Who gets the alloy first. A weak fleet or a war puts ships in front, otherwise the realm grows. */
export function order(s: State, r: Realm): Kind[] {
  const thin = worth(wingsOf(s, r)) < fleetGoal(s, r) * (enemiesOf(s, r.id).length ? 1 : 0.6);
  return thin ? ['ships', 'worlds'] : ['worlds', 'ships'];
}
export function autoTick(s: State): void {
  const r = s.realms[s.player], on = r?.autoBuild;
  // Worlds past what you can run yourself find a governor alone.
  if (r?.alive && !s.autopilot && on?.lords !== false && Math.floor(s.day) % 10 === 4) {
    const a = appoint(s, r);
    if (a) log(s, 'realm', `${fullName(s, s.chars[a.who])} is sent to govern ${s.systems[a.sys].name}.`, true);
  }
  if (!on || s.autopilot || !r.alive || Math.floor(s.day) % 3 || waiting(s)) return;
  for (const k of order(s, r)) {
    if (!on[k]) continue;
    const d = STEP[k](s, r);
    if (!d.start) continue;
    // Save up for the first thing on the list instead of spending it on the second.
    if (short(r, d) || r.orders.length) return;
    if (!d.start()) log(s, 'realm', `Auto build: ${d.text}.`, k !== 'ships');
    return;
  }
}
