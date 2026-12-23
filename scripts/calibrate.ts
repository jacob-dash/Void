// Compares the quick strategic resolver with the real battle sim, and times the sim.
import { WING_COST, WING_SIZE, points } from '../src/dynasty/core.ts';
import { DOCTRINE, buildWings } from '../src/dynasty/gen.ts';
import { simulate } from '../src/battle/sim/scenario.ts';
import { SHIP_DEFS, SQUAD_COST } from '../src/battle/sim/defs.ts';

for (const d of SHIP_DEFS) if (d.squadSize && (WING_SIZE[d.id] !== d.squadSize || WING_COST[d.id] !== SQUAD_COST[d.id])) console.log('TABLE MISMATCH', d.name);
const ships = (doc: string, pts: number) => buildWings(doc, pts).map((n, c) => n * (WING_SIZE[c] || 0));
let seed = 1;
console.log('ratio  p(win a)  winner loss  loser loss  time  ms');
for (const pts of [900, 2200]) for (const k of [1, 0.85, 0.7, 0.5, 0.3]) {
  let wins = 0, wl = 0, ll = 0, t = 0, n = 0, fl = 0, fw = 0; const t0 = performance.now();
  for (const a of Object.keys(DOCTRINE)) for (const b of Object.keys(DOCTRINE)) {
    const A = ships(a, pts), B = ships(b, pts * k);
    const r = simulate({ ships: [A, B], deployments: ['line', 'line'], power: [1, 1], steady: [0, 0], seed: seed++ * 77 });
    const before = [points(A), points(B)], after = [points(r.left[0]), points(r.left[1])];
    if (r.winner === 0) wins++;
    wl += 1 - after[r.winner] / before[r.winner]; ll += 1 - after[1 - r.winner] / before[1 - r.winner]; t += r.time; n++;
    if (r.flag[1 - r.winner]) fl++; if (r.flag[r.winner]) fw++;
  }
  console.log(`${pts}pt x${k}  ${(wins / n).toFixed(2)}  ${(wl / n).toFixed(2)}  ${(ll / n).toFixed(2)}  ${(t / n).toFixed(0)}s  ${((performance.now() - t0) / n).toFixed(0)}ms  flag lost loser ${(fl / n).toFixed(2)} winner ${(fw / n).toFixed(2)}`);
}
console.log('doctrine win rates at even points (1100-2700):');
for (const a of Object.keys(DOCTRINE)) {
  let w = 0, n = 0;
  for (const b of Object.keys(DOCTRINE)) if (a !== b) for (let i = 0; i < 6; i++) { const P = [1100, 1300, 1500, 1800, 2200, 2700][i]; if (simulate({ ships: [ships(a, P), ships(b, P)], deployments: ['line', 'line'], power: [1, 1], steady: [0, 0], seed: seed++ * 31 }).winner === 0) w++; n++; }
  console.log(`  ${a} ${(w / n).toFixed(2)}`);
}
