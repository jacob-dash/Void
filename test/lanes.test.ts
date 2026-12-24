// Fleets that meet between systems, hunting them down, and auto build.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { JUMP, direct, held, me, near, points, shipCount, type Fleet, type State } from '../src/dynasty/core.ts';
import { autoTick, fleetGoal, nextUp, purpose, spotFor } from '../src/dynasty/auto.ts';
import { problems } from '../src/dynasty/check.ts';
import { moveTick, orderFleet, orderWings } from '../src/dynasty/economy.ts';
import { fronts } from '../src/dynasty/fronts.ts';
import { buildWings, makeFleet, newState } from '../src/dynasty/gen.ts';
import { tick } from '../src/dynasty/sim.ts';
import { canPlace, power } from '../src/dynasty/station.ts';
import { autoResolve, battleTick, crossfire, finishBattle, startWar, withdraw } from '../src/dynasty/war.ts';

/** Two systems with a lane between them, no walls, and a war. */
function stage(): { s: State; foe: number; a: number; b: number } {
  const s = newState({ seed: 5, size: 'small' });
  s.fleets = []; s.events = [];
  const foe = fronts(s, s.player)[0].foe;
  startWar(s, foe, s.player, { kind: 'league' } as never);
  s.wars = s.wars.filter(w => w.def[0] === s.player); s.events = [];
  for (const y of s.systems) { y.bastion = 0; y.garr = 0; }
  const a = s.systems.find(y => near(s, y.id).length >= 3 && y.owner !== foe)!.id;
  return { s, foe, a, b: near(s, a)[0] };
}
const put = (s: State, realm: number, sys: number, pts: number, path: number[] = [], t = 0): Fleet => { const f = makeFleet(s, realm, sys, buildWings('line', pts)); f.cmd = 0; f.path = path; f.t = t; f.supply = 50; return f; };
const step = (s: State) => { s.day++; moveTick(s); battleTick(s); };

test('fleets coming at each other down a lane always meet, whatever days they left', () => {
  for (let lead = 0; lead < JUMP; lead++) {
    const { s, foe, a, b } = stage();
    put(s, s.player, a, 1200, [b], lead); put(s, foe, b, 1200, [a]);
    for (let i = 0; i < 8 && !s.battle; i++) step(s);
    assert.ok(s.battle, `passed each other with a head start of ${lead}`);
    assert.deepEqual(new Set(s.battle.lane), new Set([a, b]));
  }
});
test('no garrison and no walls in a lane battle', () => {
  const { s, foe, a, b } = stage();
  const y = s.systems[a]; y.owner = s.player; y.bastion = 4; y.garr = 1500;
  const f = put(s, s.player, a, 1200, [b], 1); put(s, foe, b, 1200, [a], 4);
  step(s);
  assert.deepEqual(s.battle!.a.fleets, [f.id]);
  assert.ok(!s.fleets.some(x => x.fort));
});
test('friends at either end of the lane help, and only the far end counts as crossfire', () => {
  const { s, foe, a, b } = stage();
  put(s, s.player, a, 1200, [b], 2); put(s, foe, b, 1200, [a], 3);
  const near1 = put(s, s.player, a, 600);
  step(s);
  assert.ok(s.battle!.a.fleets.includes(near1.id)); assert.equal(crossfire(s.battle!.a), 0);
  s.battle = null; const far = put(s, s.player, b, 600);
  battleTick(s);
  assert.ok(s.battle!.a.fleets.includes(far.id)); assert.ok(crossfire(s.battle!.a) > 0);
});
test('the beaten go back the way they came, and nobody fights twice on the spot', () => {
  const { s, foe, a, b } = stage();
  const f = put(s, s.player, a, 1700, [b], 2), g = put(s, foe, b, 12000, [a], 3);
  step(s);
  const r = finishBattle(s, s.battle!, autoResolve(s, s.battle!));
  assert.equal(r.won, false); assert.ok(r.lane);
  assert.ok(f.rout); assert.equal(f.path[0], a); assert.ok(f.t > 0 && f.t < JUMP);
  assert.deepEqual(g.path, [a]);
  battleTick(s);
  assert.equal(s.battle, null);
});
test('slipping away from a lane battle works too', () => {
  const { s, foe, a, b } = stage();
  const f = put(s, s.player, a, 700, [b], 2); put(s, foe, b, 5000, [a], 3);
  step(s); const was = shipCount(f);
  withdraw(s, s.battle!);
  assert.ok(f.rout && f.path[0] === a && shipCount(f) > was * 0.9);
  step(s); assert.equal(s.battle, null);
});
test('a hunt catches a fleet that keeps moving; plain orders to where it was do not', () => {
  const { s, foe, a, b } = stage();
  const g = put(s, foe, b, 300), f = put(s, s.player, a, 3000);
  // Back and forth between two worlds further off, for as long as it takes.
  const c = near(s, b).find(x => x !== a) ?? a;
  f.chase = g.id;
  let days = 0;
  for (; days < 150 && !s.battle; days++) { f.supply = g.supply = 50; f.worn = 0; if (!g.path.length) orderFleet(s, g, g.sys === b ? c : b); step(s); }
  assert.ok(s.battle, 'never caught it'); assert.ok(days < 60, `${days} days`);
});
test('a hunt ends when the prey is gone or the crews are spent', () => {
  const { s, foe, a, b } = stage();
  const f = put(s, s.player, a, 900), g = put(s, foe, near(s, b).find(x => x !== a)!, 900);
  f.chase = g.id; step(s); assert.equal(f.chase, g.id);
  f.worn = 0.95; step(s); assert.equal(f.chase, 0);
  f.worn = 0; f.chase = g.id; s.fleets = s.fleets.filter(x => x !== g); step(s); assert.equal(f.chase, 0);
});
test('fleets of friends pass each other', () => {
  const { s, a, b } = stage();
  put(s, s.player, a, 900, [b], 2); put(s, s.player, b, 900, [a], 2);
  for (let i = 0; i < 6; i++) step(s);
  assert.equal(s.battle, null); assert.ok(s.fleets.every(f => !f.path.length));
});

// ---- Auto build -----------------------------------------------------------------------------

const quiet = (seed = 7) => { const s = newState({ seed, size: 'small' }); return s; };
const run = (s: State, days: number, rich = false) => { for (let i = 0; i < days; i++) { s.events = []; if (rich) { const r = me(s); r.alloy = r.credits = 300; } if (s.battle) finishBattle(s, s.battle, autoResolve(s, s.battle)); tick(s); } s.events = []; };

test('off until asked for, and each part works alone', () => {
  const size = (s: State) => ({ rooms: s.station.mods.length, worlds: held(s, s.player).reduce((n, y) => n + y.bastion + y.works + y.port + (y.depot >= 0 ? 1 : 0) + (y.job ? 1 : 0), 0) });
  const none = quiet(), was = size(none); run(none, 90, true); assert.deepEqual(size(none), was);
  const w = quiet(); me(w).autoBuild = { worlds: true, ships: false, rooms: false }; run(w, 90, true);
  assert.ok(size(w).worlds > was.worlds + 2); assert.equal(size(w).rooms, was.rooms); assert.equal(me(w).queue.length, 0);
  const r = quiet(); me(r).autoBuild = { worlds: false, ships: false, rooms: true }; run(r, 200, true);
  assert.ok(size(r).rooms > was.rooms + 3); assert.equal(size(r).worlds, was.worlds);
  const p = power(r); assert.ok(p.used <= p.made + 3, `power ${p.used} of ${p.made}`);
});
test('auto build keeps a reserve and puts your own orders first', () => {
  const s = quiet(), r = me(s);
  r.autoBuild = { worlds: true, ships: true, rooms: true };
  s.day = 3; r.alloy = 41; r.credits = 31; autoTick(s); assert.equal(r.alloy, 41);
  r.alloy = r.credits = 500; orderWings(r, [0, 0, 0, 1, 0, 0, 0, 0, 0, 0]); autoTick(s); assert.equal(r.alloy, 500);
});
test('auto build follows the plan you gave a world', () => {
  const s = quiet(), r = me(s);
  for (const y of direct(s, r.id)) y.plan = 'fortress';
  assert.ok(direct(s, r.id).every(y => purpose(s, y) === 'fortress'));
  assert.ok(/ on /.test(nextUp(s, 'worlds').text));
});
test('ships stop at what the realm can keep', () => {
  const s = quiet(), r = me(s);
  r.autoBuild = { worlds: false, ships: true, rooms: false };
  run(s, 900, true);
  const p = s.fleets.filter(f => f.realm === r.id && !f.levy).reduce((n, f) => n + points(f.ships), 0);
  assert.ok(p <= fleetGoal(s, r) * 1.45, `${p}`);
});
test('rooms go where they fit', () => {
  const s = quiet();
  for (const k of ['quarters', 'yard', 'reactor']) { const at = spotFor(s, k)!; assert.equal(canPlace(s, k, at[0], at[1]), ''); }
});
test('ten years on auto build with ordinary income leaves a sound realm', () => {
  const s = quiet(11), r = me(s);
  r.autoBuild = { worlds: true, ships: true, rooms: true };
  run(s, 1200);
  assert.deepEqual(problems(s), []);
  assert.ok(s.over || s.station.mods.length > 12);
});
