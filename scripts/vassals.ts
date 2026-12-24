// Grab every vassal in reach, keep a few, or keep a few and integrate them: what is a crown worth
// after a generation? Everybody else plays as usual; only the way the crown treats its oaths differs.
//   node --experimental-strip-types scripts/vassals.ts [seeds] [years]
import { YEAR, held, neighbours, realmPower, ruler, vassals, type Realm, type State } from '../src/dynasty/core.ts';
import { crownReach, mergeBlock, mergeCost, startMerge } from '../src/dynasty/compact.ts';
import { newState } from '../src/dynasty/gen.ts';
import { opinion } from '../src/dynasty/people.ts';
import { share } from '../src/dynasty/politics.ts';
import { tick } from '../src/dynasty/sim.ts';
import { tradeIncome } from '../src/dynasty/trade.ts';
import { fealty, submit } from '../src/dynasty/vassals.ts';

declare const process: { argv: string[] };
const seeds = Number(process.argv[2] ?? 4), years = Number(process.argv[3] ?? 40);
const avg = (a: number[]) => a.reduce((x, y) => x + y, 0) / Math.max(1, a.length);
function next(s: State, r: Realm): Realm | undefined {
  const near = [r.id, ...vassals(s, r.id).map(v => v.id)].flatMap(id => neighbours(s, id)).map(id => s.realms[id]);
  return near.filter(x => x.alive && !x.reaver && !x.liege && x.id !== r.id && held(s, x.id).length <= 9).sort((a, b) => opinion(s, ruler(s, b), ruler(s, r)) - opinion(s, ruler(s, a), ruler(s, r)))[0];
}
for (const how of ['alone', 'few', 'integrate', 'grab']) {
  const out = { own: [] as number[], oaths: [] as number[], most: [] as number[], power: [] as number[], all: [] as number[], blocs: [] as number[], rose: [] as number[], trade: [] as number[], share: [] as number[], loyal: [] as number[] };
  let merged = 0;
  for (let k = 1; k <= seeds; k++) {
    const s = newState({ seed: k * 311, autopilot: true, size: 'large' }), r = s.realms[s.player];
    const seen = new Set<number>(), t0 = s.day;
    let most = 0, rose = 0, sw = 0;
    while (s.day < t0 + years * YEAR && r.alive) {
      const vs = vassals(s, r.id);
      // The strategy's one advantage: somebody kneels every year, without a war for it.
      if (how !== 'alone' && s.day % YEAR === 60 && s.day - t0 < years * YEAR * 0.7 && vs.length < (how === 'grab' ? 99 : crownReach(s, r))) { const v = next(s, r); if (v) submit(s, v, r, false); }
      if (how !== 'integrate') for (const v of vs) v.oath!.since = s.day;
      else if (s.day % 30 === 0 && r.credits > 40) { const v = vs.filter(x => !mergeBlock(s, x)).sort((a, b) => mergeCost(s, a) - mergeCost(s, b))[0]; if (v) startMerge(s, v); }
      const had = r.bloc?.members.length ?? 0;
      tick(s);
      if ((s.told[`swallow${r.id}`] ?? 0) !== sw) { sw = s.told[`swallow${r.id}`]; merged++; }
      if (r.bloc) seen.add(r.bloc.since); else if (had && vassals(s, r.id).length <= vs.length - 2) rose++;
      most = Math.max(most, vassals(s, r.id).length);
    }
    const vs = vassals(s, r.id);
    out.own.push(held(s, r.id).length); out.oaths.push(vs.length); out.most.push(most); out.power.push(realmPower(s, r.id)); out.all.push(realmPower(s, r.id) + vs.reduce((n, v) => n + realmPower(s, v.id), 0));
    out.blocs.push(seen.size); out.rose.push(rose); out.trade.push(tradeIncome(s, r.id)); out.share.push(share(s, r.id)); out.loyal.push(vs.length ? avg(vs.map(v => fealty(s, v))) : 0);
  }
  console.log(`${how.padEnd(10)} own worlds ${avg(out.own).toFixed(1)}  vassals ${avg(out.oaths).toFixed(1)} (most ${avg(out.most).toFixed(1)})  own fleet ${avg(out.power).toFixed(0)}  with vassals ${avg(out.all).toFixed(0)}  compacts ${avg(out.blocs).toFixed(1)}  merged ${(merged / seeds).toFixed(1)}  risings ${avg(out.rose).toFixed(1)}  loyalty ${avg(out.loyal).toFixed(0)}  trade ${avg(out.trade).toFixed(1)}  share ${(avg(out.share) * 100).toFixed(0)}%`);
}
