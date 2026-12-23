// Squadron-level AI. Runs for fully AI-controlled teams, and also provides the
// "aggressive stance" auto-engage for the player's idle squadrons.
//
// Doctrine: the line advances together and capitals trade with capitals.
// Only a minority of frigate squadrons are raiders that jump onto unprotected
// rears; destroyers peel back to kill raiders; interdictors sit over their own
// capitals to deny jump-ins; titans jump straight into lance range.

import { DESTROYER, NUM_CLASSES, PREF, SHIP_DEFS, TITAN } from './defs.ts';
import { canJump, orderAttack, orderJump, orderMove } from './orders.ts';
import { hostileFieldAt } from './step.ts';
import { ORDER_ATTACK, ORDER_IDLE, STANCE_AGGRESSIVE, type Squad, type World } from './world.ts';

/** How far an idle, aggressive player squadron will go looking for a fight. */
const SENSOR_RANGE = 2800;
/** One in this many flanker squadrons is a raider; the rest fight in the line. */
const RAIDER_FRACTION = 4;
/** Raiders wait for the lines to meet before jumping. */
const RAID_AFTER = 30;

export function aiPass(w: World): void {
  for (const sq of w.squads) {
    if (!sq.alive) continue;
    if (sq.aiTimer > 0) { sq.aiTimer--; continue; }
    sq.aiTimer = 28 + ((w.rnd() * 24) | 0);
    think(w, sq);
  }
}

function nearestFriendlyCapital(w: World, sq: Squad): Squad | null {
  let best: Squad | null = null, bestD = Infinity;
  for (const f of w.squads) {
    if (!f.alive || f.team !== sq.team || f === sq || !SHIP_DEFS[f.cls].capital) continue;
    const d = Math.hypot(f.cx - sq.cx, f.cy - sq.cy);
    if (d < bestD) { bestD = d; best = f; }
  }
  return best;
}

function think(w: World, sq: Squad): void {
  if (sq.jumpCharge > 0) return;
  const full = w.ai[sq.team];
  if (!full && (sq.stance !== STANCE_AGGRESSIVE || sq.order !== ORDER_IDLE)) return;
  const def = SHIP_DEFS[sq.cls];

  // Interdictors escort: park the field just ahead of the nearest friendly capitals.
  if (full && def.interdictRadius > 0) {
    const ward = nearestFriendlyCapital(w, sq);
    if (ward) {
      const gx = ward.cx + Math.cos(ward.facing) * 220, gy = ward.cy + Math.sin(ward.facing) * 220;
      if (Math.hypot(gx - sq.x, gy - sq.y) > 260) orderMove(w, sq, gx, gy, ward.facing);
      return;
    }
  }

  // Repair tenders never pick fights. AI tenders trail whichever nearby line squadron is hurting most.
  if (def.repair) {
    if (!full) return;
    let ward: Squad | null = null, wardScore = Infinity;
    for (const f of w.squads) {
      if (!f.alive || f.team !== sq.team || f === sq) continue;
      const fd = SHIP_DEFS[f.cls];
      if (fd.repair || fd.standoff) continue;
      const s = (Math.hypot(f.cx - sq.cx, f.cy - sq.cy) + 400) * (0.25 + f.health);
      if (s < wardScore) { wardScore = s; ward = f; }
    }
    if (ward) {
      const gx = ward.cx - Math.cos(ward.facing) * (ward.halfD + 320), gy = ward.cy - Math.sin(ward.facing) * (ward.halfD + 320);
      if (Math.hypot(gx - sq.x, gy - sq.y) > 200) orderMove(w, sq, gx, gy, ward.facing);
      return;
    }
  }

  // Stick with the current fight most of the time so lines don't dither.
  const current = sq.order === ORDER_ATTACK ? w.squads[sq.targetSquad] : undefined;
  const engaged = !!current?.alive;
  const screen = sq.cls === DESTROYER;
  if (full && engaged && !screen && w.rnd() > 0.2) return;

  const maxD = full ? Infinity : Math.max(SENSOR_RANGE, def.engage * 1.3);
  const prefBase = sq.cls * NUM_CLASSES;
  let best: Squad | null = null, bestScore = Infinity, bestD = 0;
  for (const e of w.squads) {
    if (!e.alive || e.team === sq.team) continue;
    const d = Math.hypot(e.cx - sq.cx, e.cy - sq.cy);
    if (d > maxD) continue;
    // Prefer favoured classes, and spread out instead of dog-piling one squadron.
    let s = (d + 300) * PREF[prefBase + e.cls] * (1 + 0.12 * e.attackers);
    // Screens drop what they're doing for raiders chewing on a friendly capital.
    if (screen && SHIP_DEFS[e.cls].flanker && e.order === ORDER_ATTACK) {
      const victim = w.squads[e.targetSquad];
      if (victim?.alive && SHIP_DEFS[victim.cls].capital && d < 3500) s *= 0.3;
    }
    if (e === current) s *= 0.8;
    if (s < bestScore) { bestScore = s; best = e; bestD = d; }
  }
  if (!best) return;

  if (full && canJump(sq)) {
    // Titans jump straight into lance range instead of crawling across the field.
    if (sq.cls === TITAN && bestD > def.engage + 900) {
      const reach = def.engage * 0.85 + best.radius * 0.6;
      const jx = best.cx + ((sq.cx - best.cx) / bestD) * reach;
      const jy = best.cy + ((sq.cy - best.cy) / bestD) * reach;
      // ...but only alongside the line, never alone ahead of it.
      let support = 0;
      for (const f of w.squads) {
        if (f.alive && f.team === sq.team && f !== sq && Math.hypot(f.cx - jx, f.cy - jy) < 1300) support++;
      }
      if (support >= 4 && orderJump(w, sq, jx, jy)) return;
    }
    // Raiders hit the rear of capitals that have no interdictor cover.
    if (def.flanker && sq.id % RAIDER_FRACTION === 0 && w.time > RAID_AFTER) {
      let prey: Squad | null = null, preyD = Infinity;
      for (const e of w.squads) {
        if (!e.alive || e.team === sq.team || !SHIP_DEFS[e.cls].capital) continue;
        const d = Math.hypot(e.cx - sq.cx, e.cy - sq.cy);
        if (d < 1200 || d > def.jumpRange || d >= preyD) continue;
        const back = e.radius + 260;
        if (hostileFieldAt(w, sq.team, e.cx - Math.cos(e.facing) * back, e.cy - Math.sin(e.facing) * back)) continue;
        prey = e; preyD = d;
      }
      if (prey && w.rnd() < 0.5) {
        const back = prey.radius + 260;
        if (orderJump(w, sq, prey.cx - Math.cos(prey.facing) * back, prey.cy - Math.sin(prey.facing) * back)) return;
      }
    }
  }
  if (best !== current) {
    orderAttack(sq, best);
    best.attackers++;
  }
}
