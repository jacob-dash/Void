// Why two fleets can be better than one, as rules that must keep holding.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fleetPower, held, hostile, jumps, me, near, points, realmList, seated, type Fleet, type State } from '../src/dynasty/core.ts';
import { seat } from '../src/dynasty/actions.ts';
import { problems } from '../src/dynasty/check.ts';
import { emergency, wingPrice } from '../src/dynasty/economy.ts';
import { exposed, front, fronts, guardTick } from '../src/dynasty/fronts.ts';
import { buildWings, makeFleet, newState } from '../src/dynasty/gen.ts';
import { migrate } from '../src/dynasty/migrate.ts';
import { warWish } from '../src/dynasty/politics.ts';
import { autoResolve, battleTick, crossfire, finishBattle, startWar } from '../src/dynasty/war.ts';
import { tick } from '../src/dynasty/sim.ts';

/** A quiet stage: only the fleets the test puts there, and a war with one neighbour. */
function stage(): { s: State; foe: number; at: number; sides: number[] } {
  const s = newState({ seed: 5, size: 'small' });
  s.fleets = []; s.events = [];
  const foe = fronts(s, s.player)[0].foe;
  startWar(s, foe, s.player, { kind: 'league' } as never);
  s.wars = s.wars.filter(w => w.def[0] === s.player); s.events = [];
  const at = s.systems.find(y => near(s, y.id).length >= 3)!.id;
  return { s, foe, at, sides: near(s, at) };
}
const put = (s: State, realm: number, sys: number, pts: number): Fleet => { const f = makeFleet(s, realm, sys, buildWings('line', pts)); f.cmd = 0; return f; };

test('fleets next door join the battle, and each direction adds crossfire', () => {
  const { s, foe, at, sides } = stage();
  const main = put(s, s.player, at, 900), a = put(s, s.player, sides[0], 900), b = put(s, s.player, sides[1], 900);
  put(s, foe, at, 1500);
  battleTick(s);
  const p = s.battle!;
  assert.deepEqual(new Set(p.a.fleets), new Set([main.id, a.id, b.id]));
  assert.ok(Math.abs(crossfire(p.a) - 0.2) < 1e-9);
  assert.ok(p.a.power >= 1.19 * [main, a, b].reduce((n, f) => n + fleetPower(s, f), 0));
});
test('stacked in one system the same ships get no crossfire', () => {
  const { s, foe, at } = stage();
  for (let i = 0; i < 3; i++) put(s, s.player, at, 900);
  put(s, foe, at, 1500);
  battleTick(s);
  assert.equal(crossfire(s.battle!.a), 0);
});
test('a second fleet within two jumps saves ships from a lost battle', () => {
  const left = (covered: boolean) => {
    const { s, foe, at, sides } = stage();
    const f = put(s, s.player, at, 1200);
    put(s, foe, at, 4000);
    battleTick(s);
    if (covered) put(s, s.player, near(s, sides[0]).find(x => jumps(s, x, at) === 2) ?? sides[0], 1200);
    const r = finishBattle(s, s.battle!, autoResolve(s, s.battle!));
    assert.equal(r.won, false); assert.equal(!!r.cover, covered);
    return points(f.ships);
  };
  const alone = left(false), covered = left(true);
  assert.ok(covered > alone * 1.8, `${alone} alone, ${covered} covered`);
});
test('winning tires a fleet too', () => {
  const { s, foe, at } = stage();
  const f = put(s, s.player, at, 3000);
  put(s, foe, at, 1500);
  const before = fleetPower(s, f) / points(f.ships);
  battleTick(s); finishBattle(s, s.battle!, autoResolve(s, s.battle!));
  assert.ok(f.worn > 0.2); assert.ok(fleetPower(s, f) / points(f.ships) < before);
});
test('a fleet on the border calms the neighbour, the same fleet far away does not', () => {
  const s = newState({ seed: 5, size: 'small' });
  const n = fronts(s, s.player)[0].foe, mine = held(s, s.player);
  s.fleets = s.fleets.filter(f => f.realm !== s.player);
  const f = put(s, s.player, front(s, s.player, n).key, 2500), close = { e: exposed(s, s.player, n), w: warWish(s, s.realms[n], me(s)) };
  f.sys = s.systems.slice().sort((a, b) => Math.min(...mine.map(y => jumps(s, b.id, y.id))) - Math.min(...mine.map(y => jumps(s, a.id, y.id))))[0].id;
  const away = { e: exposed(s, s.player, n), w: warWish(s, s.realms[n], me(s)) };
  assert.ok(away.e > close.e + 0.4); assert.ok(away.w > close.w, `${close.w} close, ${away.w} away`);
});
test('a fleet on guard meets trouble next door and goes back to its post', () => {
  const { s, foe } = stage();
  const home = me(s).seat, y = near(s, home).find(x => s.systems[x].owner === s.player)!;
  const f = put(s, s.player, home, 2000); f.post = home;
  const raid = put(s, foe, y, 300);
  guardTick(s);
  assert.equal(f.path[f.path.length - 1], y);
  s.fleets = s.fleets.filter(o => o !== raid);
  f.sys = y; f.path = []; f.t = 0;
  guardTick(s);
  assert.equal(f.path[f.path.length - 1], home);
});
test('losing the main fleet puts the yards on emergency footing', () => {
  const { s } = stage();
  put(s, s.player, me(s).seat, 600);
  me(s).peak = 3000;
  assert.ok(emergency(s, me(s)));
  const cheap = wingPrice(s, me(s), 3).alloy;
  s.wars = [];
  assert.ok(emergency(s, me(s)), 'peace is when you rebuild');
  me(s).peak = 600;
  assert.ok(!emergency(s, me(s))); assert.ok(cheap < wingPrice(s, me(s), 3).alloy * 0.65);
});
test('a good marshal makes every fleet stronger', () => {
  const s = newState({ seed: 5, size: 'small' }), r = me(s);
  const best = Object.values(s.chars).filter(c => !c.died && c.realm === r.id && c.id !== r.ruler && s.day - c.born > 1920).sort((a, b) => b.skills.command - a.skills.command)[0];
  r.council.marshal = 0;
  const f = s.fleets.find(x => x.realm === r.id)!, before = fleetPower(s, f);
  seat(s, r, 'marshal', best.id);
  assert.equal(seated(s, r, 'marshal'), best);
  assert.ok(fleetPower(s, f) > before);
});
test('a save from the first version still loads and runs', () => {
  const s = newState({ seed: 5, size: 'small', autopilot: true });
  const old = JSON.parse(JSON.stringify(s));
  old.v = 1; delete old.houses;
  for (const r of Object.values(old.realms) as any[]) { for (const k in r.council) if (old.chars[r.council[k]]) old.chars[r.council[k]].council = true; delete r.council; delete r.peak; }
  for (const f of old.fleets) { delete f.post; delete f.worn; delete f.until; }
  const n = migrate(old);
  for (let d = 0; d < 360; d++) tick(n);
  assert.deepEqual(problems(n), []);
  assert.ok(!/null|NaN/.test(JSON.stringify(n.fleets)));
});
test('a new game has the promised size', () => {
  for (const [size, n, h] of [['small', 80, 12], ['large', 150, 20], ['vast', 240, 30]] as const) {
    const s = newState({ seed: 9, size });
    assert.equal(s.systems.length, n); assert.equal(realmList(s).length, h);
    assert.equal(s.fleets.filter(f => f.realm === s.player).length, 2);
    assert.ok(s.systems.every(y => jumps(s, 0, y.id) < 99)); assert.ok(!s.fleets.some(f => hostile(s, f.realm, s.player) && !s.realms[f.realm].reaver));
  }
});
