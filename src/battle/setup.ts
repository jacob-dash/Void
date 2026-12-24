// Turns a clash on the galaxy map into something the battle sim can run.

import { alive, has, points, type Pending, type Side, type State } from '../dynasty/core.ts';
import { sideShips } from '../dynasty/war.ts';
import type { BattleSetup } from './sim/scenario.ts';

/** Commander, supply and bastions as one damage multiplier. */
export const sidePower = (s: State, d: Side) => d.power / Math.max(1, points(sideShips(s, d)));

export function setupFrom(s: State, p: Pending): BattleSetup {
  const y = s.systems[p.sys], foe = s.chars[p.b.cmd];
  const steady = (d: Side) => {
    const c = s.chars[d.cmd];
    return (!p.lane && d.realm === y.owner && !y.occ ? 12 : 0) + (alive(c) ? (has(c, 'bold') ? 10 : has(c, 'craven') ? -10 : 0) : -4);
  };
  const plan = !alive(foe) ? 'line' : has(foe, 'bold') || has(foe, 'wrathful') ? 'wedge' : has(foe, 'sly') || foe.skills.guile > 6 ? 'pincer' : has(foe, 'patient') ? 'oblique' : 'line';
  const flank = (d: Side) => s.fleets.filter(f => d.fleets.includes(f.id) && (f.fort || d.help.some(h => h.id === f.id))).map(f => ({ name: f.name, ships: f.ships.map(Math.round) }));
  const main = (d: Side) => { const away = new Set([...d.help.map(h => h.id), ...s.fleets.filter(f => f.fort).map(f => f.id)]); return sideShips(s, { ...d, fleets: d.fleets.filter(f => !away.has(f)) }).map(Math.round); };
  return {
    ships: [main(p.a), main(p.b)], flanks: [flank(p.a), flank(p.b)], deployments: ['line', plan],
    // Squared: damage counts once where numbers count twice, so this keeps the strengths we show honest.
    power: [sidePower(s, p.a) ** 2, sidePower(s, p.b) ** 2], steady: [steady(p.a), steady(p.b)], seed: (Math.floor(s.day) * 7919 + p.sys * 31) | 0,
  };
}
