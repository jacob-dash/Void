// The galaxy map: territory, lanes, freight you can watch, and fleets.

import { JUMP, crown, enemiesOf, hostile, jumps, near, shipCount, supplyFrac, type Fleet, type Good, type Realm, type State } from '../dynasty/core.ts';
import { fleetPath } from '../dynasty/economy.ts';
import { GUARD } from '../dynasty/fronts.ts';
import { siegeDays } from '../dynasty/war.ts';
import { gate, shields, zoneOf } from '../dynasty/worlds.ts';
import { Land, mix } from './land.ts';

export const GOOD_COLOR: Record<Good | 'supply', string> = { food: '#8fbf7a', ore: '#c98f5f', fuel: '#6fb3c7', trade: '#e0c060', supply: '#f0ece4' };

export { mix };
export interface Pick { sys: number; fleet: number }

export class GalaxyView {
  x = 0; y = 0; zoom = 1;
  hover: Pick = { sys: -1, fleet: 0 };
  /** Show who trades with whom. */
  roads = false;
  /** Show which people lives where. */
  peoples = false;
  private stars: [number, number, number, number][] = [];
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private land = new Land();
  private w = 1; private h = 1; private dpr = 1;
  private spots: { id: number; x: number; y: number }[] = [];

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d')!;
    let q = 7;
    const r = () => { q = (q * 16807) % 2147483647; return q / 2147483647; };
    for (let i = 0; i < 700; i++) this.stars.push([r(), r(), 0.3 + r() * r() * 1.5, 0.15 + r() * 0.5]);
  }
  resize(): void {
    this.dpr = Math.min(2, window.devicePixelRatio || 1);
    this.w = this.canvas.clientWidth; this.h = this.canvas.clientHeight;
    this.canvas.width = Math.round(this.w * this.dpr);
    this.canvas.height = Math.round(this.h * this.dpr);
  }
  fit(s: State, padL = 280, padR = 340): void {
    const xs = s.systems.map(y => y.x), ys = s.systems.map(y => y.y);
    const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
    this.zoom = Math.min((this.w - padL - padR) / (x1 - x0 + 160), (this.h - 170) / (y1 - y0 + 110));
    this.x = (x0 + x1) / 2 + (padR - padL) / 2 / this.zoom;
    this.y = (y0 + y1) / 2;
  }
  center(s: State, sys: number): void { this.x = s.systems[sys].x; this.y = s.systems[sys].y; }
  /** Home and its surroundings, close enough to read. */
  home(s: State): void { this.zoom = Math.max(0.8, Math.min(1.1, this.h / 900)); this.center(s, s.realms[s.player].seat); this.x += 30 / this.zoom; }
  sx(x: number): number { return (x - this.x) * this.zoom + this.w / 2; }
  sy(y: number): number { return (y - this.y) * this.zoom + this.h / 2 + 12; }
  pan(dx: number, dy: number): void { this.x -= dx / this.zoom; this.y -= dy / this.zoom; }
  zoomAt(px: number, py: number, k: number): void {
    const wx = (px - this.w / 2) / this.zoom + this.x, wy = (py - 12 - this.h / 2) / this.zoom + this.y;
    this.zoom = Math.max(0.16, Math.min(3, this.zoom * k));
    this.x = wx - (px - this.w / 2) / this.zoom;
    this.y = wy - (py - 12 - this.h / 2) / this.zoom;
  }
  pick(s: State, px: number, py: number): Pick {
    for (let i = this.spots.length - 1; i >= 0; i--) {
      const f = this.spots[i];
      if (Math.abs(px - f.x) < 21 && Math.abs(py - f.y) < 11) return { sys: -1, fleet: f.id };
    }
    let best = -1, bd = 26;
    for (const y of s.systems) { const d = Math.hypot(this.sx(y.x) - px, this.sy(y.y) - py); if (d < bd) { bd = d; best = y.id; } }
    return { sys: best, fleet: 0 };
  }

  draw(s: State, sel: Pick, frac: number, now: number): void {
    if (!this.canvas.width) return;
    const c = this.ctx, z = this.zoom;
    c.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    // Every bit of space between the systems belongs to somebody, or visibly to nobody.
    this.land.draw(c, s, { x: this.x, y: this.y, zoom: z, w: this.w, h: this.h, dpr: this.dpr, oy: 12 }, this.peoples);
    for (const [a, b, r, o] of this.stars) {
      const px = ((a * 1.4 * this.w - this.x * z * 0.12) % (this.w * 1.02) + this.w * 1.02) % (this.w * 1.02);
      const py = ((b * 1.4 * this.h - this.y * z * 0.12) % (this.h * 1.02) + this.h * 1.02) % (this.h * 1.02);
      c.fillStyle = `rgba(236,226,210,${o})`;
      c.fillRect(px, py, r, r);
    }

    // Lanes.
    const foes = new Set(enemiesOf(s, s.player));
    c.lineWidth = 1.2;
    for (const [a, b] of s.lanes) {
      const A = s.systems[a], B = s.systems[b];
      const own = A.owner > 0 && B.owner > 0 && crown(s, A.owner) === crown(s, B.owner) ? s.realms[A.owner === B.owner ? A.owner : crown(s, A.owner)].color : '';
      c.strokeStyle = own ? own + '88' : 'rgba(184,178,168,.2)';
      c.beginPath(); c.moveTo(this.sx(A.x), this.sy(A.y)); c.lineTo(this.sx(B.x), this.sy(B.y)); c.stroke();
    }

    if (this.roads) this.trade(s, now);

    // How far each fortress reaches: a broad band along the lanes it commands.
    for (const g of s.systems) {
      if (!gate(g)) continue;
      const top = crown(s, g.owner), far = zoneOf(g);
      c.strokeStyle = s.realms[g.owner].color; c.lineCap = 'round'; c.lineWidth = 15 * Math.max(0.45, Math.min(1.4, z)); c.globalAlpha = hostile(s, g.owner, s.player) ? 0.42 : top === crown(s, s.player) ? 0.3 : 0.16;
      let ring = [g.id];
      const seen = new Set(ring);
      for (let i = 0; i < far; i++) {
        const next: number[] = [];
        for (const a of ring) for (const b of near(s, a)) {
          const o = s.systems[b].owner;
          if (seen.has(b) || (o > 0 && crown(s, o) !== top)) continue;
          seen.add(b); next.push(b);
          c.beginPath(); c.moveTo(this.sx(s.systems[a].x), this.sy(s.systems[a].y)); c.lineTo(this.sx(s.systems[b].x), this.sy(s.systems[b].y)); c.stroke();
        }
        ring = next;
      }
      c.globalAlpha = 1; c.lineCap = 'butt';
    }

    // Gates: a bar across every lane they close.
    for (const y of s.systems) {
      if (!gate(y)) continue;
      const px = this.sx(y.x), py = this.sy(y.y);
      for (const id of near(s, y.id)) {
        const o = s.systems[id];
        if (o.owner > 0 && crown(s, o.owner) === crown(s, y.owner)) continue;
        const dx = this.sx(o.x) - px, dy = this.sy(o.y) - py, d = Math.hypot(dx, dy) || 1, k = Math.min(d * 0.4, 32 * z), l = 8 * Math.max(0.6, Math.min(1.4, z));
        const mx = px + (dx / d) * k, my = py + (dy / d) * k;
        c.strokeStyle = s.realms[y.owner].color; c.lineWidth = 3.5 * Math.max(0.6, Math.min(1.2, z));
        c.beginPath(); c.moveTo(mx - (dy / d) * l, my + (dx / d) * l); c.lineTo(mx + (dy / d) * l, my - (dx / d) * l); c.stroke();
      }
    }

    // What each posted fleet watches over.
    for (const f of s.fleets) {
      if (f.realm !== s.player || f.post < 0) continue;
      const on = f.id === sel.fleet;
      c.strokeStyle = on ? 'rgba(127,191,143,.95)' : 'rgba(127,191,143,.45)'; c.lineWidth = on ? 1.8 : 1.2;
      for (const y of s.systems) {
        const d = jumps(s, f.post, y.id);
        if (d > GUARD || (!on && d > 0)) continue;
        const px = this.sx(y.x), py = this.sy(y.y), q = (d ? 16 : 22) * Math.max(0.6, Math.min(1.5, z));
        c.beginPath(); c.moveTo(px, py - q); c.lineTo(px + q, py); c.lineTo(px, py + q); c.lineTo(px - q, py); c.closePath(); c.stroke();
      }
    }

    // Planned route of the selected fleet, and to the system under the mouse.
    const f = s.fleets.find(x => x.id === sel.fleet);
    if (f && f.realm === s.player) {
      this.route(s, f, f.path, 'rgba(236,232,225,.75)', now);
      if (this.hover.sys >= 0 && !f.rout) { const p = fleetPath(s, f, this.hover.sys); if (p?.length) this.route(s, f, p, 'rgba(217,119,87,.9)', now); }
    }

    // Freight: loaded haulers are bright, empty ones dim.
    for (const v of s.convoys) {
      const mine = v.realm === s.player;
      const A = s.systems[v.sys], B = v.path.length ? s.systems[v.path[0]] : A;
      const t = Math.min(1, (v.t + (v.path.length ? frac : 0)) / JUMP);
      const px = this.sx(A.x + (B.x - A.x) * t), py = this.sy(A.y + (B.y - A.y) * t);
      const full = v.amount > 0;
      const dx = B.x - A.x, dy = B.y - A.y, d = Math.hypot(dx, dy) || 1;
      const ox = (-dy / d) * 3.5 * (v.phase === 'out' ? 1 : -1), oy = (dx / d) * 3.5 * (v.phase === 'out' ? 1 : -1);
      c.globalAlpha = (mine ? 1 : 0.35) * (full ? 1 : 0.45);
      c.fillStyle = full ? GOOD_COLOR[v.good] : '#8a847a';
      const q = (mine ? 2.6 : 1.8) * Math.max(0.8, Math.min(1.4, z));
      c.beginPath(); c.arc(px + ox, py + oy, q, 0, 7); c.fill();
    }
    c.globalAlpha = 1;

    // Systems.
    c.textAlign = 'center';
    const trouble = new Set([...(s.havens ?? []), ...(s.risings ?? [])].map(x => x.sys));
    for (const y of s.systems) {
      const px = this.sx(y.x), py = this.sy(y.y);
      if (px < -80 || px > this.w + 80 || py < -60 || py > this.h + 60) continue;
      const r = s.realms[y.owner], seat = r && !r.reaver && r.seat === y.id;
      const size = (seat ? 11 : 6 + y.rich * 1.1) * Math.max(0.38, Math.min(1.5, z));
      if (y.id === sel.sys || y.id === this.hover.sys) {
        c.strokeStyle = y.id === sel.sys ? '#ece8e1' : 'rgba(236,232,225,.4)'; c.lineWidth = 1.5;
        c.beginPath(); c.arc(px, py, size + 7, 0, 7); c.stroke();
      }
      const glow = c.createRadialGradient(px, py, 0, px, py, size * 2.4);
      glow.addColorStop(0, GOOD_COLOR[y.kind] + '66'); glow.addColorStop(1, GOOD_COLOR[y.kind] + '00');
      c.fillStyle = glow; c.beginPath(); c.arc(px, py, size * 2.4, 0, 7); c.fill();
      c.fillStyle = '#1b1a18'; c.beginPath(); c.arc(px, py, size, 0, 7); c.fill();
      c.lineWidth = seat ? 3 : 2; c.strokeStyle = r ? r.color : '#6d685f'; c.stroke();
      c.fillStyle = GOOD_COLOR[y.kind];
      c.beginPath(); c.arc(px, py, size * 0.45, 0, 7); c.fill();
      if (seat) { c.strokeStyle = r.color; c.lineWidth = 1; c.beginPath(); c.arc(px, py, size + 4, 0, 7); c.stroke(); }
      if (y.lord) { c.fillStyle = r?.color ?? '#888'; c.beginPath(); c.moveTo(px - 4, py - size - 3); c.lineTo(px, py - size - 9); c.lineTo(px + 4, py - size - 3); c.fill(); }
      if (y.bastion) {
        // One short stretch of wall per fortress stage, dim while the garrison is spent.
        const q = size + 6 + (seat ? 3 : 0), a = Math.PI / 3;
        c.strokeStyle = r?.color ?? '#8a847a'; c.lineWidth = Math.max(1.4, 3 * Math.min(1.2, z)); c.globalAlpha = y.garr > 0 ? 1 : 0.35;
        for (let i = 0; i < y.bastion; i++) { const at = -Math.PI / 2 + i * a; c.beginPath(); c.moveTo(px + Math.cos(at + 0.1) * q, py + Math.sin(at + 0.1) * q); c.lineTo(px + Math.cos(at + a - 0.1) * q, py + Math.sin(at + a - 0.1) * q); c.stroke(); }
        c.globalAlpha = 1;
      }
      if (y.hold && z > 0.3) {
        // A small mountain: ground that can carry the greatest walls.
        const q = 6 * Math.max(0.7, Math.min(1.3, z)), mx = px - size - q - 3, my = py - size + 1;
        c.fillStyle = '#d9b48a'; c.strokeStyle = 'rgba(18,17,15,.9)'; c.lineWidth = 2;
        c.beginPath(); c.moveTo(mx - q, my + q * 0.7); c.lineTo(mx - q * 0.2, my - q); c.lineTo(mx + q * 0.3, my - q * 0.2); c.lineTo(mx + q * 0.6, my - q * 0.6); c.lineTo(mx + q * 1.2, my + q * 0.7); c.closePath(); c.stroke(); c.fill();
      }
      if (y.owner === s.player && (y.unrest ?? 0) > 20 && z > 0.3) {
        // Restless: a spark above the name, brighter the worse it is.
        const q = 5 * Math.max(0.8, Math.min(1.3, z)), ux = px + size + 6, uy = py - size - 2;
        c.globalAlpha = 0.55 + Math.min(0.45, y.unrest! / 100); c.fillStyle = y.unrest! > 40 ? '#e06c6c' : '#e0a050';
        c.beginPath(); c.moveTo(ux, uy - q * 1.5); c.lineTo(ux + q, uy + q * 0.3); c.lineTo(ux + q * 0.3, uy + q * 0.1); c.lineTo(ux + q * 0.2, uy + q * 1.4); c.lineTo(ux - q, uy - q * 0.1); c.lineTo(ux - q * 0.2, uy - q * 0.1); c.closePath(); c.fill(); c.globalAlpha = 1;
      }
      if (y.land) {
        // Holding out without an orbit: a shield with crossed rifles, visible from far out.
        const q = 9 * Math.max(0.9, Math.min(1.4, z)), ux = px, uy = py + size + q + 4, mine = y.owner === s.player || y.land.by === s.player;
        c.fillStyle = mine ? '#e06c6c' : '#8a847a'; c.strokeStyle = '#12110f'; c.lineWidth = 2;
        c.beginPath(); c.moveTo(ux - q * 0.8, uy - q * 0.8); c.lineTo(ux + q * 0.8, uy - q * 0.8); c.lineTo(ux + q * 0.8, uy + q * 0.1); c.quadraticCurveTo(ux + q * 0.6, uy + q * 0.8, ux, uy + q); c.quadraticCurveTo(ux - q * 0.6, uy + q * 0.8, ux - q * 0.8, uy + q * 0.1); c.closePath(); c.stroke(); c.fill();
        c.lineWidth = 1.6; c.beginPath(); c.moveTo(ux - q * 0.4, uy - q * 0.4); c.lineTo(ux + q * 0.4, uy + q * 0.4); c.moveTo(ux + q * 0.4, uy - q * 0.4); c.lineTo(ux - q * 0.4, uy + q * 0.4); c.stroke();
      }
      if (trouble.has(y.id)) {
        // Pirates or rebels: a red flag that can be seen from far out.
        const q = 9 * Math.max(0.9, Math.min(1.4, z)), fx = px - size - 4, fy = py - size - 2;
        c.strokeStyle = '#e06c6c'; c.fillStyle = `rgba(224,108,108,${0.7 + 0.3 * Math.sin(now / 260)})`; c.lineWidth = 2;
        c.beginPath(); c.moveTo(fx, fy + q); c.lineTo(fx, fy - q); c.stroke(); c.beginPath(); c.moveTo(fx, fy - q); c.lineTo(fx - q * 1.5, fy - q * 0.4); c.lineTo(fx, fy + q * 0.2); c.fill();
      }
      if (y.port) { c.fillStyle = '#e0c060'; c.fillRect(px - size - 6, py + 2, 5, 5); }
      if (y.owner === s.player && z > 0.4 && !gate(y) && y.plan !== 'fortress' && shields(s, s.player, y.id).length > 1) {
        // A crossing worth a wall.
        c.strokeStyle = '#e48a6c'; c.lineWidth = 1.6; c.setLineDash([4, 4]); const q = size + 11;
        c.strokeRect(px - q, py - q, q * 2, q * 2); c.setLineDash([]);
      }
      if (y.depot >= 0) { c.fillStyle = '#ece8e1'; c.fillRect(px + size + 1, py + 2, 5, 5); }
      if (y.occ) {
        // Occupied: ring in the enemy's colour.
        c.strokeStyle = s.realms[y.occ].color; c.lineWidth = 3; c.setLineDash([5, 4]); c.beginPath(); c.arc(px, py, size + 4, 0, 7); c.stroke(); c.setLineDash([]);
      }
      if (y.siege > 0 && !(y.garr > 0 && y.owner && !y.occ)) {
        c.strokeStyle = '#e06c6c'; c.lineWidth = 3;
        c.beginPath(); c.arc(px, py, size + 9, -Math.PI / 2, -Math.PI / 2 + (Math.PI * 2 * y.siege) / siegeDays(s, y.id)); c.stroke();
      } else if (y.siege > 0) {
        // Guns against walls: the ring pulses and there is no countdown yet.
        c.strokeStyle = `rgba(224,108,108,${0.55 + 0.35 * Math.sin(now / 220)})`; c.lineWidth = 3; c.beginPath(); c.arc(px, py, size + 14, 0, 7); c.stroke();
      }
      if (z > 0.5) {
        c.font = `${seat ? '600 ' : ''}${Math.round(11.5 * Math.max(0.9, Math.min(1.25, z)))}px "Segoe UI", sans-serif`;
        c.fillStyle = '#12110f'; c.lineWidth = 3; c.strokeStyle = 'rgba(18,17,15,.8)';
        c.strokeText(y.name, px, py + size + 15);
        c.fillStyle = seat ? '#ece8e1' : '#b8b2a8';
        c.fillText(y.name, px, py + size + 15);
      }
    }

    // Fleets.
    this.spots = [];
    const stack = new Map<string, number>();
    for (const x of s.fleets) {
      // From far out only the houses matter: skip Reavers nobody has touched.
      if (shipCount(x) < 1 || (z < 0.5 && s.realms[x.realm].reaver && !x.until)) continue;
      const A = s.systems[x.sys], B = x.path.length ? s.systems[x.path[0]] : null;
      let px: number, py: number;
      if (B && x.t + frac > 0.01) {
        const t = Math.min(1, (x.t + frac) / JUMP);
        px = this.sx(A.x + (B.x - A.x) * t); py = this.sy(A.y + (B.y - A.y) * t);
      } else {
        const k = `${x.sys}`, n = stack.get(k) ?? 0;
        stack.set(k, n + 1);
        px = this.sx(A.x) + 25 * Math.max(0.9, Math.min(1.3, z)); py = this.sy(A.y) - 15 + n * 19;
      }
      this.spots.push({ id: x.id, x: px, y: py });
      const k = z < 0.5 ? 0.72 : 1;
      c.save(); c.translate(px, py); c.scale(k, k); c.translate(-px, -py);
      const r = s.realms[x.realm], on = x.id === sel.fleet, foe = x.realm !== s.player && (foes.has(x.realm) || hostile(s, x.realm, s.player));
      c.globalAlpha = x.rout ? 0.5 : 1;
      c.fillStyle = r.color;
      c.beginPath(); c.moveTo(px - 19, py - 8); c.lineTo(px + 14, py - 8); c.lineTo(px + 20, py); c.lineTo(px + 14, py + 8); c.lineTo(px - 19, py + 8); c.closePath(); c.fill();
      if (on || foe) { c.strokeStyle = on ? '#fff' : '#e06c6c'; c.lineWidth = on ? 2 : 1.4; c.stroke(); }
      c.fillStyle = '#1b1a18'; c.font = '700 11px "Segoe UI", sans-serif';
      c.fillText(String(Math.round(shipCount(x))), px - 2, py + 4);
      if (x.realm === s.player) {
        const q = supplyFrac(x);
        c.fillStyle = 'rgba(18,17,15,.8)'; c.fillRect(px - 19, py + 9, 34, 3);
        c.fillStyle = q > 0.5 ? '#7fbf8f' : q > 0.2 ? '#d9a657' : '#e06c6c'; c.fillRect(px - 19, py + 9, 34 * q, 3);
      }
      c.restore();
    }
    // Zoomed out, the houses are the map.
    if (z < 0.62) this.names(s);
  }
  /** Trade roads: wider where more of them share a lane, a cross where one is stopped. */
  private trade(s: State, now: number): void {
    const c = this.ctx, use = new Map<string, { a: number; b: number; n: number; mine: boolean }>(), cuts = new Set<number>();
    for (const r of s.trade.routes) {
      const mine = [r.a, r.b].some(e => s.systems[e].owner === s.player);
      if (r.cut >= 0) { cuts.add(r.cut); continue; }
      for (let i = 1; i < r.path.length; i++) {
        const a = Math.min(r.path[i - 1], r.path[i]), b = Math.max(r.path[i - 1], r.path[i]), k = `${a}-${b}`, u = use.get(k) ?? { a, b, n: 0, mine: false };
        u.n++; u.mine ||= mine; use.set(k, u);
      }
    }
    c.setLineDash([10, 5]); c.lineDashOffset = -now / 60;
    for (const u of use.values()) {
      const A = s.systems[u.a], B = s.systems[u.b];
      c.strokeStyle = u.mine ? 'rgba(224,192,96,.95)' : 'rgba(224,192,96,.4)'; c.lineWidth = Math.min(8, 1.2 + u.n * 0.8) * Math.max(0.6, Math.min(1.3, this.zoom));
      c.beginPath(); c.moveTo(this.sx(A.x), this.sy(A.y)); c.lineTo(this.sx(B.x), this.sy(B.y)); c.stroke();
    }
    c.setLineDash([]); c.strokeStyle = '#e06c6c'; c.lineWidth = 3;
    for (const id of cuts) { const x = this.sx(s.systems[id].x), y = this.sy(s.systems[id].y) - 24 * Math.max(0.7, Math.min(1.4, this.zoom)); c.beginPath(); c.moveTo(x - 6, y - 6); c.lineTo(x + 6, y + 6); c.moveTo(x + 6, y - 6); c.lineTo(x - 6, y + 6); c.stroke(); }
  }
  private names(s: State): void {
    const c = this.ctx, z = this.zoom;
    c.textAlign = 'center';
    const short = (r: Realm) => r.name.replace(/^House /, '');
    // Vassals first and small, so the crowns stay on top.
    for (const r of Object.values(s.realms).sort((a, b) => (b.liege ? 1 : 0) - (a.liege ? 1 : 0))) {
      if (!r.alive || r.reaver) continue;
      const own = s.systems.filter(y => y.owner === r.id);
      if (!own.length) continue;
      const x = this.sx(own.reduce((n, y) => n + y.x, 0) / own.length), y = this.sy(own.reduce((n, q) => n + q.y, 0) / own.length) + 26 * z + 6;
      c.font = r.liege ? `italic 500 ${Math.round(Math.max(10, Math.min(17, 7 + Math.sqrt(own.length) * 8 * z)))}px "Segoe UI", sans-serif` : `600 ${Math.round(Math.max(11, Math.min(30, 9 + Math.sqrt(own.length) * 13 * z)))}px "Segoe UI", sans-serif`;
      c.lineWidth = 4; c.strokeStyle = 'rgba(18,17,15,.8)'; c.strokeText(short(r), x, y);
      c.fillStyle = r.liege ? '#b8b2a8' : '#ece8e1'; c.fillText(short(r), x, y);
    }
  }
  private route(s: State, f: Fleet, path: number[], color: string, now: number): void {
    if (!path.length) return;
    const c = this.ctx;
    c.strokeStyle = color; c.lineWidth = 2; c.setLineDash([7, 6]); c.lineDashOffset = -now / 40;
    c.beginPath(); c.moveTo(this.sx(s.systems[f.sys].x), this.sy(s.systems[f.sys].y));
    for (const id of path) c.lineTo(this.sx(s.systems[id].x), this.sy(s.systems[id].y));
    c.stroke(); c.setLineDash([]);
  }
}
