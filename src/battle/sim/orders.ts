// Squadron command API. Both the player's input layer and the AI go through
// these, so anything a human can order, the AI can too.

import { SHIP_DEFS } from './defs.ts';
import { ORDER_ATTACK, ORDER_IDLE, ORDER_MOVE, type Squad, type World } from './world.ts';

export const JUMP_CHARGE = 3.5;
/** Weapons are offline this long after arriving from a jump, so defenders get a reaction window. */
export const JUMP_SHOCK = 6;

export function orderMove(w: World, sq: Squad, x: number, y: number, facing?: number): void {
  sq.order = ORDER_MOVE;
  sq.tx = Math.max(50, Math.min(w.width - 50, x));
  sq.ty = Math.max(50, Math.min(w.height - 50, y));
  sq.tfacing = facing ?? sq.facing;
  sq.targetSquad = -1;
}

export function orderAttack(sq: Squad, target: Squad): void {
  if (!target.alive || target.team === sq.team) return;
  sq.order = ORDER_ATTACK;
  sq.targetSquad = target.id;
}

export function orderStop(sq: Squad): void {
  sq.order = ORDER_IDLE;
  sq.targetSquad = -1;
  sq.jumpCharge = 0;
  sq.wantFacing = sq.facing;
}

export function setFormation(sq: Squad, formation: number, cols?: number): void {
  sq.formation = formation;
  if (cols !== undefined) sq.cols = Math.max(1, cols);
  sq.dirty = true;
}

export function canJump(sq: Squad): boolean {
  return sq.alive && SHIP_DEFS[sq.cls].jumpRange > 0 && sq.jumpCd <= 0 && sq.jumpCharge <= 0 && !sq.interdicted;
}

/** Start spooling a tactical jump. Returns false if the drive is unavailable. */
export function orderJump(w: World, sq: Squad, x: number, y: number): boolean {
  if (!canJump(sq)) return false;
  const range = SHIP_DEFS[sq.cls].jumpRange;
  let dx = x - sq.x, dy = y - sq.y;
  const d = Math.hypot(dx, dy);
  if (d > range) { dx *= range / d; dy *= range / d; }
  sq.jumpX = Math.max(100, Math.min(w.width - 100, sq.x + dx));
  sq.jumpY = Math.max(100, Math.min(w.height - 100, sq.y + dy));
  sq.jumpCharge = JUMP_CHARGE;
  sq.order = ORDER_IDLE;
  sq.targetSquad = -1;
  return true;
}
