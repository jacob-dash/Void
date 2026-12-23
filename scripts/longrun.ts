// Long headless campaigns: does the galaxy snowball, stall, or stay alive?
//   npm run longrun                       6 seeds, 150 years, player realm on autopilot
//   npm run longrun -- 10 200 conqueror   player attacks someone whenever it can
//   npm run longrun -- 10 200 turtle      player never starts a war
import { YEAR, enemiesOf, held, neighbours, realmList, realmPower, ruler } from '../src/dynasty/core.ts';
import { newState } from '../src/dynasty/gen.ts';
import { declare, share } from '../src/dynasty/politics.ts';
import { hostage } from '../src/dynasty/war.ts';
import { tick } from '../src/dynasty/sim.ts';
import { problems } from '../src/dynasty/check.ts';

declare const process: { argv: string[] };
const seeds = Number(process.argv[2] ?? 6), years = Number(process.argv[3] ?? 150), bot = process.argv[4] ?? 'ai', verbose = process.argv[5] === 'v';
const all = { top: [] as number[], quiet: [] as number[], wars: [] as number[], me: [] as number[] };
for (let seed = 1; seed <= seeds; seed++) {
  const s = newState({ seed: seed * 7919, autopilot: true });
  const t0 = performance.now(), start = s.day;
  let owners = s.systems.map(y => y.owner), changes = 0, lastChange = s.day, quiet = 0, wars = 0, seen = new Set<number>(), leads = 0, lead = 0, peak = 0, over50 = 0, n = 0, deposed = 0;
  const line: string[] = [];
  while (s.day < start + years * YEAR) {
    if (bot === 'turtle') { const r = s.realms[s.player]; r.lastWar = s.day; (ruler(s, r)).motive = 'safety'; ruler(s, r).traits = ['craven', 'content', 'patient']; }
    tick(s);
    if (s.day % 10 === 0) { const p = problems(s); if (p.length) { console.log('INVARIANT', s.day / YEAR, p.join('; ')); break; } }
    if (bot === 'conqueror' && s.day % 30 === 0 && !enemiesOf(s, s.player).length && s.realms[s.player].weary < 50) {
      const t = neighbours(s, s.player).filter(x => !hostage(s, s.player, x)).sort((a, b) => realmPower(s, a) - realmPower(s, b))[0];
      if (t && realmPower(s, s.player) > realmPower(s, t)) declare(s, s.player, t);
    }
    for (const w of s.wars) if (!seen.has(w.id)) { seen.add(w.id); wars++; quiet = Math.max(quiet, s.day - lastChange); lastChange = s.day; }
    s.systems.forEach((y, i) => { if (owners[i] !== y.owner) { owners[i] = y.owner; changes++; quiet = Math.max(quiet, s.day - lastChange); lastChange = s.day; } });
    if (s.day % YEAR === 0) {
      const l = realmList(s).sort((a, b) => held(s, b.id).length - held(s, a.id).length);
      const sh = share(s, l[0].id); peak = Math.max(peak, sh); n++; if (sh > 0.5) over50++;
      if (l[0].id !== lead) { lead = l[0].id; leads++; }
      if ((s.day / YEAR) % 15 === 0) line.push(`${l.length}r/${s.systems.length}s top${Math.round(sh * 100)}% me${Math.round(share(s, s.player) * 100)}%`);
    }
    if (!s.realms[s.player].alive) { deposed++; break; }
  }
  quiet = Math.max(quiet, s.day - lastChange);
  const chars = Object.values(s.chars), live = chars.filter(c => !c.died).length;
  console.log(`seed ${seed}: wars ${wars} (${(wars / years * 10).toFixed(1)}/decade)  owner changes ${changes}  leader changes ${leads}  peak ${(peak * 100).toFixed(0)}%  years>50% ${over50}/${n}  longest quiet ${(quiet / YEAR).toFixed(1)}y  sectors ${s.sectors}  live chars ${live}/${chars.length}  json ${(JSON.stringify(s).length / 1024).toFixed(0)}K  ${((performance.now() - t0) / (s.day - start)).toFixed(3)} ms/day${deposed ? '  PLAYER REALM GONE' : ''}`);
  console.log('   ' + line.join(' | '));
  if (verbose) for (const l of s.log.filter(x => x.kind === 'war' || x.kind === 'realm' || x.kind === 'world').slice(-60)) console.log(`   ${(l.day / YEAR).toFixed(1)} ${l.text}`);
  all.top.push(peak); all.quiet.push(quiet / YEAR); all.wars.push(wars / years * 10); all.me.push(share(s, s.player));
}
const avg = (a: number[]) => a.reduce((x, y) => x + y, 0) / a.length;
console.log(`\n${bot}: avg peak share ${(avg(all.top) * 100).toFixed(0)}%, wars/decade ${avg(all.wars).toFixed(1)}, longest quiet avg ${avg(all.quiet).toFixed(1)}y, player's final share ${(avg(all.me) * 100).toFixed(0)}%`);
