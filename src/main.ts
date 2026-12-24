// Boot, clock, input and saves. Screens are HTML strings refreshed a few times a
// second and only written when they change; the maps are canvases drawn every frame.

import { hostile, me, points, ruler, warBetween, type Pending, type State } from './dynasty/core.ts';
import { orderFleet, fleetPath } from './dynasty/economy.ts';
import { SIZES, newState, type Size } from './dynasty/gen.ts';
import { migrate } from './dynasty/migrate.ts';
import { COLORS } from './dynasty/people.ts';
import { blocked, goalTick, tick } from './dynasty/sim.ts';
import { finishBattle } from './dynasty/war.ts';
import { Battle } from './battle/battle.ts';
import { setupFrom } from './battle/setup.ts';
import { simulate, type BattleResult } from './battle/sim/scenario.ts';
import { G, acts, btn, close, esc, fig, open, toast } from './ui/ctx.ts';
import { courtPage, logPage } from './ui/court.ts';
import { battleModal, eventModal, reportModal, sideInfo } from './ui/dialogs.ts';
import { GalaxyView } from './ui/galaxy.ts';
import './ui/people.ts';
import { worldPage } from './ui/world.ts';
import { hoverTip, mapLeft, mapRight, placeAt, placing, stationLeft, stationRight, topBar } from './ui/panels.ts';
import { StationView } from './ui/stationview.ts';
import { planetLeft, planetRight } from './ui/planet.ts';
import { choose, chooseBuilding, picked, surface } from './ui/surface.ts';
import { WorldView } from './ui/worldview.ts';
import './ui/yard.ts';
import './ui/crown.ts';
import { BUILD, FORT, nameOf } from './dynasty/worlds.ts';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const map = new GalaxyView($<HTMLCanvasElement>('map')), deck = new StationView($<HTMLCanvasElement>('deck')), globe = new WorldView($<HTMLCanvasElement>('globe'));
let battle: Battle | null = null;
let frac = 0, dirty = true, lastDraw = 0, lastSave = 0, pressed = false, lastTime = performance.now();
const SAVE = 'voidline-dynasties';

// ---- Saves -----------------------------------------------------------------------------

function save(): void {
  if (!G.playing) return;
  try { localStorage.setItem(SAVE, JSON.stringify(G.s)); lastSave = G.s.day; } catch { toast('Could not save: browser storage is full.', 'no'); }
}
function load(text: string | null): State | null {
  try { const s = JSON.parse(text ?? '') as State; return s && s.realms?.[s.player] ? migrate(s) : null; } catch { return null; }
}
function begin(s: State): void {
  G.s = s; G.playing = true; G.screen = 'map'; G.sys = -1; G.fleet = 0; G.who = me(s).ruler; G.realm = G.them = 0; G.look = -1; G.mod = G.res = 0; G.speed = 0; G.past = []; placing.kind = '';
  lastSave = s.day; frac = 0;
  $('game').classList.remove('hidden');
  close();
  was = 'map'; $('map').classList.remove('hidden'); map.resize(); map.home(s);
}

// ---- Title and menu ------------------------------------------------------------------------

const draft = { house: 'Aurelin', color: COLORS[0], size: 'large' as Size };
function title(): void {
  const old = load(localStorage.getItem(SAVE));
  open(() => `<h2>Voidline Dynasties</h2><p>Build a home, raise a family, and hold a small corner of a galaxy full of people who remember what you did.</p>
    ${old ? `<button class="opt" data-act="resume"><b>Continue</b><small>${esc(me(old).name)}, ${esc(ruler(old, me(old)).name)}</small></button>` : ''}
    <h3 class="wrap">New house</h3><input type="text" id="house" maxlength="16" value="${esc(draft.house)}" aria-label="House name">
    <div class="row wrap">${COLORS.slice(0, 9).map(c => `<button class="swatch ${draft.color === c ? 'on' : ''}" style="--c:${c}" data-act="color" data-a="${c}" aria-label="House colour ${c}"></button>`).join('')}</div>
    <h3 class="wrap">Galaxy</h3><div class="row">${(Object.keys(SIZES) as Size[]).map(k => btn(`${SIZES[k].name}: ${SIZES[k].systems} systems, ${SIZES[k].houses} houses`, 'size', k, { cls: draft.size === k ? 'on' : '' })).join('')}</div>
    <div class="row end wrap">${btn('Load a file', 'import')}${btn('Begin', 'new', '', { cls: 'primary' })}</div>${old ? '<small>Beginning replaces the saved game. Export it from the menu first if you want to keep it.</small>' : ''}`, '', false);
}
function readName(): void { const el = document.getElementById('house') as HTMLInputElement | null; if (el) draft.house = el.value; }
acts.color = a => { readName(); draft.color = a; };
acts.size = a => { readName(); draft.size = a as Size; };
acts.resume = () => { const s = load(localStorage.getItem(SAVE)); if (s) begin(s); };
acts.new = () => {
  readName();
  const seed = Number(new URLSearchParams(location.search).get('seed')) || Math.floor(Math.random() * 1e9);
  begin(newState({ seed, house: draft.house, color: draft.color, size: draft.size }));
  const s = G.s, r = me(s), foe = s.realms[s.told.nemesis], pal = s.realms[s.told.suitor], nest = s.systems[s.told.nest];
  G.fleet = s.fleets.find(f => f.realm === s.player)!.id;
  open(() => `<h2>${s.systems[r.seat].name} is yours</h2><div class="faces wrap">${fig(s, ruler(s, r), 'you', 92)}${foe ? fig(s, ruler(s, foe), foe.name, 92) : ''}${pal ? fig(s, ruler(s, pal), pal.name, 92) : ''}</div>
    <p>Your father is dead, and the chair, the station and six systems pass to you. Two are held by lords who served him and cannot stand each other. ${foe ? `${esc(ruler(s, foe).name)} of ${esc(foe.name)} lost family to him and has not forgiven it. ` : ''}${pal ? `${esc(ruler(s, pal).name)} of ${esc(pal.name)} remembers him kindly and is looking for good marriages.` : ''}</p>
    <p>${nest ? `Reavers sit next door at ${nest.name}. The Home Fleet is selected: right click ${nest.name} to send it, then press Space.` : ''} With no fleet selected, right click opens a world so you can build it up. Dashed squares mark crossings where a fortress would shut the enemy out.</p><p>A second fleet, the Border Watch, already guards your most dangerous border. The clock stops by itself whenever a decision is yours.</p>
    <div class="row end">${btn('Take the chair', 'close', '', { cls: 'primary' })}</div>`);
  save();
};
acts.close = () => close();
acts.menu = () => open(() => `<h2>Menu</h2><p>The game saves itself in this browser. Space pauses, 1 to 5 switch screens, M shows the whole galaxy, H goes home, right click or Enter opens a world, T shows trade roads, G puts a fleet on guard, B builds ships, + and - change speed, Escape closes things.</p>
  <button class="opt" data-act="export"><b>Export save</b><small>A file you can keep or move</small></button><button class="opt" data-act="import"><b>Load a file</b></button>
  <button class="opt" data-act="title"><b>Back to the title</b></button><div class="row end wrap">${btn('Close', 'close', '', { cls: 'primary' })}</div>`, 'small');
acts.title = () => { save(); G.playing = false; $('game').classList.add('hidden'); title(); };
acts.export = () => {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([JSON.stringify(G.s)], { type: 'application/json' }));
  a.download = `voidline-${me(G.s).name.replace(/\W+/g, '-').toLowerCase()}.json`; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
};
acts.import = () => $<HTMLInputElement>('file').click();
$<HTMLInputElement>('file').addEventListener('change', async e => {
  const el = e.target as HTMLInputElement, f = el.files?.[0];
  el.value = '';
  const s = f ? load(await f.text()) : null;
  if (s) { begin(s); save(); } else if (f) toast('That file is not a Voidline Dynasties save.', 'no');
});

// ---- Battles --------------------------------------------------------------------------------

function after(p: Pending, r: BattleResult): void {
  const s = G.s, war = warBetween(s, p.a.realm, p.b.realm)?.id ?? 0;
  const crew = new Map(s.station.people.filter(q => q.fleet).map(q => [q.id, q.name]));
  const rep = finishBattle(s, p, { winner: r.winner, left: r.left, flag: r.flag });
  // The report counts ships of side a (ours) first.
  for (const q of s.station.people) crew.delete(q.id);
  if (!s.fleets.some(f => f.id === G.fleet)) G.fleet = 0;
  reportModal(s, { r: rep, lost: [...crew.values()], war });
  save();
}
acts.fight = () => {
  const s = G.s, p = s.battle;
  if (!p) return;
  try { battle ??= new Battle(); } catch (e) { console.error(e); toast('This browser cannot draw battles (no WebGL2). Leave it to the commander.', 'no'); return; }
  battle.start(setupFrom(s, p), [sideInfo(s, p.a), sideInfo(s, p.b)], r => after(p, r));
};
acts.leave = () => { const p = G.s.battle; if (p) after(p, simulate(setupFrom(G.s, p))); };

// ---- Drawing the page ----------------------------------------------------------------------------

let was = '';
const shown = new Map<string, string>();
function put(id: string, html: string): void {
  if (shown.get(id) === html) return;
  shown.set(id, html);
  const el = $(id), old = [el, ...el.querySelectorAll<HTMLElement>('.list, section, .log')].map(x => x.scrollTop);
  el.innerHTML = html;
  [el, ...el.querySelectorAll<HTMLElement>('.list, section, .log')].forEach((x, i) => { if (old[i]) x.scrollTop = old[i]; });
}
function render(): void {
  const s = G.s;
  let m = '';
  if (G.modal) {
    const h = G.modal.html();
    if (h) m = `<div class="modal ${G.modal.cls ?? ''}">${h}</div>`; else close();
  }
  if (!m && G.playing && !battle?.active) m = s.battle ? battleModal(s, s.battle) : s.events.length ? eventModal(s) : '';
  put('modal', m);
  $('modal').classList.toggle('hidden', !m || !!battle?.active);
  if (!G.playing) return;
  if (G.screen === 'planet' && !s.systems[G.sys]) G.screen = 'map';
  const wide = G.screen === 'court' || G.screen === 'world' || G.screen === 'log';
  $('map').classList.toggle('hidden', G.screen !== 'map');
  $('globe').classList.toggle('hidden', G.screen !== 'planet');
  $('deck').classList.toggle('hidden', G.screen !== 'station');
  $('page').classList.toggle('hidden', !wide);
  // Canvases have no size while hidden, so measure again when the screen changes.
  if (was !== G.screen) { was = G.screen; map.resize(); deck.resize(); globe.resize(); }
  put('top', topBar(s));
  put('left', G.screen === 'map' ? mapLeft(s) : G.screen === 'planet' ? planetLeft(s) : G.screen === 'station' ? stationLeft(s) : '');
  put('right', G.screen === 'map' ? mapRight(s) : G.screen === 'planet' ? planetRight(s) : G.screen === 'station' ? stationRight(s) : '');
  const below = G.screen === 'planet' ? surface(s) : '';
  put('dock', below); $('dock').classList.toggle('hidden', !below); globe.foot = below ? $('dock').offsetHeight + 10 : 0;
  put('page', G.screen === 'court' ? courtPage(s) : G.screen === 'world' ? worldPage(s) : G.screen === 'log' ? logPage(s) : '');
}

const PER: Record<string, number> = { 1: 1, 3: 3, 8: 8 };
function day(): void {
  const s = G.s, from = s.log[s.log.length - 1];
  tick(s);
  goalTick(s);
  const r = me(s);
  G.past.push({ day: s.day, v: { food: r.food, ore: r.ore, fuel: r.fuel, alloy: r.alloy, credits: r.credits } });
  if (G.past.length > 30) G.past.shift();
  // Say what just happened, if it concerns the player.
  for (let i = s.log.lastIndexOf(from) + 1; i < s.log.length; i++) {
    const l = s.log[i];
    // Station gossip stays on the station; everything is in the Chronicle anyway.
    if (l.mine && G.screen !== 'log' && (l.kind !== 'station' || G.screen === 'station')) toast(l.text, l.kind);
  }
  if (s.day - lastSave >= 30) save();
}
function frame(now: number): void {
  requestAnimationFrame(frame);
  const real = Math.min(0.1, (now - lastTime) / 1000);
  lastTime = now;
  if (battle?.active) { battle.frame(now, real); $('modal').classList.add('hidden'); dirty = true; return; }
  const s = G.s, run = G.playing && G.speed > 0 && !G.modal && !blocked(s);
  if (run) {
    frac += real * (PER[G.speed] ?? 1);
    while (frac >= 1 && !blocked(s)) { frac -= 1; day(); dirty = true; }
    if (blocked(s)) frac = 0;
  }
  // Before the canvases: a screen change has to unhide and measure them first.
  if ((G.playing && was !== G.screen) || (!pressed && (dirty || now - lastDraw > 500) && now - lastDraw > 90)) { lastDraw = now; dirty = false; render(); }
  if (G.playing) {
    if (G.look >= 0 && G.screen === 'map') { map.center(s, G.look); map.zoom = Math.max(map.zoom, 0.75); G.look = -1; }
    if (G.screen === 'map') map.draw(s, { sys: G.sys, fleet: G.fleet }, frac, now);
    else if (G.screen === 'planet') { if (s.systems[G.sys]) globe.draw(s, G.sys, now); }
    else if (G.screen === 'station') { deck.placing = placing.kind; deck.sel = G.mod; deck.draw(s, now, run); }
  }
}

// ---- Input -------------------------------------------------------------------------------------

const tipEl = $('tip');
function showTip(html: string, x: number, y: number): void {
  tipEl.classList.toggle('hidden', !html);
  if (!html) return;
  if (tipEl.dataset.h !== html) { tipEl.innerHTML = html; tipEl.dataset.h = html; }
  const w = tipEl.offsetWidth, h = tipEl.offsetHeight;
  tipEl.style.left = `${Math.max(6, Math.min(x + 16, innerWidth - w - 6))}px`;
  tipEl.style.top = `${y + 18 + h > innerHeight ? Math.max(6, y - h - 10) : y + 18}px`;
}
addEventListener('pointermove', e => {
  if (battle?.active) return showTip('', 0, 0);
  const t = (e.target as Element).closest?.<HTMLElement>('[data-tip]');
  if (t) showTip(t.dataset.tip!, e.clientX, e.clientY);
  else if ((e.target as Element).tagName !== 'CANVAS') showTip('', 0, 0);
});
addEventListener('pointerdown', e => { if (!(e.target instanceof HTMLCanvasElement)) pressed = true; }, true);
addEventListener('pointerup', () => { pressed = false; dirty = true; }, true);
addEventListener('pointercancel', () => { pressed = false; }, true);
document.addEventListener('click', e => {
  const t = e.target as Element;
  if (t.id === 'modal' && G.modal?.free) { close(); dirty = true; return; }
  const el = t.closest<HTMLElement>('[data-act]');
  if (!el || (el as HTMLButtonElement).disabled || el.closest('#battle')) return;
  acts[el.dataset.act!]?.(el.dataset.a ?? '', el.dataset.b ?? '');
  el.blur?.();
  showTip('', 0, 0);
  dirty = true;
});
addEventListener('keydown', e => {
  if (battle?.active || !G.playing || e.target instanceof HTMLInputElement || e.ctrlKey || e.metaKey || e.altKey) return;
  const k = e.key, SP = [1, 3, 8];
  if (k === ' ') { e.preventDefault(); if (G.modal?.free) close(); else G.speed = G.speed ? 0 : G.last; }
  else if (k >= '1' && k <= '5') acts.screen(['map', 'station', 'court', 'world', 'log'][Number(k) - 1], '');
  else if (k === 'h') { acts.screen('map', ''); map.home(G.s); }
  else if (k === 'm') { acts.screen('map', ''); if (map.zoom > 0.6) map.fit(G.s); else map.home(G.s); }
  else if (k === 'Enter' && G.screen === 'map' && G.sys >= 0) acts.enter(String(G.sys), '');
  else if (k === 'g') acts.guard(String(G.fleet), '');
  else if (k === 'b') acts.yard('', '');
  else if (k === 'n') { acts.autoBuild('all', ''); toast(me(G.s).autoBuild?.worlds ? 'Auto build is on for worlds, ships and the station.' : 'Auto build is off.'); }
  else if (k === 't') { acts.screen('map', ''); map.roads = !map.roads; }
  else if (k === '+' || k === '=') G.speed = G.last = SP[Math.min(2, SP.indexOf(G.speed) + 1)];
  else if (k === '-') G.speed = SP[SP.indexOf(G.speed) - 1] ?? 0;
  else if (k === 'Escape') { if (G.modal?.free) close(); else if (G.screen === 'planet') { const y = G.s.systems[G.sys]; if (y && picked(y)) choose(y, ''); else G.screen = 'map'; } else if (placing.kind) { placing.kind = ''; G.mod = 0; } else { G.sys = -1; G.fleet = 0; G.mod = 0; G.res = 0; } }
  else return;
  showTip('', 0, 0);
  dirty = true;
});

const mc = $<HTMLCanvasElement>('map');
let drag = false, moved = 0, lx = 0, ly = 0;
mc.addEventListener('pointerdown', e => { mc.setPointerCapture(e.pointerId); if (e.button !== 2) { drag = true; moved = 0; } lx = e.offsetX; ly = e.offsetY; });
mc.addEventListener('pointermove', e => {
  if (drag) { moved += Math.abs(e.offsetX - lx) + Math.abs(e.offsetY - ly); if (moved > 5) { map.pan(e.offsetX - lx, e.offsetY - ly); showTip('', 0, 0); } lx = e.offsetX; ly = e.offsetY; return; }
  map.hover = map.pick(G.s, e.offsetX, e.offsetY);
  mc.style.cursor = map.hover.sys >= 0 || map.hover.fleet ? 'pointer' : 'default';
  const f = G.s.fleets.find(x => x.id === G.fleet), o = G.s.fleets.find(x => x.id === map.hover.fleet);
  showTip(o ? `<b>${esc(o.name)}</b><br>${esc(G.s.realms[o.realm].name)}, strength ${Math.round(points(o.ships))}${f && f.realm === G.s.player && hostile(G.s, f.realm, o.realm) ? '<br><span class="soft">Right click to hunt it down</span>' : ''}` : map.hover.sys >= 0 ? hoverTip(G.s, map.hover.sys, f && f.realm === G.s.player ? fleetPath(G.s, f, map.hover.sys) : null) : '', e.clientX, e.clientY);
});
mc.addEventListener('pointerup', e => {
  if (e.button === 0 && drag && moved <= 5) { const p = map.pick(G.s, e.offsetX, e.offsetY); G.sys = p.sys; G.fleet = p.fleet; }
  if (e.button === 2) order(e.offsetX, e.offsetY);
  drag = false;
});
mc.addEventListener('dblclick', e => { const y = map.pick(G.s, e.offsetX, e.offsetY).sys; if (y >= 0) { acts.enter(String(y), ''); dirty = true; } });
mc.addEventListener('wheel', e => { e.preventDefault(); map.zoomAt(e.offsetX, e.offsetY, Math.exp(-e.deltaY * 0.0013)); }, { passive: false });
mc.addEventListener('pointerleave', () => { map.hover = { sys: -1, fleet: 0 }; showTip('', 0, 0); });
function order(x: number, y: number): void {
  const s = G.s, f = s.fleets.find(q => q.id === G.fleet && q.realm === s.player);
  let to = map.pick(s, x, y).sys;
  const o = s.fleets.find(q => q.id === map.pick(s, x, y).fleet);
  if (f && o && hostile(s, f.realm, o.realm)) { acts.hunt(String(f.id), String(o.id)); dirty = true; return; }
  if (o) to = o.sys;
  if (to < 0) return;
  if (!f) { acts.enter(String(to), ''); dirty = true; return; }
  if (f.rout) { toast(`${f.name} is falling back and takes no orders yet.`, 'no'); return; }
  f.auto = false; f.post = -1;
  if (orderFleet(s, f, to)) { if (G.speed === 0 && f.path.length) toast(`${f.name} will leave for ${s.systems[to].name}. Press Space to let time run.`); } else toast('There is no way there.', 'no');
  dirty = true;
}
const dc = $<HTMLCanvasElement>('deck');
dc.addEventListener('pointermove', e => {
  deck.placing = placing.kind;
  deck.hoverCell = placing.kind ? deck.spot(e.offsetX, e.offsetY) : [-9, -9];
  deck.hoverPerson = placing.kind ? 0 : deck.personAt(e.offsetX, e.offsetY);
  dc.style.cursor = placing.kind ? 'copy' : deck.hoverPerson || deck.modAt(G.s, e.offsetX, e.offsetY) ? 'pointer' : 'default';
  showTip('', 0, 0);
});
dc.addEventListener('pointerup', e => {
  if (e.button === 2) { placing.kind = ''; G.mod = 0; return; }
  if (placing.kind) { deck.placing = placing.kind; const [x, y] = deck.spot(e.offsetX, e.offsetY); placeAt(G.s, x, y); return; }
  G.res = deck.personAt(e.offsetX, e.offsetY);
  G.mod = G.res ? 0 : deck.modAt(G.s, e.offsetX, e.offsetY)?.id ?? 0;
});
const gc = $<HTMLCanvasElement>('globe');
gc.addEventListener('pointermove', e => {
  const h = globe.hover = globe.pick(e.offsetX, e.offsetY), y = G.s.systems[G.sys];
  gc.style.cursor = h ? 'pointer' : 'default';
  showTip(!h || !y ? '' : h.kind === 'lane' ? `Go to ${G.s.systems[h.id].name}` : `<b>${nameOf(y, h.kind)}</b><br>${h.kind === 'fort' && y.bastion ? FORT[y.bastion].text : BUILD[h.kind].text}`, e.clientX, e.clientY);
});
gc.addEventListener('pointerleave', () => { globe.hover = null; showTip('', 0, 0); });
gc.addEventListener('pointerup', e => {
  if (e.button === 2) { G.screen = 'map'; showTip('', 0, 0); dirty = true; return; }
  const h = globe.pick(e.offsetX, e.offsetY), y = G.s.systems[G.sys];
  if (!y) return;
  if (!h) choose(y, '');
  else if (h.kind === 'lane') G.sys = h.id;
  else chooseBuilding(G.s, y, h.kind);
  dirty = true;
});
for (const c of [mc, dc, gc]) c.addEventListener('contextmenu', e => e.preventDefault());
addEventListener('resize', () => { if (battle?.active) battle.resize(); map.resize(); deck.resize(); globe.resize(); });
addEventListener('visibilitychange', () => { if (document.hidden) save(); });
addEventListener('pagehide', save);

if (import.meta.env.DEV) Object.assign(window, { G, acts, map, deck, globe, begin, newState, day, battle: () => battle });
title();
requestAnimationFrame(frame);
