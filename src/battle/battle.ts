// The battle screen as one object the strategy layer can start and wait for.

import { TEAM_COLORS } from './sim/defs.ts';
import { applyDeployment, battleResult, createBattle, type BattleResult, type BattleSetup } from './sim/scenario.ts';
import { DT, step } from './sim/step.ts';
import { snapSquad, type World } from './sim/world.ts';
import { Camera } from './render/camera.ts';
import { drawOverlay, setTeamCss } from './render/overlay.ts';
import { Renderer } from './render/renderer.ts';
import { createUI, pruneSelection, setSelection, type UIState } from './ui/commands.ts';
import { Hud, type HudApi, type SideInfo } from './ui/hud.ts';
import { Input, type GameApi } from './ui/input.ts';

const rgb = (hex: string): [number, number, number] => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255) as [number, number, number];
/** House colours are muted; brighten them so ships read against black. */
function glow(hex: string): [number, number, number] {
  const c = rgb(hex), k = 1 / Math.max(...c);
  // Greys would come out white, and white is what every ship's core already is.
  if (Math.max(...c) - Math.min(...c) < 0.12) return [0.42, 0.85, 0.95];
  return c.map(v => Math.min(1, v * k)) as [number, number, number];
}
const apart = (a: number[], b: number[]) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

export class Battle implements GameApi, HudApi {
  active = false;
  world!: World;
  cam = new Camera();
  ui: UIState = createUI();
  speed = 1;
  paused = false;
  sides!: [SideInfo, SideInfo];
  private root = document.getElementById('battle')!;
  private gl = document.getElementById('b-gl') as HTMLCanvasElement;
  private ov = document.getElementById('b-overlay') as HTMLCanvasElement;
  private ctx = this.ov.getContext('2d')!;
  private renderer = new Renderer(this.gl);
  private hud = new Hud(this);
  private input = new Input(this.ov, this);
  private acc = 0;
  private dpr = 1;
  private done: (r: BattleResult) => void = () => {};
  private orderly = false;

  start(setup: BattleSetup, sides: [SideInfo, SideInfo], done: (r: BattleResult) => void): void {
    this.sides = sides;
    this.done = done;
    this.orderly = false;
    const a = glow(sides[0].color);
    let b = glow(sides[1].color);
    if (apart(a, b) < 0.45) b = a[2] > 0.8 ? [1, 0.45, 0.3] : [0.4, 0.75, 1];
    [a, b].forEach((c, i) => { TEAM_COLORS[i] = c; setTeamCss(i, c.map(v => Math.round(v * 255)).join(',')); });
    this.ui = createUI();
    this.ui.deploying = true;
    this.world = createBattle(setup);
    this.renderer.setWorld(this.world);
    this.root.classList.remove('hidden');
    this.active = true;
    this.resize();
    this.cam.setWorld(this.world.width, this.world.height);
    // Open on the two fleets rather than the whole field.
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (const q of this.world.squads) { x0 = Math.min(x0, q.cx); x1 = Math.max(x1, q.cx); y0 = Math.min(y0, q.cy); y1 = Math.max(y1, q.cy); }
    this.cam.zoom = Math.max(this.cam.zoom, Math.min(this.cam.w / (x1 - x0 + 1500), (this.cam.h - 300) / (y1 - y0 + 900)));
    this.cam.centerOn((x0 + x1) / 2, (y0 + y1) / 2);
    this.acc = 0; this.speed = 1; this.paused = false;
    this.hud.start();
    setSelection(this.ui, this.world.squads);
  }
  setSpeed(speed: number): void { this.speed = speed; this.paused = false; }
  togglePause(): void { if (this.ui.deploying) this.beginBattle(); else this.paused = !this.paused; }
  toggleHelp(): void { this.hud.toggleHelp(); }
  beginBattle(): void { this.ui.deploying = false; this.ui.linePlan = null; this.acc = 0; }
  setDeployment(id: string): void { if (this.ui.deploying) applyDeployment(this.world, 0, id); }
  /** Break off on purpose: more ships get home than in a rout. */
  retreat(): void { if (this.world.winner < 0) { this.world.winner = 1; this.world.broke = true; this.orderly = true; } }
  finish(): void {
    this.active = false;
    this.root.classList.add('hidden');
    this.done(battleResult(this.world, this.orderly));
  }
  resize(): void {
    this.dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = window.innerWidth, h = window.innerHeight;
    this.cam.w = w; this.cam.h = h;
    this.renderer.resize(w, h, this.dpr);
    this.ov.width = Math.round(w * this.dpr);
    this.ov.height = Math.round(h * this.dpr);
  }

  frame(now: number, real: number): void {
    const w = this.world;
    if (this.ui.deploying) {
      for (const sq of w.squads) if (sq.dirty && sq.team === 0) snapSquad(w, sq);
    } else if (!this.paused) this.acc += real * this.speed;
    const t0 = performance.now();
    for (let n = 0; this.acc >= DT && n < 8; n++) {
      step(w);
      this.acc -= DT;
      if (performance.now() - t0 > 28) { this.acc = 0; break; }
    }
    if (this.acc > DT) this.acc = DT;
    pruneSelection(this.ui);
    this.input.update(real);
    this.renderer.draw(w, this.cam, this.paused ? 1 : this.acc / DT);
    drawOverlay(this.ctx, w, this.cam, this.ui, this.dpr, now);
    this.hud.update(now);
  }
}
