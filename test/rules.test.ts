import assert from 'node:assert/strict';
import { test } from 'node:test';
import { WING_COST, WING_SIZE, me, points } from '../src/dynasty/core.ts';
import { split } from '../src/dynasty/actions.ts';
import { newState } from '../src/dynasty/gen.ts';
import { canPlace } from '../src/dynasty/station.ts';
import { queueWing } from '../src/dynasty/economy.ts';
import { tick } from '../src/dynasty/sim.ts';
import { SHIP_DEFS, SQUAD_COST } from '../src/battle/sim/defs.ts';
import { simulate } from '../src/battle/sim/scenario.ts';

test('both layers agree on what a wing is', () => {
  for (const d of SHIP_DEFS) if (d.squadSize) { assert.equal(WING_SIZE[d.id], d.squadSize, d.name); assert.equal(WING_COST[d.id], SQUAD_COST[d.id], d.name); }
});
test('the same seed gives the same galaxy and the same year', () => {
  const run = () => { const s = newState({ seed: 5, autopilot: true }); for (let i = 0; i < 240; i++) tick(s); return JSON.stringify(s); };
  assert.equal(run(), run());
});
test('splitting a fleet keeps every ship and crew', () => {
  const s = newState({ seed: 5 }), f = s.fleets.find(x => x.realm === s.player)!, before = points(f.ships), crew = s.station.people.filter(p => p.fleet).length;
  const g = split(s, f, [0, 1, 1, 0, 0, 0, 0, 0, 0, 0])!;
  assert.ok(Math.abs(points(f.ships) + points(g.ships) - before) < 1e-6);
  assert.equal(s.station.people.filter(p => p.fleet).length, crew);
  assert.equal(s.station.people.filter(p => p.fleet === g.id).length, 2);
});
test('rooms must touch and fit', () => {
  const s = newState({ seed: 5 });
  assert.equal(canPlace(s, 'quarters', 0, 0), 'Must touch another room');
  assert.equal(canPlace(s, 'quarters', 6, 3), 'Something is already there');
  assert.equal(canPlace(s, 'quarters', 15, 5), 'Outside the frame');
  assert.equal(canPlace(s, 'quarters', 8, 6), '');
});
test('an ordered wing is built, crewed and joins the fleet at home', () => {
  const s = newState({ seed: 5 }), f = s.fleets.find(x => x.realm === s.player)!, n = f.wings[3];
  me(s).alloy = me(s).credits = 300;
  assert.equal(queueWing(s, me(s), 3), '');
  for (let i = 0; i < 40; i++) { s.events = []; tick(s); }
  assert.equal(f.wings[3], n + 1);
  assert.ok(s.station.people.filter(p => p.fleet === f.id && p.cls === 3).length > n);
});
test('better supplied fleets win even fights', () => {
  const ships = [0, 160, 96, 60, 28, 0, 0, 0, 0, 0];
  let wins = 0;
  for (let i = 0; i < 6; i++) if (simulate({ ships: [ships.slice(), ships.slice()], deployments: ['line', 'line'], power: [1, 0.55], steady: [0, 0], seed: 40 + i }).winner === 0) wins++;
  assert.ok(wins >= 5, `${wins} of 6`);
});
