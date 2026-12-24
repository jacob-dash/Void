// The war below: nineteen fields around the seat of government, your regiments and theirs. Also the
// Army tab, and the small boxes about people and holding out that other screens show.

import { held, me, type Land, type Reg, type State, type Sys } from '../dynasty/core.ts';
import {
  ARMS, GROUND, GROUND_MAX, HEX, MILITIA, SOLDIER, abroad, armyMax, armyPay, armySize, at, holdout, odds, orbitOf, orderReg, pullBlock, pullOut,
  reachable, reserve, sendBlock, sendTroops, sideRealm, station, stationBlock, stationed, train, trainBlock, travel, will, yearsText, type Ground,
} from '../dynasty/ground.ts';
import { PEOPLES, WAYS, bond, cultOf, floorOf, following, isHead, realmCult, strangers, turnRate, turnYears, turning, waysOf } from '../dynasty/culture.ts';
import { G, acts, btn, close, esc, meter, n0, realmDot, signed, tip, toast, tone } from './ctx.ts';
import { myWorlds, richText } from './planet.ts';

const dot = (id: string) => `<span class="dot" style="--c:${PEOPLES[id].color}"></span>${PEOPLES[id].name}`;
const why = (l: { v: number; text: string }[], d = 0) => l.map(x => `<div class="why"><span>${esc(x.text)}</span><b>${signed(x.v, d)}</b></div>`).join('');

// ---- Culture boxes ----------------------------------------------------------------------------

/** Who lives here, what they feel about the house above them, and how you treat them. */
export function peopleBox(s: State, y: Sys): string {
  const id = cultOf(y), p = PEOPLES[id], o = s.realms[y.owner], head = s.realms[s.heads?.[id] ?? 0], same = o && !o.reaver ? bond(s, y, o) : 2;
  let h = `<h3>People</h3><div class="kv"${tip(`${p.text}<br>Family: ${p.kin}. ${p.grit > 1 ? 'Hard fighters on their own soil.' : p.grit < 1 ? 'No soldiers by nature.' : ''}`)}><span>${dot(id)}</span><b class="${same === 2 ? 'ok' : same ? 'warn' : 'bad'}">${!o || o.reaver ? '' : same === 2 ? (isHead(s, o) ? 'look up to this house' : 'one people with their house') : same ? 'cousins of their house' : 'strangers to their house'}</b></div>
  <div class="kv"${tip('The strongest house of a people is its head. Worlds of that people welcome it, and settle quickly under it.')}><span>Their head</span><span>${head?.alive ? realmDot(head) : 'Nobody'}</span></div>`;
  if (o?.id !== s.player || same === 2) return h;
  const low = floorOf(s, y), w = waysOf(s, y), rate = turnRate(s, y);
  h += `<div class="kv"${tip(`${why(strangers(s, y))}<div class="why">Unrest never sinks below this while they are strangers</div>`)}><span>Unrest that stays</span><b class="${low > 27 ? 'bad' : 'warn'}">${n0(low)}</b></div>
  <div class="kv"${tip(`${why(turning(s, y), 1)}<div class="why">Percent a year</div>`)}><span>Becoming ${PEOPLES[realmCult(s, o)].name}</span><b>${n0(y.conv ?? 0)}%${rate ? `, ${turnYears(s, y).toFixed(0)} years left` : ''}</b></div>${meter(y.conv ?? 0, 100, 'neutral')}
  <div class="seg wrap">${WAYS.map((x, i) => btn(x.name, 'ways', y.id, { b: i, cls: `mini ${w === i ? 'on' : ''}`, tip: `${x.text}<br>${x.cost ? `${x.cost} credits a day` : 'Free'}` })).join('')}</div>
  <small>A governor of their own people calms them. So does making it a vassal of their people.</small>`;
  return h;
}
/** Your own people, and everybody else under your crown. */
export function cultureBox(s: State): string {
  const r = me(s), id = realmCult(s, r), head = s.realms[s.heads?.[id] ?? 0], all = s.systems.filter(y => y.owner > 0 && cultOf(y) === id).length, odd = held(s, r.id).filter(y => bond(s, y, r) < 2);
  const by = new Map<string, number>();
  for (const y of odd) by.set(cultOf(y), (by.get(cultOf(y)) ?? 0) + 1);
  return `<h3>Your people</h3><div class="kv"${tip(PEOPLES[id].text)}><span>${dot(id)}</span><b>${following(s, r)} of their ${all} worlds are yours</b></div>
  <div class="kv"${tip('Take worlds of your own people and they welcome you: a third of the anger for their head, half for any other house of theirs.')}><span>Head of the ${PEOPLES[id].name}</span><span>${head?.alive ? (head.id === r.id ? '<b class="ok">you</b>' : realmDot(head)) : 'nobody'}</span></div>
  ${odd.length ? `<div class="kv"${tip([...by].map(([k, n]) => `${dot(k)}: ${n}`).join('<br>'))}><span>Worlds of other peoples</span><b class="warn">${odd.length}</b></div><small>Unless told otherwise:</small><div class="seg wrap">${WAYS.map((x, i) => btn(x.name, 'waysAll', i, { cls: `mini ${(r.ways ?? 1) === i ? 'on' : ''}`, tip: `${x.text}<br>${x.cost ? `${x.cost} credits a day for each world` : 'Free'}` })).join('')}</div>` : ''}
  <div class="row wrap">${btn('Map of peoples', 'peoples', '', { cls: 'mini', tip: 'Key C' })}</div>`;
}
/** What happens here after the orbit is lost. */
export function holdBox(s: State, y: Sys): string {
  const L = y.land;
  if (L) {
    const mine = sideRealm(y, 1) === s.player || y.owner === s.player, orbit = orbitOf(s, y), a = L.regs.filter(u => u.side).length, d = L.regs.length - a;
    return `<div class="alert ${y.owner === s.player ? 'bad' : ''}" data-act="ground" data-a="${y.id}"><b>${a ? 'War on the ground' : 'Under blockade, and holding out'}</b><br><small>${d} regiments below${a ? `, ${a} against them` : ''}. Food for ${yearsText(L.stock)}${orbit === 1 ? '' : ', while nobody holds the orbit it lasts'}.</small></div><div class="row wrap">${btn(mine ? 'Go to the surface' : 'Watch the surface', 'ground', y.id, { cls: mine ? 'primary' : '' })}</div>`;
  }
  const h = holdout(s, y);
  if (!h || y.occ) return y.owner === s.player && !y.occ ? `<div class="kv"${tip('Build Shelters or station a regiment, and it holds out on the ground after that.')}><span>Without its orbit</span><b>falls in days</b></div>` : '';
  const t = y.troops?.n.reduce((a, b) => a + b, 0) ?? 0;
  return `<div class="kv"${tip(`${s.realms[y.owner]?.seat === y.id ? 'A capital does not surrender because the sky is lost. ' : ''}Somebody has to starve it out, or land troops and take it field by field.${will(s, y, y.owner === s.player ? 0 : s.player).map(x => `<br>${esc(x.text)}`).join('')}`)}><span>Without its orbit</span><b>holds ${yearsText(h.days)}</b></div><div class="kv"><span>On the ground</span><b>${h.militia} militia${t ? `, ${t} regiment${t > 1 ? 's' : ''}` : ''}</b></div>`;
}
/** Regiments that live here, to calm a world or to hold it. */
export function troopsBox(s: State, y: Sys): string {
  const r = me(s);
  if (y.owner !== r.id || y.occ || y.land) return '';
  return `<div class="kv"${tip('They calm the world and hold out below when the orbit is lost.')}><span>Regiments</span><span class="row troops">${[0, 1, 2].map(k => `${unitIcon(k, 'var(--accent)')}<b>${y.troops?.n[k] ?? 0}</b>${btn('+', 'station', y.id, { b: `${k}:1`, cls: 'mini', off: stationBlock(s, r, y, k, 1), tip: `Station ${ARMS[k].name.toLowerCase()}` })}${(y.troops?.n[k] ?? 0) >= 1 ? btn('&minus;', 'station', y.id, { b: `${k}:-1`, cls: 'mini', tip: 'Fetch one back' }) : ''}`).join('')}</span></div>`;
}

// ---- The Army tab -----------------------------------------------------------------------------------

/** Map symbols everybody knows: a cross for foot, an oval for armour, a dot for guns, one stroke for militia. */
const sign = (k: number) => (k === 0 ? '<path d="M-9-6L9 6M-9 6L9-6"/>' : k === 1 ? '<ellipse rx="6" ry="3.600"/>' : k === 2 ? '<circle r="3" fill="#1b1a18"/>' : '<path d="M-9 6L9-6"/>');
const unitIcon = (k: number, color: string, w = 26) => `<svg width="${w}" height="${w * 0.7}" viewBox="-11 -8 22 16" aria-hidden="true"><rect x="-10" y="-7" width="20" height="14" rx="2" fill="${color}"/><g stroke="#1b1a18" stroke-width="1.600" fill="none">${sign(k)}</g></svg>`;
export function army(s: State): string {
  const r = me(s), p = r.army ?? [0, 0, 0], full = armySize(s, r), max = armyMax(s, r);
  const cards = [0, 1, 2].map(k => { const a = ARMS[k], q = r.drill?.filter(d => d.k === k).length ?? 0; return `<div class="ware panel"><div class="row between"><h2 class="row">${unitIcon(k, 'var(--accent)', 34)}${a.name}</h2><b class="num">${p[k].toFixed(p[k] % 1 > 0.05 ? 1 : 0)} <small class="dim">ready</small></b></div><p class="soft">${a.text}</p><div class="row between"><span>${a.alloy} alloy, ${a.credits} credits, ${a.days} days${q ? ` <small class="warn">${q} in training</small>` : ''}</span><span class="row">${btn('Train one', 'train', k, { b: 1, off: trainBlock(s, r, k) })}${btn('Three', 'train', k, { b: 3, off: trainBlock(s, r, k) })}</span></div></div>`; }).join('');
  const fights = s.systems.filter(y => y.land && (y.owner === r.id || y.land.by === r.id));
  const rows = myWorlds(s).map(y => { const h = holdout(s, y); return `<div class="kv armrow"><span class="grow" data-act="enter" data-a="${y.id}" style="cursor:pointer"><b>${esc(y.name)}</b> <small>${richText(y)}</small></span><small>${y.occ ? '<span class="bad">occupied</span>' : y.land ? '<span class="bad">under blockade</span>' : h ? `holds ${yearsText(h.days)}, ${h.militia} militia` : 'falls with its orbit'}</small><span class="arm">${troopsBox(s, y).replace(/^.*?<span class="row troops">/, '<span class="row troops">').replace(/<\/div>$/, '') || ''}</span></div>`; }).join('');
  return `<div class="wares">${cards}</div>${fights.length ? `<h3>On the ground now</h3>${fights.map(y => `<div class="wrap"><b>${esc(y.name)}</b>${holdBox(s, y)}</div>`).join('')}` : ''}<h3>Your worlds without their orbit</h3>${rows}
  <p class="soft">${full.toFixed(0)} of ${max} regiments. Every two worlds and every Barracks make room for more.</p>`;
}
export function armySide(s: State): string {
  const r = me(s), kv = (k: string, v: string, t = '') => `<div class="kv"${tip(t)}><span>${k}</span><b>${v}</b></div>`;
  return `<h3>Regiments</h3>${kv('All together', `${armySize(s, r).toFixed(0)} of ${armyMax(s, r)}`)}${kv('Standing by', reserve(r).toFixed(1))}${kv('Stationed', String(stationed(s, r.id)))}${kv('Fighting', String(abroad(s, r.id)))}${kv('Pay', `${armyPay(s, r).toFixed(1)} credits a day`, `${SOLDIER} for each`)}
  ${r.drill?.length ? `<h3>In training</h3>${r.drill.map((d, i) => `<div class="kv"><span>${ARMS[d.k].name}</span><b>${i ? 'waits' : `${Math.ceil(d.left)} days`}</b></div>`).join('')}` : ''}
  <h3>How it works</h3><p class="soft">Most worlds fall when their garrison in orbit is beaten. Capitals do not, and neither does any world with Shelters or regiments.</p><p class="soft">Then somebody has to stay above it until the food runs out, for years, or land and take the seat of government. Troops fly in from here, and need your fleet in orbit as long as they fight.</p><p class="soft">People do not fight hard for a foreign house, least of all against their own.</p>`;
}

// ---- The surface ----------------------------------------------------------------------------------------

const R = 54, W3 = Math.sqrt(3);
const cx = (i: number) => R * W3 * (HEX[i].q + HEX[i].r / 2), cy = (i: number) => R * 1.5 * HEX[i].r;
const corner = (i: number, k = 1) => Array.from({ length: 6 }, (_, j) => { const a = Math.PI / 3 * j + Math.PI / 6; return `${(cx(i) + Math.cos(a) * R * k).toFixed(1)},${(cy(i) + Math.sin(a) * R * k).toFixed(1)}`; }).join(' ');
const SOIL: Record<Sys['kind'], [string, string]> = { food: ['#39452f', '#5a6b43'], ore: ['#4a3a2f', '#75593f'], fuel: ['#2e424a', '#47676f'], trade: ['#45402f', '#6e6442'] };
/** What the ground looks like: drawn small, behind the troops. */
const SCENE: Record<Ground, string> = {
  seat: '<path d="M-17 9V-3h5v-6h4v6h5v-11h6v11h5v-6h4v6h5V9z"/><path d="M0-14v-8l8 3-8 3"/>',
  city: '<path d="M-17 9V-6h7v-6h7v18h2V-9h8V-3h9V9z"/>',
  works: '<path d="M-16 9V-3l8 5v-5l8 5v-13h5v13h10V9z"/>',
  port: '<path d="M-17 5h34v4h-34zM-5 3V-9L0-15 5-9V3z"/>',
  ridge: '<path d="M-20 9L-8-10-1 1 6-8 20 9z"/>',
  plain: '',
};
const view = { from: -2, picked: new Set<number>(), sys: -1 };
/** Which side the player is on here (-1 = watching). */
const sideOfMe = (s: State, y: Sys): -1 | 0 | 1 => (y.owner === s.player ? 0 : y.land?.by === s.player ? 1 : -1);
const chosen = (L: Land, side: number) => L.regs.filter(u => view.picked.has(u.id) && u.side === side);
const color = (s: State, y: Sys, side: 0 | 1) => { const a = s.realms[y.owner].color, b = s.realms[y.land!.by].color; return side ? (a === b ? '#e06c6c' : b) : a; };

function counter(s: State, y: Sys, u: Reg, x: number, py: number): string {
  const on = view.picked.has(u.id), c = color(s, y, u.side);
  return `<g transform="translate(${x} ${py})" ${sideOfMe(s, y) === u.side ? `data-act="unit" data-a="${u.id}" style="cursor:pointer"` : ''}${tip(`<b>${ARMS[u.k].name}</b>, ${n0(u.n)} of ${u.k === MILITIA ? 80 : 100}${u.dig > 0.2 ? `<br>Dug in ${n0(u.dig * 100)}%` : ''}${u.to >= 0 ? '<br>On the move' : ''}`)}>
  <rect x="-12" y="-9" width="24" height="17" rx="2.500" fill="${c}" stroke="${on ? '#fff' : '#1b1a18'}" stroke-width="${on ? 2.4 : 1.2}"/><g stroke="#1b1a18" stroke-width="1.700" fill="none" transform="scale(.95)">${sign(u.k)}</g>
  ${u.dig > 0.5 ? `<path d="M-12 10.500q3-3 6 0t6 0 6 0 6 0" fill="none" stroke="${c}" stroke-width="1.600"/>` : ''}<rect x="-12" y="${u.dig > 0.5 ? 13 : 10}" width="24" height="2.500" fill="#1b1a18"/><rect x="-12" y="${u.dig > 0.5 ? 13 : 10}" width="${(24 * Math.min(1, u.n / 100)).toFixed(1)}" height="2.500" fill="${u.n > 60 ? '#7fbf8f' : u.n > 35 ? '#d9a657' : '#e06c6c'}"/></g>`;
}
function board(s: State, y: Sys): string {
  const L = y.land!, side = sideOfMe(s, y), sel = side < 0 ? [] : chosen(L, side), goals = new Set(sel.flatMap(u => reachable(L, u))), [dark, light] = SOIL[y.kind];
  let h = `<svg class="field" viewBox="-268 -252 536 504"><defs><radialGradient id="soil" cx="38%" cy="32%"><stop offset="0" stop-color="${light}"/><stop offset="1" stop-color="${dark}"/></radialGradient></defs><circle r="248" fill="url(#soil)" opacity=".5"/>`;
  for (let i = 0; i < HEX.length; i++) {
    const g = L.map[i] as Ground, own = L.own[i] as 0 | 1, fight = [0, 1].some(k => at(L, i, k as 0 | 1).length && L.regs.some(u => u.to === i && u.side !== k)), t = goals.has(i);
    let note = `<b>${GROUND[g].name}</b><br>${GROUND[g].text}<br>Held by ${esc(s.realms[sideRealm(y, own)].name)}${GROUND[g].def > 1 ? `<br>Defenders fight ${n0(GROUND[g].def * 100 - 100)}% better` : ''}`;
    if (t && side >= 0) {
      const foe = (1 - side) as 0 | 1, able = sel.filter(u => reachable(L, u).includes(i)), all = [...new Set([...able, ...L.regs.filter(u => u.side === side && u.to === i)])];
      if (at(L, i, foe).length) { const [a, d] = odds(s, y, i, side as 0 | 1, all); note += `<br><b class="${a > d * 1.2 ? 'ok' : a > d * 0.8 ? 'warn' : 'bad'}">Attack ${a.toFixed(1)} against ${d.toFixed(1)}</b>`; } else note += '<br><span class="ok">Nobody stands there</span>';
    }
    h += `<g data-act="hex" data-a="${i}" style="cursor:pointer"${tip(note)}><polygon points="${corner(i, 0.96)}" fill="${color(s, y, own)}" fill-opacity="${own ? 0.42 : 0.17}" stroke="${t ? '#ece8e1' : view.from === i ? '#ece8e1' : 'rgba(27,26,24,.75)'}" stroke-width="${t || view.from === i ? 2.6 : 1.6}" ${t && view.from !== i ? 'stroke-dasharray="6 5"' : ''}/>
    <g transform="translate(${cx(i).toFixed(1)} ${(cy(i) - 3).toFixed(1)}) scale(1.25)" fill="#ece8e1" fill-opacity="${g === 'seat' ? 0.5 : 0.24}" stroke="#ece8e1" stroke-opacity=".3">${SCENE[g]}</g>${fight ? `<polygon class="fight" points="${corner(i, 0.88)}" fill="none" stroke="#e06c6c" stroke-width="3.500"/>` : ''}</g>`;
  }
  for (let i = 0; i < HEX.length; i++) for (const k of [0, 1] as const) at(L, i, k).forEach((u, j, all) => { h += counter(s, y, u, cx(i) + (j - (all.length - 1) / 2) * 27, cy(i) + (k ? 24 : -26)); });
  for (const u of L.regs) if (u.to >= 0 && u.at >= 0) {
    const ax = cx(u.at), ay = cy(u.at), bx = cx(u.to), by = cy(u.to), hot = at(L, u.to, (1 - u.side) as 0 | 1).length > 0;
    h += `<path d="M${(ax + (bx - ax) * 0.3).toFixed(1)} ${(ay + (by - ay) * 0.3).toFixed(1)}L${(ax + (bx - ax) * 0.68).toFixed(1)} ${(ay + (by - ay) * 0.68).toFixed(1)}" stroke="${hot ? '#e06c6c' : '#ece8e1'}" stroke-width="4" marker-end="url(#tip${hot ? 1 : 0})" pointer-events="none"/>`;
  }
  return `${h}<defs>${['#ece8e1', '#e06c6c'].map((c, i) => `<marker id="tip${i}" viewBox="0 0 8 8" refX="4" refY="4" markerWidth="3.200" markerHeight="3.200" orient="auto"><path d="M0 0L8 4 0 8z" fill="${c}"/></marker>`).join('')}</defs></svg>`;
}
export function groundPage(s: State): string {
  const y = s.systems[G.sys], L = y?.land;
  if (!L) return `<div class="realm"><nav class="row">${btn('Back', 'enter', y?.id ?? 0)}</nav><section class="main"><h2>${esc(y?.name ?? '')}</h2><p>${y?.occ ? `It has fallen. ${esc(s.realms[y.occ].name)} holds it now.` : 'The fighting here is over.'}</p></section></div>`;
  if (view.sys !== y.id) { view.sys = y.id; view.from = -2; view.picked.clear(); }
  const side = sideOfMe(s, y), orbit = orbitOf(s, y), r = me(s), by = s.realms[L.by], boats = L.regs.filter(u => u.at < 0), no = side < 0 ? ' ' : sendBlock(s, r, y), p = r.army ?? [0, 0, 0], fly = side < 0 ? 0 : travel(s, r, y);
  const kv = (k: string, v: string, t = '') => `<div class="kv"${tip(t)}><span>${k}</span><b>${v}</b></div>`, sum = (k: 0 | 1) => L.regs.filter(u => u.side === k), mine = side < 0 ? [] : chosen(L, side);
  const list = (k: 0 | 1) => { const l = sum(k), c = L.coming.filter(x => x.side === k); return `<div class="kv"><span>${realmDot(s.realms[sideRealm(y, k)])}</span><b>${l.length} regiments</b></div><small>${[0, 1, 2, 3].filter(t => l.some(u => u.k === t)).map(t => `${l.filter(u => u.k === t).length} ${ARMS[t].name.toLowerCase()}`).join(', ') || 'nobody on the ground'}${c.length ? `. ${c.length} more in ${Math.max(1, Math.ceil(Math.min(...c.map(x => x.day)) - s.day))} days` : ''}. Lost ${L.lost[k].toFixed(1)}</small>`; };
  return `<div class="realm"><nav class="row">${btn('Back', 'enter', y.id, { tip: 'Escape' })}${btn('Map', 'sys', y.id)}<h2>The war for ${esc(y.name)}</h2><small>${L.regs.some(u => u.side) ? '' : 'Nobody has landed yet.'}</small></nav>
  <section class="main surfacewar">${board(s, y)}${boats.length ? `<div class="boats"><b>In orbit, ready to land</b><div class="row wrap">${boats.map(u => `<button class="mini ${view.picked.has(u.id) ? 'on' : ''}" ${side === 1 ? `data-act="unit" data-a="${u.id}"` : 'disabled'}>${unitIcon(u.k, color(s, y, 1))} ${n0(u.n)}${u.to >= 0 ? ' landing' : ''}</button>`).join('')}</div></div>` : ''}</section>
  <section class="side"><h3>The siege</h3>${kv('In orbit', orbit === 1 ? realmDot(by) : orbit < 0 ? 'both fleets' : 'no enemy', 'Attackers without a fleet above them get no supplies and slowly melt away.')}
  ${kv('Food below', yearsText(L.stock), 'Runs down while the enemy holds the orbit, faster when they hold cities, works or the landing field. At nothing, the world gives up.')}${meter(L.stock, L.full, L.stock < L.full * 0.25 ? 'low' : 'neutral')}${kv('Began', `${yearsText(s.day - L.since)} ago`)}
  ${will(s, y, L.by).map(x => `<div class="kv"><span>${esc(x.text)}</span><b class="${tone((x.v - 1) * (side ? -1 : 1))}">x${x.v}</b></div>`).join('')}
  <h3>Below</h3>${list(0)}${list(1)}
  ${side < 0 ? '<p class="soft">Not your war. You can only watch.</p>' : `<h3>Send regiments</h3><small>Standing by: ${[0, 1, 2].map(k => `${p[k].toFixed(p[k] % 1 > 0.05 ? 1 : 0)} ${ARMS[k].name.toLowerCase()}`).join(', ')}. ${fly} days to get here, ${GROUND_MAX} at most.</small>
  <div class="row wrap">${[0, 1, 2].map(k => btn(`1 ${ARMS[k].name.toLowerCase()}`, 'sendArmy', y.id, { b: k, cls: 'mini', off: no || (p[k] < 0.25 ? 'None standing by' : '') })).join('')}${btn('Everybody', 'sendArmy', y.id, { b: 'all', cls: 'primary', off: no })}${btn('Train more', 'tab', 'army', { cls: 'mini' })}</div>
  <h3>Command</h3><div class="check top ${L.hand ? '' : 'on'}" data-act="lead" data-a="${y.id}"><i></i><div class="grow">Leave it to the general<small>${L.hand ? 'You give the orders. Nobody moves without you.' : 'They pick the weakest way to the seat. Give an order yourself and you take over.'}</small></div></div>
  ${L.hand ? `<p class="soft">Click a field to pick everybody in it, then a field next to it. Attack from more than one side: every further direction adds 12%. Guns fire from where they stand.</p>${mine.length ? `<div class="kv"><span>${mine.length} picked</span>${btn('Hold here', 'holdUnits', '', { cls: 'mini' })}</div>` : ''}` : ''}
  ${side === 1 ? `<div class="check top ${L.bomb ? 'on' : ''}" data-act="bomb" data-a="${y.id}"${tip('Food runs out 60% faster and nobody stays dug in. The people will not forget: more unrest, for years.')}><i></i><div class="grow">Fire on the surface from orbit<small>Faster, and they will hate you for it.</small></div></div><div class="row wrap">${btn('Pull everybody out', 'pullOut', y.id, { cls: 'danger', off: pullBlock(s, r, y) })}</div>` : ''}`}
  <h3>${dot(cultOf(y))}</h3><p class="soft">${PEOPLES[cultOf(y)].text}</p></section></div>`;
}

/** The world on screen, if the player has a say in it. */
const mineNow = () => { const y = G.s.systems[G.sys]; return y?.land && sideOfMe(G.s, y) >= 0 ? { y, L: y.land, side: sideOfMe(G.s, y) as 0 | 1 } : null; };
const take = (L: Land) => { if (!L.hand) { L.hand = true; toast('You are in command here. The general waits.'); } };
const drop = () => { view.from = -2; view.picked.clear(); };
Object.assign(acts, {
  ground: (a: string) => { close(); G.sys = Number(a); G.fleet = 0; G.screen = 'ground'; },
  unit: (a: string) => { const m = mineNow(), u = m?.L.regs.find(x => x.id === Number(a)); if (!m || !u || u.side !== m.side) return; if (view.from !== u.at) { view.picked.clear(); view.from = u.at; } if (!view.picked.delete(u.id)) view.picked.add(u.id); if (!view.picked.size) view.from = -2; },
  hex: (a: string) => {
    const m = mineNow(), i = Number(a);
    if (!m) return;
    const sel = chosen(m.L, m.side), able = sel.filter(u => reachable(m.L, u).includes(i));
    if (sel.length && i === view.from) { drop(); return; }
    if (able.length) { take(m.L); let no = ''; for (const u of able) no = orderReg(m.L, u, i) || no; if (no) toast(no, 'no'); drop(); return; }
    const here = at(m.L, i, m.side);
    view.picked.clear(); view.from = here.length ? i : -2;
    for (const u of here) view.picked.add(u.id);
  },
  holdUnits: () => { const m = mineNow(); if (m) { take(m.L); for (const u of chosen(m.L, m.side)) orderReg(m.L, u, u.at); drop(); } },
  lead: (a: string) => { const y = G.s.systems[Number(a)]; if (y?.land && sideOfMe(G.s, y) >= 0) { y.land.hand = !y.land.hand; drop(); } },
  bomb: (a: string) => { const y = G.s.systems[Number(a)]; if (y?.land?.by === G.s.player) y.land.bomb = !y.land.bomb; },
  sendArmy: (a: string, b: string) => { const s = G.s, y = s.systems[Number(a)], r = me(s), p = r.army ?? [0, 0, 0]; if (!y?.land) return; const no = sendBlock(s, r, y); if (no) { toast(no, 'no'); return; } const n = sendTroops(s, r, y, b === 'all' ? p.map(v => Math.ceil(v)) : [0, 1, 2].map(k => (k === Number(b) ? 1 : 0))); toast(`${n} regiment${n === 1 ? '' : 's'} on the way, ${travel(s, r, y)} days.`); },
  pullOut: (a: string) => { const y = G.s.systems[Number(a)]; if (!y?.land) return; const no = pullOut(G.s, me(G.s), y); drop(); toast(no || 'Everybody is back aboard.', no ? 'no' : ''); },
  train: (a: string, b: string) => { let n = 0, no = ''; for (let i = 0; i < Number(b) && !no; i++) { no = train(G.s, me(G.s), Number(a)); if (!no) n++; } toast(n ? `${n} regiment${n > 1 ? 's' : ''} in training.` : no, n ? '' : 'no'); },
  station: (a: string, b: string) => { const y = G.s.systems[Number(a)], [k, n] = b.split(':').map(Number); if (y) { const no = station(G.s, me(G.s), y, k, n > 0 ? 1 : -1); if (no) toast(no, 'no'); } },
  ways: (a: string, b: string) => { const y = G.s.systems[Number(a)]; if (y?.owner === G.s.player) y.ways = Number(b) as 0 | 1 | 2; },
  waysAll: (a: string) => { const s = G.s, r = me(s); r.ways = Number(a) as 0 | 1 | 2; for (const y of s.systems) if (y.owner === r.id) delete y.ways; },
});
/** Escape: let go of what is picked first, then leave. */
export const letGo = () => { const had = view.from !== -2; drop(); return had; };
