// Battle HUD: commanders and nerve on top, fleets on the left, selection and
// orders at the bottom, minimap. Refreshes a few times a second.
// Trimmed from Voidline Armada: menus and the fleet builder are gone.

import { FORMATION_NAMES, SHIP_DEFS } from '../sim/defs.ts';
import { canJump } from '../sim/orders.ts';
import { DEPLOYMENTS } from '../sim/scenario.ts';
import { STANCE_HOLD, type World } from '../sim/world.ts';
import type { Camera } from '../render/camera.ts';
import { drawMinimap, minimapToWorld } from '../render/overlay.ts';
import { cmdFormation, cmdJumpMode, cmdStop, cmdToggleStance, setSelection, type UIState } from './commands.ts';

export interface SideInfo { house: string; color: string; name: string; note: string; face: string }
export interface HudApi {
  active: boolean;
  world: World;
  cam: Camera;
  ui: UIState;
  speed: number;
  paused: boolean;
  sides: [SideInfo, SideInfo];
  setSpeed(speed: number): void;
  togglePause(): void;
  toggleHelp(): void;
  beginBattle(): void;
  setDeployment(id: string): void;
  retreat(): void;
  finish(): void;
}

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const fmt = (n: number) => Math.round(n).toLocaleString('en-US');

export class Hud {
  private lastUpdate = 0;
  private lastSel = -1;
  private fleetRows: { el: HTMLElement; bar: HTMLElement; num: HTMLElement }[] = [];
  private minimap = $<HTMLCanvasElement>('b-minimap');
  private mctx = this.minimap.getContext('2d')!;
  private resultShown = false;
  private game: HudApi;

  constructor(game: HudApi) {
    this.game = game;
    $('b-speed').addEventListener('click', e => {
      const b = (e.target as HTMLElement).closest('button');
      if (!b) return;
      if (b.id === 'b-help-btn') game.toggleHelp();
      else if (b.id === 'b-retreat') game.retreat();
      else if (b.dataset.speed === '0') game.togglePause();
      else game.setSpeed(Number(b.dataset.speed));
      b.blur();
    });
    $('b-actions').addEventListener('click', e => {
      const b = (e.target as HTMLElement).closest('button');
      if (!b) return;
      const ui = game.ui;
      if (b.dataset.formation) cmdFormation(ui, Number(b.dataset.formation));
      else if (b.id === 'b-stance') cmdToggleStance(ui);
      else if (b.id === 'b-jump') cmdJumpMode(ui);
      else if (b.id === 'b-halt') cmdStop(ui);
      b.blur();
      this.lastSel = -1;
    });
    const mmMove = (e: PointerEvent) => {
      const r = this.minimap.getBoundingClientRect();
      const p = minimapToWorld(game.world, r.width, r.height, e.clientX - r.left, e.clientY - r.top);
      game.cam.centerOn(p.x, p.y);
    };
    this.minimap.addEventListener('pointerdown', e => { this.minimap.setPointerCapture(e.pointerId); mmMove(e); });
    this.minimap.addEventListener('pointermove', e => { if (e.buttons & 1) mmMove(e); });
    $('b-layouts').innerHTML = DEPLOYMENTS.map(d => `<button data-layout="${d.id}" title="${d.blurb}">${d.name}</button>`).join('');
    $('b-layouts').addEventListener('click', e => {
      const b = (e.target as HTMLElement).closest('button');
      if (b?.dataset.layout) { game.setDeployment(b.dataset.layout); b.blur(); this.lastSel = -1; }
    });
    $('b-begin').addEventListener('click', () => { game.beginBattle(); $('b-begin').blur(); });
    $('b-done').addEventListener('click', () => game.finish());
  }

  toggleHelp(): void { $('b-help').classList.toggle('hidden'); }

  start(): void {
    const { world, ui, sides } = this.game;
    this.resultShown = false;
    this.lastSel = -1;
    $('b-result').classList.add('hidden');
    sides.forEach((d, i) => {
      $(`b-side${i}`).style.setProperty('--c', d.color);
      $(`b-side${i}`).innerHTML = `${d.face}<div class="who"><b>${d.house}</b><small>${d.name}${d.note ? ` · ${d.note}` : ''}</small><div class="bar" title="Nerve. At zero this side breaks and runs."><i id="b-nerve${i}"></i></div><small id="b-count${i}"></small></div>`;
    });
    const box = $('b-fleets');
    this.fleetRows = [];
    box.innerHTML = '';
    for (const f of world.fleets) {
      if (f.team !== ui.playerTeam) continue;
      const el = document.createElement('div');
      el.className = 'fleet';
      el.innerHTML = `<div class="name">${f.name}<span></span></div><div class="bar"><i></i></div>`;
      el.addEventListener('click', e => setSelection(ui, f.squads, e.shiftKey));
      el.addEventListener('dblclick', () => {
        const live = f.squads.filter(s => s.alive);
        if (live.length) this.game.cam.centerOn(live.reduce((a, s) => a + s.cx, 0) / live.length, live.reduce((a, s) => a + s.cy, 0) / live.length);
      });
      box.appendChild(el);
      this.fleetRows[f.id] = { el, bar: el.querySelector('i')!, num: el.querySelector('span')! };
    }
  }

  update(now: number): void {
    const g = this.game, { world, ui, cam } = g;
    const dpr = window.devicePixelRatio || 1;
    const mw = this.minimap.clientWidth, mh = this.minimap.clientHeight;
    if (this.minimap.width !== Math.round(mw * dpr)) { this.minimap.width = Math.round(mw * dpr); this.minimap.height = Math.round(mh * dpr); }
    drawMinimap(this.mctx, world, cam, mw, mh, dpr);

    if (now - this.lastUpdate < 200 && this.lastSel === ui.selVersion) return;
    this.lastUpdate = now;
    this.lastSel = ui.selVersion;

    for (let t = 0; t < 2; t++) {
      $(`b-count${t}`).textContent = `${fmt(world.teamShips[t])} of ${fmt(world.teamInitial[t])} ships${world.flagLost[t] ? ' · flagship lost' : ''}`;
      const n = $(`b-nerve${t}`);
      n.style.width = `${world.nerve[t]}%`;
      n.classList.toggle('low', world.nerve[t] < 35);
    }
    const secs = Math.floor(world.time);
    $('b-clock').textContent = ui.deploying ? 'Set up' : `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`;
    $('b-speed').querySelectorAll<HTMLElement>('button[data-speed]').forEach(b => {
      const s = Number(b.dataset.speed);
      b.classList.toggle('on', s === 0 ? g.paused : !g.paused && s === g.speed);
    });
    $('b-retreat').classList.toggle('hidden', ui.deploying || world.winner >= 0);
    $('b-deploy').classList.toggle('hidden', !ui.deploying);
    if (ui.deploying) {
      $('b-layouts').querySelectorAll<HTMLElement>('button').forEach(b => b.classList.toggle('on', b.dataset.layout === world.deployment[ui.playerTeam]));
    }
    $('b-message').textContent = ui.mode === 'jump' ? 'Click a jump destination. Right click cancels.' : now < ui.messageUntil ? ui.message : '';

    for (const f of world.fleets) {
      const row = this.fleetRows[f.id];
      if (!row) continue;
      let alive = 0, sel = false;
      for (const s of f.squads) { alive += s.count; if (s.selected) sel = true; }
      row.num.textContent = fmt(alive);
      row.bar.style.width = `${(100 * alive) / Math.max(1, f.initial)}%`;
      row.el.classList.toggle('sel', sel);
      row.el.classList.toggle('dead', alive === 0);
    }
    this.selection();
    this.groups();

    if (world.winner >= 0 && !this.resultShown) {
      this.resultShown = true;
      const won = world.winner === ui.playerTeam, foe = g.sides[1];
      $('b-result-title').textContent = won ? 'Victory' : 'Defeat';
      $('b-result-text').textContent = won
        ? (world.broke ? `${foe.house} breaks and runs.` : `Nothing of ${foe.house}'s fleet is left.`) + ` You lost ${fmt(world.losses[0])} ships, they lost ${fmt(world.losses[1])}.`
        : `${world.broke ? 'Your line breaks. The survivors are running for home.' : 'The last of your ships is gone.'} You lost ${fmt(world.losses[0])} ships, they lost ${fmt(world.losses[1])}.`;
      $('b-result').classList.remove('hidden');
    }
  }

  private selection(): void {
    const sel = this.game.ui.selection.filter(s => s.alive);
    $('b-sel').classList.toggle('hidden', sel.length === 0);
    if (!sel.length) return;
    const by = new Map<number, { squads: number; alive: number; initial: number }>();
    for (const s of sel) {
      const e = by.get(s.cls) ?? { squads: 0, alive: 0, initial: 0 };
      e.squads++; e.alive += s.count; e.initial += s.initial;
      by.set(s.cls, e);
    }
    $('b-cards').innerHTML = [...by.entries()].sort((a, b) => SHIP_DEFS[a[0]].lineOrder - SHIP_DEFS[b[0]].lineOrder).map(([cls, e]) => {
      const d = SHIP_DEFS[cls];
      return `<div class="sqcard" title="${d.role}"><div class="t">${d.plural}</div><div class="n">${fmt(e.alive)}/${fmt(e.initial)}</div><div class="bar"><i style="width:${(100 * e.alive) / e.initial}%"></i></div></div>`;
    }).join('');
    const parts: string[] = [];
    if (by.size === 1) parts.push(SHIP_DEFS[sel[0].cls].role);
    const ready = sel.filter(canJump).length, held = sel.filter(s => s.interdicted).length;
    if (sel.some(s => s.jumpCharge > 0)) parts.push('Jump drives spooling');
    else parts.push(ready === sel.length ? 'Jump ready' : `Jump ready ${ready}/${sel.length}`);
    if (held) parts.push(`<span class="warn">${held} held by interdictors</span>`);
    if (sel.some(s => s.inspired)) parts.push('<span class="good">Inspired by the titan</span>');
    if (sel.some(s => s.fringe)) parts.push('<span class="bad">In the debris at the rim: no shields, heavier hits</span>');
    if (sel.some(s => s.supported)) parts.push('<span class="good">On shield relay</span>');
    $('b-info').innerHTML = parts.join(' · ');
    const formation = sel.every(s => s.formation === sel[0].formation) ? sel[0].formation : -1;
    $('b-actions').querySelectorAll<HTMLElement>('button[data-formation]').forEach(b => {
      b.classList.toggle('on', Number(b.dataset.formation) === formation);
      b.textContent = FORMATION_NAMES[Number(b.dataset.formation)];
    });
    const hold = sel.every(s => s.stance === STANCE_HOLD);
    $('b-stance').textContent = hold ? 'Holding' : 'Engaging';
    $('b-stance').classList.toggle('on', hold);
    ($('b-jump') as HTMLButtonElement).disabled = ready === 0 || this.game.ui.deploying;
    $('b-jump').classList.toggle('on', this.game.ui.mode === 'jump');
  }

  private groups(): void {
    const html = [1, 2, 3, 4, 5, 6, 7, 8, 9, 0].map(g => {
      const n = this.game.ui.groups[g].filter(s => s.alive).length;
      return n ? `<span>${g}: ${n}</span>` : '';
    }).join('');
    const el = $('b-groups');
    if (el.dataset.html !== html) { el.innerHTML = html; el.dataset.html = html; }
  }
}
