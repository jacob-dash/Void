// What is a fortress world worth on the day the main fleet is gone?
//   npm run walls -- 30
// Every galaxy runs ten years, then the same war is fought four times: the player's realm loses
// 80% of its fleet, a neighbour attacks, and the best crossing towards them has a different wall.
import { YEAR, held, realmPower, warBetween } from '../src/dynasty/core.ts';
import { HOLDS, newState } from '../src/dynasty/gen.ts';
import { FORT_PLAIN, finishBuild, garrCap, shield } from '../src/dynasty/worlds.ts';
import { startWar } from '../src/dynasty/war.ts';
import { tick } from '../src/dynasty/sim.ts';

declare const process: { argv: string[] };
const n = Number(process.argv[2] ?? 20), LEVELS = [0, 2, 4, 6];
const sum = LEVELS.map(() => ({ kept: 0, seat: 0, foe: 0, fell: 0, lost: 0, n: 0 }));
for (let seed = 1; seed <= n; seed++) {
  const base = newState({ seed: seed * 4391, autopilot: true, size: 'large' });
  while (base.day < 85 * YEAR) tick(base);
  const me = base.player;
  base.wars = base.wars.filter(w => !w.att.includes(me) && !w.def.includes(me));
  const at = held(base, me).filter(y => !y.occ && y.id !== base.realms[me].seat).map(y => ({ y, v: shield(base, me, y.id) })).filter(x => x.v.list.length > 1 && realmPower(base, x.v.foe) > 600)
    .sort((a, b) => b.v.list.length - a.v.list.length)[0];
  if (!at) continue;
  LEVELS.forEach((lvl, i) => {
    const s = structuredClone(base), y = s.systems[at.y.id], foe = at.v.foe;
    // The two greatest walls only stand on a natural stronghold.
    y.bastion = 0; if (lvl > FORT_PLAIN) y.hold ??= Object.keys(HOLDS)[0]; while (y.bastion < lvl) finishBuild(y, 'fort');
    y.garr = garrCap(y);
    for (const f of s.fleets) if (f.realm === me) f.ships = f.ships.map(v => v * 0.2);
    s.pacts = s.pacts.filter(p => !p.includes(me) && !p.includes(foe));
    const before = held(s, me).length, power = realmPower(s, foe);
    const w = startWar(s, foe, me, { kind: 'claim', sys: at.v.list[0] });
    if (!w) return;
    let low = power, fell = false;
    while (s.day < 88 * YEAR && s.realms[me].alive) { tick(s); if (warBetween(s, foe, me)) low = Math.min(low, realmPower(s, foe)); if (y.occ || y.owner !== me) fell = true; }
    const r = sum[i];
    r.n++; r.kept += held(s, me).filter(q => !q.occ).length / before; r.seat += s.realms[me].alive && !s.systems[s.realms[me].seat].occ ? 1 : 0; r.foe += low / power; r.fell += fell ? 1 : 0; r.lost += held(s, me).reduce((k, q) => k + (q.occ ? 1 : 0), 0);
  });
}

LEVELS.forEach((l, i) => { const r = sum[i], p = (v: number) => `${Math.round((100 * v) / r.n)}%`; console.log(`wall ${l}: ${r.n} wars, worlds free after 3 years ${p(r.kept)}, home never lost ${p(r.seat)}, wall fell ${p(r.fell)}, attacker's fleet at its lowest ${p(r.foe)}`); });
