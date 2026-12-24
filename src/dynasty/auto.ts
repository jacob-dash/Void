// Auto build for the player's realm: worlds, ships and station rooms, each switched on by itself.
// It does nothing the player could not do by hand, at the same prices, and always leaves a reserve.

import { CLS_NAME, TITAN, WING_COST, direct, enemiesOf, fullName, grip, held, log, near, type Module, type Plan, type Realm, type State, type Sys } from './core.ts';
import { haulersNeeded, queueWing, storeCap, wingPrice } from './economy.ts';
import { wantedClass } from './gen.ts';
import { appoint } from './politics.ts';
import { GRID_H, GRID_W, MODS, aboard, beds, berths, canPlace, doneMods, output, power, touching } from './station.ts';
import { BUILD, FORT, RESERVE, buildBlock, buildCost, nextStep, shields, startBuild } from './worlds.ts';

export type Kind = 'worlds' | 'ships' | 'rooms';
export const KINDS: Kind[] = ['worlds', 'ships', 'rooms'];
/** What it leaves in the store. */
export const KEEP = { alloy: RESERVE, credits: 30 };

/** The next thing it wants, what that costs, and how to start it. `text` alone means nothing to do, and why. */
export interface Step { text: string; alloy: number; credits: number; start?: () => string }
const idle = (text: string): Step => ({ text, alloy: 0, credits: 0 });

// ---- Worlds ------------------------------------------------------------------

/** What a world is good for if the player has not said: walls where they shut land off, a port where lanes meet, else works. */
export function purpose(s: State, y: Sys): Exclude<Plan, ''> {
  if (y.plan) return y.plan;
  return y.id !== s.realms[y.owner]?.seat && shields(s, y.owner, y.id).length > (y.hold ? 0 : 1) ? 'fortress' : near(s, y.id).length >= 4 ? 'hub' : 'industry';
}
function worldStep(s: State, r: Realm): Step {
  let best: { y: Sys; k: NonNullable<ReturnType<typeof nextStep>>; v: number } | null = null, busy = 0;
  for (const y of direct(s, r.id)) {
    if (y.job) { busy++; continue; }
    if (y.occ || y.siege) continue;
    const plan = purpose(s, y), k = nextStep(s, y, plan);
    if (!k || buildBlock(s, r, y, k, true)) continue;
    const c = buildCost(y, k);
    if (c.alloy + KEEP.alloy > storeCap(s, r) * 2.5) continue;
    // Your own plans first, then gates that shut something off, then whatever is cheapest.
    const v = (y.plan ? 400 : 0) + (plan === 'fortress' && y.bastion < 2 ? 200 : 0) - c.alloy;
    if (!best || v > best.v) best = { y, k, v };
  }
  if (!best) return idle(busy ? `Building on ${busy} world${busy > 1 ? 's' : ''}` : 'Every world is built up');
  const { y, k } = best;
  return { text: `${k === 'fort' ? FORT[y.bastion + 1].name : BUILD[k as keyof typeof BUILD].name} on ${y.name}`, ...pick(buildCost(y, k as keyof typeof BUILD)), start: () => startBuild(s, r, y, k as keyof typeof BUILD) };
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

// ---- Station rooms -----------------------------------------------------------------

/** Rooms people like, or dislike, to have next door. */
const LIKES: [string, string, number][] = [
  ['quarters', 'farm', 3], ['quarters', 'garden', 3], ['quarters', 'commons', 2], ['quarters', 'smelter', -5], ['quarters', 'reactor', -5], ['smelter', 'dock', 3],
];
/** The best free spot for a room (null = no room left in the frame). */
export function spotFor(s: State, kind: string): [number, number] | null {
  let best: [number, number] | null = null, bv = -Infinity;
  for (let y = 0; y < GRID_H; y++) for (let x = 0; x < GRID_W; x++) {
    if (canPlace(s, kind, x, y)) continue;
    const m: Module = { id: -1, kind, x, y, done: 0, on: true };
    let v = 0;
    for (const o of s.station.mods) if (touching(m, o)) {
      v += 0.4;
      for (const [a, b, n] of LIKES) if ((kind === a && o.kind === b) || (kind === b && o.kind === a)) v += n;
    }
    if (v > bv) { bv = v; best = [x, y]; }
  }
  return best;
}
/** What the station lacks most ('' = nothing), and why. */
export function roomWanted(s: State, r: Realm): [string, string] {
  const o = output(s), p = power(s), pop = aboard(s).length, cap = storeCap(s, r), jobs = s.station.mods.reduce((n, m) => n + MODS[m.kind].jobs, 0);
  const n = (k: string) => doneMods(s, k);
  const list: [boolean, string, string][] = [
    [p.used > p.made, 'reactor', 'the lights are dimming'],
    [!n('yard'), 'yard', 'there is no shipyard'],
    [!n('smelter'), 'smelter', 'nothing smelts ore'],
    [r.food < 60 && o.food < o.eat, 'farm', 'food is short'],
    [berths(s) < 14 && haulersNeeded(s, r) > berths(s) + 0.4, 'dock', 'haulers need berths'],
    [n('commons') * 14 < pop, 'commons', 'the Commons is packed'],
    [pop >= beds(s) && pop < 48, 'quarters', 'every bed is taken'],
    [!n('garden'), 'garden', 'people need somewhere quiet'],
    [r.ore > cap * 0.55 && jobs < pop + 6, 'smelter', 'ore is piling up'],
    [direct(s, r.id).length > grip(s, r) && !n('office'), 'office', 'you rule more worlds than you can manage'],
    [!n('clinic'), 'clinic', 'there is no doctor'],
    [!n('guard'), 'guard', 'nobody keeps watch'],
    [n('vault') < 3 && (['food', 'ore', 'fuel'] as const).some(g => r[g] > cap * 0.93), 'vault', 'the stores are full'],
  ];
  const w = list.find(x => x[0]);
  if (!w) return ['', ''];
  // Nothing gets switched on without power for it.
  if (w[1] !== 'reactor' && p.used + MODS[w[1]].power > p.made) return ['reactor', `the next ${MODS[w[1]].name.toLowerCase()} needs power`];
  return [w[1], w[2]];
}
function roomStep(s: State, r: Realm): Step {
  const now = s.station.mods.find(m => m.done > s.day);
  if (now) return idle(`Building: ${MODS[now.kind].name}, ${Math.ceil(now.done - s.day)} days`);
  if (s.systems[r.seat].occ) return idle('Your home station is occupied');
  const [kind, why] = roomWanted(s, r);
  if (!kind) return idle('Nothing is missing');
  const at = spotFor(s, kind);
  if (!at) return idle(`No space left for: ${MODS[kind].name}`);
  const d = MODS[kind];
  return { text: `${d.name}, because ${why}`, ...pick(d), start: () => { r.alloy -= d.alloy; r.credits -= d.credits; s.station.mods.push({ id: s.next++, kind, x: at[0], y: at[1], done: s.day + d.days, on: true }); return ''; } };
}

const STEP: Record<Kind, (s: State, r: Realm) => Step> = { worlds: worldStep, ships: shipStep, rooms: roomStep };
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
  return thin ? ['ships', 'rooms', 'worlds'] : ['rooms', 'worlds', 'ships'];
}
export function autoTick(s: State): void {
  const r = s.realms[s.player], on = r?.autoBuild;
  // Worlds past what you can run yourself find a governor alone.
  if (r?.alive && !s.autopilot && on?.lords !== false && Math.floor(s.day) % 10 === 4) {
    const a = appoint(s, r);
    if (a) log(s, 'realm', `${fullName(s, s.chars[a.who])} is sent to govern ${s.systems[a.sys].name}.`, true);
  }
  if (!on || s.autopilot || !r.alive || Math.floor(s.day) % 3) return;
  for (const k of order(s, r)) {
    if (!on[k]) continue;
    const d = STEP[k](s, r);
    if (!d.start) continue;
    // Save up for the first thing on the list instead of spending it on the second.
    if (short(r, d) || r.orders.length) return;
    if (!d.start()) log(s, k === 'rooms' ? 'station' : 'realm', `Auto build: ${d.text}.`, k !== 'ships');
    return;
  }
}
