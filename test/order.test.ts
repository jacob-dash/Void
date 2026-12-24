// Unrest, rebels, pirates, requests, ranks, the market, and what the household does by itself.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { YEAR, direct, held, me, near, points, realmList, ruler, seated, type Ask, type State, type Sys } from '../src/dynasty/core.ts';
import { POST_IDS } from '../src/dynasty/actions.ts';
import { RANKS, askText, askTick, giveGoods, rankOf, refuse } from '../src/dynasty/asks.ts';
import { problems } from '../src/dynasty/check.ts';
import { CONTRACT, contractPrice, endSupply, signSupply, suppliers } from '../src/dynasty/deals.ts';
import { LOT, STEADY, economyTick, lotPrice, mostLots, trade, yieldOf } from '../src/dynasty/economy.ts';
import { viewEvent } from '../src/dynasty/events.ts';
import { buildWings, makeFleet, newState } from '../src/dynasty/gen.ts';
import { migrate } from '../src/dynasty/migrate.ts';
import { ANGER, HOLD_OUT, bounty, orderTick, sendFleet, settleRate, simmering } from '../src/dynasty/order.ts';
import { opinion, remember } from '../src/dynasty/people.ts';
import { grant, lordCandidates } from '../src/dynasty/politics.ts';
import { tick } from '../src/dynasty/sim.ts';
import { autoResolve, finishBattle, give, startWar } from '../src/dynasty/war.ts';
import { count } from '../src/dynasty/worlds.ts';

const world = (seed = 5) => { const s = newState({ seed, size: 'small' }); s.events = []; s.wars = []; s.day = 80 * YEAR; return s; };
/** Only what this file is about runs, so no war gets in the way. */
const order = (s: State, days: number) => { for (let i = 0; i < days; i++) { s.day++; orderTick(s); } };
const mineNotHome = (s: State): Sys => direct(s, s.player).find(y => y.id !== me(s).seat)!;

test('a conquered world is angry, yields less, and settles over years, slower in a crowd', () => {
  const s = world(), foe = realmList(s).find(r => r.id !== s.player)!, y = held(s, foe.id).find(q => q.id !== foe.seat)!, full = yieldOf(s, y), mine = s.dyns[me(s).dyn].cult!;
  // Cousins feel it a little less than strangers would.
  y.cult = Object.keys(PEOPLES).find(k => closeness(k, mine) === 1)!;
  give(s, y.id, s.player);
  assert.ok(Math.abs(y.unrest! - ANGER.taken * 0.85) < 0.01); assert.equal(y.was, foe.id); assert.ok(yieldOf(s, y) < full);
  assert.ok(settleRate(s, y, 1) > settleRate(s, y, 8));
  y.garr = 9999; s.told.haven = s.day + 99 * YEAR; const was = y.unrest!;
  order(s, YEAR); assert.ok(y.unrest! < was - 5 && y.unrest! > 0);
  order(s, 9 * YEAR); assert.ok(Math.abs((y.unrest ?? 0) - floorOf(s, y)) < 1.1);
});
function rising(backed: boolean): { s: State; y: Sys } {
  const s = world(), r = me(s), y = mineNotHome(s);
  s.told.haven = s.day + 99 * YEAR; s.fleets = s.fleets.filter(f => f.realm !== r.id); s.station.people = s.station.people.filter(p => !p.fleet); y.bastion = 0; y.garr = 0; y.unrest = 95;
  for (const q of held(s, r.id)) if (q !== y) q.unrest = 0;
  if (backed) { const c = lordCandidates(s, r).find(x => !r.lords[x.id])!; grant(s, r, y.id, c.id); r.lords[c.id].plot = 80; r.lords[c.id].guard = 300; remember(s, c, ruler(s, r), -90, 'test', 20); }
  assert.ok(simmering(s, y));
  for (let i = 0; i < 1500 && !s.risings?.length; i++) { y.unrest = 95; order(s, 1); }
  assert.ok(s.risings?.length); return { s, y };
}
test('rebels alone are few, a governor brings the guard, and one fleet ends it', () => {
  const a = rising(false), f = a.s.fleets.find(q => q.id === a.s.risings![0].fleet)!;
  assert.ok(points(f.ships) < 420); assert.equal(a.s.risings![0].lord, 0); assert.deepEqual(problems(a.s), []);
  const b = rising(true), g = b.s.fleets.find(q => q.id === b.s.risings![0].fleet)!;
  assert.ok(b.s.risings![0].lord && points(g.ships) > points(f.ships) + 150);
  a.s.fleets = a.s.fleets.filter(q => q !== f); order(a.s, 1);
  assert.equal(a.s.risings!.length, 0); assert.equal(a.y.owner, a.s.player);
});
test('nobody comes: the world is lost', () => {
  const { s, y } = rising(false);
  order(s, HOLD_OUT + 2);
  assert.notEqual(y.owner, s.player); assert.equal(s.risings!.length, 0); assert.deepEqual(problems(s), []);
});
test('one click sends a fleet at pirates, it wins and goes home', () => {
  const s = world(), r = me(s), p = Object.values(s.realms).find(x => x.reaver)!, seat = r.seat, at = near(s, seat).find(i => s.systems[i].owner === s.player)!;
  s.systems[at].garr = 0; s.systems[at].bastion = 0; s.fleets = [];
  const own = makeFleet(s, r.id, seat, buildWings('line', 1500)), bad = makeFleet(s, p.id, at, buildWings('swarm', 200));
  own.supply = 60; s.havens = [{ sys: at, fleet: bad.id, since: s.day }];
  assert.ok(bounty(bad) > 30); assert.equal(sendFleet(s, at), own); assert.equal(sendFleet(s, at), null);
  for (let i = 0; i < 40 && (s.havens?.length || own.sys !== seat || own.path.length); i++) { s.events = []; if (s.battle) finishBattle(s, s.battle, autoResolve(s, s.battle)); tick(s); }
  assert.ok(!s.havens?.some(h => h.fleet === bad.id)); assert.equal(own.sys, seat); assert.ok(!own.errand);
});
test('buying in bulk costs what the same lots cost one by one, and gets dearer in a hurry', () => {
  const s = world(), t = JSON.parse(JSON.stringify(s)) as State, a = me(s), b = me(t);
  for (const r of [a, b]) { r.credits = 1000; r.food = 0; }
  assert.equal(trade(s, a, 'food', true, 5), ''); for (let i = 0; i < 5; i++) assert.equal(trade(t, b, 'food', true), '');
  assert.equal(a.food, 5 * LOT); assert.equal(b.food, a.food); assert.ok(Math.abs(a.credits - b.credits) <= 3);
  assert.ok(lotPrice(s, a, 'food', true) > lotPrice(world(), me(world()), 'food', true));
  const n = mostLots(s, a, 'food'); assert.equal(trade(s, a, 'food', true, n), ''); assert.notEqual(trade(s, a, 'food', true, 2), '');
  a.credits = 0; const f = a.food; trade(s, a, 'food', false, 2); assert.equal(a.food, f - 2 * LOT); assert.ok(a.credits > 0);
});
test('a standing order keeps the store between its two lines', () => {
  const s = world(), r = me(s);
  for (const f of s.fleets) f.supply = 99;
  r.credits = 900; r.fuel = 10; r.ore = 200; r.keep = { fuel: { min: 80, max: 0 }, ore: { min: 0, max: 100 } }; const ore = r.ore;
  s.day++; economyTick(s); assert.ok(r.fuel > 10 + STEADY - 3); assert.ok(r.ore < ore - STEADY + 4);
  for (let i = 0; i < 60; i++) { s.day++; r.credits = 500; economyTick(s); }
  assert.ok(r.fuel > 70); assert.ok(r.ore < 125);
});
test('a contract delivers every day, is cheaper than the traders, and ends with a war', () => {
  const s = world(), r = me(s), x = suppliers(s, 'food', true).find(q => q.o.ok)!;
  assert.ok(x); assert.ok(contractPrice('food', true) * LOT < lotPrice(s, r, 'food', true));
  const t = JSON.parse(JSON.stringify(s)) as State;
  signSupply(s, x.r, 'food', true); x.r.food = t.realms[x.r.id].food = 200; r.credits = me(t).credits = 200;
  s.day++; t.day++; economyTick(s); economyTick(t);
  assert.ok(Math.abs(r.food - me(t).food - CONTRACT.food) < 0.01); assert.ok(r.credits < me(t).credits);
  startWar(s, r.id, x.r.id, { kind: 'fealty' }); economyTick(s); assert.equal(s.supply!.length, 0);
  endSupply(s, 1);
});
test('empty council seats fill by themselves, unless you say no', () => {
  for (const on of [true, false]) {
    const s = world(), r = me(s);
    r.council = { marshal: 0, steward: 0, envoy: 0, spy: 0 }; r.autoBuild = { worlds: false, ships: false, council: on };
    for (let i = 0; i < 70; i++) { s.events = []; tick(s); }
    assert.equal(POST_IDS.filter(p => seated(s, r, p)).length > 0, on);
  }
});
test('a war against you stops the clock and says who, why and where', () => {
  const s = world(), foe = realmList(s).find(r => r.id !== s.player && !r.liege)!;
  startWar(s, foe.id, s.player, { kind: 'fealty' });
  const e = s.events.find(x => x.kind === 'warNews'); assert.ok(e);
  const v = viewEvent(s, e!)!; assert.ok(v.title.includes(foe.name)); assert.match(v.opts[0].screen!, /^map:\d+$/);
});
test('requests: giving pleases, refusing costs a little, silence costs more', () => {
  const s = world(), r = me(s), y = mineNotHome(s), c = lordCandidates(s, r).find(x => !r.lords[x.id])!; grant(s, r, y.id, c.id);
  const ask = (id: number): Ask => ({ id, kind: 'goods', sys: y.id, who: c.id, what: 'food', n: 50, since: s.day, until: s.day + 100, got: 0, pay: 0 });
  const v = () => opinion(s, c, ruler(s, r));
  s.asks = [ask(1)]; assert.ok(askText(s, s.asks[0]).title.length > 5);
  r.food = 10; assert.match(giveGoods(s, 1), /Needs/); r.food = 90; const a = v(); assert.equal(giveGoods(s, 1), ''); assert.equal(r.food, 40); assert.ok(v() > a); assert.equal(s.asks.length, 0);
  const b = v(); s.asks = [ask(2)]; refuse(s, 2); const no = b - v(); assert.ok(no > 0);
  s.asks = [ask(3)]; const d = v(); s.asks[0].until = s.day - 1; askTick(s); assert.ok(d - v() > no); assert.equal(s.asks.length, 0);
});
test('ranks follow the size of the realm and are announced once', () => {
  const s = world(), r = me(s); assert.equal(rankOf(s), 0);
  for (const y of s.systems) if (y.owner !== r.id && held(s, r.id).length < RANKS[2].at) give(s, y.id, r.id);
  assert.ok(rankOf(s) >= 2); s.day = 80 * YEAR + 2; s.events = []; askTick(s); s.day += 10; askTick(s);
  assert.equal(s.events.filter(e => e.kind === 'rank').length, 1); assert.ok(r.rank! >= 2);
});
test('a version 6 save trades its rooms for buildings at home', () => {
  const s = world(), old = JSON.parse(JSON.stringify(s)), home = old.systems[me(s).seat];
  old.v = 6; home.extra = []; delete home.tier; delete home.ring; delete home.hull; home.port = 0;
  let id = 9000; const room = (kind: string) => ({ id: id++, kind, x: 0, y: 0, on: true, done: 0 });
  old.station.mods = ['hall', 'smelter', 'smelter', 'farm', 'farm', 'commons', 'yard', 'clinic', 'quarters', 'reactor', 'dock'].map(room);
  for (const p of old.station.people) { p.job = 0; p.pinned = false; delete p.at; }
  const m = migrate(old)!;
  assert.equal(m.v, 8); assert.ok(count(m, m.player, 'yard') && count(m, m.player, 'commons') && count(m, m.player, 'foundry') && count(m, m.player, 'farm'));
  assert.ok(m.station.people.every(p => m.systems[p.at])); assert.deepEqual(problems(m), []);
  for (let i = 0; i < 60; i++) { m.events = []; if (m.battle) finishBattle(m, m.battle, autoResolve(m, m.battle)); tick(m); }
  assert.deepEqual(problems(m), []);
});import { PEOPLES, closeness, floorOf } from '../src/dynasty/culture.ts';

