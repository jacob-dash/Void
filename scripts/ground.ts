// How long do worlds hold out, and how many regiments does it take? node --experimental-strip-types scripts/ground.ts
import { YEAR, warBetween } from '../src/dynasty/core.ts';
import { newState } from '../src/dynasty/gen.ts';
import { digIn, groundTick, holdout, landPower, sendTroops, yearsText } from '../src/dynasty/ground.ts';
import { startWar } from '../src/dynasty/war.ts';

for (const deep of [0, 1, 3]) for (const army of [[0, 0, 0], [4, 1, 1], [6, 2, 2], [8, 3, 3]]) {
  let won = 0, days = 0, lost = 0, n = 0, food = 0, men = 0;
  for (const seed of [1, 2, 3, 4, 5, 6, 7, 8]) {
    const s = newState({ seed, size: 'small', autopilot: true }), a = s.realms[s.player], foes = Object.values(s.realms).filter(r => !r.reaver && r.id !== a.id), d = foes[seed % foes.length], y = s.systems[d.seat];
    startWar(s, a.id, d.id, { kind: 'claim', sys: y.id });
    if (!warBetween(s, a.id, d.id)) continue;
    s.fleets = s.fleets.filter(f => f.realm === a.id); const f = s.fleets[0]; f.sys = y.id; f.path = [];
    if (deep) { y.extra = [...(y.extra ?? []), 'deep']; y.tier = { ...y.tier, deep }; }
    const h = holdout(s, y)!; food += h.days; men += h.militia; n++;
    digIn(s, y, [f]); a.army = army.slice(); for (const r of foes) { r.army = [0, 0, 0]; r.alloy = 0; }
    a.alloy = 0; sendTroops(s, a, y, army);
    if (seed === 1 && !army[0]) console.log(`  power below ${landPower(s, y, 0).toFixed(1)}`);
    const t0 = s.day; let end = 0;
    while (s.day - t0 < 8 * YEAR && !end) { s.day++; a.alloy = d.alloy = 0; groundTick(s); if (!y.land) end = 1; }
    if (y.occ) { won++; days += s.day - t0; lost += army.reduce((p, q) => p + q, 0) - a.army!.reduce((p, q) => p + q, 0); }
  }
  console.log(`shelters ${deep}, sent ${army.join('+')}: militia ${(men / n).toFixed(1)}, food ${yearsText(food / n)}, fell ${won}/${n} after ${yearsText(days / Math.max(1, won))}, regiments lost ${(lost / Math.max(1, won)).toFixed(1)}`);
}
