// The auto build switches. The same three show on the map, and each one again where its work happens.

import { me, type State } from '../dynasty/core.ts';
import { KEEP, KINDS, nextUp, order, short, type Kind } from '../dynasty/auto.ts';
import { G, acts, btn, esc, tip } from './ctx.ts';

const NAME: Record<Kind, string> = { worlds: 'All worlds', ships: 'Ships', rooms: 'Station rooms' };
const WHY: Record<Kind, string> = {
  worlds: 'Builds up every world you rule yourself. Each world also has a switch of its own, on its screen and under Station, Worlds. A world with a plan follows it. The others get walls where a gate would shut land off, a port where four or more lanes meet, and works everywhere else.',
  ships: 'Adds wings one at a time in the mix your house favours, up to what a realm your size can feed. More in a war.',
  rooms: 'Builds the room the station lacks most, where people like it best: power, food, berths, beds, a Commons.',
};
const on = (s: State, k: Kind) => !!me(s).autoBuild?.[k];
/** One switch, and under it what comes next. */
export function autoRow(s: State, k: Kind, name = NAME[k]): string {
  const live = on(s, k), d = live ? nextUp(s, k) : null, r = me(s), no = d ? short(r, d) : '';
  const first = live && d?.start && order(s, r).find(q => on(s, q) && nextUp(s, q).start) === k;
  const text = !d ? '' : !d.start ? d.text : `Next: ${d.text}${no ? `, ${no}` : ''}${first || no ? '' : ', when its turn comes'}`;
  return `<div class="check top ${live ? 'on' : ''}" data-act="autoBuild" data-a="${k}"${tip(`${WHY[k]}<br><span class="soft">Always leaves ${KEEP.alloy} alloy and ${KEEP.credits} credits. Your own orders come first.</span>`)}><i></i><div class="grow">${name}${text ? `<small>${esc(text)}</small>` : ''}</div></div>`;
}
export function autoBox(s: State): string {
  const all = KINDS.every(k => on(s, k));
  return `<div class="row between"><h3>Auto build</h3>${btn(all ? 'All off' : 'All on', 'autoBuild', 'all', { cls: 'mini', tip: 'Key N' })}</div>${KINDS.map(k => autoRow(s, k)).join('')}`;
}
acts.autoBuild = a => {
  const r = me(G.s), now = r.autoBuild ?? { worlds: false, ships: false, rooms: false }, all = KINDS.every(k => now[k]);
  // This is the switch for every world: it overrules the ones on single worlds.
  if (a === 'all' || a === 'worlds') for (const y of G.s.systems) if (y.owner === G.s.player) delete y.auto;
  r.autoBuild = a === 'all' ? { ...now, worlds: !all, ships: !all, rooms: !all } : { ...now, [a]: !now[a as Kind] };
};
