// The order of things: vassals of vassals, institutions, governors, claims, teaching and deals.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { YEAR, adult, age, crown, direct, governed, grasp, grip, held, me, neighbours, rank, reachOf, realmList, ruler, serves, under, vassals, type Realm, type State } from '../src/dynasty/core.ts';
import { problems } from '../src/dynasty/check.ts';
import { claimOn, claimants, hosted, moveTo, promiseOffer, shelterOffer, throneCost } from '../src/dynasty/claims.ts';
import { buyLand, buyOffer, hasDeal, landPrice, signGuard, signTrade, tradeOffer, urge } from '../src/dynasty/deals.ts';
import { newState } from '../src/dynasty/gen.ts';
import { found, foundCost, grows, lawTick, level, shake } from '../src/dynasty/law.ts';
import { children, kill, makeChar, remember } from '../src/dynasty/people.ts';
import { appoint, declare, share } from '../src/dynasty/politics.ts';
import { limit, schoolTick, teacher, teachers } from '../src/dynasty/school.ts';
import { tick } from '../src/dynasty/sim.ts';
import { DEEPEST, patrons, place, bind, fealty, holdMax } from '../src/dynasty/vassals.ts';
import { makePeace, noTerms, startWar } from '../src/dynasty/war.ts';

const world = (seed = 5) => { const s = newState({ seed, size: 'small' }); s.events = []; s.wars = []; return s; };
const others = (s: State) => realmList(s).filter(r => r.id !== s.player && !r.liege);
const like = (s: State, a: Realm, b: Realm, v: number) => remember(s, ruler(s, a), ruler(s, b), v, 'test', 50);

test('a vassal who wins a war gets a vassal of its own, and the tree ends there', () => {
  const s = world(), p = me(s), [rook, warden, third] = others(s);
  bind(s, warden, p); bind(s, rook, warden);
  assert.equal(rook.liege, warden.id); assert.equal(warden.liege, p.id);
  assert.equal(crown(s, rook.id), p.id); assert.equal(rank(s, rook.id), 2); assert.ok(serves(s, rook.id, p.id));
  assert.equal(under(s, p.id).length, 2);
  // The lowest tier holds nobody: an oath sworn to it goes up until somebody has room.
  assert.equal(holdMax(s, rook), 0);
  bind(s, third, rook);
  assert.equal(third.liege, p.id);
  assert.ok(realmList(s).every(r => rank(s, r.id) <= DEEPEST));
  assert.deepEqual(problems(s), []);
});
test('a crown can hand a vassal to another vassal, which frees an oath', () => {
  const s = world(), p = me(s), a = others(s).find(r => neighbours(s, r.id).some(n => n !== p.id && !s.realms[n].reaver))!, b = s.realms[neighbours(s, a.id).find(n => n !== p.id && !s.realms[n].reaver)!];
  bind(s, a, p); bind(s, b, p);
  s.fleets = s.fleets.filter(f => f.realm !== b.id);
  assert.ok(patrons(s, b).includes(a)); assert.ok(!patrons(s, a).includes(b));
  place(s, b, a);
  assert.equal(b.liege, a.id); assert.equal(vassals(s, p.id).length, 1); assert.equal(under(s, p.id).length, 2);
  assert.deepEqual(problems(s), []);
});
test('swallow a crown and its vassals stop listening, unless they fit', () => {
  const s = world(), p = me(s), [big, a, b, c] = others(s);
  for (const v of [a, b, c]) bind(s, v, big);
  for (const v of [a, b, c]) like(s, v, big, -90);
  like(s, a, big, 200);
  bind(s, big, p);
  assert.equal(a.liege, big.id, 'the most loyal one stays');
  assert.equal(vassals(s, big.id).length, holdMax(s, big));
  assert.ok([b, c].every(v => !v.liege), 'the others are free');
  assert.ok(realmList(s).every(r => rank(s, r.id) <= DEEPEST));
  assert.deepEqual(problems(s), []);
});
test('a sub-vassal pays its liege, and part of it comes up to you', () => {
  const s = world(), p = me(s), [rook, warden] = others(s);
  bind(s, warden, p); bind(s, rook, warden);
  assert.ok(share(s, p.id) > (held(s, p.id).length + held(s, warden.id).length * 0.75) / s.systems.length - 1e-9);
  for (let i = 0; i < 40; i++) { s.events = []; tick(s); }
  assert.deepEqual(problems(s), []);
});
test('institutions grow with content vassals, make everybody more loyal, and can be shaken', () => {
  const s = world(), p = me(s), [a, b] = others(s);
  assert.equal(grows(s, p), 0);
  bind(s, a, p); bind(s, b, p); like(s, a, p, 60); like(s, b, p, 60);
  const calm = grows(s, p);
  assert.ok(calm > 1);
  like(s, b, p, -300);
  assert.ok(grows(s, p) < calm);
  like(s, b, p, 300);
  const was = fealty(s, a), room = holdMax(s, a);
  p.law = { level: 0, grow: 0 };
  assert.ok(found(s, p));
  for (let i = 0; i < 80; i++) lawTick(s, p, false);
  assert.equal(p.law!.grow, 100);
  p.credits = foundCost(p);
  assert.equal(found(s, p), '');
  assert.equal(level(p), 1); assert.equal(p.credits, 0);
  assert.equal(fealty(s, a), was + 7); assert.ok(holdMax(s, a) > room);
  shake(s, p, 30);
  assert.equal(level(p), 0);
});
test('governors past what you can watch cost tax, and worlds past your grip find one alone', () => {
  const s = world(7), p = me(s);
  for (const y of s.systems) if (!y.owner && held(s, p.id).length < 16) { y.owner = p.id; y.lord = 0; }
  assert.ok(direct(s, p.id).length > grip(s, p));
  let n = 0;
  while (n < 40 && appoint(s, p)) n++;
  assert.ok(n > 0 && direct(s, p.id).length <= grip(s, p));
  const most = Math.max(...Object.keys(p.lords).map(id => s.systems.filter(y => y.lord === Number(id)).length));
  assert.ok(most <= 3, `${most} worlds in one hand`);
  assert.equal(grasp(s, p) < 1, governed(s, p.id) > reachOf(s, p));
  assert.deepEqual(problems(s), []);
});
test('somebody pushed aside takes shelter, and you can win them their throne as a client state', () => {
  const s = world(), p = me(s), foe = s.realms[neighbours(s, p.id)[0]] ?? others(s)[0];
  const list = claimants(s, foe.id);
  assert.ok(list.length, 'somebody was born to that chair');
  const c = list[0];
  if (!adult(s, c)) c.born = s.day - 25 * YEAR;
  remember(s, c, ruler(s, p), 80, 'test', 50);
  p.credits = 200;
  assert.equal(shelterOffer(s, c, foe.id).ok, true);
  moveTo(s, c, p);
  assert.ok(hosted(s, p.id).some(h => h.c.id === c.id && h.realm.id === foe.id));
  assert.ok(promiseOffer(s, c, p, 0).ok);
  const w = declare(s, p.id, foe.id, { kind: 'throne', who: c.id, oath: 0 })!;
  assert.ok(w);
  assert.ok(throneCost(s, w.goal, foe.id, c.id) < throneCost(s, w.goal, foe.id, ruler(s, p).id), 'a claim makes the chair cheap');
  const old = ruler(s, foe);
  makePeace(s, w, p.id, foe.id, { ...noTerms(), install: c.id });
  assert.equal(foe.ruler, c.id); assert.equal(foe.liege, p.id);
  assert.equal(foe.oath!.tax, 0); assert.equal(foe.oath!.duty, 1); assert.equal(foe.oath!.wars, true);
  assert.ok(claimOn(old, foe.id)?.strong, 'the one thrown out wants it back');
  assert.deepEqual(problems(s), []);
});
test('when a ruler dies, the one passed over keeps a claim', () => {
  const s = world(9);
  const r = others(s).find(x => children(s, ruler(s, x)).filter(k => !k.died).length > 1);
  if (!r) return;
  const boss = ruler(s, r), kids = children(s, boss).filter(k => !k.died).sort((a, b) => a.born - b.born);
  r.heir = kids[1].id;
  kill(s, boss, 'test');
  if (r.ruler === kids[1].id) assert.ok(claimOn(kids[0], r.id)?.strong);
  else assert.ok(claimants(s, r.id).length);
});
test('a pupil learns from a good teacher up to a limit', () => {
  const s = world(), p = me(s), kid = makeChar(s, { dyn: p.dyn, realm: p.id, years: 10 }), m = makeChar(s, { dyn: p.dyn, realm: p.id, years: 45 });
  kid.skills.command = 1; kid.focus = 'command'; m.skills.command = 6;
  assert.ok(teachers(s, kid).includes(m));
  kid.mentor = m.id;
  assert.equal(teacher(s, kid), m);
  assert.equal(limit(s, kid, m), 7);
  const t0 = s.day;
  for (; s.day < t0 + 20 * YEAR; s.day++) schoolTick(s);
  assert.ok(kid.skills.command > 1 && kid.skills.command <= 7, `learned up to ${kid.skills.command}`);
  assert.ok(age(s, kid) >= 29);
});
test('deals: treaty, guarantee, land and a vassal sent to war', () => {
  const s = world(), p = me(s), foe = s.realms[neighbours(s, p.id)[0]];
  like(s, foe, p, 150);
  assert.ok(tradeOffer(s, foe).ok, JSON.stringify(tradeOffer(s, foe)));
  signTrade(s, foe);
  assert.ok(hasDeal(s, 'trade', foe.id, p.id)); assert.equal(tradeOffer(s, foe).ok, false);
  const far = others(s).find(r => r !== foe)!;
  signGuard(s, far); s.autopilot = true;
  const w = startWar(s, foe.id, far.id, { kind: 'fealty' })!;
  assert.ok(w.def.includes(p.id), 'the guarantee holds');
  assert.equal(hasDeal(s, 'trade', foe.id, p.id), false);
  s.wars = [];
  const y = s.systems.find(q => q.owner === foe.id && buyOffer(s, q.id).block === '' || (q.owner === foe.id && /Needs/.test(buyOffer(s, q.id).block)));
  if (y) { p.credits = 2000; const n = held(s, p.id).length, was = foe.credits, price = landPrice(y); buyLand(s, y.id); assert.equal(held(s, p.id).length, n + 1); assert.equal(foe.credits, was + price); }
  bind(s, far, p);
  const t = neighbours(s, far.id).map(id => s.realms[id]).find(r => r && crown(s, r.id) !== p.id);
  if (t) { assert.ok(urge(s, far, t)); assert.ok(s.wars.some(x => x.att[0] === far.id && !x.att.includes(p.id))); }
  assert.deepEqual(problems(s), []);
});
