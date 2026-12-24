// One-class blobs against mixed fleets of the same price, in the real battle sim. "corner" is a
// person's trick: jump everything into a corner, face out and hold.
//   node --experimental-strip-types scripts/blobs.ts [points] [seeds]
import { alloyCost, WING_COST, WING_SIZE, CLS_NAME, points } from '../src/dynasty/core.ts';
import { DOCTRINE, buildWings } from '../src/dynasty/gen.ts';
import { battleResult, createBattle, type BattleSetup } from '../src/battle/sim/scenario.ts';
import { snapSquad } from '../src/battle/sim/world.ts';
import { DT, step } from '../src/battle/sim/step.ts';

const pts = Number(process.argv[2] ?? 2000), seeds = Number(process.argv[3] ?? 2), alloy = process.argv[4] === 'alloy';
const price = (ships: number[]) => ships.reduce((n, v, c) => n + (c ? (v / WING_SIZE[c]) * alloyCost(c) : 0), 0);
/** A mixed fleet worth as much as this one, in strength or in alloy. */
function rival(d: string, a: number[]): number[] {
  let p = points(a);
  const ships = (q: number) => buildWings(d, q).map((m, c) => m * (WING_SIZE[c] || 0));
  if (alloy) p *= price(a) / points(a) / (price(ships(p)) / points(ships(p)));
  return ships(p);
}
const fleet = (mix: Record<number, number>, p: number) => WING_SIZE.map((n, c) => (mix[c] ? Math.round((p * mix[c]) / WING_COST[c]) * n : 0));
function fight(a: number[], b: number[], how: string, seed: number) {
  const setup: BattleSetup = { ships: [a, b], deployments: ['line', 'line'], power: [1, 1], steady: [0, 0], seed };
  const w = createBattle({ ...setup, auto: how === 'auto' });
  if (how !== 'auto') {
    const o = how === 'corner' ? 220 : 900;
    // Where a person ends up after a jump or two: a tight quarter circle round the corner, guns outward.
    const mine = w.squads.filter(q => q.team === 0).sort((p, q) => q.radius - p.radius);
    let ring = 0, k = 0;
    for (const q of mine) {
      const slots = 1 + ring * 2, ang = slots === 1 ? Math.PI / 4 : (Math.PI / 2) * (k / (slots - 1));
      q.x = o + Math.cos(ang) * ring * 260; q.y = o + Math.sin(ang) * ring * 260;
      q.facing = q.wantFacing = Math.PI / 4; q.stance = 1; snapSquad(w, q);
      if (++k >= slots) { k = 0; ring++; }
    }
  }
  for (let i = 0; i < 480 / DT && w.winner < 0; i++) step(w);
  return battleResult(w);
}
const blobs: [string, Record<number, number>][] = [...[3, 4, 5, 6, 7].map(c => [`all ${CLS_NAME[c]}`, { [c]: 1 }] as [string, Record<number, number>]), ['titan+tender', { 6: 0.8, 9: 0.2 }], ['titan+destroyer', { 6: 0.7, 2: 0.3 }], ['dread+tender', { 5: 0.8, 9: 0.2 }]];
console.log(`${pts} points ${alloy ? 'against a mixed fleet that cost the same alloy' : 'each side'}. win rate (own losses / their losses)`);
for (const [name, mix] of blobs) {
  const a = fleet(mix, pts), out: string[] = [];
  for (const how of ['auto', 'corner', 'near']) {
    let win = 0, n = 0, la = 0, lb = 0;
    for (const d of Object.keys(DOCTRINE)) for (let k = 0; k < seeds; k++) {
      const b = rival(d, a), r = fight(a, b, how, 101 + k * 977 + n);
      win += r.winner === 0 ? 1 : 0; n++; la += 1 - points(r.left[0]) / points(a); lb += 1 - points(r.left[1]) / points(b);
    }
    out.push(`${how} ${(win / n).toFixed(2)} (${(la / n).toFixed(2)} / ${(lb / n).toFixed(2)})`);
  }
  console.log(name.padEnd(18), String(Math.round(points(a))).padEnd(6), out.join('   '));
}
