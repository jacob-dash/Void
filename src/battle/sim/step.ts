// Fixed-timestep simulation. One call to step() advances the battle by DT.
//
//   fieldPass   (every 15 ticks) interdiction, auras, carrier strike points
//   aiPass      squadron-level decisions
//   squadPass   formation anchors, jumps
//   movePass    ships steer to their formation slots
//   fighterPass strike craft flight
//   buildGrid   per-team spatial hash
//   combatPass  staggered target acquisition, firing, damage
//   carrierPass hangar launches
//   reap        remove the dead

import { D, W, PREF, NUM_CLASSES, FIGHTER, SHIP_DEFS, TEAM_COLORS, WEAPON_SLOTS, FX_BEAM, FX_MISSILE, SQUAD_COST } from './defs.ts';
import { CELL, ORDER_ATTACK, ORDER_IDLE, ORDER_MOVE, computeLayout, type Squad, type World } from './world.ts';
import { aiPass } from './ai.ts';
import { JUMP_SHOCK } from './orders.ts';

export const DT = 1 / 30;
const TAU = Math.PI * 2;
const REAR_BONUS = 1.5;
/** Speed multiplier for squadrons caught in a hostile interdiction field. */
export const INTERDICT_SLOW = 0.5;
/** Shield regeneration multiplier inside a friendly tender's relay, and the most it can add per second. */
const SHIELD_RELAY = 6;
const RELAY_MAX = 60;
/** One hull can only be patched so fast, however many tenders crowd round it: this share of it per second, up to a limit. */
export const MEND_SHARE = 0.022;
export const MEND_MAX = 600;
/** The rim of the battlefield: no shield regeneration, and hits bite deeper. */
export const FRINGE = 650;
export const FRINGE_DAMAGE = 1.35;
const APPROACH_RANGE = 1300;
const APPROACH_SPEED = 52;
/** After first contact, squadrons still far from a fight hurry to it at this pace. */
const REINFORCE_SPEED = 90;

export function step(w: World): void {
  w.tick++;
  w.time += DT;
  if (w.tick % 15 === 1) fieldPass(w);
  aiPass(w);
  squadPass(w);
  movePass(w);
  fighterPass(w);
  buildGrid(w);
  combatPass(w);
  carrierPass(w);
  repairPass(w);
  reap(w);
  if (w.winner < 0 && w.tick % 15 === 0) nervePass(w);
  if (w.winner < 0) {
    if (w.teamShips[0] === 0) w.winner = 1;
    else if (w.teamShips[1] === 0) w.winner = 0;
  }
}

// ---- Nerve --------------------------------------------------------------------

/** Fighting strength of a team in fleet points, counting damage. */
export function strength(w: World, team: number): number {
  let n = 0;
  for (const sq of w.squads) if (sq.team === team && sq.alive) n += (sq.count / SHIP_DEFS[sq.cls].squadSize) * SQUAD_COST[sq.cls] * (0.5 + 0.5 * Math.min(1, (sq.health * sq.initial) / Math.max(1, sq.count)));
  return n;
}
/** Losses shake a side, the enemy's losses steady it, a dead flagship hurts. */
export function nervePass(w: World): void {
  const left = [0, 0];
  for (let t = 0; t < 2; t++) {
    const s = strength(w, t);
    if (!w.startStrength[t]) w.startStrength[t] = Math.max(1, s);
    left[t] = Math.min(1, s / w.startStrength[t]);
    const f = w.squads[w.flag[t]];
    if (f && !f.alive) w.flagLost[t] = true;
  }
  for (let t = 0; t < 2; t++) {
    w.nerve[t] = Math.max(0, Math.min(100, 100 - 150 * (1 - left[t]) + 38 * (1 - left[1 - t]) - (w.flagLost[t] ? 14 : 0) + w.steady[t] * (1 - left[t])));
  }
  if (w.nerve[0] <= 0 || w.nerve[1] <= 0) { w.winner = w.nerve[0] <= w.nerve[1] ? 1 : 0; w.broke = true; }
}

// ---- Fields: interdiction, command aura, strike points ----------------------

function fieldPass(w: World): void {
  const squads = w.squads;
  const interdictors: Squad[] = [];
  const titans: Squad[] = [];
  const tenders: Squad[] = [];
  for (const sq of squads) {
    sq.attackers = 0;
    if (!sq.alive) continue;
    const def = SHIP_DEFS[sq.cls];
    if (def.interdictRadius > 0) interdictors.push(sq);
    if (def.auraRadius > 0) titans.push(sq);
    if (def.repair) tenders.push(sq);
  }
  // Where each army stands, so nobody runs ahead of their own side.
  const mid = [[0, 0, 0], [0, 0, 0]];
  for (const sq of squads) if (sq.alive) { const p = SQUAD_COST[sq.cls], m = mid[sq.team]; m[0] += sq.cx * p; m[1] += sq.cy * p; m[2] += p; }
  const at = mid.map(m => [m[0] / Math.max(1, m[2]), m[1] / Math.max(1, m[2])]);
  for (const sq of squads) {
    if (!sq.alive) continue;
    sq.fringe = sq.cx < FRINGE || sq.cy < FRINGE || sq.cx > w.width - FRINGE || sq.cy > w.height - FRINGE;
    const own = at[sq.team], foe = at[1 - sq.team];
    sq.lead = Math.hypot(own[0] - foe[0], own[1] - foe[1]) - Math.hypot(sq.cx - foe[0], sq.cy - foe[1]);
    if (sq.order === ORDER_ATTACK && sq.targetSquad >= 0) squads[sq.targetSquad].attackers++;
    let interdicted = false;
    for (const f of interdictors) {
      if (f.team === sq.team) continue;
      const r = SHIP_DEFS[f.cls].interdictRadius;
      const dx = f.cx - sq.cx, dy = f.cy - sq.cy;
      if (dx * dx + dy * dy < r * r) { interdicted = true; break; }
    }
    sq.interdicted = interdicted;
    let inspired = false;
    for (const t of titans) {
      // A flagship rallies the line. It does nothing for other flagships.
      if (t.team !== sq.team || t === sq || SHIP_DEFS[sq.cls].auraRadius > 0) continue;
      const r = SHIP_DEFS[t.cls].auraRadius;
      const dx = t.cx - sq.cx, dy = t.cy - sq.cy;
      if (dx * dx + dy * dy < r * r) { inspired = true; break; }
    }
    sq.inspired = inspired;
    let supported = false;
    for (const t of tenders) {
      if (t.team !== sq.team || t === sq) continue;
      const r = SHIP_DEFS[t.cls].repairRange ?? 0;
      const dx = t.cx - sq.cx, dy = t.cy - sq.cy;
      if (dx * dx + dy * dy < r * r) { supported = true; break; }
    }
    sq.supported = supported;

    // Carriers pick a strike point: the most valuable enemy squadron in reach.
    const def = SHIP_DEFS[sq.cls];
    if (def.hangar > 0) {
      let best: Squad | null = null, bestScore = Infinity;
      const r2 = def.strikeRange * def.strikeRange;
      for (const e of squads) {
        if (!e.alive || e.team === sq.team) continue;
        const dx = e.cx - sq.cx, dy = e.cy - sq.cy;
        const d2 = dx * dx + dy * dy;
        if (d2 > r2) continue;
        const p = PREF[FIGHTER * NUM_CLASSES + e.cls];
        const s = d2 * p * p;
        if (s < bestScore) { bestScore = s; best = e; }
      }
      sq.strike = best !== null;
      if (best) { sq.strikeX = best.cx; sq.strikeY = best.cy; }
    }
  }
}

/** Is (x, y) inside an interdiction field hostile to `team`? Returns the field's squadron or null. */
export function hostileFieldAt(w: World, team: number, x: number, y: number): Squad | null {
  for (const f of w.squads) {
    if (!f.alive || f.team === team) continue;
    const r = SHIP_DEFS[f.cls].interdictRadius;
    if (r <= 0) continue;
    const dx = f.cx - x, dy = f.cy - y;
    if (dx * dx + dy * dy < r * r) return f;
  }
  return null;
}

// ---- Squadron anchors -------------------------------------------------------

function turnToward(cur: number, want: number, maxStep: number): number {
  let d = want - cur;
  d -= Math.round(d / TAU) * TAU;
  if (d > maxStep) d = maxStep; else if (d < -maxStep) d = -maxStep;
  return cur + d;
}

function squadPass(w: World): void {
  const squads = w.squads;
  for (const sq of squads) {
    if (!sq.alive) continue;
    const def = SHIP_DEFS[sq.cls];
    if (sq.jumpCd > 0) sq.jumpCd -= DT;
    if (sq.jumpCharge > 0) {
      sq.jumpCharge -= DT;
      if (sq.jumpCharge <= 0) doJump(w, sq);
      continue;
    }
    const sp = def.speed * 0.9 * (sq.interdicted ? INTERDICT_SLOW : 1) * DT;
    if (sq.order === ORDER_ATTACK) {
      const t = squads[sq.targetSquad];
      if (!t || !t.alive) {
        sq.order = ORDER_IDLE;
        sq.targetSquad = -1;
      } else {
        const dx = t.cx - sq.x, dy = t.cy - sq.y;
        const d = Math.hypot(dx, dy) || 1;
        const gap = d - t.radius * 0.6;
        sq.wantFacing = Math.atan2(dy, dx);
        if (gap > def.engage) {
          // AI fleets close as one line: fast hulls hold to the capitals' pace until contact is near.
          const pace = w.ai[sq.team] && gap > def.engage + APPROACH_RANGE ? Math.min(sp, (w.contact ? REINFORCE_SPEED : APPROACH_SPEED) * DT) : sp;
          // Whoever is far ahead waits for the rest before going in.
          const wait = w.ai[sq.team] && !def.flanker && sq.lead > 450 && gap > def.engage + 500 ? 0.3 : 1;
          const m = Math.min(pace * wait, gap - def.engage) / d;
          sq.x += dx * m; sq.y += dy * m;
        } else if (def.standoff && gap < def.engage * 0.6) {
          sq.x -= (dx / d) * sp * 0.8; sq.y -= (dy / d) * sp * 0.8;
        }
      }
    } else if (sq.order === ORDER_MOVE) {
      const dx = sq.tx - sq.x, dy = sq.ty - sq.y;
      const d = Math.hypot(dx, dy);
      if (d <= sp) {
        sq.x = sq.tx; sq.y = sq.ty;
        sq.order = ORDER_IDLE;
        sq.wantFacing = sq.tfacing;
      } else {
        sq.x += (dx / d) * sp; sq.y += (dy / d) * sp;
        sq.wantFacing = d > 300 ? Math.atan2(dy, dx) : sq.tfacing;
      }
    }
    sq.facing = turnToward(sq.facing, sq.wantFacing, Math.max(0.35, def.turn * 0.5) * DT);
    if (sq.x < 40) sq.x = 40; else if (sq.x > w.width - 40) sq.x = w.width - 40;
    if (sq.y < 40) sq.y = 40; else if (sq.y > w.height - 40) sq.y = w.height - 40;
  }
}

function doJump(w: World, sq: Squad): void {
  sq.jumpCharge = 0;
  // Spooled up inside a hostile field: the drive fizzles.
  if (hostileFieldAt(w, sq.team, sq.cx, sq.cy)) { sq.jumpCd = 10; return; }
  let jx = sq.jumpX, jy = sq.jumpY;
  // Arriving inside a hostile field: yanked out of the jump at its edge.
  const f = hostileFieldAt(w, sq.team, jx, jy);
  if (f) {
    const r = SHIP_DEFS[f.cls].interdictRadius + 40;
    let dx = sq.x - f.cx, dy = sq.y - f.cy;
    const d = Math.hypot(dx, dy) || 1;
    dx /= d; dy /= d;
    jx = f.cx + dx * r; jy = f.cy + dy * r;
  }
  const ox = jx - sq.x, oy = jy - sq.y;
  const size = D.radius[sq.cls] * 5 + 14;
  for (let m = 0; m < sq.count; m++) {
    const i = sq.members[m];
    w.boom(w.x[i], w.y[i], size, 0.5, 0.5, 0.7, 1.0);
    w.x[i] += ox; w.y[i] += oy;
    w.px[i] = w.x[i]; w.py[i] = w.y[i];
    w.target[i] = -1; w.retarget[i] = 2;
    if (w.cd0[i] < JUMP_SHOCK) w.cd0[i] = JUMP_SHOCK;
    if (w.cd1[i] < JUMP_SHOCK) w.cd1[i] = JUMP_SHOCK;
    w.boom(w.x[i], w.y[i], size, 0.7, 0.6, 0.8, 1.0);
  }
  sq.x = jx; sq.y = jy;
  sq.cx += ox; sq.cy += oy;
  sq.jumpCd = SHIP_DEFS[sq.cls].jumpCooldown;
  sq.order = ORDER_IDLE;
}

// ---- Ship movement ----------------------------------------------------------

function movePass(w: World): void {
  const { x, y, px, py, vx, vy, heading, hp, shield } = w;
  for (const sq of w.squads) {
    if (!sq.alive) continue;
    if (sq.dirty || sq.layoutN !== sq.count) computeLayout(sq);
    const c = sq.cls;
    const cf = Math.cos(sq.facing), sf = Math.sin(sq.facing);
    const maxSp = D.speed[c] * (sq.interdicted ? INTERDICT_SLOW : 1) * 1.2;
    const k = Math.min(1, D.accel[c] * DT);
    const turn = D.turn[c] * DT;
    const regen = sq.fringe ? 0 : (D.shieldRegen[c] + (sq.supported ? Math.min(RELAY_MAX, D.shieldRegen[c] * (SHIELD_RELAY - 1)) : 0)) * DT, maxShield = D.shield[c];
    const offs = sq.offs, members = sq.members, n = sq.count;
    const facing = sq.facing;
    const ocx = sq.cx, ocy = sq.cy;
    let sx = 0, sy = 0, r2max = 0, hsum = 0;
    for (let m = 0; m < n; m++) {
      const i = members[m];
      const ox = offs[m * 2], oy = offs[m * 2 + 1];
      const dx = sq.x + ox * cf - oy * sf - x[i];
      const dy = sq.y + ox * sf + oy * cf - y[i];
      const d = Math.sqrt(dx * dx + dy * dy);
      let dvx = 0, dvy = 0;
      if (d > 1.5) {
        const s = Math.min(maxSp, d * 1.6) / d;
        dvx = dx * s; dvy = dy * s;
      }
      const nvx = vx[i] + (dvx - vx[i]) * k;
      const nvy = vy[i] + (dvy - vy[i]) * k;
      vx[i] = nvx; vy[i] = nvy;
      px[i] = x[i]; py[i] = y[i];
      const nx = x[i] + nvx * DT, ny = y[i] + nvy * DT;
      x[i] = nx; y[i] = ny;
      const want = nvx * nvx + nvy * nvy > 36 ? Math.atan2(nvy, nvx) : facing;
      let dh = want - heading[i];
      dh -= Math.round(dh / TAU) * TAU;
      heading[i] += dh > turn ? turn : dh < -turn ? -turn : dh;
      if (shield[i] < maxShield) shield[i] += regen;
      sx += nx; sy += ny;
      const ex = nx - ocx, ey = ny - ocy;
      const e2 = ex * ex + ey * ey;
      if (e2 > r2max) r2max = e2;
      hsum += hp[i] + shield[i];
    }
    if (n > 0) {
      sq.cx = sx / n; sq.cy = sy / n;
      sq.radius = Math.sqrt(r2max) + D.radius[c];
      sq.health = hsum / (sq.initial * (D.hull[c] + D.shield[c]));
    }
  }
}

function fighterPass(w: World): void {
  const { x, y, px, py, vx, vy, heading, alive, cls, team, target, parent, squad } = w;
  const speed = D.speed[FIGHTER], turn = D.turn[FIGHTER] * DT;
  const squads = w.squads;
  const time = w.time;
  for (let i = 0, n = w.n; i < n; i++) {
    if (!alive[i] || cls[i] !== FIGHTER) continue;
    let gx: number, gy: number;
    let steer = true;
    const t = target[i];
    if (t >= 0 && alive[t]) {
      gx = x[t]; gy = y[t];
      const dx = gx - x[i], dy = gy - y[i];
      // Too close to turn onto the target: overshoot and come around for another pass.
      if (dx * dx + dy * dy < 70 * 70) steer = false;
    } else {
      const p = parent[i];
      if (p >= 0 && alive[p] && team[p] === team[i] && D.hangar[cls[p]] > 0) {
        const sq = squads[squad[p]];
        if (sq.strike) { gx = sq.strikeX; gy = sq.strikeY; }
        else {
          const a = time * 0.9 + i * 0.7;
          gx = x[p] + Math.cos(a) * 110; gy = y[p] + Math.sin(a) * 110;
        }
      } else {
        // Orphaned: lazy circle until something wanders into range.
        gx = x[i] + Math.cos(heading[i] + 1.2) * 100;
        gy = y[i] + Math.sin(heading[i] + 1.2) * 100;
      }
    }
    let h = heading[i];
    if (steer) {
      let dh = Math.atan2(gy - y[i], gx - x[i]) - h;
      dh -= Math.round(dh / TAU) * TAU;
      h += dh > turn ? turn : dh < -turn ? -turn : dh;
      heading[i] = h;
    }
    const nvx = Math.cos(h) * speed, nvy = Math.sin(h) * speed;
    vx[i] = nvx; vy[i] = nvy;
    px[i] = x[i]; py[i] = y[i];
    x[i] += nvx * DT; y[i] += nvy * DT;
  }
}

// ---- Spatial hash -----------------------------------------------------------

function buildGrid(w: World): void {
  const { gw, gh, alive, team, x, y, cellOf } = w;
  const inv = 1 / CELL;
  const cells = gw * gh;
  const n = w.n;
  const s0 = w.cellStart[0], s1 = w.cellStart[1];
  s0.fill(0); s1.fill(0);
  for (let i = 0; i < n; i++) {
    if (!alive[i]) continue;
    let cx = (x[i] * inv) | 0, cy = (y[i] * inv) | 0;
    if (cx < 0) cx = 0; else if (cx >= gw) cx = gw - 1;
    if (cy < 0) cy = 0; else if (cy >= gh) cy = gh - 1;
    const c = cy * gw + cx;
    cellOf[i] = c;
    if (team[i] === 0) s0[c + 1]++; else s1[c + 1]++;
  }
  for (let c = 0; c < cells; c++) { s0[c + 1] += s0[c]; s1[c + 1] += s1[c]; }
  const cur = w.cellCursor;
  for (let t = 0; t < 2; t++) {
    cur.set(w.cellStart[t]);
    const items = w.cellItems[t];
    for (let i = 0; i < n; i++) {
      if (alive[i] && team[i] === t) items[cur[cellOf[i]]++] = i;
    }
  }
}

/** Nearest-ish preferred enemy: scan grid rings outward, stop one ring past the first hit. */
function acquire(w: World, i: number, range: number, focus: number, arcCos: number): number {
  const { gw, gh, alive, x, y, cls, squad } = w;
  const arced = arcCos > -1.5;
  const hx = arced ? Math.cos(w.heading[i]) : 0, hy = arced ? Math.sin(w.heading[i]) : 0;
  const et = 1 - w.team[i];
  const start = w.cellStart[et], items = w.cellItems[et];
  const xi = x[i], yi = y[i];
  let cx = (xi / CELL) | 0, cy = (yi / CELL) | 0;
  if (cx < 0) cx = 0; else if (cx >= gw) cx = gw - 1;
  if (cy < 0) cy = 0; else if (cy >= gh) cy = gh - 1;
  const maxRing = Math.ceil(range / CELL);
  const r2 = range * range;
  const prefBase = cls[i] * NUM_CLASSES;
  let best = -1, bestScore = Infinity, foundRing = -1;
  for (let ring = 0; ring <= maxRing; ring++) {
    if (foundRing >= 0 && ring > foundRing + 1) break;
    const y0 = cy - ring, y1 = cy + ring, x0 = cx - ring, x1 = cx + ring;
    for (let yy = y0; yy <= y1; yy++) {
      if (yy < 0 || yy >= gh) continue;
      const stepX = yy === y0 || yy === y1 || ring === 0 ? 1 : ring * 2;
      for (let xx = x0; xx <= x1; xx += stepX) {
        if (xx < 0 || xx >= gw) continue;
        const c = yy * gw + xx;
        for (let k = start[c], e = start[c + 1]; k < e; k++) {
          const j = items[k];
          if (!alive[j]) continue;
          const dx = x[j] - xi, dy = y[j] - yi;
          const d2 = dx * dx + dy * dy;
          if (d2 > r2) continue;
          const p = PREF[prefBase + cls[j]];
          let s = d2 * p * p;
          if (focus >= 0 && squad[j] === focus) s *= 0.1;
          // Main guns with a fixed arc strongly prefer something they can actually bear on.
          if (arced && dx * hx + dy * hy < arcCos * Math.sqrt(d2)) s *= 9;
          if (s < bestScore) {
            bestScore = s; best = j;
            if (foundRing < 0) foundRing = ring;
          }
        }
      }
    }
  }
  return best;
}

// ---- Combat -----------------------------------------------------------------

function combatPass(w: World): void {
  const { alive, team, cls, target, retarget, cd0, cd1, x, y, squad } = w;
  const squads = w.squads;
  for (let i = 0, n = w.n; i < n; i++) {
    if (!alive[i]) continue;
    const c = cls[i];
    let t = target[i];
    if (t >= 0 && (!alive[t] || team[t] === team[i])) {
      t = -1; target[i] = -1;
      if (retarget[i] > 3) retarget[i] = (w.rnd() * 4) | 0;
    }
    if (retarget[i] === 0) {
      const sqi = squad[i];
      let focus = -1;
      let range: number;
      if (sqi >= 0) {
        const sq = squads[sqi];
        if (sq.order === ORDER_ATTACK) focus = sq.targetSquad;
        range = D.maxRange[c] * 1.1 + 30;
      } else {
        range = 520;
      }
      t = acquire(w, i, range, focus, W.arcCos[c * WEAPON_SLOTS]);
      target[i] = t;
      retarget[i] = t >= 0 ? 24 + ((w.rnd() * 20) | 0) : 8 + ((w.rnd() * 10) | 0);
    } else {
      retarget[i]--;
    }
    if (cd0[i] > 0) cd0[i] -= DT;
    if (cd1[i] > 0) cd1[i] -= DT;
    if (t < 0) continue;
    const dx = x[t] - x[i], dy = y[t] - y[i];
    const d2 = dx * dx + dy * dy;
    const tr = D.radius[cls[t]];
    const wi = c * WEAPON_SLOTS;
    let r = W.range[wi] + tr;
    if (cd0[i] <= 0 && d2 <= r * r) {
      const ac = W.arcCos[wi];
      const d = Math.sqrt(d2);
      const h = w.heading[i];
      if (ac < -1.5 || Math.cos(h) * dx + Math.sin(h) * dy >= ac * d) cd0[i] = fire(w, i, t, wi, d);
      else if (retarget[i] > 6) retarget[i] = 6;
    }
    r = W.range[wi + 1];
    if (r > 0 && cd1[i] <= 0 && alive[t]) {
      r += tr;
      if (d2 <= r * r) cd1[i] = fire(w, i, t, wi + 1, Math.sqrt(d2));
    }
    r = D.maxRange[c] * 1.25 + tr;
    if (d2 > r * r && retarget[i] > 3) retarget[i] = 3;
  }
}

/** Fire weapon slot `wi` from ship i at ship t. Returns the new cooldown. */
function fire(w: World, i: number, t: number, wi: number, dist: number): number {
  const tc = w.cls[t];
  const tr = D.radius[tc];
  const sx = w.x[i], sy = w.y[i];
  let ex = w.x[t], ey = w.y[t];
  const hit = w.rnd() * W.track[wi] < tr;
  if (!hit) {
    ex += (w.rnd() - 0.5) * (tr * 4 + 14);
    ey += (w.rnd() - 0.5) * (tr * 4 + 14);
  }
  const kind = W.fx[wi];
  const tcol = TEAM_COLORS[w.team[i]];
  const dur = kind === FX_BEAM ? 0.22 : kind === FX_MISSILE ? Math.min(1.2, Math.max(0.2, dist / 520)) : Math.min(0.45, Math.max(0.07, dist / 1500));
  w.shot(sx, sy, ex, ey, dur,
    W.r[wi] * 0.45 + tcol[0] * 0.55, W.g[wi] * 0.45 + tcol[1] * 0.55, W.b[wi] * 0.45 + tcol[2] * 0.55,
    W.width[wi], kind);
  // Area weapons always detonate where they land, so a miss into a packed formation still hurts.
  const aoe = W.aoe[wi];
  if (aoe > 0) splash(w, i, hit ? t : -1, ex, ey, wi, aoe);
  else if (hit) damage(w, t, W.damage[wi], wi, sx, sy);
  let cd = W.cooldown[wi] * (0.85 + w.rnd() * 0.3);
  const sqi = w.squad[i];
  if (sqi >= 0 && w.squads[sqi].inspired) cd *= 0.8;
  return cd;
}

function splash(w: World, i: number, t: number, tx: number, ty: number, wi: number, aoe: number): void {
  const { gw, gh, alive, x, y } = w;
  const et = 1 - w.team[i];
  const start = w.cellStart[et], items = w.cellItems[et];
  const sx = x[i], sy = y[i];
  const dmg = W.damage[wi];
  w.boom(tx, ty, aoe * 1.4, 0.3 + aoe * 0.004, W.r[wi], W.g[wi] * 0.8, W.b[wi]);
  const x0 = Math.max(0, ((tx - aoe) / CELL) | 0), x1 = Math.min(gw - 1, ((tx + aoe) / CELL) | 0);
  const y0 = Math.max(0, ((ty - aoe) / CELL) | 0), y1 = Math.min(gh - 1, ((ty + aoe) / CELL) | 0);
  const a2 = aoe * aoe;
  for (let yy = y0; yy <= y1; yy++) {
    for (let xx = x0; xx <= x1; xx++) {
      const c = yy * gw + xx;
      for (let k = start[c], e = start[c + 1]; k < e; k++) {
        const j = items[k];
        if (!alive[j] || j === t) continue;
        const dx = x[j] - tx, dy = y[j] - ty;
        if (dx * dx + dy * dy <= a2) damage(w, j, dmg * 0.5, wi, sx, sy);
      }
    }
  }
  if (t >= 0) damage(w, t, dmg, wi, sx, sy);
}

function damage(w: World, t: number, dmg: number, wi: number, sx: number, sy: number): void {
  if (!w.alive[t]) return;
  dmg *= w.power[1 - w.team[t]];
  const tc = w.cls[t];
  if (w.squad[t] >= 0 && w.squads[w.squad[t]].fringe) dmg *= FRINGE_DAMAGE;
  if (tc !== FIGHTER) {
    // Hits from the rear arc hurt more: flanking matters.
    const h = w.heading[t];
    const dx = sx - w.x[t], dy = sy - w.y[t];
    const dot = Math.cos(h) * dx + Math.sin(h) * dy;
    if (dot < 0 && dot * dot > 0.25 * (dx * dx + dy * dy)) dmg *= REAR_BONUS;
  }
  w.flash[t] = w.time;
  w.contact = true;
  const s = w.shield[t];
  if (s > 0) {
    const ds = dmg * W.vsShield[wi];
    if (ds <= s) { w.shield[t] = s - ds; return; }
    w.shield[t] = 0;
    dmg = (ds - s) / W.vsShield[wi];
  }
  const armor = D.armor[tc] * (1 - W.pierce[wi]);
  const eff = Math.max(dmg * 0.2, dmg - armor);
  const hp = w.hp[t] - eff;
  w.hp[t] = hp;
  if (hp <= 0) {
    w.alive[t] = 0;
    w.deaths[w.deathCount++] = t;
  }
}

// ---- Carriers ---------------------------------------------------------------

function carrierPass(w: World): void {
  for (const sq of w.squads) {
    if (!sq.alive) continue;
    const def = SHIP_DEFS[sq.cls];
    if (def.hangar === 0) continue;
    for (let m = 0; m < sq.count; m++) {
      const i = sq.members[m];
      if (w.launchCd[i] > 0) { w.launchCd[i] -= DT; continue; }
      if (!sq.strike || w.craft[i] >= def.hangar) continue;
      const h = w.heading[i] + (w.rnd() - 0.5) * 1.6;
      const f = w.spawnShip(FIGHTER, sq.team, w.x[i], w.y[i], h, -1, -1);
      if (f < 0) continue;
      w.parent[f] = i;
      w.craft[i]++;
      w.teamCraft[sq.team]++;
      w.launchCd[i] = def.launchInterval;
    }
  }
}

// ---- Repair ships -----------------------------------------------------------

/** Each tender periodically patches up the most damaged friendly ship in range (never itself). */
function repairPass(w: World): void {
  const { gw, gh, alive, cls, x, y, hp, shield, mend } = w;
  if (w.tick % 30 === 0) for (let i = 0; i < w.n; i++) { const c = cls[i]; mend[i] = Math.min(MEND_MAX, (D.hull[c] + D.shield[c]) * MEND_SHARE); }
  for (const sq of w.squads) {
    if (!sq.alive) continue;
    const def = SHIP_DEFS[sq.cls];
    if (!def.repair) continue;
    const range = def.repairRange ?? 0, r2 = range * range;
    const start = w.cellStart[sq.team], items = w.cellItems[sq.team];
    const tcol = TEAM_COLORS[sq.team];
    for (let m = 0; m < sq.count; m++) {
      const i = sq.members[m];
      if (w.launchCd[i] > 0) { w.launchCd[i] -= DT; continue; }
      const xi = x[i], yi = y[i];
      const x0 = Math.max(0, ((xi - range) / CELL) | 0), x1 = Math.min(gw - 1, ((xi + range) / CELL) | 0);
      const y0 = Math.max(0, ((yi - range) / CELL) | 0), y1 = Math.min(gh - 1, ((yi + range) / CELL) | 0);
      let best = -1, bestFrac = 0.97;
      for (let yy = y0; yy <= y1; yy++) {
        for (let xx = x0; xx <= x1; xx++) {
          const c = yy * gw + xx;
          for (let k = start[c], e = start[c + 1]; k < e; k++) {
            const j = items[k];
            if (!alive[j] || j === i || cls[j] === FIGHTER || mend[j] < 1) continue;
            const dx = x[j] - xi, dy = y[j] - yi;
            if (dx * dx + dy * dy > r2) continue;
            const cj = cls[j];
            const frac = (hp[j] + shield[j]) / (D.hull[cj] + D.shield[cj]);
            if (frac < bestFrac) { bestFrac = frac; best = j; }
          }
        }
      }
      if (best < 0) { w.launchCd[i] = 0.4; continue; }
      const cb = cls[best];
      const give = Math.min(def.repair, mend[best]);
      mend[best] -= give;
      const toHull = Math.min(give, D.hull[cb] - hp[best]);
      hp[best] += toHull;
      shield[best] = Math.min(D.shield[cb], shield[best] + give - toHull);
      w.shot(xi, yi, x[best], y[best], 0.3, 0.35 + tcol[0] * 0.2, 1.0, 0.55 + tcol[2] * 0.2, 0.7, FX_BEAM);
      w.launchCd[i] = (def.repairInterval ?? 1) * (0.9 + w.rnd() * 0.2);
    }
  }
}

// ---- Death ------------------------------------------------------------------

function reap(w: World): void {
  const { deaths, cls, team, squad, slot, parent, x, y } = w;
  for (let k = 0; k < w.deathCount; k++) {
    const i = deaths[k];
    const c = cls[i], tm = team[i];
    const r = D.radius[c];
    w.boom(x[i], y[i], r * 3.2 + 6, 0.35 + r * 0.02, 1.0, 0.72, 0.4);
    const sqi = squad[i];
    if (sqi >= 0) {
      const sq = w.squads[sqi];
      const s = slot[i];
      const last = sq.members[sq.count - 1];
      sq.members[s] = last;
      slot[last] = s;
      sq.count--;
      w.teamShips[tm]--;
      w.losses[tm]++;
      if (sq.count === 0) { sq.alive = false; sq.selected = false; sq.health = 0; }
    } else {
      w.teamCraft[tm]--;
      const p = parent[i];
      if (p >= 0 && w.alive[p] && team[p] === tm && D.hangar[cls[p]] > 0 && w.craft[p] > 0) w.craft[p]--;
    }
    w.releaseId(i);
  }
  w.deathCount = 0;
}
