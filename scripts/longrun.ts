// Long headless campaigns: does the galaxy snowball, stall, or stay alive?
//   npm run longrun                       6 seeds, 150 years, player realm on autopilot
//   npm run longrun -- 10 200 conqueror   player attacks someone whenever it can
//   npm run longrun -- 10 200 turtle      player never starts a war
//   npm run longrun -- 10 150 crown       player attacks to make vassals, as many as it can get
//   npm run longrun -- 10 60 stack        player keeps one single fleet (stackwar: and attacks like the conqueror)
import { YEAR, enemiesOf, held, points, neighbours, realmList, realmPower, ruler, vassals } from '../src/dynasty/core.ts';
import { newState, type Size } from '../src/dynasty/gen.ts';
import { orderFleet } from '../src/dynasty/economy.ts';
import { declare, joinFleets, share } from '../src/dynasty/politics.ts';
import { hostage } from '../src/dynasty/war.ts';
import { tick } from '../src/dynasty/sim.ts';
import { problems } from '../src/dynasty/check.ts';

declare const process: { argv: string[] };
const seeds = Number(process.argv[2] ?? 6), years = Number(process.argv[3] ?? 150), bot = process.argv[4] ?? 'ai', verbose = process.argv[5] === 'v', size = (process.argv[6] ?? 'large') as Size;
const all = { top: [] as number[], quiet: [] as number[], wars: [] as number[], me: [] as number[], mean: [] as number[], big: [] as number[], hit: [] as number[] };
const avg = (a: number[]) => a.reduce((x, y) => x + y, 0) / a.length;
for (let seed = 1; seed <= seeds; seed++) {
  const s = newState({ seed: seed * 7919, autopilot: true, size });
  const meShare: number[] = [];
  const t0 = performance.now(), start = s.day;
  let owners = s.systems.map(y => y.owner), changes = 0, lastChange = s.day, quiet = 0, wars = 0, seen = new Set<number>(), leads = 0, lead = 0, peak = 0, over50 = 0, n = 0, deposed = 0;
  const blocs = new Set<string>(), leagues = new Map<number, string>(), was = new Map<number, string>(), now = { merged: 0, charters: 0, risings: 0 }, oaths: number[] = [];
  const line: string[] = [], sizes: number[] = [], mine = new Set<number>();
  while (s.day < start + years * YEAR) {
    if (bot === 'turtle') { const r = s.realms[s.player]; r.lastWar = s.day; (ruler(s, r)).motive = 'safety'; ruler(s, r).traits = ['craven', 'content', 'patient']; }
    tick(s);
    // One big stack: everything gathers on the largest fleet and stays with it.
    if (bot.startsWith('stack')) {
      const own = s.fleets.filter(f => f.realm === s.player && !f.levy && !f.rout).sort((a, b) => points(b.ships) - points(a.ships));
      for (const f of own.slice(1)) { if (f.sys === own[0].sys && !f.path.length && !own[0].path.length) joinFleets(s, own[0], f); else if (!f.path.length || s.day % 6 === 0) orderFleet(s, f, own[0].path[own[0].path.length - 1] ?? own[0].sys); }
    }
    sizes.push(Math.max(0, ...s.fleets.filter(f => f.realm === s.player).map(f => points(f.ships))) / Math.max(1, realmPower(s, s.player)));
    for (const w of s.wars) if (w.def[0] === s.player && !mine.has(w.id)) mine.add(w.id);
    for (const r of realmList(s)) if (r.bloc) { const k = `${r.id}:${r.bloc.since}`; if (!blocs.has(k)) blocs.add(k); }
    if (s.league) leagues.set(s.league.since, s.league.why);
    for (const k of ['charter', 'swallow'] as const) for (const r of realmList(s)) { const id = `${k}${r.id}`, v = String(s.told[id] ?? ''); if (v && was.get(r.id * 2 + Number(k === 'charter')) !== v) { was.set(r.id * 2 + Number(k === 'charter'), v); if (k === 'charter') now.charters++; else now.merged++; } }
    if (s.day % YEAR === 0) oaths.push(vassals(s, s.player).length);
    if (s.day % 10 === 0) { const p = problems(s); if (p.length) { console.log('INVARIANT', s.day / YEAR, p.join('; ')); break; } }
    if ((bot === 'conqueror' || bot === 'crown' || bot === 'stackwar') && s.day % 30 === 0 && !enemiesOf(s, s.player).length && s.realms[s.player].weary < 50) {
      const t = neighbours(s, s.player).filter(x => !hostage(s, s.player, x)).sort((a, b) => realmPower(s, a) - realmPower(s, b))[0];
      if (t && realmPower(s, s.player) > realmPower(s, t)) declare(s, s.player, t, bot === 'crown' ? { kind: 'fealty' } : undefined);
    }
    for (const w of s.wars) if (!seen.has(w.id)) { seen.add(w.id); wars++; quiet = Math.max(quiet, s.day - lastChange); lastChange = s.day; }
    s.systems.forEach((y, i) => { if (owners[i] !== y.owner) { owners[i] = y.owner; changes++; quiet = Math.max(quiet, s.day - lastChange); lastChange = s.day; } });
    if (s.day % YEAR === 0) {
      const l = realmList(s).sort((a, b) => held(s, b.id).length - held(s, a.id).length);
      const sh = share(s, l[0].id); meShare.push(share(s, s.player)); peak = Math.max(peak, sh); n++; if (sh > 0.5) over50++;
      if (l[0].id !== lead) { lead = l[0].id; leads++; }
      if ((s.day / YEAR) % 15 === 0) line.push(`${l.length}r/${s.systems.length}s top${Math.round(sh * 100)}% me${Math.round(share(s, s.player) * 100)}%`);
    }
    if (!s.realms[s.player].alive) { deposed++; break; }
  }
  quiet = Math.max(quiet, s.day - lastChange);
  const chars = Object.values(s.chars), live = chars.filter(c => !c.died).length;
  console.log(`seed ${seed}: wars ${wars} (${(wars / years * 10).toFixed(1)}/decade)  owner changes ${changes}  leader changes ${leads}  peak ${(peak * 100).toFixed(0)}%  years>50% ${over50}/${n}  longest quiet ${(quiet / YEAR).toFixed(1)}y  sectors ${s.sectors}  live chars ${live}/${chars.length}  json ${(JSON.stringify(s).length / 1024).toFixed(0)}K  ${((performance.now() - t0) / (s.day - start)).toFixed(3)} ms/day${deposed ? '  PLAYER REALM GONE' : ''}`);
  console.log('   ' + line.join(' | '));
  console.log(`   compacts ${blocs.size}, charters ${now.charters}, merged ${now.merged}, coalitions ${[...leagues.values()].join(' ') || 'none'}, player vassals avg ${avg(oaths).toFixed(1)} max ${Math.max(...oaths)}: ${oaths.filter((_, i) => i % 6 === 0).join(' ')}`);
  if (verbose) for (const l of s.log.filter(x => x.kind === 'war' || x.kind === 'realm' || x.kind === 'world').slice(-60)) console.log(`   ${(l.day / YEAR).toFixed(1)} ${l.text}`);
  all.top.push(peak); all.quiet.push(quiet / YEAR); all.wars.push(wars / years * 10); all.me.push(share(s, s.player)); all.mean.push(avg(meShare)); all.big.push(avg(sizes)); all.hit.push(mine.size);
}
console.log(`\n${bot}: avg peak share ${(avg(all.top) * 100).toFixed(0)}%, wars/decade ${avg(all.wars).toFixed(1)}, longest quiet avg ${avg(all.quiet).toFixed(1)}y, player average share ${(avg(all.mean) * 100).toFixed(1)}%, biggest fleet is ${(avg(all.big) * 100).toFixed(0)}% of strength, attacked ${avg(all.hit).toFixed(1)} times, player's final share ${(avg(all.me) * 100).toFixed(0)}%`);
