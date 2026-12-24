// Pacts need a reason and there are few of them, a crown's word binds its vassals, and every world has its own switch.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { YEAR, direct, me, neighbours, pact, realmList, ruler, warBetween, type Realm, type State } from '../src/dynasty/core.ts';
import { pactOffer, swearPact } from '../src/dynasty/actions.ts';
import { problems } from '../src/dynasty/check.ts';
import { urgeOffer } from '../src/dynasty/deals.ts';
import { newState } from '../src/dynasty/gen.ts';
import { PACTS, callOff, offLimits, ownWars, pactHolds, pactsOf, raids, toggleSpare } from '../src/dynasty/pacts.ts';
import { remember } from '../src/dynasty/people.ts';
import { warWish } from '../src/dynasty/politics.ts';
import { tick } from '../src/dynasty/sim.ts';
import { bind } from '../src/dynasty/vassals.ts';
import { startWar } from '../src/dynasty/war.ts';
import { nextStep, purpose, selfBuilt } from '../src/dynasty/worlds.ts';

const world = (seed = 5) => { const s = newState({ seed, size: 'small' }); s.events = []; s.wars = []; s.pacts = []; s.league = null; return s; };
const others = (s: State) => realmList(s).filter(r => r.id !== s.player && !r.liege);
const like = (s: State, a: Realm, b: Realm, v: number) => remember(s, ruler(s, a), ruler(s, b), v, 'test', 50);

test('a pact needs more than gifts, and nobody keeps more than two', () => {
  const s = world(), p = me(s), list = others(s);
  for (const r of list) like(s, r, p, 80);
  let sworn = 0;
  for (const r of list) if (pactOffer(s, r).ok) { swearPact(s, r); sworn++; }
  assert.ok(sworn <= PACTS); assert.equal(pactsOf(s, p.id).length, sworn);
  s.pacts = list.slice(0, 3).map(r => [p.id, r.id]);
  assert.match(pactOffer(s, list[3]).block, /pacts already/);
  // One war after the other costs the friends you have.
  const before = pactHolds(s, list[0]);
  p.began = [s.day - 10, s.day - 20, s.day - 30];
  assert.equal(raids(s, p), 3); assert.ok(pactHolds(s, list[0]) <= before - 20);
  // And in the end they leave by themselves, without being asked.
  for (const r of list) for (const c of Object.values(s.chars)) if (c.realm === r.id) c.mem = [];
  for (const r of list) like(s, r, p, -60);
  for (let i = 0; i < 12 * YEAR && pactsOf(s, p.id).length; i++) { for (const r of list) if (r.alive) like(s, r, p, -5); tick(s); s.events = []; s.wars = []; }
  assert.equal(pactsOf(s, p.id).length, 0);
});
test('vassals leave the friends of their crown alone', () => {
  const s = world(), p = me(s), v = others(s).find(r => neighbours(s, r.id).some(n => n !== p.id && !s.realms[n].reaver))!, t = s.realms[neighbours(s, v.id).find(n => n !== p.id && !s.realms[n].reaver)!];
  bind(s, v, p); v.oath!.wars = true;
  assert.ok(!offLimits(s, v, t)); assert.ok(warWish(s, v, t) > -99);
  // Off limits by word alone, both ways once there is a pact.
  toggleSpare(s, t.id); assert.equal(warWish(s, v, t), -99); toggleSpare(s, t.id);
  startWar(s, v.id, t.id, { kind: 'fealty' }); assert.ok(warBetween(s, v.id, t.id)); assert.equal(ownWars(s, v).length, 1);
  swearPact(s, t);
  assert.ok(!warBetween(s, v.id, t.id)); assert.ok(pact(s, p.id, t.id));
  assert.equal(warWish(s, v, t), -99); assert.equal(warWish(s, t, v), -99);
  assert.match(urgeOffer(s, v, t).block, /word/);
  assert.deepEqual(problems(s), []);
});
test('a crown can call a vassal off', () => {
  const s = world(), p = me(s), [v, t] = others(s);
  bind(s, v, p);
  startWar(s, v.id, t.id, { kind: 'fealty' });
  assert.equal(callOff(s, v), 1); assert.ok(!warBetween(s, v.id, t.id));
});
test('a friend of both sides comes for the one who was attacked', () => {
  const s = world(), p = me(s), [t, f] = others(s);
  s.pacts = [[p.id, f.id], [t.id, f.id]]; like(s, f, t, 40);
  startWar(s, p.id, t.id, { kind: 'fealty' });
  assert.ok(warBetween(s, p.id, f.id)); assert.ok(!pact(s, p.id, f.id));
});
test('every world has its own switch, and the one for the realm is only the default', () => {
  const s = world(), p = me(s), list = direct(s, p.id).filter(y => nextStep(s, y, purpose(s, y)));
  s.day += 0; p.autoBuild = { worlds: false, ships: false };
  for (const y of s.systems) y.job = null;
  const y = list[0];
  assert.ok(!selfBuilt(s, y)); y.auto = true; assert.ok(selfBuilt(s, y)); assert.ok(list.slice(1).every(q => !selfBuilt(s, q)));
  p.alloy = 400; p.credits = 400;
  for (let i = 0; i < 8; i++) { tick(s); s.events = []; }
  assert.ok(y.job); assert.ok(list.slice(1).every(q => !q.job));
  p.autoBuild.worlds = true; y.job = null; y.auto = false; p.alloy = 400; p.credits = 400;
  for (let i = 0; i < 8; i++) { tick(s); s.events = []; }
  assert.ok(!y.job); if (list.length > 1) assert.ok(list.slice(1).some(q => q.job));
});
