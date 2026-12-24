// Too many oaths, integration, vassals who band together, gates and tolls, coalitions, and titans.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { YEAR, held, hostile, me, near, neighbours, points, realmList, realmPower, ruler, titanRate, vassals, type Realm, type State } from '../src/dynasty/core.ts';
import { callCoalition, coalitionBlock, coalitionList, coalitionOffer } from '../src/dynasty/actions.ts';
import { problems } from '../src/dynasty/check.ts';
import { blocRatio, charter, crownReach, dues, grantCharter, mergeBlock, overReach, riseUp, splitBloc, splitCost, startMerge, crownTick } from '../src/dynasty/compact.ts';
import { wingPrice, yieldOf } from '../src/dynasty/economy.ts';
import { choose, viewEvent } from '../src/dynasty/events.ts';
import { buildWings, makeFleet, newState } from '../src/dynasty/gen.ts';
import { migrate } from '../src/dynasty/migrate.ts';
import { opinion, remember } from '../src/dynasty/people.ts';
import { share } from '../src/dynasty/politics.ts';
import { setToll, strangers, survey, tradeIncome } from '../src/dynasty/trade.ts';
import { TRIBUTE, fealty, submit } from '../src/dynasty/vassals.ts';
import { startWar } from '../src/dynasty/war.ts';
import { battleResult, createBattle } from '../src/battle/sim/scenario.ts';
import { DT, step } from '../src/battle/sim/step.ts';
import { WING_COST, WING_SIZE } from '../src/dynasty/core.ts';

/** A game where n neighbours have knelt to the player. */
function crownOf(seed: number, n: number): { s: State; r: Realm; vs: Realm[] } {
  const s = newState({ seed, size: 'large' }), r = me(s);
  while (vassals(s, r.id).length < n) {
    const v = [r.id, ...vassals(s, r.id).map(x => x.id)].flatMap(id => neighbours(s, id)).map(id => s.realms[id]).find(x => x.alive && !x.reaver && !x.liege && x.id !== r.id)!;
    submit(s, v, r, false);
  }
  s.events = [];
  return { s, r, vs: vassals(s, r.id) };
}
const bond = (s: State, r: Realm, v: Realm, n = 90) => remember(s, ruler(s, v), ruler(s, r), n, 'test', 50, true);

test('every oath past the reach of the crown makes all vassals less loyal', () => {
  const { s, r, vs } = crownOf(5, 2), cap = crownReach(s, r), before = fealty(s, vs[0]);
  assert.ok(cap >= 3 && cap <= 8, `reach ${cap}`); assert.equal(overReach(s, r), 0);
  const more = crownOf(5, cap + 2);
  assert.equal(overReach(more.s, more.r), 2);
  assert.ok(fealty(more.s, more.s.realms[vs[0].id]) <= before - 14);
});
test('a strong vassal holds tribute back', () => {
  const { s, r, vs: [v] } = crownOf(5, 1);
  s.fleets = s.fleets.filter(f => f.realm !== r.id && f.realm !== v.id);
  makeFleet(s, r.id, r.seat, buildWings('balanced', 2000)); makeFleet(s, v.id, v.seat, buildWings('balanced', 300));
  assert.equal(dues(s, v), TRIBUTE[1]);
  makeFleet(s, v.id, v.seat, buildWings('balanced', 1500));
  assert.ok(dues(s, v) < TRIBUTE[1] * 0.75);
});
test('a vassal can be drawn into the realm, slowly, and brings land and ships', () => {
  const touching = (g: { s: State; r: Realm }) => vassals(g.s, g.r.id).find(x => held(g.s, x.id).some(y => near(g.s, y.id).some(n => g.s.systems[n].owner === g.r.id)));
  let g = crownOf(1, 3);
  for (let k = 2; !touching(g); k++) g = crownOf(k, 3);
  const { s, r } = g, v = touching(g)!;
  assert.match(mergeBlock(s, v), /too short/);
  const { fleets } = s; s.fleets = fleets.filter(f => f.realm !== v.id);
  v.oath!.since = s.day - 5 * YEAR; for (const x of vassals(s, r.id)) bond(s, r, x, 120);
  assert.equal(startMerge(s, v), '');
  const lands = held(s, v.id).length, had = held(s, r.id).length;
  makeFleet(s, v.id, v.seat, buildWings('balanced', 1200));
  const ships = realmPower(s, r.id);
  let n = 0;
  while (v.alive && n++ < 60) { r.credits = 1000; crownTick(s, r, false); }
  assert.ok(n > 10 && n < 40, `${n} steps, ${v.oath?.merge}, loyalty ${v.alive ? fealty(s, v) : ''}`);
  assert.equal(held(s, r.id).length, had + lands); assert.ok(realmPower(s, r.id) > ships + 800);
  assert.ok(!v.alive && r.lords[v.ruler]);
  assert.deepEqual(problems(s), []);
});
test('unhappy vassals find each other, demand together, and rise together', () => {
  for (const pickOne of [0, 1, 2]) {
    const { s, r, vs } = crownOf(12, 5);
    for (const v of vs) { bond(s, r, v, -60); makeFleet(s, v.id, v.seat, buildWings('balanced', 900)); }
    let n = 0;
    while (!s.events.some(e => e.kind === 'blocAsk') && n++ < 80) { crownTick(s, r, false); if (r.bloc) assert.ok(viewEvent(s, { id: 0, kind: 'blocNew', day: s.day, d: { leader: r.bloc.leader } } as never)); }
    assert.ok(r.bloc && r.bloc.members.length >= 2 && blocRatio(s, r) > 0.4, `after ${n}`);
    const ids = r.bloc.members.slice(), lead = r.bloc.leader;
    r.credits = splitCost(s, r) + 5;
    const e = s.events.find(q => q.kind === 'blocAsk')!;
    assert.equal(viewEvent(s, e)!.opts.length, 3);
    choose(s, e, pickOne);
    if (pickOne === 0) { assert.ok(charter(s, r.id) > 0 && !r.bloc); assert.ok(ids.every(id => s.realms[id].oath!.tax === 0)); assert.match(mergeBlock(s, s.realms[ids[0]]), /charter/); }
    if (pickOne === 1) assert.ok(!r.bloc?.members.includes(lead) && r.credits < 10);
    if (pickOne === 2) for (const id of ids) assert.ok(!s.realms[id].liege && hostile(s, id, r.id));
    assert.deepEqual(problems(s), []);
  }
});
/** A gated crossing of the player's with roads of others through it. */
function gated(): { s: State; r: Realm } {
  for (let seed = 1; seed < 60; seed++) {
    const s = newState({ seed, size: 'large' }), r = me(s);
    for (const y of s.systems) if (y.owner > 0 && !s.realms[y.owner].reaver && y.id % 2) y.port = 1;
    for (const y of held(s, r.id)) { y.bastion = 4; y.garr = 999; }
    survey(s);
    if (strangers(s, r.id).length >= 3) return { s, r };
  }
  throw new Error('no crossing');
}
test('gates: open, toll and shut each have their price', () => {
  const { s, r } = gated();
  const angry = () => Object.keys(s.trade.grudge).filter(k => k.endsWith(`:${r.id}`) && s.trade.grudge[k] > 0);
  assert.equal(s.trade.toll[r.id] ?? 0, 0); assert.equal(angry().length, 0);
  const open = tradeIncome(s, r.id);
  setToll(s, r, 1);
  assert.ok(tradeIncome(s, r.id) >= open - 0.01);
  setToll(s, r, 2);
  assert.ok(angry().length >= 1, 'nobody minds');
  const x = s.realms[Number(angry()[0].split(':')[0])], shut = opinion(s, ruler(s, x), ruler(s, r));
  setToll(s, r, 0);
  assert.ok(opinion(s, ruler(s, x), ruler(s, r)) > shut);
  assert.deepEqual(problems(s), []);
});
test('one joined-up realm is worth more per world than the same land in pieces', () => {
  const s = newState({ seed: 9, size: 'large' }), r = me(s), y = s.systems[r.seat], was = yieldOf(s, y);
  for (let i = 0; held(s, r.id).length < 14 && i < 20; i++) for (const q of held(s, r.id)) for (const n of near(s, q.id)) if (!Object.values(s.realms).some(x => x.seat === n)) s.systems[n].owner = r.id;
  survey(s);
  const now = yieldOf(s, y), m = s.trade.market[r.id];
  s.trade.market[r.id] = 0;
  assert.ok(m > 0.05 && now > yieldOf(s, y) * 1.04 && was > 0);
});
test('three houses cut off by the same gates ask for them to be opened', () => {
  const { s, r } = gated();
  r.toll = 2;
  const others = realmList(s).filter(x => x.id !== r.id && !x.liege).slice(0, 3);
  s.league = { target: r.id, leader: others[0].id, members: others.map(o => o.id), since: s.day, why: 'lanes' };
  const v = viewEvent(s, { id: 0, kind: 'lanesAsk', day: s.day, d: { leader: others[0].id } } as never)!;
  assert.equal(v.opts.length, 3);
  v.opts[1].go();
  assert.ok(!s.league && r.toll === 1);
});
test('the player can call a coalition, and all of it marches', () => {
  let done = 0;
  for (let seed = 1; seed < 12 && !done; seed++) {
    const s = newState({ seed, size: 'large' }), r = me(s), t = realmList(s).find(x => x.id !== r.id && !x.liege && neighbours(s, r.id).includes(x.id))!;
    assert.ok(coalitionBlock(s, t) === '' || coalitionBlock(s, t).length > 5);
    for (const x of coalitionList(s, t)) { remember(s, ruler(s, x), ruler(s, t), -80, 'test', 50, true); bond(s, r, x, 60); }
    if (coalitionBlock(s, t)) continue;
    const yes = coalitionList(s, t).filter(x => coalitionOffer(s, x, t).ok).map(x => x.id);
    assert.equal(callCoalition(s, t), '');
    assert.equal(s.league!.leader, r.id);
    startWar(s, r.id, t.id, { kind: 'league' });
    for (const id of yes) assert.ok(hostile(s, id, t.id), s.realms[id].name);
    assert.ok(share(s, t.id) > 0); done++;
    assert.deepEqual(problems(s), []);
  }
  assert.ok(done);
});
test('titans: dearer with each one, and no longer unbeatable behind tenders', () => {
  const s = newState({ seed: 3 }), r = me(s), first = wingPrice(s, r, 6).alloy;
  const g = [0, 0, 0, 0, 0, 0, 4, 0, 0, 0];
  makeFleet(s, r.id, r.seat, g);
  assert.ok(Math.abs(wingPrice(s, r, 6).alloy / first - titanRate(4)) < 0.02);
  let won = 0;
  for (const seed of [1, 2, 3, 4]) {
    const a = WING_SIZE.map((n, c) => (c === 6 ? 5 * n : c === 9 ? Math.round(400 / WING_COST[9]) * n : 0)), b = buildWings(seed % 2 ? 'balanced' : 'swarm', points(a)).map((m, c) => m * (WING_SIZE[c] || 0));
    const w = createBattle({ ships: [a, b], deployments: ['line', 'line'], power: [1, 1], steady: [0, 0], seed, auto: true });
    for (let i = 0; i < 480 / DT && w.winner < 0; i++) step(w);
    won += battleResult(w).winner === 0 ? 1 : 0;
  }
  assert.ok(won <= 2, `titans won ${won} of 4`);
});
test('a version 4 save loads with lanes, dues and no compacts', () => {
  const { s, r, vs } = crownOf(5, 2), old = JSON.parse(JSON.stringify(s));
  old.v = 4; delete old.trade;
  for (const x of Object.values(old.realms) as Record<string, unknown>[]) { delete x.bloc; delete x.toll; if (x.oath) { const o = x.oath as Record<string, unknown>; delete o.since; delete o.merge; delete o.dues; } }
  const m = migrate(old)!;
  assert.equal(m.v, 6); assert.ok(m.trade.routes.length > 0); assert.ok(m.realms[vs[0].id].oath!.dues > 0);
  assert.deepEqual(problems(m), []); assert.equal(m.realms[r.id].toll, 0);
});
test('riseUp and splitBloc leave a sound state when the leader is already gone', () => {
  const { s, r, vs } = crownOf(12, 4);
  r.bloc = { leader: vs[0].id, members: vs.map(v => v.id), heat: 50, since: s.day, asked: 0 };
  r.credits = 9999; splitBloc(s, r); assert.deepEqual(problems(s), []);
  riseUp(s, r); assert.deepEqual(problems(s), []);
  grantCharter(s, r);
});
