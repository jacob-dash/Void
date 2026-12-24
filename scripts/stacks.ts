// How cluttered do wars get? Counts fleets standing in enemy land behind a standing fortress line,
// and how many of all fleets at war are too small to matter.
// node --experimental-strip-types --no-warnings scripts/stacks.ts [galaxies] [years]
import { YEAR, enemiesOf, hostile, jumps, points, realmList } from '../src/dynasty/core.ts';
import { newState } from '../src/dynasty/gen.ts';
import { tick } from '../src/dynasty/sim.ts';

const n = Number(process.argv[2] ?? 3), years = Number(process.argv[3] ?? 40);
let days = 0, inside = 0, small = 0, deep = 0, war = 0, most = 0;
for (let g = 0; g < n; g++) {
  const s = newState({ seed: 11 + g, size: 'large', autopilot: true });
  for (let i = 0; i < years * YEAR; i++) {
    tick(s); s.events = [];
    if (i % 10) continue;
    for (const r of realmList(s)) {
      const foes = enemiesOf(s, r.id);
      if (!foes.length) continue;
      war++;
      const here = s.fleets.filter(f => !f.rout && !s.realms[f.realm].reaver && s.systems[f.sys].owner === r.id && hostile(s, f.realm, r.id));
      const tiny = here.filter(f => points(f.ships) < 200);
      inside += here.length; small += tiny.length; most = Math.max(most, tiny.length);
      deep += here.filter(f => jumps(s, f.sys, r.seat) <= 1 || s.systems[f.sys].lord > 0).length;
    }
    days++;
  }
}
console.log(`${n} galaxies, ${years} years. Per realm at war and day: ${(inside / war).toFixed(2)} enemy fleets inside, ${(small / war).toFixed(3)} of them under 200 strength (at most ${most} at once).`);
