// Peoples and the houses they look up to, worlds that hold out, and the war on the ground.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { YEAR, held, me, realmList, type Fleet, type Realm, type State, type Sys } from '../src/dynasty/core.ts';
import { problems } from '../src/dynasty/check.ts';
import { PEOPLES, WAYS, bond, closeness, cultOf, cultureTick, floorOf, headTick, isHead, realmCult, turnYears } from '../src/dynasty/culture.ts';
import { newState } from '../src/dynasty/gen.ts';
import { ARMS, HEX, NEXT, RIM, SEAT, at, digIn, endLand, fields, groundTick, holdout, orbitOf, orderReg, pullOut, sendTroops, station, train } from '../src/dynasty/ground.ts';
import { migrate } from '../src/dynasty/migrate.ts';
import { simmering } from '../src/dynasty/order.ts';
import { tick } from '../src/dynasty/sim.ts';
import { give, siegeTick, startWar } from '../src/dynasty/war.ts';

const world = (seed = 5) => { const s = newState({ seed, size: 'small' }); s.events = []; s.wars = []; s.pacts = []; s.league = null; s.day = 80 * YEAR; return s; };
const mine = (s: State): Sys => held(s, s.player).find(y => y.id !== me(s).seat && !y.lord)!;
const people = (s: State, near: 0 | 1 | 2) => Object.keys(PEOPLES).find(k => closeness(k, realmCult(s, me(s))) === near)!;
/** The player above the capital of another house, with nobody else around. */
function siege(seed = 5): { s: State; r: Realm; d: Realm; y: Sys; f: Fleet } {
  const s = world(seed), r = me(s), d = realmList(s).find(x => x.id !== r.id)!, y = s.systems[d.seat], f = s.fleets.find(x => x.realm === r.id)!;
  startWar(s, r.id, d.id, { kind: 'claim', sys: y.id }); s.events = [];
  s.fleets = [f]; f.sys = y.id; f.path = []; f.post = -1; f.supply = 999; y.garr = 0; y.bastion = 1;
  y.lord = 0; for (const x of realmList(s)) { x.army = [0, 0, 0]; if (x !== r) x.alloy = 0; }
  return { s, r, d, y, f };
}
const below = (s: State, days: number, until = () => false) => { let n = 0; while (n < days && !until()) { s.day++; groundTick(s); n++; } return n; };

test('every world has a people, in patches, and houses belong to the one they live among', () => {
  for (const size of ['small', 'vast'] as const) {
    const s = newState({ seed: 3, size }), n = new Set(s.systems.map(cultOf)).size;
    assert.ok(n >= 4 && n <= Object.keys(PEOPLES).length);
    assert.ok(s.systems.every(y => y.cult)); assert.ok(held(s, s.player).every(y => bond(s, y) === 2));
    assert.ok(Object.keys(s.heads!).length >= 2);
  }
  // The same seed is the same galaxy, peoples included.
  assert.deepEqual(newState({ seed: 9 }).systems.map(y => y.cult), newState({ seed: 9 }).systems.map(y => y.cult));
});
test('your own people welcome you, strangers never quite settle until they change', () => {
  const s = world(), r = me(s), foe = realmList(s).find(x => x.id !== r.id)!, l = held(s, foe.id).filter(y => y.id !== foe.seat), a = l[0], b = held(s, realmList(s).find(x => x.id !== r.id && x !== foe && held(s, x.id).length > 1)!.id)[1];
  a.cult = people(s, 2); b.cult = people(s, 0);
  give(s, a.id, r.id); give(s, b.id, r.id);
  assert.ok(a.unrest! < b.unrest! * 0.6); assert.equal(floorOf(s, a), 0); assert.ok(floorOf(s, b) > 25);
  // Without a garrison strangers are close to rising where your own would not be.
  a.unrest = b.unrest = 35; a.garr = b.garr = 0; assert.ok(!simmering(s, a) && simmering(s, b));
  const calm = floorOf(s, b), years = turnYears(s, b);
  b.ways = 0; assert.ok(floorOf(s, b) < calm && turnYears(s, b) > years * 2);
  b.ways = 2; assert.ok(floorOf(s, b) > calm && turnYears(s, b) < years * 0.6);
  assert.ok(WAYS[2].cost > WAYS[1].cost);
  let n = 0; while (bond(s, b) < 2 && n < 40 * YEAR) { s.day++; cultureTick(s); n++; }
  assert.ok(n > 3 * YEAR && n < 14 * YEAR, `${n / YEAR} years`); assert.equal(floorOf(s, b), 0);
});
test('a people looks up to its strongest house, and the title can be taken', () => {
  const s = world(), r = me(s), c = realmCult(s, r);
  for (const y of s.systems) if (y.owner > 0 && y.owner !== r.id && y.cult === c) y.cult = people(s, 0);
  headTick(s, true); assert.ok(isHead(s, r));
  const o = realmList(s).find(x => x.id !== r.id && !x.liege)!; s.dyns[o.dyn].cult = c;
  for (const y of s.systems.filter(q => !q.owner).slice(0, 14)) { y.owner = o.id; y.cult = c; }
  headTick(s); assert.ok(!isHead(s, r) && isHead(s, o));
});
test('an open world falls in days, a capital goes on for years and then starves', () => {
  const { s, y, d } = siege(); const bad = problems(s);
  assert.ok(holdout(s, y)!.days > YEAR);
  y.extra = [...(y.extra ?? []), 'deep']; y.tier = { ...y.tier, deep: 3 }; assert.ok(holdout(s, y)!.days > 4 * YEAR);
  for (let i = 0; i < 100; i++) { s.day++; siegeTick(s); groundTick(s); }
  assert.ok(y.land && !y.occ && y.land.stock < y.land.full); assert.deepEqual(problems(s), bad);
  const n = below(s, 9 * YEAR, () => { siegeTick(s); return !!y.occ; });
  assert.equal(y.occ, s.player); assert.ok(n > 3 * YEAR); assert.ok(!y.land);
  const plain = held(s, d.id).find(q => q.id !== d.seat && q.bastion < 5)!;
  assert.equal(holdout(s, plain), null);
});
test('regiments take the seat field by field, much sooner than hunger does', () => {
  const { s, r, y, f } = siege();
  assert.ok(digIn(s, y, [f])); assert.equal(orbitOf(s, y), 1);
  r.army = [6, 2, 2]; assert.equal(sendTroops(s, r, y, [6, 2, 2]), 10); assert.equal(r.army.reduce((a, b) => a + b, 0), 0);
  const n = below(s, 3 * YEAR, () => !!y.occ);
  assert.equal(y.occ, r.id); assert.ok(n > 40 && n < YEAR * 2.5, `${n} days`);
  assert.ok(r.army.reduce((a, b) => a + b, 0) > 5);
});
test('a lost orbit cuts the army off, and a relieved world keeps its people', () => {
  const { s, r, y, f, d } = siege();
  station(s, d, y, 0, 1); d.army = [1, 0, 0]; assert.equal(station(s, d, y, 0, 1), '');
  digIn(s, y, [f]); assert.ok(!y.troops && y.land!.regs.some(u => u.k === 0));
  r.army = [2, 0, 0]; sendTroops(s, r, y, [2, 0, 0]); s.fleets = [];
  below(s, 60); assert.equal(y.land?.regs.filter(u => u.side === 1).length ?? 0, 0); assert.ok(!y.occ);
  below(s, 60); assert.ok(!y.land || y.land.coming.length); if (y.land) endLand(s, y);
  assert.ok(r.army.reduce((a, b) => a + b, 0) > 1.9);
});
test('orders: one field at a time, three to a field, and the way back needs a fleet', () => {
  const { s, r, y, f } = siege(), L = digIn(s, y, [f])!;
  L.hand = true; r.army = [5, 0, 0]; sendTroops(s, r, y, [5, 0, 0]); L.coming.forEach(c => { c.day = s.day; }); below(s, 1);
  const us = L.regs.filter(u => u.side === 1), empty = RIM.find(i => !at(L, i, 0).length)!;
  assert.equal(us.length, 5); assert.ok(orderReg(L, us[0], SEAT));
  assert.deepEqual(us.slice(0, 3).map(u => orderReg(L, u, empty)), ['', '', '']); assert.match(orderReg(L, us[3], empty), /room/);
  below(s, 12); assert.equal(at(L, empty, 1).length, 3); assert.equal(L.own[empty], 1);
  const hold = s.fleets; s.fleets = []; assert.match(pullOut(s, r, y), /orbit/); s.fleets = hold; assert.equal(pullOut(s, r, y), ''); assert.ok(r.army![0] > 4);
});
test('the ground shows what was built, and people do not die for strangers', () => {
  const s = world(), y = s.systems[realmList(s).find(r => r.id !== s.player)!.seat]; y.city = 3; y.works = 4;
  const m = fields(y); assert.equal(m.length, HEX.length); assert.equal(m[SEAT], 'seat'); assert.equal(m.filter(x => x === 'city').length, 3); assert.equal(m.filter(x => x === 'works').length, 4); assert.equal(NEXT[SEAT].length, 6);
  const own = holdout(s, y)!; y.cult = Object.keys(PEOPLES).find(k => !closeness(k, realmCult(s, s.realms[y.owner])))!;
  const strange = holdout(s, y)!; assert.ok(strange.days < own.days && strange.militia < own.militia);
});
test('training takes alloy, credits and time, and has a limit', () => {
  const s = world(), r = me(s); r.alloy = r.credits = 9999; r.army = [0, 0, 0];
  const a = r.alloy; assert.equal(train(s, r, 1), ''); assert.equal(r.alloy, a - ARMS[1].alloy); below(s, 40); assert.equal(r.army[1], 1);
  let n = 0; while (!train(s, r, 0)) n++; assert.ok(n < 30);
  const y = mine(s); below(s, 400); assert.equal(station(s, r, y, 0, 1), ''); assert.ok(holdout(s, y));
});
test('an older save gets its peoples', () => {
  const s = newState({ seed: 4, size: 'small' }); for (let i = 0; i < 200; i++) { s.events = []; s.battle = null; tick(s); }
  const old = JSON.parse(JSON.stringify(s)) as State; old.v = 7; delete old.heads; for (const y of old.systems) { delete y.cult; delete y.conv; } for (const d of Object.values(old.dyns)) delete d.cult;
  migrate(old); assert.equal(old.v, 8); assert.ok(old.systems.every(y => y.cult)); assert.ok(old.heads); assert.deepEqual(problems(old), []);
});
