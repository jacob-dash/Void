// Do claims, vassals of vassals and institutions turn up by themselves? Counts them over long runs.
// node --experimental-strip-types --no-warnings scripts/tree.ts [galaxies] [years]
import { YEAR, adult, isLord, neighbours, rank, realmList, vassals } from '../src/dynasty/core.ts';
import { claimants, shelterOffer } from '../src/dynasty/claims.ts';
import { newState } from '../src/dynasty/gen.ts';
import { level } from '../src/dynasty/law.ts';
import { tick } from '../src/dynasty/sim.ts';

const n = Number(process.argv[2] ?? 2), years = Number(process.argv[3] ?? 60);
for (let g = 0; g < n; g++) {
  const s = newState({ seed: 21 + g, size: 'large', autopilot: true }), t0 = s.day, seen = new Set<number>(), kinds: Record<string, number> = {}, said: Record<string, number> = {};
  let from = 0;
  for (let i = 0; i <= years * YEAR; i++) {
    if (i % (15 * YEAR) === 0) {
      const all = realmList(s), near = neighbours(s, s.player).flatMap(id => claimants(s, id).map(c => ({ c, id })));
      s.realms[s.player].credits += 100;
      const free = near.filter(x => adult(s, x.c) && !isLord(s, x.c)), yes = free.filter(x => shelterOffer(s, x.c, x.id).ok);
      s.realms[s.player].credits -= 100;
      console.log(`galaxy ${g + 1} year ${Math.round((s.day - t0) / YEAR)}: ${all.length} realms, ${all.filter(r => r.liege).length} vassals, ${all.filter(r => rank(s, r.id) > 1).length} of them under a vassal, crowns with vassals ${all.filter(r => !r.liege && vassals(s, r.id).length).length}, institutions ${all.filter(r => !r.liege && vassals(s, r.id).length).map(level).sort().reverse().join('')}, governed by ${all.filter(r => !r.liege).map(r => Object.keys(r.lords).length).reduce((a, b) => a + b, 0)}; claims next door ${near.length}, free to come ${free.length}, would come ${yes.length}`);
    }
    tick(s); s.events = [];
    for (const w of s.wars) if (!seen.has(w.id)) { seen.add(w.id); kinds[w.goal.kind] = (kinds[w.goal.kind] ?? 0) + 1; }
    const log = s.log.filter(l => l.day === s.day); void from; from = s.day;
    for (const l of log) for (const [k, q] of [['in the chair', /in the chair at/], ['shelter', /finds shelter/], ['stops listening', /stops listening/], ['founds', /founds its/], ['institution lost', /means nothing any more/], ['treaty', /trade treaty/], ['kneels', /kneels/], ['swears itself', /swears itself/], ['titan lost', /loses (a|\d+) titan/]] as const) if (q.test(l.text)) said[k] = (said[k] ?? 0) + 1;
  }
  console.log('  wars', JSON.stringify(kinds), JSON.stringify(said));
}
