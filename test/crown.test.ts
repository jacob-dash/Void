// Rebuilding a lost fleet, vassals and their oaths, and rulers who fight by temperament.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { YEAR, allied, crown, fleetPower, held, hostile, jumps, me, near, points, realmList, ruler, vassals, type Realm, type State, type Trait } from '../src/dynasty/core.ts';
import { problems } from '../src/dynasty/check.ts';
import { bookCost, lostWings, orderWings, wingBlock, wingPrice } from '../src/dynasty/economy.ts';
import { choose, viewEvent } from '../src/dynasty/events.ts';
import { buildWings, makeFleet, newState } from '../src/dynasty/gen.ts';
import { grant, lordCandidates, fleetAI } from '../src/dynasty/politics.ts';
import { migrate } from '../src/dynasty/migrate.ts';
import { nature, sitsAt } from '../src/dynasty/minds.ts';
import { tick } from '../src/dynasty/sim.ts';
import { answers, breakAway, cede, easeOath, fealty, makeVassal, sendShips, submit } from '../src/dynasty/vassals.ts';
import { autoResolve, finishBattle, kneel, makePeace, noTerms, spoils, startWar } from '../src/dynasty/war.ts';
import { garrCap } from '../src/dynasty/worlds.ts';

/** Days go by; every question is answered with the first open choice, every battle by the captains. */
function run(s: State, days: number, each: () => void = () => {}): void {
  for (let i = 0; i < days; i++) {
    let guard = 0;
    while (s.events.length && guard++ < 50) { const e = s.events[0], v = viewEvent(s, e); choose(s, e, v ? v.opts.findIndex(o => !o.off) : 0); }
    if (s.battle) finishBattle(s, s.battle, autoResolve(s, s.battle));
    each();
    tick(s);
  }
}
const strength = (s: State, r: number) => s.fleets.reduce((n, f) => n + (f.realm === r ? points(f.ships) : 0), 0);
/** One of the player's worlds handed to a relative or officer, as a vassal. */
function vassal(s: State): Realm {
  const r = me(s), y = held(s, r.id).find(q => q.id !== r.seat && !q.lord)!, c = lordCandidates(s, r).find(x => !r.lords[x.id])!;
  grant(s, r, y.id, c.id);
  return makeVassal(s, c.id)!;
}

test('a lost fleet comes back from one order, without a shipyard or spare people if need be', () => {
  for (const bare of [false, true]) {
    const s = newState({ seed: 11, size: 'large' }), r = me(s);
    run(s, 2);
    const was = strength(s, r.id), wings = s.fleets.filter(f => f.realm === r.id).reduce((n, f) => n + f.wings.reduce((a, b) => a + b, 0), 0);
    s.fleets = s.fleets.filter(f => f.realm !== r.id);
    s.station.people = s.station.people.filter(p => !p.fleet);
    if (bare) { const h = s.systems[r.seat]; h.extra = h.extra!.filter(k => k !== 'yard'); s.station.people.length = 5; }
    const lost = lostWings(s, r);
    assert.equal(lost.reduce((a, b) => a + b, 0), wings);
    assert.ok(bookCost(s, r, lost).alloy > r.alloy);
    orderWings(r, lost);
    assert.equal(lostWings(s, r).reduce((a, b) => a + b, 0), 0);
    let day = 0;
    while (r.orders.length + r.queue.length && day < 900) { run(s, 1); day++; }
    console.log(bare ? 'no yard, five people:' : 'normal:', `${Math.round(was)} strength ordered again, done after ${day} days`);
    assert.ok(strength(s, r.id) > was * 0.9, `${strength(s, r.id)} of ${was} after ${day} days`);
    assert.ok(day < (bare ? 800 : 400), `took ${day} days`);
    assert.deepEqual(problems(s), []);
  }
});
test('no new game starts with a lord on a world that is not ours', () => {
  for (const size of ['small', 'large'] as const) for (let seed = 1; seed <= 60; seed++) {
    const s = newState({ seed, size });
    assert.deepEqual(problems(s), [], `${size} ${seed}`);
    assert.equal(held(s, s.player).length, 6, `${size} ${seed}`);
  }
});
test('only money can hold a wing up', () => {
  const s = newState({ seed: 11, size: 'small' }), r = me(s);
  { const h = s.systems[r.seat]; h.extra = h.extra!.filter(k => k !== 'yard'); } s.station.people.length = 3;
  r.alloy = r.credits = 500;
  assert.equal(wingBlock(s, r, 5), '');
  assert.ok(wingPrice(s, r, 1).credits > 0);
});
test('a vassal is a realm of its own under your crown', () => {
  const s = newState({ seed: 5, size: 'small' }), r = me(s), v = vassal(s);
  assert.equal(v.liege, r.id); assert.ok(v.oath && !v.oath.wars); assert.ok(v.color !== r.color && v.name !== r.name);
  assert.ok(allied(s, v.id, r.id) && crown(s, v.id) === r.id && ruler(s, v).realm === v.id);
  assert.equal(r.color, s.realms[s.player].color);
  assert.ok(strength(s, v.id) > 150);
  assert.deepEqual(problems(s), []);
  const wall = held(s, v.id).length, y = held(s, r.id).find(q => q.id !== r.seat && !q.lord)!;
  cede(s, y.id, v);
  assert.equal(held(s, v.id).length, wall + 1);
  const at = strength(s, v.id);
  run(s, 6 * YEAR);
  if (v.alive && v.liege) assert.ok(strength(s, v.id) !== at || held(s, v.id).some(q => q.works || q.bastion || q.port));
  assert.deepEqual(problems(s), []);
});
test('a relative on a world of their own keeps the family name and does not repaint it', () => {
  const s = newState({ seed: 7, size: 'large' }), r = me(s), c = lordCandidates(s, r).find(x => x.dyn === r.dyn && !r.lords[x.id])!, y = held(s, r.id).find(q => q.id !== r.seat && !q.lord)!, color = s.dyns[r.dyn].color;
  assert.ok(c);
  grant(s, r, y.id, c.id);
  const v = makeVassal(s, c.id)!;
  assert.equal(v.dyn, r.dyn); assert.equal(s.dyns[r.dyn].color, color); assert.ok(v.name.includes(y.name));
  assert.deepEqual(problems(s), []);
});
test('the oath decides who comes to war', () => {
  for (const duty of [0, 1, 2]) for (const attacked of [false, true]) {
    const s = newState({ seed: 5, size: 'small' }), r = me(s), v = vassal(s), foe = realmList(s).find(x => crown(s, x.id) !== r.id)!;
    s.pacts = []; v.oath!.duty = duty;
    assert.equal(answers(s, v, attacked), duty === 2 || (duty === 1 && attacked));
    startWar(s, attacked ? foe.id : r.id, attacked ? r.id : foe.id, { kind: 'fealty' });
    assert.equal(hostile(s, v.id, foe.id), duty === 2 || (duty === 1 && attacked));
    assert.deepEqual(problems(s), []);
  }
});
test('whoever attacks a vassal has to deal with its liege', () => {
  const s = newState({ seed: 5, size: 'small', autopilot: true }), r = me(s), v = vassal(s), foe = realmList(s).find(x => crown(s, x.id) !== r.id)!;
  s.pacts = [];
  const w = startWar(s, foe.id, v.id, { kind: 'fealty' })!;
  assert.equal(w.def[0], r.id); assert.ok(w.def.includes(v.id));
  // Losing the vassal's home at the peace table means losing the vassal.
  assert.ok(spoils(s, w, r.id).some(y => y.id === v.seat));
  makePeace(s, w, foe.id, r.id, { ...noTerms(), systems: [v.seat] });
  assert.equal(v.liege, foe.id);
  assert.deepEqual(problems(s), []);
});
test('realms under one crown never fight each other', () => {
  const s = newState({ seed: 5, size: 'small', autopilot: true }), r = me(s), v = vassal(s), [a, b] = realmList(s).filter(x => crown(s, x.id) !== r.id);
  s.pacts = [];
  startWar(s, a.id, b.id, { kind: 'fealty' });
  submit(s, a, r, false); submit(s, b, r, true);
  assert.equal(s.wars.length, 0);
  assert.equal(startWar(s, a.id, b.id, { kind: 'fealty' }), null);
  assert.equal(vassals(s, r.id).length, 3); assert.ok(v.alive);
  assert.deepEqual(problems(s), []);
});
test('an unhappy vassal comes with a demand, and leaves if refused', () => {
  const s = newState({ seed: 5, size: 'small' }), r = me(s), v = vassal(s), c = ruler(s, v);
  v.oath!.tax = 2; v.oath!.plot = 99; c.mem = [{ who: r.ruler, dyn: 0, v: -80, text: 'test', day: s.day, years: 60 }]; c.traits = ['bold', 'proud', 'sly'];
  assert.ok(fealty(s, v) < 0);
  let asked = false;
  for (let i = 0; i < 90 && !asked; i++) { s.events = []; if (s.battle) finishBattle(s, s.battle, autoResolve(s, s.battle)); tick(s); asked = s.events.some(e => e.kind === 'oath'); }
  assert.ok(asked);
  s.events = s.events.filter(e => e.kind === 'oath');
  assert.equal(viewEvent(s, s.events[0])!.opts.length, 4);
  choose(s, s.events[0], 3);
  assert.equal(v.liege, 0); assert.ok(hostile(s, v.id, r.id));
  assert.deepEqual(problems(s), []);
});
test('oaths can be eased, ships sent, and a vassal folded in', () => {
  const s = newState({ seed: 5, size: 'small' }), r = me(s), v = vassal(s);
  easeOath(s, v, 'tax'); assert.equal(v.oath!.tax, 0);
  makeFleet(s, v.id, v.seat, buildWings('balanced', 1500));
  const mine = strength(s, r.id), theirs = strength(s, v.id), f = sendShips(s, v)!;
  assert.ok(f.realm === r.id && Math.abs(strength(s, r.id) + strength(s, v.id) - mine - theirs) < 1);
  run(s, 40);
  kneel(s, v, r, true);
  assert.ok(!v.alive && Object.keys(r.lords).length > 0);
  assert.deepEqual(problems(s), []);
  const u = vassal(s); breakAway(s, u, false); assert.equal(u.oath, null);
});
test('a version 3 save with a client house loads as one with a vassal', () => {
  const s = newState({ seed: 5, size: 'small' }), r = me(s), v = realmList(s).find(x => x.id !== r.id)!;
  const old = JSON.parse(JSON.stringify(s)) as State;
  old.v = 3; old.pacts.push([r.id, v.id]);
  for (const x of Object.values(old.realms)) { delete (x as Partial<Realm>).oath; delete (x as Partial<Realm>).orders; delete (x as Partial<Realm>).best; }
  old.realms[v.id].liege = r.id; old.realms[v.id].tributeTo = r.id; old.realms[v.id].tributeUntil = old.day + 999;
  migrate(old);
  assert.ok(old.v === 8 && old.realms[v.id].oath && !old.realms[v.id].tributeTo && !old.pacts.some(p => p.includes(v.id) && p.includes(r.id)));
  run(old, 200);
  assert.deepEqual(problems(old), []);
});

/**
 * The same war for every kind of ruler: they have a strong fortress and a fleet, we are stronger
 * overall. One world of ours next to theirs looks empty, and our fleet stands one jump behind it.
 */
function bait(seed: number, traits: Trait[], skill: number, credits: number) {
  const s = newState({ seed, size: 'large' }), r = me(s);
  s.pacts = []; s.wars = []; s.league = null;
  for (const foe of realmList(s)) {
    if (foe.id === r.id) continue;
    for (const y of held(s, r.id)) {
      const from = near(s, y.id).find(n => s.systems[n].owner === foe.id && n !== foe.seat), back = near(s, y.id).find(n => s.systems[n].owner === r.id && !near(s, n).some(q => s.systems[q].owner === foe.id));
      if (from === undefined || back === undefined || y.id === r.seat) continue;
      s.fleets = [];
      for (const q of s.systems) { q.garr = 0; q.bastion = 0; }
      const wall = s.systems[from]; wall.bastion = 4; wall.garr = garrCap(wall);
      const b = ruler(s, foe); b.traits = traits; b.motive = 'legacy'; b.skills = { command: skill, guile: skill, steward: 5, charm: 5 };
      foe.credits = credits; foe.alloy = credits; foe.weary = 0; foe.peak = 0;
      const f = makeFleet(s, foe.id, from, buildWings('balanced', 1500)); f.supply = 999; f.cmd = b.id;
      const trap = makeFleet(s, r.id, back, buildWings('balanced', 2300)); trap.supply = 999;
      startWar(s, r.id, foe.id, { kind: 'fealty' });
      fleetAI(s, foe);
      return { s, foe, f, y, back, wall, to: f.path[f.path.length - 1] ?? f.sys };
    }
  }
  return null;
}
test('the wise stay behind their fortress, the rich and arrogant walk into the trap', () => {
  let n = 0, wise = 0, rash = 0;
  for (let seed = 1; seed <= 12; seed++) {
    const a = bait(seed, ['patient', 'humble', 'honest'], 9, 60), b = bait(seed, ['proud', 'bold', 'greedy'], 3, 400);
    if (!a || !b) continue;
    n++;
    assert.equal(sitsAt(a.s, a.foe), a.wall.id);
    assert.equal(sitsAt(b.s, b.foe), -1);
    assert.ok(nature(b.s, b.foe).blind && !nature(a.s, a.foe).blind);
    if (a.to !== a.wall.id) wise++;
    if (b.s.systems[b.to].owner === b.s.player && jumps(b.s, b.to, b.back) <= 1) rash++;
  }
  console.log(`of ${n} baits, ${rash} rash rulers took it, ${wise} wise rulers left their wall`);
  assert.ok(n >= 6); assert.equal(wise, 0); assert.ok(rash >= n * 0.8);
});
test('the trap is a real one: the fleet next door joins the battle', () => {
  const b = [3, 4, 5, 6, 7, 8].map(q => bait(q, ['proud', 'bold', 'greedy'], 3, 400)).find(Boolean)!;
  const before = fleetPower(b.s, b.f);
  // The world has a garrison just large enough to start a battle when our fleet marches in.
  b.f.sys = b.y.id; b.f.path = []; b.f.t = 0;
  const t = b.s.fleets.find(f => f.realm === b.s.player)!; t.path = [b.y.id];
  run(b.s, 12);
  assert.ok(!b.s.fleets.includes(b.f) || fleetPower(b.s, b.f) < before * 0.5);
});
test('a wise ruler comes out once the enemy is broken', () => {
  const a = [1, 2, 3, 4, 5, 6].map(q => bait(q, ['patient', 'humble', 'honest'], 9, 60)).find(Boolean)!;
  a.s.fleets = a.s.fleets.filter(f => f.realm !== a.s.player);
  makeFleet(a.s, a.s.player, me(a.s).seat, buildWings('balanced', 300));
  for (const v of Object.values(a.s.realms)) if (v.id !== a.foe.id) v.lords = {};
  assert.equal(sitsAt(a.s, a.foe), -1);
});
