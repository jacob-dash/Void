// Building on a world: districts, slots, the queue, calling off and replacing.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { direct, me, type State, type Sys } from '../src/dynasty/core.ts';
import { problems } from '../src/dynasty/check.ts';
import { newState } from '../src/dynasty/gen.ts';
import { grip } from '../src/dynasty/core.ts';
import { cancelBuild, buildCost, hasten, planned, queueAt, queueBlock, queueBuild, raze, cityNeeded, sites, sitesLater, slotGrid, swapBuild, used, waiting, worldTick } from '../src/dynasty/worlds.ts';

function world(): { s: State; y: Sys; z: Sys } {
  const s = newState({ seed: 5, size: 'small' }), r = me(s), [y, z] = direct(s, r.id).filter(q => q.id !== r.seat);
  for (const q of s.systems) { q.job = null; q.plan = ''; }
  for (const q of [y, z]) { q.bastion = 0; q.works = 1; q.hull = 0; q.city = 0; q.port = 0; q.depot = -1; q.extra = []; q.rich = 1; q.garr = 0; }
  r.alloy = r.credits = 1000; r.orders = [];
  return { s, y, z };
}
const days = (s: State, n: number) => { for (let i = 0; i < n; i++) { s.day++; worldTick(s); } };

test('districts take no slot, and a city opens one', () => {
  const { s, y } = world(), r = me(s);
  assert.equal(used(y), 0); assert.equal(sites(s, y), 2);
  for (const k of ['store', 'foundry'] as const) assert.equal(queueBuild(s, r, y, k), '');
  assert.equal(queueBlock(s, r, y, 'farm'), 'Every slot is taken');
  assert.equal(queueBuild(s, r, y, 'works'), '');
  assert.equal(queueBuild(s, r, y, 'city'), ''); assert.equal(sitesLater(s, y), 3);
  assert.equal(queueBuild(s, r, y, 'farm'), '');
  days(s, 200);
  assert.ok(!y.job && !y.queue); assert.equal(y.works, 2); assert.equal(y.city, 1); assert.equal(used(y), 3); assert.ok(cityNeeded(s, y));
  assert.deepEqual(problems(s), []);
});
test('things in line are paid for when they start, and wait for money', () => {
  const { s, y, z } = world(), r = me(s), a = buildCost(y, 'works', 1), b = buildCost(y, 'works', 2);
  assert.equal(queueBuild(s, r, y, 'works'), ''); assert.equal(queueBuild(s, r, y, 'works'), '');
  assert.equal(r.alloy, 1000 - a.alloy); assert.ok(b.alloy > a.alloy);
  r.alloy = 5; days(s, a.days);
  assert.equal(y.works, 2); assert.ok(!y.job); assert.ok(waiting(s));
  // A cheaper thing lined up later elsewhere does not jump ahead by itself.
  assert.equal(queueBuild(s, r, z, 'store'), ''); assert.ok(!z.job);
  r.alloy = 45; days(s, 2); assert.ok(!z.job && !y.job);
  r.alloy = b.alloy + 45; days(s, 2); assert.ok(y.job && z.job); assert.equal(r.alloy, 5);
});
test('calling off gives everything back, and drops what depended on it', () => {
  const { s, y } = world(), r = me(s);
  queueBuild(s, r, y, 'city'); queueBuild(s, r, y, 'clinic'); queueBuild(s, r, y, 'foundry'); queueBuild(s, r, y, 'store');
  assert.equal(planned(y, 'store'), 1);
  cancelBuild(s, r, y, -1);
  assert.equal(planned(y, 'city'), 0); assert.equal(planned(y, 'store'), 0); assert.equal(y.job!.kind, 'clinic');
  cancelBuild(s, r, y, 0); cancelBuild(s, r, y, -1);
  assert.equal(r.alloy, 1000); assert.equal(r.credits, 1000); assert.ok(!y.job && !y.queue);
  queueBuild(s, r, y, 'port'); queueBuild(s, r, y, 'works'); queueBuild(s, r, y, 'foundry');
  hasten(s, r, y, 1); assert.deepEqual(y.queue!.map(q => q.kind), ['foundry', 'works']);
});
test('a building stays in the slot it was put in, and can be replaced there', () => {
  const { s, y } = world(), r = me(s);
  y.city = 1;
  assert.equal(queueAt(s, r, y, 'clinic', 2), ''); assert.deepEqual(slotGrid(s, y), ['', '', 'clinic']);
  assert.equal(queueAt(s, r, y, 'store', 1), ''); days(s, 60);
  assert.deepEqual(slotGrid(s, y), ['', 'store', 'clinic']);
  assert.equal(swapBuild(s, r, y, 'store', 'farm'), ''); assert.deepEqual(slotGrid(s, y), ['', 'farm', 'clinic']); assert.equal(y.job!.kind, 'farm');
  days(s, 30); raze(y, 'clinic'); assert.deepEqual(slotGrid(s, y), ['', 'farm', '']);
  r.alloy = 0; assert.notEqual(swapBuild(s, r, y, 'farm', 'watch'), ''); assert.ok(y.extra!.includes('farm'));
});
test('the ground and the station in orbit fill up on their own', () => {
  const { s, y } = world(), r = me(s);
  for (const k of ['port', 'yard'] as const) assert.equal(queueAt(s, r, y, k, k === 'port' ? 1 : 0), '');
  assert.deepEqual(slotGrid(s, y, 'orbit'), ['yard', 'port']); assert.deepEqual(slotGrid(s, y), ['', '']);
  assert.equal(queueBlock(s, r, y, 'base'), 'Every slot is taken'); assert.equal(queueBlock(s, r, y, 'store'), '');
  assert.equal(queueBuild(s, r, y, 'hull'), ''); assert.equal(queueBuild(s, r, y, 'base'), '');
  days(s, 160); assert.equal(used(y, 'orbit'), 3); assert.ok(cityNeeded(s, y, 'hull'));
  assert.notEqual(swapBuild(s, r, y, 'yard', 'store'), '');
  assert.deepEqual(problems(s), []);
});
test('three magistrates help you rule, a fourth does not', () => {
  const { s } = world(), r = me(s), l = direct(s, r.id), n = grip(s, r);
  l.slice(0, 4).forEach(y => { y.extra = ['court']; });
  assert.equal(grip(s, r), n + Math.min(3, l.length));
});
