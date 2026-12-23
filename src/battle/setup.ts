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
    return (d.realm === y.owner && !y.occ ? 12 : 0) + (alive(c) ? (has(c, 'bold') ? 10 : has(c, 'craven') ? -10 : 0) : -4);
  };
  const plan = !alive(foe) ? 'line' : has(foe, 'bold') || has(foe, 'wrathful') ? 'wedge' : has(foe, 'sly') || foe.skills.guile > 6 ? 'pincer' : has(foe, 'patient') ? 'oblique' : 'line';
  return {
    ships: [sideShips(s, p.a).map(Math.round), sideShips(s, p.b).map(Math.round)], deployments: ['line', plan],
    power: [sidePower(s, p.a), sidePower(s, p.b)], steady: [steady(p.a), steady(p.b)], seed: (Math.floor(s.day) * 7919 + p.sys * 31) | 0,
  };
}
