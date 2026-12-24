// Building on a world. A bar along the bottom shows its surface: districts, building slots and the
// queue. Clicking a slot opens the list of what could stand there, or the building that does.

import { direct, grip, me, near, serves, type Build, type Realm, type State, type Sys } from '../dynasty/core.ts';
import { develop } from '../dynasty/actions.ts';
import { exchangeMakes, farmMakes, foundryMakes, portPay, yieldOf } from '../dynasty/economy.ts';
import {
  BUILD, BUILDS, CITY_TAX, DISTRICTS, FORT, FORT_MAX, STORE, buildBlock, buildCost, cancelBuild, cityNeeded, count, garrCap, hasten, isDistrict, levelOf, maxOf, nameOf, planned,
  queueAt, queueBlock, queueBuild, raze, sites, sitesLater, sitesMax, slotGrid, swapBlock, swapBuild, used,
} from '../dynasty/worlds.ts';
import { G, acts, btn, close, esc, meter, n0, open, tip, toast } from './ctx.ts';
import { icon, lock } from './icons.ts';

const GOOD = { food: 'food', ore: 'ore', fuel: 'fuel', trade: 'credits' } as const;

/** What is open in the left panel: '' nothing, 's2' the list for slot 2, 'b:port' a building, 'r:port' its replacement. */
let sel = '', at = -1;
export const picked = (y: Sys) => (at === y.id ? sel : '');
export function choose(y: Sys | undefined, what: string): void {
  sel = what; at = y?.id ?? -1;
  document.getElementById('left')!.scrollTop = 0;
}


/** Who can build here: you, on your own worlds with a queue, or you as the crown, paying for one thing at a time. */
const mine = (s: State, y: Sys) => y.owner === s.player;
const helps = (s: State, y: Sys) => !mine(s, y) && serves(s, y.owner, s.player);
const block = (s: State, y: Sys, k: Build) => (mine(s, y) ? queueBlock(s, me(s), y, k) : buildBlock(s, me(s), y, k));

/** What one more stage does on this very world, in numbers. `no` = nothing more to gain. */
export function gain(s: State, y: Sys, k: Build, lvl = levelOf(y, k)): { text: string; no?: boolean } {
  const r = s.realms[y.owner] ?? me(s), have = count(s, r.id, k);
  switch (k) {
    case 'works': return { text: `+${((yieldOf(s, y) * 0.4) / (1 + 0.4 * y.works)).toFixed(2)} ${GOOD[y.kind]} a day` };
    case 'city': return { text: `+1 building slot, +${CITY_TAX} credits a day` };
    case 'fort': { const next = FORT[Math.min(FORT_MAX, lvl + 1)]; return { text: `Garrison ${lvl ? `${garrCap({ ...y, bastion: lvl })} to ` : ''}${garrCap({ ...y, bastion: Math.min(FORT_MAX, lvl + 1) })}${lvl === 1 ? ', closes the lanes' : next.name === 'Watch post' ? ', first step to a gate' : ''}` }; }
    case 'base': return { text: 'Supplies fleets up to 2 jumps out' };
    case 'port': return { text: `+3 hauler berths, +${(portPay(s, y) || 0.22 * near(s, y.id).length).toFixed(1)} credits a day` };
    case 'foundry': return { text: `+${foundryMakes(y).toFixed(2)} alloy a day` };
    case 'farm': return { text: `+${farmMakes(y).toFixed(2)} food a day` };
    case 'exchange': return { text: `+${exchangeMakes(y).toFixed(2)} credits a day` };
    case 'store': return { text: `+${STORE} room for food, ore and fuel` };
    case 'yard': return have >= 4 ? { text: 'You have four already. More do nothing.', no: true } : { text: 'Wings build 25% faster' };
    case 'barracks': return y.bastion ? { text: `Garrison ${garrCap({ ...y, extra: y.extra?.filter(x => x !== 'barracks') })} to ${garrCap({ ...y, extra: [...(y.extra ?? []), 'barracks'] })}` } : { text: 'Garrison +30%, once there are walls', no: true };
    case 'academy': return have ? { text: 'You have one already. A second does nothing.', no: true } : { text: 'Everyone in training learns 50% faster' };
    case 'court': return have >= 2 ? { text: 'You have two already. More do nothing.', no: true } : { text: `Worlds you can run: ${grip(s, r)} to ${grip(s, r) + 1}, you run ${direct(s, r.id).length}` };
  }
}
const price = (r: Realm, c: { alloy: number; credits: number; days: number }) => `<span class="cost"><span class="${r.alloy < c.alloy ? 'bad' : ''}">${c.alloy} alloy</span><span class="${r.credits < c.credits ? 'bad' : ''}">${c.credits} credits</span><span>${c.days} days</span></span>`;
const poor = (r: Realm, c: { alloy: number; credits: number }) => r.alloy < c.alloy || r.credits < c.credits;

// ---- The bar along the bottom ----------------------------------------------------------------

function districtRow(s: State, y: Sys, k: Build): string {
  const lvl = levelOf(y, k), max = maxOf(y, k), later = planned(y, k), can = mine(s, y) || helps(s, y), no = can ? block(s, y, k) : ' ', c = buildCost(y, k, later);
  const boxes = Array.from({ length: max }, (_, i) => {
    if (i < lvl) return `<i class="on"${tip(`<b>${nameOf(y, k)} ${i + 1}</b>`)}></i>`;
    if (i < later) return `<i class="${i === lvl && y.job?.kind === k ? 'now' : 'wait'}"${tip(i === lvl && y.job?.kind === k ? `${Math.ceil(y.job.left)} days left` : 'In the queue')}></i>`;
    return i === later && can ? `<i class="plus ${no ? 'off' : ''}" data-act="lay" data-a="${y.id}" data-b="${k}"${tip(`<b>${nameOf(y, k)} ${i + 1}</b><br>${gain(s, y, k).text}<br>${price(me(s), c)}${no ? `<br><span class="bad">${no}</span>` : ''}`)}>+</i>` : '<i></i>';
  }).join('');
  return `<div class="district ${picked(y) === `b:${k}` ? 'on' : ''}"><div class="dname" data-act="tile" data-a="${y.id}" data-b="b:${k}"${tip(BUILD[k].text)}>${icon(k, y.kind, 26)}<span>${nameOf(y, k)}<small>${lvl} of ${max}</small></span></div><div class="boxes">${boxes}</div></div>`;
}
function tile(s: State, y: Sys, k: Build | '', i: number): string {
  const p = picked(y), can = mine(s, y) || helps(s, y);
  if (!k) return can ? `<button class="tile empty ${p === `s${i}` ? 'on' : ''}" data-act="tile" data-a="${y.id}" data-b="s${i}" aria-label="Empty slot"${tip('Empty slot. Click to choose a building.')}>+</button>` : '<button class="tile empty" disabled aria-label="Empty slot"></button>';
  const lvl = levelOf(y, k), max = maxOf(y, k), job = y.job?.kind === k ? y.job : null, line = !lvl && !job, up = can && lvl > 0 && !job && planned(y, k) === lvl && lvl < max && !block(s, y, k) && !poor(me(s), buildCost(y, k));
  return `<button class="tile ${p === `b:${k}` || p === `r:${k}` ? 'on' : ''} ${line ? 'wait' : ''}" data-act="tile" data-a="${y.id}" data-b="b:${k}" aria-label="${nameOf(y, k)}"${tip(`<b>${nameOf(y, k)}</b>${max > 1 && lvl ? ` ${lvl} of ${max}` : ''}<br>${k === 'fort' && lvl ? FORT[lvl].text : BUILD[k].text}${job ? `<br><span class="warn">${Math.ceil(job.left)} days left</span>` : line ? '<br><span class="warn">In the queue</span>' : up ? '<br><span class="ok">Can be improved</span>' : ''}`)}>${icon(k, y.kind, 34)}${max > 1 && lvl ? `<span class="stages">${Array.from({ length: max }, (_, j) => `<i class="${j < lvl ? 'on' : ''}"></i>`).join('')}</span>` : ''}${up ? '<span class="up"></span>' : ''}${job ? `<span class="fill" style="width:${(100 * (job.total - job.left)) / job.total}%"></span>` : ''}</button>`;
}
function queueList(s: State, y: Sys): string {
  const r = me(s), later = new Map<Build, number>(), rows: string[] = [];
  const row = (k: Build, note: string, i: number, bar = '') => `<div class="qrow">${icon(k, y.kind, 22)}<span class="grow"><b>${esc(nameOf(y, k, k === 'fort' ? (later.get(k) ?? levelOf(y, k)) + 1 : 1))}</b><small>${note}</small>${bar}</span>${i > 0 ? btn('&uarr;', 'sooner', y.id, { b: i, cls: 'mini', tip: 'Build this earlier' }) : ''}${i >= 0 || (mine(s, y) && y.job?.paid) ? btn('&times;', 'callOffBuild', y.id, { b: i, cls: 'mini', tip: i < 0 ? 'Call it off. You get everything back.' : 'Take it off the list' }) : ''}</div>`;
  if (y.job) { rows.push(row(y.job.kind, `${Math.ceil(y.job.left)} days`, -1, meter(y.job.total - y.job.left, y.job.total, 'mid'))); later.set(y.job.kind, levelOf(y, y.job.kind) + 1); }
  (y.queue ?? []).forEach((q, i) => {
    const c = buildCost(y, q.kind, later.get(q.kind) ?? levelOf(y, q.kind));
    rows.push(row(q.kind, !y.job && !i && poor(r, c) ? `<span class="warn">waits for ${r.alloy < c.alloy ? `${c.alloy} alloy` : `${c.credits} credits`}</span>` : `${c.alloy} al ${c.credits} cr`, i));
    later.set(q.kind, (later.get(q.kind) ?? levelOf(y, q.kind)) + 1);
  });
  return rows.join('') || `<small class="dim">${!mine(s, y) ? 'Nothing is being built.' : 'Nothing in line. Line up as much as you like, each is paid for when it starts.'}</small>`;
}
export function surface(s: State): string {
  const y = s.systems[G.sys];
  if (!y || y.owner <= 0 || s.realms[y.owner].reaver) return '';
  const g = slotGrid(s, y), open = Math.max(0, sitesMax(s, y) - Math.max(g.length, sitesLater(s, y))), can = mine(s, y) || helps(s, y);
  const locked = Array.from({ length: open }, () => `<button class="tile locked" ${can ? `data-act="tile" data-a="${y.id}" data-b="b:city"` : 'disabled'} aria-label="Closed slot"${tip('Closed. Each City district opens one more slot.')}>${lock}</button>`).join('');
  return `<section class="grounds"><h3>Districts</h3>${DISTRICTS.map(k => districtRow(s, y, k)).join('')}</section>
  <section class="tiles"><h3>Buildings <span class="dim">${used(y)} of ${sites(s, y)} slots</span></h3><div class="tilegrid">${g.map((k, i) => tile(s, y, k, i)).join('')}${locked}</div></section>
  <section class="line"><h3>${mine(s, y) ? 'Queue' : 'Building now'}</h3><div class="list">${queueList(s, y)}</div></section>`;
}

// ---- The list of buildings, and one building up close ------------------------------------------

const GROUPS: [string, Build[]][] = [
  ['Makes something', ['foundry', 'farm', 'exchange', 'store']],
  ['Fleet and trade', ['base', 'port', 'yard']],
  ['Defence', ['fort', 'barracks']],
  ['Rule', ['court', 'academy']],
];
function card(s: State, y: Sys, k: Build, act: string, no: string): string {
  const c = buildCost(y, k, mine(s, y) ? planned(y, k) : levelOf(y, k)), v = gain(s, y, k), short = !no && poor(me(s), c);
  return `<div class="card ${no ? 'off' : ''}" ${no ? '' : `data-act="${act}" data-a="${y.id}" data-b="${k}"`}><span class="art">${icon(k, y.kind, 34)}</span><div><b>${nameOf(y, k)}</b><span class="${v.no ? 'warn' : 'ok'}">${v.text}</span>${price(me(s), c)}<small>${BUILD[k].text}${maxOf(y, k) > 1 ? ` ${maxOf(y, k)} stages here.` : ''}</small>${no ? `<small class="bad">${no}</small>` : short ? '<small class="warn">Waits in line until you can pay.</small>' : ''}</div></div>`;
}
const headRow = (y: Sys, title: string, sub: string) => `<div class="row between" style="flex-wrap:nowrap;align-items:flex-start"><h2>${title}</h2>${btn('&times;', 'tile', y.id, { b: '', cls: 'mini', tip: 'Close (Escape)' })}</div><small>${sub}</small>`;

function picker(s: State, y: Sys, old: Build | ''): string {
  const act = old ? 'swap' : 'pick';
  return `${headRow(y, old ? `Instead of the ${nameOf(y, old).toLowerCase()}` : 'Choose a building', old ? 'The old one is pulled down when you choose. Nothing you paid for it comes back.' : `For ${esc(y.name)}. It keeps its slot and is improved where it stands.`)}${GROUPS.map(([name, list]) => {
    const l = list.filter(k => !planned(y, k));
    return l.length ? `<h3>${name}</h3>${l.map(k => card(s, y, k, act, old ? swapBlock(s, me(s), y, k) : block(s, y, k))).join('')}` : '';
  }).join('')}`;
}
function detail(s: State, y: Sys, k: Build): string {
  const lvl = levelOf(y, k), max = maxOf(y, k), can = mine(s, y) || helps(s, y), later = mine(s, y) ? planned(y, k) : lvl, no = can ? block(s, y, k) : 'Not yours', c = buildCost(y, k, later), job = y.job?.kind === k, own = mine(s, y);
  let h = `${headRow(y, nameOf(y, k), `${max > 1 ? `Stage ${lvl} of ${max}` : lvl ? 'Built' : job ? 'Being built' : 'In the queue'} on ${esc(y.name)}`)}<div class="big">${icon(k, y.kind, 72)}</div><p class="soft">${BUILD[k].text}</p>`;
  if (can && later < max) h += `<h3>${isDistrict(k) ? 'Build one more' : lvl ? 'Improve it' : 'Next stage'}</h3><div class="ok">${gain(s, y, k, later).text}</div>${price(me(s), c)}<div class="row wrap">${btn(isDistrict(k) ? 'Build' : 'Improve', 'lay', y.id, { b: k, cls: 'primary', off: no, tip: poor(me(s), c) ? 'Waits in line until you can pay.' : '' })}</div>`;
  if (k === 'fort') h += `<h3>Stages</h3>${FORT.slice(1, max + 1).map((f, i) => `<div class="stage ${i < lvl ? 'done' : i === lvl ? 'next' : ''}"${tip(f.text)}><b>${f.name}</b><small>${i === lvl ? f.text : `garrison ${garrCap({ ...y, bastion: i + 1 })}`}</small></div>`).join('')}${max < FORT_MAX ? '<small>Two higher stages need a natural stronghold.</small>' : ''}`;

  if (own && lvl) {
    const stuck = y.siege || y.occ ? 'Not under siege' : k === 'city' && cityNeeded(s, y) ? 'A building stands in the slot it opened' : '';
    h += `<h3>${isDistrict(k) ? 'Make room' : 'This slot'}</h3><div class="row">${isDistrict(k) ? '' : btn('Replace', 'tile', y.id, { b: `r:${k}`, off: stuck || (y.job ? 'Something is being built' : ''), tip: 'Put another building here.' })}${btn(isDistrict(k) ? 'Clear one' : 'Demolish', 'raze', y.id, { b: k, off: stuck, cls: 'danger' })}</div>`;
  }
  return h;
}
/** Takes over the left panel while something is picked; '' = show the world itself. */
export function pickPanel(s: State, y: Sys): string {
  const p = picked(y), can = mine(s, y) || helps(s, y);
  if (!p) return '';
  if (p[0] === 's') return can && !slotGrid(s, y)[Number(p.slice(1))] && Number(p.slice(1)) < slotGrid(s, y).length ? picker(s, y, '') : '';
  const k = p.slice(2) as Build;
  if (p[0] === 'r') return mine(s, y) && levelOf(y, k) ? picker(s, y, k) : '';
  return isDistrict(k) || planned(y, k) ? detail(s, y, k) : '';
}
/** The first free slot, for shortcuts from the picture of the planet. */
export function chooseBuilding(s: State, y: Sys, k: Build): void {
  if (planned(y, k) || isDistrict(k)) choose(y, `b:${k}`);
  else { const i = slotGrid(s, y).indexOf(''); if (i >= 0) choose(y, `s${i}`); }
}
/** Icons in a row, for lists of worlds. */
export const strip = (s: State, y: Sys) => `<span class="strip">${BUILDS.filter(k => !isDistrict(k) && levelOf(y, k)).map(k => icon(k, y.kind, 16)).join('')}${'<i></i>'.repeat(Math.max(0, sites(s, y) - used(y)))}</span>`;

const spot = (a: string) => G.s.systems[Number(a)];
function start(y: Sys, k: Build, slot: number): void {
  const s = G.s, r = me(s), lvl = planned(y, k) + 1, own = mine(s, y), busy = !!y.job;
  const no = own ? (slot >= 0 ? queueAt(s, r, y, k, slot) : queueBuild(s, r, y, k)) : develop(s, y.id, k), name = nameOf(y, k, k === 'fort' ? lvl : 1);
  if (no) return toast(no, 'no');
  // The bar shows the rest by itself.
  if (!own) toast(`${name} started on ${y.name}, ${y.job!.total} days.`);
  else if (!busy && !y.job) toast(`${name} waits on ${y.name} until you can pay for it.`);
}
Object.assign(acts, {
  tile: (a: string, b: string) => { const y = spot(a); if (y) choose(y, b && b === picked(y) ? '' : b); },
  lay: (a: string, b: string) => { const y = spot(a); if (y) start(y, b as Build, -1); },
  pick: (a: string, b: string) => { const y = spot(a); if (!y) return; const p = picked(y); choose(y, ''); start(y, b as Build, p[0] === 's' ? Number(p.slice(1)) : -1); },
  swap: (a: string, b: string) => {
    const y = spot(a), old = picked(y).slice(2) as Build, k = b as Build;
    if (!y || picked(y)[0] !== 'r') return;
    const no = swapBuild(G.s, me(G.s), y, old, k);
    if (no) toast(no, 'no'); else { choose(y, ''); toast(`${BUILD[k].name} started on ${y.name}, ${y.job!.total} days.`); }
  },
  sooner: (a: string, b: string) => hasten(G.s, me(G.s), spot(a), Number(b)),
  callOffBuild: (a: string, b: string) => cancelBuild(G.s, me(G.s), spot(a), Number(b)),
  raze: (a: string, b: string) => { const y = spot(a), k = b as Build; if (y?.owner === G.s.player) open(() => `<h2>${isDistrict(k) ? `Clear one of the ${nameOf(y, k).toLowerCase()}` : `Demolish the ${nameOf(y, k).toLowerCase()}`}?</h2><p>${isDistrict(k) ? 'The ground becomes free again.' : `The slot on ${esc(y.name)} becomes free again.`} Nothing you paid comes back${k === 'fort' ? `, and a garrison of ${n0(y.garr)} goes home` : ''}.</p><div class="row end">${btn('Keep it', 'close')}${btn(isDistrict(k) ? 'Clear it' : 'Demolish', 'razeYes', a, { b, cls: 'danger' })}</div>`, 'small'); },
  razeYes: (a: string, b: string) => { const y = spot(a), k = b as Build; if (y?.owner === G.s.player && !y.occ && !y.siege && !(k === 'city' && cityNeeded(G.s, y))) { raze(y, k); if (!isDistrict(k)) choose(y, ''); } close(); },
});
