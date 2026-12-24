// One day of the galaxy. The player's own battles and decisions stop the clock.

import { held, me, realmList, seated, vassals, type State } from './core.ts';
import { autoTick } from './auto.ts';
import { economyTick, moveTick } from './economy.ts';
import { storyTick, viewEvent } from './events.ts';
import { POST_IDS } from './actions.ts';
import { courtTick, lifeTick } from './people.ts';
import { commandTick, installHooks, politicsTick } from './politics.ts';
import { schoolTick } from './school.ts';
import { stationTick } from './station.ts';
import { worldTick } from './worlds.ts';
import { orderTick } from './order.ts';
import { askTick } from './asks.ts';
import { battleTick, siegeTick, warScoreTick } from './war.ts';
import { cultureTick } from './culture.ts';
import { groundTick } from './ground.ts';

installHooks();

export const blocked = (s: State) => !!s.battle || s.events.length > 0;

export function tick(s: State): void {
  if (s.battle) return;
  s.day++;
  const day = Math.floor(s.day);
  moveTick(s);
  battleTick(s);
  if (s.battle) return;
  siegeTick(s);
  groundTick(s);
  worldTick(s);
  autoTick(s);
  economyTick(s);
  stationTick(s);
  warScoreTick(s);
  politicsTick(s);
  if (day % 10 === 0) lifeTick(s);
  schoolTick(s);
  if (day % 30 === 3) for (const r of realmList(s)) courtTick(s, r);
  cultureTick(s);
  orderTick(s);
  askTick(s);
  storyTick(s);
  commandTick(s);
  // Drop decisions that no longer apply.
  s.events = s.events.filter(e => viewEvent(s, e));
}

/** Goals for the first stretch, ticked off from the state itself. */
export const GOALS: { id: string; text: string; done: (s: State) => boolean }[] = [
  { id: 'build', text: 'Worlds: click an empty slot and build something. Or switch auto build on and let your stewards choose.', done: s => s.systems.some(y => y.owner === s.player && (!!y.job || !!y.queue)) },
  { id: 'nest', text: 'Galaxy: send the Home Fleet to clear the Reavers next door, and stay six days to claim the system.', done: s => held(s, s.player).length > 6 },
  { id: 'wall', text: 'Galaxy: right click a border world and make it a fortress world. Marked crossings are the best places.', done: s => s.systems.some(y => y.owner === s.player && (y.plan === 'fortress' || (y.id !== me(s).seat && y.bastion >= 2))) },
  { id: 'lord', text: 'Court: put someone in each of the four council seats.', done: s => POST_IDS.every(p => seated(s, me(s), p)) },
  { id: 'person', text: 'Diplomacy: open a neighbour, read what they want, and make one deal.', done: s => s.pacts.some(p => p.includes(s.player)) || !!s.goals.deal },
  { id: 'house', text: 'Galaxy: right click a world and install a house on it, as a vassal of yours.', done: s => vassals(s, s.player).length > 0 },
  { id: 'crown', text: 'Click the name of your realm at the top left. Is it a kingdom, an empire, a nation?', done: s => !!s.goals.named },
  { id: 'guard', text: 'Galaxy: leave a second fleet on guard at another border.', done: s => new Set(s.fleets.filter(f => f.realm === s.player && f.post >= 0).map(f => f.post)).size > 1 },
];
export function goalTick(s: State): void { for (const g of GOALS) if (!s.goals[g.id] && g.done(s)) s.goals[g.id] = true; }
