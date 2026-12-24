// What auto build does for a player who only answers battles: npm run autobuild
import { direct, held, me, points } from '../src/dynasty/core.ts';
import { problems } from '../src/dynasty/check.ts';
import { newState } from '../src/dynasty/gen.ts';
import { tick } from '../src/dynasty/sim.ts';
import { mood } from '../src/dynasty/station.ts';
import { used } from '../src/dynasty/worlds.ts';
import { autoResolve, finishBattle } from '../src/dynasty/war.ts';

const YEARS = Number(process.argv[2] ?? 15), SEEDS = [3, 7, 11, 19, 23, 42];
for (const on of [false, true]) {
  const sum = { alive: 0, worlds: 0, built: 0, slots: 0, crew: 0, mood: 0, unrest: 0, fleet: 0, alloy: 0, credits: 0 };
  for (const seed of SEEDS) {
    const s = newState({ seed, size: 'small' }), r = me(s);
    if (on) r.autoBuild = { worlds: true, ships: true };
    for (let i = 0; i < YEARS * 120 && !s.over; i++) { s.events = []; if (s.battle) finishBattle(s, s.battle, autoResolve(s, s.battle)); tick(s); }
    if (problems(s).length) console.log('PROBLEM', seed, problems(s));
    if (s.over || !me(s).alive) continue;
    const mine = held(s, s.player);
    sum.alive++; sum.worlds += mine.length; sum.built += direct(s, s.player).reduce((n, y) => n + y.bastion + y.works + y.port + (y.depot >= 0 ? 1 : 0), 0);
    sum.slots += direct(s, s.player).reduce((n, y) => n + used(y) + used(y, 'orbit'), 0); sum.crew += s.station.people.length; sum.mood += mood(s); sum.unrest += mine.reduce((n, y) => n + (y.unrest ?? 0), 0) / mine.length;
    sum.fleet += s.fleets.filter(f => f.realm === s.player && !f.levy).reduce((n, f) => n + points(f.ships), 0); sum.alloy += me(s).alloy; sum.credits += me(s).credits;
  }
  const n = Math.max(1, sum.alive);
  console.log(on ? 'auto build on ' : 'auto build off', `alive ${sum.alive}/${SEEDS.length}`, Object.entries(sum).slice(1).map(([k, v]) => `${k} ${(v / n).toFixed(1)}`).join('  '));
}
