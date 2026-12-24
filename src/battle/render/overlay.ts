// 2D canvas overlay: squadron banners, selection, orders, fields, minimap.
// Works at the squadron level, so it stays cheap no matter how many ships exist.

import { SHIP_DEFS } from '../sim/defs.ts';
import { ORDER_ATTACK, ORDER_MOVE, computeLayout, type Fleet, type Squad, type World } from '../sim/world.ts';
import { JUMP_CHARGE } from '../sim/orders.ts';
import { FRINGE } from '../sim/step.ts';
import { PING_ATTACK, PING_JUMP, type UIState } from '../ui/commands.ts';
import type { Camera } from './camera.ts';

const TEAM_CSS = ['77,184,255', '255,107,61'];
export function setTeamCss(team: number, rgb: string): void { TEAM_CSS[team] = rgb; }
const BANNER_W = 24, BANNER_H = 12;

/** Below this zoom squadron banners would pile up, so fleets get one banner each instead. */
const FLEET_ZOOM = 0.085;
const FLEET_W = 86, FLEET_H = 16;

export function fleetView(cam: Camera): boolean { return cam.zoom < FLEET_ZOOM; }

function fleetBanner(f: Fleet, cam: Camera): { x: number; y: number; alive: number } | null {
  let x = 0, y = 0, alive = 0;
  for (const s of f.squads) { x += s.cx * s.count; y += s.cy * s.count; alive += s.count; }
  if (!alive) return null;
  return { x: cam.sx(x / alive), y: cam.sy(y / alive), alive };
}

/** Fleet whose banner is under a screen point (fleet view only). */
export function pickFleet(world: World, cam: Camera, sx: number, sy: number, team: number): Fleet | null {
  if (!fleetView(cam)) return null;
  for (const f of world.fleets) {
    if (f.team !== team) continue;
    const b = fleetBanner(f, cam);
    if (b && Math.abs(sx - b.x) <= FLEET_W / 2 + 2 && Math.abs(sy - b.y) <= FLEET_H / 2 + 4) return f;
  }
  return null;
}

/** Banner opacity: full when zoomed out, gone once individual ships read clearly. */
export function bannerAlpha(cam: Camera): number {
  return Math.max(0, Math.min(1, (1.0 - cam.zoom) / 0.45));
}

export function bannerPos(sq: Squad, cam: Camera): { x: number; y: number } {
  const off = Math.min(sq.radius * cam.zoom * 0.5, 44) + 10;
  return { x: cam.sx(sq.cx), y: cam.sy(sq.cy) - off };
}

/** Topmost squadron under a screen point (banner first, then formation footprint). */
export function pickSquad(world: World, cam: Camera, sx: number, sy: number, team: number): Squad | null {
  const banners = bannerAlpha(cam) > 0.3 && !fleetView(cam);
  const wx = cam.wx(sx), wy = cam.wy(sy);
  const pad = 12 / cam.zoom;
  let best: Squad | null = null, bestD = Infinity;
  for (const sq of world.squads) {
    if (!sq.alive || (team >= 0 && sq.team !== team)) continue;
    if (banners) {
      const b = bannerPos(sq, cam);
      if (Math.abs(sx - b.x) <= BANNER_W / 2 + 2 && Math.abs(sy - b.y) <= BANNER_H / 2 + 3) return sq;
    }
    const dx = wx - sq.cx, dy = wy - sq.cy;
    const cf = Math.cos(sq.facing), sf = Math.sin(sq.facing);
    const fwd = dx * cf + dy * sf, lat = -dx * sf + dy * cf;
    if (Math.abs(fwd) <= sq.halfD + pad && Math.abs(lat) <= sq.halfW + pad) {
      const d = dx * dx + dy * dy;
      if (d < bestD) { bestD = d; best = sq; }
    }
  }
  return best;
}

function footprint(ctx: CanvasRenderingContext2D, cam: Camera, x: number, y: number, facing: number, halfD: number, halfW: number): void {
  const pad = 8;
  ctx.save();
  ctx.translate(cam.sx(x), cam.sy(y));
  ctx.rotate(facing);
  const d = halfD * cam.zoom + pad, w = halfW * cam.zoom + pad;
  ctx.beginPath();
  ctx.rect(-d, -w, d * 2, w * 2);
  // Chevron marks the front.
  ctx.moveTo(d, -5); ctx.lineTo(d + 6, 0); ctx.lineTo(d, 5);
  ctx.restore();
}

export function drawOverlay(ctx: CanvasRenderingContext2D, world: World, cam: Camera, ui: UIState, dpr: number, now: number): void {
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, cam.w, cam.h);
  const z = cam.zoom;

  // Battlefield bounds
  ctx.strokeStyle = 'rgba(200,180,150,0.16)';
  ctx.lineWidth = 1;
  ctx.strokeRect(cam.sx(0), cam.sy(0), world.width * z, world.height * z);

  // The rim: ships in here get no shields back and take heavier hits.
  const rim = FRINGE * z, rx = cam.sx(0), ry = cam.sy(0), rw = world.width * z, rh = world.height * z;
  ctx.fillStyle = 'rgba(224,108,108,0.05)';
  ctx.fillRect(rx, ry, rw, rim); ctx.fillRect(rx, ry + rh - rim, rw, rim); ctx.fillRect(rx, ry + rim, rim, rh - rim * 2); ctx.fillRect(rx + rw - rim, ry + rim, rim, rh - rim * 2);
  ctx.setLineDash([4, 8]); ctx.strokeStyle = 'rgba(224,108,108,0.28)'; ctx.strokeRect(rx + rim, ry + rim, rw - rim * 2, rh - rim * 2); ctx.setLineDash([]);
  ctx.font = '600 10px "Segoe UI", system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'top'; ctx.fillStyle = 'rgba(224,140,130,0.6)';
  ctx.fillText('DEBRIS: NO SHIELDS, HEAVIER HITS', rx + rw / 2, Math.max(ry + 8, Math.min(ry + rim - 18, 156))); ctx.fillText('DEBRIS: NO SHIELDS, HEAVIER HITS', rx + rw / 2, ry + rh - 20);

  // Deployment zone: everything past the line is off limits until the battle starts.
  if (ui.deploying) {
    const lx = cam.sx(world.deployLine[ui.playerTeam]);
    const top = cam.sy(0), h = world.height * z;
    ctx.fillStyle = "rgba(255,107,61,0.05)";
    ctx.fillRect(lx, top, cam.sx(world.width) - lx, h);
    ctx.setLineDash([10, 8]);
    ctx.strokeStyle = "rgba(236,200,150,0.7)";
    ctx.beginPath(); ctx.moveTo(lx, top); ctx.lineTo(lx, top + h); ctx.stroke();
    ctx.setLineDash([]);
    ctx.font = "600 11px \"Segoe UI\", system-ui, sans-serif";
    ctx.textAlign = "right";
    ctx.textBaseline = "top";
    ctx.fillStyle = "rgba(236,200,150,0.85)";
    ctx.fillText("DEPLOYMENT ZONE", lx - 8, Math.max(top + 6, 96));
  }

  // Interdiction fields and jump spool-up
  for (const sq of world.squads) {
    if (!sq.alive) continue;
    const def = SHIP_DEFS[sq.cls];
    if (def.interdictRadius > 0) {
      const x = cam.sx(sq.cx), y = cam.sy(sq.cy), r = def.interdictRadius * z;
      if (x + r < 0 || x - r > cam.w || y + r < 0 || y - r > cam.h) continue;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(${TEAM_CSS[sq.team]},0.018)`;
      ctx.fill();
      ctx.setLineDash([6, 6]);
      ctx.strokeStyle = `rgba(${TEAM_CSS[sq.team]},0.24)`;
      ctx.stroke();
      ctx.setLineDash([]);
    }
    if (sq.jumpCharge > 0) {
      const k = 1 - sq.jumpCharge / JUMP_CHARGE;
      const x = cam.sx(sq.cx), y = cam.sy(sq.cy);
      ctx.beginPath();
      ctx.arc(x, y, Math.max(10, sq.radius * z) * (1.3 - k * 0.5), 0, Math.PI * 2 * k);
      ctx.strokeStyle = 'rgba(150,200,255,0.9)';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.lineWidth = 1;
    }
  }

  // Selection: footprint, aura, current orders
  for (const sq of ui.selection) {
    if (!sq.alive) continue;
    const def = SHIP_DEFS[sq.cls];
    footprint(ctx, cam, sq.cx, sq.cy, sq.facing, sq.halfD, sq.halfW);
    ctx.strokeStyle = 'rgba(236,200,150,0.85)';
    ctx.stroke();
    if (def.auraRadius > 0) {
      ctx.beginPath();
      ctx.arc(cam.sx(sq.cx), cam.sy(sq.cy), def.auraRadius * z, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(255,220,120,0.3)';
      ctx.stroke();
    }
    let tx = 0, ty = 0, color = '';
    if (sq.jumpCharge > 0) { tx = sq.jumpX; ty = sq.jumpY; color = 'rgba(150,200,255,0.7)'; }
    else if (sq.order === ORDER_MOVE) { tx = sq.tx; ty = sq.ty; color = 'rgba(236,200,150,0.45)'; }
    else if (sq.order === ORDER_ATTACK && world.squads[sq.targetSquad]?.alive) {
      const t = world.squads[sq.targetSquad];
      tx = t.cx; ty = t.cy; color = 'rgba(255,110,90,0.5)';
    }
    if (color) {
      ctx.beginPath();
      ctx.moveTo(cam.sx(sq.cx), cam.sy(sq.cy));
      ctx.lineTo(cam.sx(tx), cam.sy(ty));
      ctx.strokeStyle = color;
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(cam.sx(tx), cam.sy(ty), 3, 0, Math.PI * 2);
      ctx.fillStyle = color;
      ctx.fill();
    }
  }

  // Drag-deployment preview
  if (ui.linePlan) {
    const ghost = { count: 0, formation: 0, cols: 0, spacing: 0, offs: new Float32Array(0), halfW: 0, halfD: 0 } as unknown as Squad;
    for (const p of ui.linePlan) {
      Object.assign(ghost, { count: p.sq.count, formation: p.sq.formation, cols: p.cols, spacing: p.sq.spacing, offs: new Float32Array(p.sq.count * 2) });
      computeLayout(ghost);
      footprint(ctx, cam, p.x, p.y, p.facing, ghost.halfD, ghost.halfW);
      ctx.fillStyle = 'rgba(236,200,150,0.12)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(236,200,150,0.9)';
      ctx.stroke();
    }
  }

  // Squadron banners
  const ba = bannerAlpha(cam);
  if (fleetView(cam)) {
    ctx.font = '700 11px "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const f of world.fleets) {
      const b = fleetBanner(f, cam);
      if (!b) continue;
      const label = `${f.name.replace(' Fleet', '')} · ${b.alive.toLocaleString('en-US')}`, wide = Math.max(FLEET_W, ctx.measureText(label).width + 12);
      const bx = b.x - wide / 2, by = b.y - FLEET_H / 2;
      const selected = f.squads.some(s => s.selected);
      ctx.fillStyle = `rgba(${TEAM_CSS[f.team]},0.88)`;
      ctx.fillRect(bx, by, wide, FLEET_H);
      ctx.fillStyle = 'rgba(5,10,20,0.95)';
      ctx.fillText(label, b.x, b.y + 0.5);
      const h = b.alive / Math.max(1, f.initial);
      ctx.fillStyle = 'rgba(0,0,0,0.6)';
      ctx.fillRect(bx, by + FLEET_H, wide, 3);
      ctx.fillStyle = h > 0.6 ? 'rgb(110,240,140)' : h > 0.3 ? 'rgb(250,210,90)' : 'rgb(255,90,80)';
      ctx.fillRect(bx, by + FLEET_H, wide * h, 3);
      if (selected) {
        ctx.strokeStyle = '#fff';
        ctx.strokeRect(bx - 1.5, by - 1.5, wide + 3, FLEET_H + 6);
      }
    }
  } else if (ba > 0.02) {
    ctx.font = '700 9px "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const sq of world.squads) {
      if (!sq.alive) continue;
      const { x, y } = bannerPos(sq, cam);
      if (x < -20 || x > cam.w + 20 || y < -20 || y > cam.h + 20) continue;
      const a = sq.selected ? 1 : ba;
      const bx = x - BANNER_W / 2, by = y - BANNER_H / 2;
      ctx.fillStyle = `rgba(${TEAM_CSS[sq.team]},${0.82 * a})`;
      ctx.fillRect(bx, by, BANNER_W, BANNER_H);
      ctx.fillStyle = `rgba(5,10,20,${0.95 * a})`;
      ctx.fillText(SHIP_DEFS[sq.cls].tag, x, y + 0.5);
      if (world.flag[sq.team] === sq.id) {
        // The commander's squadron flies a pennant.
        ctx.fillStyle = `rgba(255,217,120,${a})`;
        ctx.beginPath(); ctx.moveTo(bx, by - 11); ctx.lineTo(bx + 13, by - 7); ctx.lineTo(bx, by - 3); ctx.fill();
        ctx.fillRect(bx - 1, by - 11, 1.5, 11);
      }
      const h = Math.max(0, Math.min(1, sq.health));
      ctx.fillStyle = `rgba(0,0,0,${0.6 * a})`;
      ctx.fillRect(bx, by + BANNER_H, BANNER_W, 3);
      ctx.fillStyle = h > 0.6 ? `rgba(110,240,140,${a})` : h > 0.3 ? `rgba(250,210,90,${a})` : `rgba(255,90,80,${a})`;
      ctx.fillRect(bx, by + BANNER_H, BANNER_W * h, 3);
      if (sq.selected) {
        ctx.strokeStyle = '#fff';
        ctx.strokeRect(bx - 1.5, by - 1.5, BANNER_W + 3, BANNER_H + 6);
      }
      if (sq.interdicted) {
        ctx.fillStyle = `rgba(200,120,255,${a})`;
        ctx.fillRect(bx + BANNER_W + 2, by, 3, BANNER_H);
      }
    }
  }

  // Order feedback pings
  for (let i = ui.pings.length - 1; i >= 0; i--) {
    const p = ui.pings[i];
    const k = (now - p.t0) / 600;
    if (k >= 1) { ui.pings.splice(i, 1); continue; }
    ctx.beginPath();
    ctx.arc(cam.sx(p.x), cam.sy(p.y), 4 + 16 * (1 - k), 0, Math.PI * 2);
    ctx.strokeStyle = p.kind === PING_ATTACK ? `rgba(255,110,90,${1 - k})` : p.kind === PING_JUMP ? `rgba(150,200,255,${1 - k})` : `rgba(236,200,150,${1 - k})`;
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.lineWidth = 1;
  }

  // Box select
  if (ui.box) {
    const { x0, y0, x1, y1 } = ui.box;
    ctx.fillStyle = 'rgba(236,200,150,0.08)';
    ctx.strokeStyle = 'rgba(236,200,150,0.8)';
    ctx.fillRect(x0, y0, x1 - x0, y1 - y0);
    ctx.strokeRect(x0, y0, x1 - x0, y1 - y0);
  }

  // Jump targeting cursor
  if (ui.mode === 'jump') {
    ctx.beginPath();
    ctx.arc(ui.mouseX, ui.mouseY, 14, 0, Math.PI * 2);
    ctx.moveTo(ui.mouseX - 20, ui.mouseY); ctx.lineTo(ui.mouseX + 20, ui.mouseY);
    ctx.moveTo(ui.mouseX, ui.mouseY - 20); ctx.lineTo(ui.mouseX, ui.mouseY + 20);
    ctx.strokeStyle = 'rgba(150,200,255,0.95)';
    ctx.stroke();
  }

  // Hover tooltip
  const hv = ui.hover;
  if (hv && hv.alive && !ui.box && !ui.linePlan) {
    const def = SHIP_DEFS[hv.cls];
    const flags = [hv.interdicted ? 'interdicted' : '', hv.inspired ? 'inspired' : '', hv.jumpCharge > 0 ? 'jumping' : '', world.flag[hv.team] === hv.id ? 'flagship' : ''].filter(Boolean).join(', ');
    const text = `${world.fleets[hv.fleet].name} · ${def.plural} ${hv.count}/${hv.initial}${flags ? ' · ' + flags : ''}`;
    ctx.font = '12px "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    const tw = ctx.measureText(text).width + 14;
    const tx = Math.min(cam.w - tw - 4, ui.mouseX + 16), ty = Math.max(4, ui.mouseY - 26);
    ctx.fillStyle = 'rgba(34,33,30,0.95)';
    ctx.fillRect(tx, ty, tw, 20);
    ctx.strokeStyle = `rgba(${TEAM_CSS[hv.team]},0.8)`;
    ctx.strokeRect(tx + 0.5, ty + 0.5, tw, 20);
    ctx.fillStyle = '#ece8e1';
    ctx.fillText(text, tx + 7, ty + 10.5);
  }
}

export function drawMinimap(ctx: CanvasRenderingContext2D, world: World, cam: Camera, w: number, h: number, dpr: number): void {
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = 'rgba(20,19,17,0.9)';
  ctx.fillRect(0, 0, w, h);
  const s = Math.min(w / world.width, h / world.height);
  const ox = (w - world.width * s) / 2, oy = (h - world.height * s) / 2;
  for (const sq of world.squads) {
    if (!sq.alive) continue;
    const r = sq.selected ? 2.2 : SHIP_DEFS[sq.cls].capital ? 1.8 : 1.3;
    ctx.fillStyle = sq.selected ? '#ffffff' : `rgb(${TEAM_CSS[sq.team]})`;
    ctx.fillRect(ox + sq.cx * s - r, oy + sq.cy * s - r, r * 2, r * 2);
  }
  ctx.strokeStyle = 'rgba(255,255,255,0.75)';
  ctx.lineWidth = 1;
  const vw = (cam.w / cam.zoom) * s, vh = (cam.h / cam.zoom) * s;
  ctx.strokeRect(ox + cam.x * s - vw / 2, oy + cam.y * s - vh / 2, vw, vh);
}

/** Convert a minimap pixel to world coordinates. */
export function minimapToWorld(world: World, w: number, h: number, mx: number, my: number): { x: number; y: number } {
  const s = Math.min(w / world.width, h / world.height);
  const ox = (w - world.width * s) / 2, oy = (h - world.height * s) / 2;
  return { x: (mx - ox) / s, y: (my - oy) / s };
}
