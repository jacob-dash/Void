// The player's biggest fleet dies in the middle of a war. Where is the realm four years later, with one stack or with several fleets?
import { YEAR, enemiesOf, held, points, realmPower } from '../src/dynasty/core.ts';
import { newState } from '../src/dynasty/gen.ts';
import { orderFleet } from '../src/dynasty/economy.ts';
import { joinFleets } from '../src/dynasty/politics.ts';
import { tick } from '../src/dynasty/sim.ts';
const N = 40;
for (const mode of ['several', 'stack']) for (const wipe of [true, false]) {
  const keep: number[] = [], pow: number[] = []; let gone = 0, hit = 0;
  for (let i = 1; i <= N; i++) {
    const s = newState({ seed: i * 4241, size: 'large', autopilot: true });
    const step = () => { tick(s); if (mode === 'stack') { const own = s.fleets.filter(f => f.realm === s.player && !f.levy && !f.rout).sort((a, b) => points(b.ships) - points(a.ships)); for (const f of own.slice(1)) { if (f.sys === own[0].sys && !f.path.length && !own[0].path.length) joinFleets(s, own[0], f); else if (!f.path.length || s.day % 6 === 0) orderFleet(s, f, own[0].path.at(-1) ?? own[0].sys); } } };
    for (let d = 0; d < 30 * YEAR && s.realms[s.player].alive && (d < 6 * YEAR || !enemiesOf(s, s.player).length); d++) step();
    if (!s.realms[s.player].alive) continue;
    const a = held(s, s.player).length, p = realmPower(s, s.player);
    if (wipe) { const f = s.fleets.filter(f => f.realm === s.player && !f.levy).sort((x, y) => points(y.ships) - points(x.ships))[0]; s.fleets = s.fleets.filter(x => x !== f); }
    const seen = new Set(s.wars.map(w => w.id));
    for (let d = 0; d < 4 * YEAR && s.realms[s.player].alive; d++) { step(); for (const w of s.wars) if (!seen.has(w.id)) { seen.add(w.id); if (w.def[0] === s.player) hit++; } }
    if (!s.realms[s.player].alive) { gone++; keep.push(0); pow.push(0); continue; }
    keep.push(held(s, s.player).length / a); pow.push(realmPower(s, s.player) / p);
  }
  const avg = (x: number[]) => x.reduce((m, n) => m + n, 0) / x.length;
  console.log(`${mode} ${wipe ? 'main fleet lost' : 'nothing lost  '}: systems kept ${(avg(keep) * 100).toFixed(0)}%, strength ${(avg(pow) * 100).toFixed(0)}%, realm gone ${gone}/${keep.length}, attacked ${(hit / keep.length).toFixed(1)}`);
}
