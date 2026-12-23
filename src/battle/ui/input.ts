// Mouse + keyboard. Selection and orders operate on squadrons, never single ships.

import { COLUMN, DISPERSED, LINE, WEDGE } from '../sim/defs.ts';
import type { Squad, World } from '../sim/world.ts';
import type { Camera } from '../render/camera.ts';
import { pickFleet, pickSquad } from '../render/overlay.ts';
import {
  cmdAttack, cmdFormation, cmdJump, cmdJumpMode, cmdLine, cmdMove, cmdStop, cmdToggleStance,
  planLine, say, setSelection, toggleSelected, type UIState,
} from './commands.ts';

export interface GameApi {
  /** False while the strategy screens are up: ignore the keyboard. */
  active: boolean;
  world: World;
  cam: Camera;
  ui: UIState;
  togglePause(): void;
  setSpeed(speed: number): void;
  toggleHelp(): void;
}

const SPEEDS = [1, 2, 4];

export class Input {
  readonly keys = new Set<string>();
  private leftDown = false;
  private rightDown = false;
  private midDown = false;
  private downX = 0;
  private downY = 0;
  private lastX = 0;
  private lastY = 0;
  private lastClickT = 0;
  private lastClickSq: Squad | null = null;
  private lastGroupKey = -1;
  private lastGroupT = 0;
  private speedIdx = 0;

  constructor(private canvas: HTMLCanvasElement, private game: GameApi) {
    canvas.addEventListener('pointerdown', e => this.onDown(e));
    canvas.addEventListener('pointermove', e => this.onMove(e));
    canvas.addEventListener('pointerup', e => this.onUp(e));
    canvas.addEventListener('contextmenu', e => e.preventDefault());
    canvas.addEventListener('wheel', e => {
      e.preventDefault();
      this.game.cam.zoomAt(e.offsetX, e.offsetY, Math.exp(-e.deltaY * 0.0015));
    }, { passive: false });
    window.addEventListener('keydown', e => this.onKey(e));
    window.addEventListener('keyup', e => this.keys.delete(e.code));
    window.addEventListener('blur', () => this.keys.clear());
  }

  private get canCommand(): boolean { return !this.game.ui.spectate; }

  private onDown(e: PointerEvent): void {
    const { ui, cam, world } = this.game;
    this.canvas.setPointerCapture(e.pointerId);
    this.downX = this.lastX = e.offsetX;
    this.downY = this.lastY = e.offsetY;
    if (e.button === 0) {
      if (ui.mode === 'jump') {
        cmdJump(world, ui, cam.wx(e.offsetX), cam.wy(e.offsetY));
        return;
      }
      this.leftDown = true;
    } else if (e.button === 2) {
      if (ui.mode === 'jump') { ui.mode = 'normal'; return; }
      this.rightDown = true;
    } else if (e.button === 1) {
      this.midDown = true;
      e.preventDefault();
    }
  }

  private onMove(e: PointerEvent): void {
    const { ui, cam, world } = this.game;
    const x = e.offsetX, y = e.offsetY;
    ui.mouseX = x; ui.mouseY = y;
    if (this.midDown) cam.pan(this.lastX - x, this.lastY - y);
    this.lastX = x; this.lastY = y;
    if (this.leftDown && this.canCommand) {
      if (ui.box || Math.hypot(x - this.downX, y - this.downY) > 5) {
        ui.box = { x0: this.downX, y0: this.downY, x1: x, y1: y };
      }
    }
    if (this.rightDown && this.canCommand && ui.selection.length) {
      ui.linePlan = Math.hypot(x - this.downX, y - this.downY) > 14
        ? planLine(ui.selection, cam.wx(this.downX), cam.wy(this.downY), cam.wx(x), cam.wy(y))
        : null;
    }
    ui.hover = this.leftDown || this.rightDown || this.midDown ? null : pickSquad(world, cam, x, y, -1);
  }

  private onUp(e: PointerEvent): void {
    const { ui, cam, world } = this.game;
    const x = e.offsetX, y = e.offsetY;
    if (e.button === 1) { this.midDown = false; return; }
    if (e.button === 0 && this.leftDown) {
      this.leftDown = false;
      if (!this.canCommand) return;
      if (ui.box) {
        const x0 = Math.min(ui.box.x0, ui.box.x1), x1 = Math.max(ui.box.x0, ui.box.x1);
        const y0 = Math.min(ui.box.y0, ui.box.y1), y1 = Math.max(ui.box.y0, ui.box.y1);
        ui.box = null;
        const hit = world.squads.filter(s => {
          if (!s.alive || s.team !== ui.playerTeam) return false;
          const sx = cam.sx(s.cx), sy = cam.sy(s.cy);
          return sx >= x0 && sx <= x1 && sy >= y0 && sy <= y1;
        });
        setSelection(ui, hit, e.shiftKey);
        return;
      }
      // Zoomed all the way out, fleets are the unit of selection.
      const fleet = pickFleet(world, cam, x, y, ui.playerTeam);
      if (fleet) { setSelection(ui, fleet.squads, e.shiftKey); return; }
      const sq = pickSquad(world, cam, x, y, ui.playerTeam);
      const now = performance.now();
      if (!sq) {
        if (!e.shiftKey) setSelection(ui, []);
      } else if (e.ctrlKey) {
        // Ctrl+click: every squadron of that class.
        setSelection(ui, world.squads.filter(s => s.team === ui.playerTeam && s.cls === sq.cls), e.shiftKey);
      } else if (now - this.lastClickT < 320 && this.lastClickSq === sq) {
        // Double click: the whole fleet.
        setSelection(ui, world.fleets[sq.fleet].squads, e.shiftKey);
      } else if (e.shiftKey) {
        toggleSelected(ui, sq);
      } else {
        setSelection(ui, [sq]);
      }
      this.lastClickT = now;
      this.lastClickSq = sq;
      return;
    }
    if (e.button === 2 && this.rightDown) {
      this.rightDown = false;
      if (!this.canCommand || !ui.selection.length) { ui.linePlan = null; return; }
      if (ui.linePlan) {
        cmdLine(world, ui, ui.linePlan);
        ui.linePlan = null;
        return;
      }
      const enemy = ui.deploying ? null : pickSquad(world, cam, x, y, 1 - ui.playerTeam);
      if (enemy) cmdAttack(ui, enemy);
      else cmdMove(world, ui, cam.wx(x), cam.wy(y));
    }
  }

  private onKey(e: KeyboardEvent): void {
    if (!this.game.active) return;
    if (e.repeat && !e.code.startsWith('Arrow') && !'KeyW KeyA KeyS KeyD'.includes(e.code)) return;
    const { ui, world, cam } = this.game;
    const digit = /^Digit([0-9])$/.exec(e.code);
    if (digit && this.canCommand) {
      const g = Number(digit[1]);
      if (e.ctrlKey) {
        e.preventDefault();
        ui.groups[g] = ui.selection.slice();
        ui.selVersion++;
        say(ui, `Group ${g} assigned (${ui.selection.length} squadrons)`);
      } else {
        ui.groups[g] = ui.groups[g].filter(s => s.alive);
        const now = performance.now();
        if (this.lastGroupKey === g && now - this.lastGroupT < 350 && ui.groups[g].length) this.focus(ui.groups[g]);
        setSelection(ui, ui.groups[g], e.shiftKey);
        this.lastGroupKey = g;
        this.lastGroupT = now;
      }
      return;
    }
    if (e.ctrlKey && e.code === 'KeyA') {
      e.preventDefault();
      if (this.canCommand) setSelection(ui, world.squads.filter(s => s.team === ui.playerTeam));
      return;
    }
    if (e.ctrlKey || e.altKey || e.metaKey) return;
    this.keys.add(e.code);
    switch (e.code) {
      case 'Space': e.preventDefault(); this.game.togglePause(); break;
      case 'Equal': case 'NumpadAdd':
        this.speedIdx = Math.min(SPEEDS.length - 1, this.speedIdx + 1);
        this.game.setSpeed(SPEEDS[this.speedIdx]);
        break;
      case 'Minus': case 'NumpadSubtract':
        this.speedIdx = Math.max(0, this.speedIdx - 1);
        this.game.setSpeed(SPEEDS[this.speedIdx]);
        break;
      case 'Escape':
        if (ui.mode === 'jump') ui.mode = 'normal';
        else setSelection(ui, []);
        break;
      case 'F1': e.preventDefault(); this.game.toggleHelp(); break;
      case 'KeyF': if (ui.selection.length) this.focus(ui.selection); else cam.fit(); break;
      case 'Home': cam.fit(); break;
    }
    if (!this.canCommand) return;
    switch (e.code) {
      case 'KeyZ': cmdFormation(ui, LINE); break;
      case 'KeyX': cmdFormation(ui, COLUMN); break;
      case 'KeyC': cmdFormation(ui, WEDGE); break;
      case 'KeyV': cmdFormation(ui, DISPERSED); break;
      case 'KeyH': cmdToggleStance(ui); break;
      case 'KeyQ': cmdStop(ui); break;
      case 'KeyJ': cmdJumpMode(ui); break;
    }
  }

  private focus(squads: Squad[]): void {
    const live = squads.filter(s => s.alive);
    if (!live.length) return;
    let x = 0, y = 0;
    for (const s of live) { x += s.cx; y += s.cy; }
    this.game.cam.centerOn(x / live.length, y / live.length);
  }

  /** Keyboard camera pan, called once per frame. */
  update(dt: number): void {
    const k = this.keys;
    const dx = (k.has('KeyD') || k.has('ArrowRight') ? 1 : 0) - (k.has('KeyA') || k.has('ArrowLeft') ? 1 : 0);
    const dy = (k.has('KeyS') || k.has('ArrowDown') ? 1 : 0) - (k.has('KeyW') || k.has('ArrowUp') ? 1 : 0);
    if (dx || dy) this.game.cam.pan(dx * 900 * dt, dy * 900 * dt);
  }
}
