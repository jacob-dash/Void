// Fortress worlds, building, supply on home ground, and installing houses.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fleetPower, held, hostile, jumps, me, near, points, realmList, ruler, vassals, warBetween, type State } from '../src/dynasty/core.ts';
import { develop, split } from '../src/dynasty/actions.ts';
import { problems } from '../src/dynasty/check.ts';
import { fleetPath, haulersNeeded, moveTick } from '../src/dynasty/economy.ts';
import { buildWings, makeFleet, newState } from '../src/dynasty/gen.ts';
import { freeBlock, hopefuls, installNew, installInvited, invitees, pretenders, setFree } from '../src/dynasty/houses.ts';
import { heirs } from '../src/dynasty/people.ts';
import { tick } from '../src/dynasty/sim.ts';
import { autoResolve, battleTick, disband, finishBattle, makePeace, raiseHost, noTerms, siegeTick, startWar } from '../src/dynasty/war.ts';
import { digIn } from '../src/dynasty/ground.ts';
import { barredBy, garrCap, gate, maxOf, sealed, shield, shields, siegeForecast, sites, used, worldTick, zones } from '../src/dynasty/worlds.ts';

/** A wall of ours on a system with a way in and a way on, and an enemy fleet at the way in. */
function stage(level: number, strength: number) {
  const s = newState({ seed: 5, size: 'small' }), foe = realmList(s).find(r => r.id !== s.player)!;
  s.fleets = []; s.pacts = [];
  startWar(s, foe.id, s.player, { kind: 'fealty' });
  const y = held(s, s.player).find(q => q.id !== me(s).seat && near(s, q.id).length >= 2)!;
  const [a, b] = near(s, y.id);
  y.bastion = level; y.garr = garrCap(y); y.lord = 0; for (const id in me(s).lords) if (!s.systems.some(q => q.lord === Number(id))) delete me(s).lords[id];
  s.events = [];
  const f = makeFleet(s, foe.id, a, buildWings('battleline', strength));
  f.supply = 999;
  return { s, foe, y, a, b, f };
}
const siege = (s: State, days: number) => { for (let i = 0; i < days; i++) { s.day++; siegeTick(s); worldTick(s); } };

test('a gate stops an enemy fleet, open lanes do not', () => {
  for (const level of [1, 2]) {
    const { s, y, a, b, f } = stage(level, 1500);
    f.path = [y.id, b]; f.sys = a;
    for (let i = 0; i < 12; i++) moveTick(s);
    assert.equal(f.sys, level === 2 ? y.id : b);
    if (level === 2) {
      // From in front of the wall the only way is back.
      assert.equal(fleetPath(s, f, a)?.[0], a);
      const on = fleetPath(s, f, b);
      assert.ok(!on || on[0] === a);
    }
  }
});
test('nobody slips past a fortress through the world next to it, or takes that world', () => {
  const { s, y, a, b, f, foe } = stage(2, 1500);
  s.systems[a].owner = s.systems[b].owner = s.player; s.systems[a].lord = s.systems[b].lord = 0; s.systems[a].garr = 0;
  const z = zones(s, foe.id);
  assert.ok(z.has(a) && z.has(b) && z.has(y.id));
  const out = near(s, a).find(n => n !== y.id && !z.has(n));
  if (out === undefined) return;
  s.systems[out].owner = 0;
  f.sys = out; f.path = [a, ...near(s, a).filter(n => n !== y.id && n !== out).slice(0, 1)];
  for (let i = 0; i < 6; i++) moveTick(s);
  assert.equal(f.sys, a); assert.equal(f.path.length, 0); assert.equal(f.came, out);
  for (let i = 0; i < 60; i++) { s.day++; siegeTick(s); }
  assert.equal(s.systems[a].occ, 0);
  assert.deepEqual(fleetPath(s, f, y.id), [y.id]);
  assert.equal(fleetPath(s, f, out)?.[0], out);
  // A beaten garrison is not a taken fortress. Taken, it stops nobody.
  y.garr = 0;
  assert.ok(zones(s, foe.id).has(a)); assert.ok(gate(y));
  y.occ = foe.id;
  assert.equal(zones(s, foe.id).has(a), false);
  for (let i = 0; i < 60; i++) { s.day++; siegeTick(s); }
  assert.equal(s.systems[a].occ, foe.id);
});
test('no way past a fortress before it is taken: spent, split, turned round or caught inside', () => {
  const { s, y, a, b, f, foe } = stage(2, 2500);
  const past = (g: typeof f) => { const p = fleetPath(s, g, b); return !!p && p[0] === b; };
  f.sys = y.id; f.came = a; y.garr = 0; y.siege = 3;
  assert.ok(!past(f)); assert.equal(fleetPath(s, f, a)?.[0], a); assert.equal(barredBy(s, f, b), y);
  const half = split(s, f, f.wings.map(n => Math.floor(n / 2)))!;
  assert.equal(half.came, a); assert.ok(!past(half));
  // Found there by the war: out towards home, never on.
  half.came = -1;
  const ways = near(s, y.id).filter(n => fleetPath(s, half, n)?.length === 1);
  assert.ok(ways.length >= 1 && ways.length < near(s, y.id).length);
  y.occ = foe.id; assert.ok(past(f)); y.occ = 0;
  // The station is lost and the world below holds out: open while somebody stays to keep the blockade.
  half.came = a; digIn(s, y, [f]); 
  if (!y.land) { y.extra = [...(y.extra ?? []), 'deep']; digIn(s, y, [f]); }
  assert.ok(y.land); assert.equal(gate(y), false); assert.ok(past(f));
  // Both leave at once: one of them has to stay.
  f.path = [b]; half.path = [b]; f.supply = half.supply = 999; moveTick(s);
  assert.equal([f, half].filter(q => q.path.length).length, 1); f.path = []; half.path = []; f.t = half.t = 0;
  s.fleets = s.fleets.filter(q => q !== half); assert.ok(!past(f)); assert.equal(fleetPath(s, f, a)?.[0], a);
});
test('a fortress takes back what the enemy leaves unguarded', () => {
  const { s, y, a, foe } = stage(3, 800);
  s.fleets = []; s.systems[a].owner = s.player; s.systems[a].lord = 0; s.systems[a].occ = foe.id; s.systems[a].garr = 0;
  for (let i = 0; i < 12; i++) siegeTick(s);
  assert.equal(s.systems[a].occ, 0); assert.ok(y.garr > 0);
});
test('militia destroys a handful of ships, and the banners ride as one', () => {
  const { s, b, foe } = stage(1, 100), y = s.systems[b];
  s.fleets = []; y.owner = s.player; y.lord = 0; y.bastion = 0; y.garr = garrCap(y); y.port = 0;
  const f = makeFleet(s, foe.id, b, buildWings('swarm', 115)); f.supply = 999;
  for (let i = 0; i < 60; i++) { f.supply = 999; siegeTick(s); }
  assert.equal(y.occ, 0); assert.ok(!s.fleets.includes(f));
  const r = me(newState({ seed: 5 })), t = newState({ seed: 5 }), ids = Object.keys(r.lords).map(Number), total = ids.reduce((n, id) => n + me(t).lords[id].guard, 0);
  const h = raiseHost(t, me(t), ids)!;
  assert.equal(t.fleets.filter(x => x.levy).length, 1); assert.deepEqual(Object.keys(h.host!).map(Number).sort(), ids.slice().sort());
  const pts = points(h.ships);
  assert.ok(pts > total * 0.6);
  disband(t, h);
  assert.ok(Math.abs(ids.reduce((n, id) => n + me(t).lords[id].guard, 0) - pts) < 1);
});
test('minefields take their share on arrival', () => {
  const { s, y, a, f } = stage(4, 1500), before = points(f.ships);
  f.sys = a; f.path = [y.id];
  for (let i = 0; i < 6; i++) moveTick(s);
  assert.ok(Math.abs(points(f.ships) / before - 0.92) < 0.001);
});
test('a siege costs what the forecast says', () => {
  const { s, y, f } = stage(3, 2600);
  f.sys = y.id;
  const q = siegeForecast(y, fleetPower(s, f)), before = points(f.ships);
  let days = 0;
  while (y.garr > 0 && days < 300) { siege(s, 1); days++; }
  assert.ok(q.wins && Math.abs(days - q.days) <= q.days * 0.25 + 3, `${days} days, forecast ${q.days}`);
  assert.ok(Math.abs(1 - points(f.ships) / before - q.loss) < 0.08, `lost ${1 - points(f.ships) / before}, forecast ${q.loss}`);
  assert.equal(y.occ, 0);
  siege(s, 30);
  assert.equal(y.occ, f.realm);
  assert.equal(y.bastion, 2);
});
test('a great wall breaks a fleet that would walk over open worlds', () => {
  const { s, y, f, foe } = stage(6, 3200);
  f.sys = y.id;
  assert.equal(siegeForecast(y, fleetPower(s, f)).wins, false);
  siege(s, 150);
  assert.equal(y.occ, 0);
  assert.ok(y.garr > 0);
  assert.ok(!s.fleets.includes(f) || points(f.ships) < 900);
  // Bleeding on it loses them the war as well.
  assert.ok(warBetween(s, foe.id, s.player)!.score < -8);
});
test('the garrison fights beside a fleet of ours and goes back to its walls', () => {
  const { s, y, f } = stage(3, 1200);
  f.sys = y.id;
  const own = makeFleet(s, s.player, y.id, buildWings('battleline', 500));
  own.supply = 999;
  battleTick(s);
  assert.ok(s.battle);
  const mine = s.battle!.a.realm === s.player ? s.battle!.a : s.battle!.b;
  assert.equal(mine.fleets.length, 2);
  assert.ok(mine.power > fleetPower(s, own) * 2);
  finishBattle(s, s.battle!, autoResolve(s, s.battle!));
  assert.ok(!s.fleets.some(x => x.fort));
  assert.ok(y.garr < garrCap(y) * 0.9);
});
test('a gate in a crossing puts the worlds behind it out of reach', () => {
  const s = newState({ seed: 9, size: 'large' }), r = me(s);
  let checked = 0;
  for (const y of held(s, r.id)) {
    const v = shield(s, r.id, y.id);
    if (!v.list.length) continue;
    checked++;
    y.bastion = 2; y.garr = garrCap(y);
    for (const id of v.list) assert.ok(sealed(s, r.id).includes(id));
    // And their fleets really cannot take the short way any more.
    s.wars = []; startWar(s, v.foe, r.id, { kind: 'fealty' });
    const from = held(s, v.foe).sort((a, b) => jumps(s, a.id, v.list[0]) - jumps(s, b.id, v.list[0]))[0].id, f = makeFleet(s, v.foe, from, buildWings('swarm', 400));
    const p = fleetPath(s, f, v.list[0]);
    assert.ok(!p || p.length >= jumps(s, from, v.list[0]) + 3);
    s.fleets = s.fleets.filter(x => x !== f); y.bastion = 0; y.garr = 0; s.wars = [];
  }
  console.log('checked', checked);
});
test('most houses have at least one crossing worth a wall', () => {
  let n = 0, has = 0;
  for (const seed of [1, 2, 3, 4]) { const s = newState({ seed, size: 'large' }); for (const r of realmList(s)) { n++; if (held(s, r.id).some(y => shields(s, r.id, y.id).length > 1)) has++; } }
  console.log(`crossings: ${has} of ${n} houses at the start`);
  assert.ok(has / n > 0.6);
});
test('a fortress plan builds itself, gate before base', () => {
  const s = newState({ seed: 5, size: 'small', autopilot: false }), r = me(s), y = held(s, r.id).find(q => q.id !== r.seat && !q.lord)!;
  y.bastion = 0; y.plan = 'fortress';
  const seen: string[] = [];
  for (let i = 0; i < 1500; i++) { r.alloy = 400; r.credits = 400; s.day++; worldTick(s); const now = `${y.bastion}${y.depot >= 0 ? 'b' : ''}`; if (seen[seen.length - 1] !== now) seen.push(now); }
  assert.deepEqual(seen.slice(0, 4), ['0', '1', '2', '2b']);
  assert.equal(y.bastion, maxOf(y, 'fort'));
  assert.ok(used(y) <= sites(s, y));
});
test('fleets on home ground eat from the stores without haulers', () => {
  const s = newState({ seed: 5, size: 'small' }), r = me(s), y = held(s, r.id).find(q => q.id !== r.seat && !q.occ)!;
  const f = s.fleets.find(q => q.realm === r.id)!;
  f.sys = y.id; f.path = []; f.supply = 1; r.haulers = 0; s.convoys = [];
  for (let i = 0; i < 40; i++) { r.food = r.fuel = 200; tick(s); s.events = []; if (s.battle) break; }
  assert.ok(f.supply > 5);
});
test('a port cuts the haulers a far world needs', () => {
  const s = newState({ seed: 5, size: 'small' }), r = me(s), y = held(s, r.id).find(q => q.id !== r.seat && !q.lord)!;
  const before = haulersNeeded(s, r);
  y.port = 1;
  assert.ok(haulersNeeded(s, r) < before);
});
test('new wings gather at a chosen base', () => {
  const s = newState({ seed: 5, size: 'small', autopilot: true }), r = me(s), y = held(s, r.id).find(q => q.id !== r.seat)!;
  y.depot = 50; r.rally = y.id; r.queue = []; r.alloy = r.credits = 900;
  const n = s.fleets.filter(f => f.realm === r.id && f.sys === y.id).reduce((k, f) => k + points(f.ships), 0);
  r.queue.push({ cls: 1, work: 0.1 });
  tick(s);
  assert.ok(s.fleets.filter(f => f.realm === r.id && f.sys === y.id).reduce((k, f) => k + points(f.ships), 0) > n);

});
test('raising a house gives exactly the people that were shown', () => {
  const s = newState({ seed: 5, size: 'small' }), y = held(s, s.player).find(q => q.id !== me(s).seat && !q.lord)!;
  me(s).credits = 200;
  const h = hopefuls(s)[0], before = JSON.stringify(s);
  assert.equal(JSON.stringify(s), before);
  assert.equal(installNew(s, y.id, h.style, h.seed), '');
  const c = s.chars[y.lord];
  assert.equal(c.name, h.c.name); assert.deepEqual(c.genes, h.c.genes); assert.ok(c.skills.command >= 7);
  assert.deepEqual(problems(s), []);
});
test('relatives of other houses can be invited to hold land', () => {
  let n = 0;
  for (const seed of [1, 2, 3, 4, 5, 6]) {
    const s = newState({ seed, size: 'large' }), y = held(s, s.player).find(q => q.id !== me(s).seat && !q.lord)!, c = invitees(s)[0];
    if (!c) continue;
    n++; installInvited(s, y.id, c);
    assert.equal(y.lord, c.id); assert.deepEqual(problems(s), []);
  }
  assert.ok(n > 2);
});
test('a lord raised to vassal stands with us in war', () => {
  const s = newState({ seed: 5, size: 'small' }), id = Object.keys(me(s).lords).map(Number)[0], c = s.chars[id];
  for (const m of [1, 2, 3]) c.mem.push({ who: me(s).ruler, dyn: me(s).dyn, v: 40 - m, text: 'test', until: s.day + 9999, from: s.day } as never);
  assert.equal(freeBlock(s, id), '');
  const n = setFree(s, id)!;
  assert.equal(n.liege, s.player); assert.equal(vassals(s, s.player).length, 1);
  const foe = realmList(s).find(r => r.id !== s.player && r.id !== n.id && !s.pacts.some(p => p.includes(r.id)))!;
  startWar(s, foe.id, s.player, { kind: 'fealty' });
  assert.ok(hostile(s, n.id, foe.id));
  assert.deepEqual(problems(s), []);
});
test('peace can put our candidate in their chair', () => {
  const s = newState({ seed: 5, size: 'small' }), foe = realmList(s).find(r => r.id !== s.player)!;
  s.pacts = [];
  const w = startWar(s, s.player, foe.id, { kind: 'fealty' })!, old = ruler(s, foe), king = pretenders(s, foe).find(c => c.dyn === me(s).dyn || c.realm === s.player)!;
  assert.ok(king);
  makePeace(s, w, s.player, foe.id, { ...noTerms(), install: king.id });
  assert.equal(foe.ruler, king.id); assert.equal(foe.liege, s.player); assert.equal(old.heldBy, s.player);
  assert.notEqual(foe.dyn, me(s).dyn);
  assert.ok(!heirs(s, me(s)).some(c => c.realm === foe.id));
  assert.deepEqual(problems(s), []);
  s.events = [];
  for (let i = 0; i < 600; i++) { tick(s); s.events = []; if (s.battle) finishBattle(s, s.battle, autoResolve(s, s.battle)); }
  assert.deepEqual(problems(s), []);
});
test('paying for a lord\'s walls takes time and money', () => {
  const s = newState({ seed: 5, size: 'small' }), y = held(s, s.player).find(q => q.lord)!;
  y.bastion = 0; me(s).alloy = me(s).credits = 100;
  assert.equal(develop(s, y.id, 'fort'), '');
  assert.equal(me(s).alloy, 60); assert.equal(y.bastion, 0);
  assert.notEqual(develop(s, y.id, 'works'), '');
});
