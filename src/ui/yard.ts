// Ordering ships, from anywhere: the button on the map, the alert after a defeat, key B, and the
// Ships tab of the Worlds screen all show the same thing. Nothing here is ever greyed out for lack of
// alloy: what cannot be paid for yet waits its turn.

import { CLS_NAME, CLS_USE, DOCKED, PAY, TITAN, WING_COST, mouths, me, points, vassals, type State } from '../dynasty/core.ts';
import { count as built } from '../dynasty/worlds.ts';
import { HIRED, LOT, bookCost, bookDays, buildDays, emergency, industry, lostWings, lotPrice, orderWings, queueWing, shortHanded, wingBlock, wingPrice, yardSpeed } from '../dynasty/economy.ts';
import { sendShips, shipsOffer } from '../dynasty/vassals.ts';
import { autoRow } from './autobox.ts';
import { G, acts, ask, btn, esc, meter, n0, open, tip, toast, wingTip } from './ctx.ts';

export const strength = (s: State) => s.fleets.reduce((n, f) => n + (f.realm === s.player && !f.levy && !f.fort ? points(f.ships) : 0), 0);
export const days = (d: number) => (d > 240 ? `${(d / 120).toFixed(1)} years` : `${d} days`);
const count = (list: number[]) => { const n = new Array(10).fill(0) as number[]; for (const c of list) n[c]++; return n; };

/** What is holding the yard up right now, with something to click about it. */
function holdUps(s: State): string {
  const r = me(s), out: string[] = [];
  const row = (text: string, b = '') => out.push(`<div class="alert info" style="cursor:default;display:flex;gap:8px;align-items:center;justify-content:space-between"><span>${text}</span>${b}</div>`);
  if (s.systems[r.seat].occ) row('Your home world is occupied. Nothing can be built until it is free.');
  if (!built(s, r.id, 'yard')) row('No shipyard: your people bolt ships together by hand, slowly.', btn('Build a yard', 'tab', 'stations', { cls: 'mini' }));
  if (shortHanded(s, r)) row(`Too few people at home to spare any. Wings get hired crews for ${HIRED} credits more.`);
  const next = r.orders[0];
  if (next && r.queue.length < 2) {
    const no = wingBlock(s, r, next), lot = lotPrice(s, r, 'alloy', true);
    if (no.includes('alloy')) row(`Waiting for alloy: the next ${CLS_NAME[next].toLowerCase()} wing needs ${wingPrice(s, r, next).alloy}, you have ${n0(r.alloy)}. Your foundries make about ${industry(s).makes.toFixed(1)} a day.`, btn(`Buy ${LOT} for ${lot} cr`, 'buyLots', 'alloy', { b: 1, cls: 'mini', off: r.credits < lot ? `Needs ${lot} credits` : '' }));
    else if (no) row(`Waiting for credits: the next ${CLS_NAME[next].toLowerCase()} wing needs ${wingPrice(s, r, next).credits}, you have ${n0(r.credits)}. The yard sells spare alloy for it.`);
  }
  return out.join('');
}

/** The whole order desk. */
export function shipOrders(s: State): string {
  const r = me(s), now = strength(s), peak = Math.max(r.peak, now), lost = lostWings(s, r), c = bookCost(s, r, lost), speed = yardSpeed(s, r), book = count(r.orders);
  let h = `<div class="kv"${tip('Ships in all your own fleets, against the most you ever had.')}><span>Fleet strength</span><b>${n0(now)} <small class="dim">at its best ${n0(peak)}</small></b></div>${meter(now, Math.max(1, peak))}`;
  if (c.n) h += `<div class="rebuild wrap">${btn(`Rebuild what you lost: ${c.n} wing${c.n > 1 ? 's' : ''}`, 'rebuild', '', { cls: 'primary', tip: lost.map((n, k) => (n ? `${n} ${CLS_NAME[k].toLowerCase()}` : '')).filter(Boolean).join(', ') })}<small>${c.alloy} alloy, ${c.credits} credits, paid wing by wing. About ${days(bookDays(s, r, lost))}. ${r.best.length ? `<a class="lnk" style="cursor:pointer;text-decoration:underline dotted" data-act="enough">This fleet is big enough</a>` : ''}</small></div>`;
  if (emergency(s, r)) h += '<div class="alert info" style="cursor:default">Emergency footing: less than half your old fleet is left, so wings cost 40% less and build twice as fast.</div>';
  h += autoRow(s, 'ships', 'Build ships by itself');
  h += holdUps(s);
  if (r.queue.length || r.orders.length) {
    h += `<h3>In the yard${r.orders.length ? ` <span class="dim">· all done in about ${days(bookDays(s, r))}</span>` : ''}</h3>${r.queue.map((q, i) => `<div class="kv"><span>${CLS_NAME[q.cls]}</span><span class="num">${i ? 'paid, waiting' : `${Math.ceil(q.work / speed)} days`}</span></div>${i ? '' : meter(buildDays(q.cls) - q.work, buildDays(q.cls), 'neutral')}`).join('')}
    ${book.map((n, k) => (n ? `<div class="kv"><span>${CLS_NAME[k]} x${n} <small class="dim">on order</small></span>${btn('drop one', 'unorder', k, { cls: 'mini' })}</div>` : '')).join('')}${r.orders.length > 1 ? `<div class="row wrap">${btn('Drop all orders', 'unorder', 0, { cls: 'mini' })}</div>` : ''}`;
  }
  h += `<h3>Order wings</h3>${CLS_NAME.map((n, k) => { if (!k) return ''; const p = wingPrice(s, r, k); return `<div class="buy"${tip(`${CLS_USE[k]}<br><span class="soft">${wingTip(k)}${k === TITAN ? '<br>Every titan you already have makes the next one a quarter dearer, and an emergency makes none of them cheaper.' : ''}<br>Costs ${n0((100 * p.alloy) / WING_COST[k])} alloy for every 100 strength, and ${(mouths(k) * PAY).toFixed(2)} credits a day${k === TITAN ? `, about ${n0(DOCKED * 100)}% of that while it lies at home or in a naval base` : ''}.</span>`)}><div>${n}<small>${p.alloy} al ${p.credits} cr, ${Math.ceil(buildDays(k) / speed)} days</small></div><span class="seg">${btn('+1', 'order', k, { b: 1, cls: 'mini' })}${btn('+5', 'order', k, { b: 5, cls: 'mini' })}</span></div>`; }).join('')}`;
  const kept = vassals(s, r.id);
  h += `<p class="soft wrap">A titan is the price of ${(wingPrice(s, r, TITAN).alloy / Math.max(1, wingPrice(s, r, 5).alloy)).toFixed(1)} battleship wings, and one makes a whole well screened fleet fight 15% better. In a small fleet that is a waste, in your greatest one it decides the day. Losing it costs war score, morale and years of alloy, so keep it in dock until the prize is worth it.</p>`;
  if (kept.length) h += `<h3${tip('A third of their largest fleet flies to you and stays yours.')}>Ask your vassals for ships</h3>${kept.map(v => ask(esc(v.name), 'askShips', v.id, shipsOffer(s, v))).join('')}`;
  return `${h}<p class="soft wrap">New wings gather at ${s.systems[r.rally]?.name ?? 'home'} and join the fleet there, or start a new one. While ships are on order, fortress plans leave the alloy alone.</p>`;
}
/** One line for the map: what is being built. */
export function yardLine(s: State): string {
  const r = me(s), q = r.queue[0];
  if (!q && !r.orders.length) return '';
  const stuck = !q && r.orders.length ? wingBlock(s, r, r.orders[0]) : '';
  return `<div class="item" data-act="yard"><div class="grow"><b>${q ? `${CLS_NAME[q.cls]} wing, ${Math.ceil(q.work / yardSpeed(s, r))} days` : stuck ? 'Yard waiting' : `${r.orders.length} wing${r.orders.length > 1 ? 's' : ''} on order`}</b><small>${stuck || (q ? (r.queue.length + r.orders.length > 1 ? `${r.queue.length + r.orders.length - 1} more after it` : 'the last one on order') : 'work starts tomorrow')}</small></div></div>`;
}

Object.assign(acts, {
  yard: () => open(() => `<h2>Build ships</h2><div class="list tall">${shipOrders(G.s)}</div><div class="row end wrap">${btn('Done', 'close', '', { cls: 'primary' })}</div>`),
  rebuild: () => { const s = G.s, r = me(s), n = orderWings(r, lostWings(s, r)); if (n) toast(`${n} wings on order. They are built one after another as alloy comes in.`); },
  enough: () => { const s = G.s, r = me(s); r.best = count(s.fleets.filter(f => f.realm === r.id && !f.levy && !f.fort).flatMap(f => f.wings.flatMap((n, k) => new Array(n).fill(k) as number[]))); r.peak = strength(s); },
  order: (a: string, b: string) => {
    const s = G.s, r = me(s), k = Number(a);
    for (let i = 0; i < Number(b); i++) if (r.orders.length || r.queue.length > 1 || queueWing(s, r, k)) orderWings(r, new Array(10).fill(0).map((_, c) => (c === k ? 1 : 0)));
  },
  unorder: (a: string) => { const r = me(G.s), i = r.orders.lastIndexOf(Number(a)); if (a === '0') r.orders = []; else if (i >= 0) r.orders.splice(i, 1); },
  askShips: (a: string) => { const v = G.s.realms[Number(a)]; if (v && shipsOffer(G.s, v).ok) { const f = sendShips(G.s, v); if (f) toast(`${f.name} is on its way, ${n0(points(f.ships))} strength.`); } },
});
