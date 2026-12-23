// UI state plus the player's command verbs. Input (mouse/keys) and the HUD
// buttons both call into these.

import { SHIP_DEFS } from '../sim/defs.ts';
import { canJump, orderAttack, orderJump, orderMove, orderStop, setFormation } from '../sim/orders.ts';
import { clampToDeployZone } from '../sim/scenario.ts';
import { STANCE_AGGRESSIVE, STANCE_HOLD, snapSquad, type Squad, type World } from '../sim/world.ts';

export interface PlanItem { sq: Squad; x: number; y: number; facing: number; cols: number }
export interface Ping { x: number; y: number; t0: number; kind: number }

export const PING_MOVE = 0;
export const PING_ATTACK = 1;
export const PING_JUMP = 2;

export interface UIState {
  playerTeam: number;
  /** No player commands: both sides are AI (attract mode / spectating). */
  spectate: boolean;
  /** Pre-battle deployment: orders place squadrons instantly inside the deployment zone. */
  deploying: boolean;
  selection: Squad[];
  /** Bumped whenever the selection changes so the HUD knows to rebuild. */
  selVersion: number;
  groups: Squad[][];
  box: { x0: number; y0: number; x1: number; y1: number } | null;
  linePlan: PlanItem[] | null;
  mode: 'normal' | 'jump';
  mouseX: number;
  mouseY: number;
  hover: Squad | null;
  pings: Ping[];
  message: string;
  messageUntil: number;
}

export function createUI(): UIState {
  return {
    playerTeam: 0, spectate: false, deploying: false, selection: [], selVersion: 0,
    groups: Array.from({ length: 10 }, () => []),
    box: null, linePlan: null, mode: 'normal', mouseX: 0, mouseY: 0, hover: null,
    pings: [], message: '', messageUntil: 0,
  };
}

export function say(ui: UIState, text: string): void {
  ui.message = text;
  ui.messageUntil = performance.now() + 2200;
}

export function setSelection(ui: UIState, squads: Squad[], add = false): void {
  if (!add) for (const s of ui.selection) s.selected = false;
  const next = add ? ui.selection.slice() : [];
  for (const s of squads) {
    if (!s.alive || s.team !== ui.playerTeam || s.selected) continue;
    s.selected = true;
    next.push(s);
  }
  ui.selection = next;
  ui.selVersion++;
}

export function toggleSelected(ui: UIState, sq: Squad): void {
  if (sq.selected) {
    sq.selected = false;
    ui.selection = ui.selection.filter(s => s !== sq);
    ui.selVersion++;
  } else setSelection(ui, [sq], true);
}

/** Drop destroyed squadrons from the selection. */
export function pruneSelection(ui: UIState): void {
  if (ui.selection.some(s => !s.alive)) {
    ui.selection = ui.selection.filter(s => s.alive);
    ui.selVersion++;
  }
}

function ping(ui: UIState, x: number, y: number, kind: number): void {
  ui.pings.push({ x, y, t0: performance.now(), kind });
  if (ui.pings.length > 64) ui.pings.shift();
}

/** Move the selection, keeping the squadrons' relative positions. */
export function cmdMove(w: World, ui: UIState, x: number, y: number): void {
  const sel = ui.selection;
  if (!sel.length) return;
  let cx = 0, cy = 0;
  for (const s of sel) { cx += s.x; cy += s.y; }
  cx /= sel.length; cy /= sel.length;
  if (ui.deploying) {
    for (const s of sel) {
      s.x = x + s.x - cx; s.y = y + s.y - cy;
      clampToDeployZone(w, s);
      snapSquad(w, s);
    }
    return;
  }
  for (const s of sel) orderMove(w, s, x + s.x - cx, y + s.y - cy);
  ping(ui, x, y, PING_MOVE);
}

export function cmdAttack(ui: UIState, target: Squad): void {
  if (ui.deploying) return;
  for (const s of ui.selection) orderAttack(s, target);
  ping(ui, target.cx, target.cy, PING_ATTACK);
}

/**
 * Total War style drag deployment: the selection forms up along A->B, facing
 * perpendicular to the drag. Too many squadrons for one line wrap into ranks,
 * screens in front and carriers at the back.
 */
export function planLine(sel: Squad[], ax: number, ay: number, bx: number, by: number): PlanItem[] {
  const n = sel.length;
  if (!n) return [];
  const L = Math.hypot(bx - ax, by - ay) || 1;
  const ux = (bx - ax) / L, uy = (by - ay) / L;
  const fx = uy, fy = -ux;
  const facing = Math.atan2(fy, fx);
  const perRow = Math.max(1, Math.floor(L / 280));
  const ordered = sel.slice().sort((a, b) => SHIP_DEFS[a.cls].lineOrder - SHIP_DEFS[b.cls].lineOrder);
  const out: PlanItem[] = [];
  for (let r = 0, start = 0; start < n; r++, start += perRow) {
    const row = ordered.slice(start, start + perRow)
      .sort((a, b) => (a.x * ux + a.y * uy) - (b.x * ux + b.y * uy));
    const seg = L / row.length;
    row.forEach((sq, k) => {
      const along = seg * (k + 0.5);
      out.push({
        sq,
        x: ax + ux * along - fx * r * 300,
        y: ay + uy * along - fy * r * 300,
        facing,
        cols: Math.max(1, Math.min(sq.count, Math.floor((seg - 40) / sq.spacing))),
      });
    });
  }
  return out;
}

export function cmdLine(w: World, ui: UIState, plan: PlanItem[]): void {
  for (const p of plan) {
    if (!p.sq.alive) continue;
    p.sq.cols = p.cols;
    p.sq.dirty = true;
    if (ui.deploying) {
      p.sq.x = p.x; p.sq.y = p.y; p.sq.facing = p.facing;
      clampToDeployZone(w, p.sq);
      snapSquad(w, p.sq);
      continue;
    }
    orderMove(w, p.sq, p.x, p.y, p.facing);
    ping(ui, p.x, p.y, PING_MOVE);
  }
}

export function cmdFormation(ui: UIState, formation: number): void {
  for (const s of ui.selection) setFormation(s, formation);
  ui.selVersion++;
}

export function cmdToggleStance(ui: UIState): void {
  const sel = ui.selection;
  if (!sel.length) return;
  const next = sel.every(s => s.stance === STANCE_HOLD) ? STANCE_AGGRESSIVE : STANCE_HOLD;
  for (const s of sel) s.stance = next;
  ui.selVersion++;
  say(ui, next === STANCE_HOLD ? 'Holding position' : 'Engaging at will');
}

export function cmdStop(ui: UIState): void {
  for (const s of ui.selection) orderStop(s);
}

export function cmdJumpMode(ui: UIState): void {
  if (!ui.selection.length) return;
  if (ui.deploying) { say(ui, 'No jumps during deployment. Place squadrons directly.'); return; }
  if (!ui.selection.some(canJump)) {
    say(ui, ui.selection.some(s => s.interdicted) ? 'Jump drives interdicted' : 'Jump drives not ready');
    return;
  }
  ui.mode = ui.mode === 'jump' ? 'normal' : 'jump';
}

export function cmdJump(w: World, ui: UIState, x: number, y: number): void {
  const sel = ui.selection.filter(canJump);
  ui.mode = 'normal';
  if (!sel.length) return;
  let cx = 0, cy = 0;
  for (const s of sel) { cx += s.x; cy += s.y; }
  cx /= sel.length; cy /= sel.length;
  let jumped = 0;
  for (const s of sel) if (orderJump(w, s, x + s.x - cx, y + s.y - cy)) jumped++;
  if (jumped) { ping(ui, x, y, PING_JUMP); say(ui, `${jumped} squadron${jumped > 1 ? 's' : ''} spooling jump drives`); }
}
