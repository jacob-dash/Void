// The galaxy map: territory, lanes, freight you can watch, and fleets.

import { JUMP, crown, enemiesOf, hostile, jumps, near, shipCount, supplyFrac, vassals, type Fleet, type Good, type Realm, type State } from '../dynasty/core.ts';
import { fleetPath } from '../dynasty/economy.ts';
import { GUARD } from '../dynasty/fronts.ts';
import { siegeDays } from '../dynasty/war.ts';
import { gate, shields } from '../dynasty/worlds.ts';

export const GOOD_COLOR: Record<Good | 'supply', string> = { food: '#8fbf7a', ore: '#c98f5f', fuel: '#6fb3c7', trade: '#e0c060', supply: '#f0ece4' };

/** Halfway between two colours: a vassal's land looks like a shade of its crown's. */
export function mix(a: string, b: string, k = 0.5): string {
  const v = (h: string, i: number) => parseInt(h.slice(1 + i * 2, 3 + i * 2), 16);
  return `#${[0, 1, 2].map(i => Math.round(v(a, i) * (1 - k) + v(b, i) * k).toString(16).padStart(2, '0')).join('')}`;
}
export interface Pick { sys: number; fleet: number }

export class GalaxyView {
  x = 0; y = 0; zoom = 1;
  hover: Pick = { sys: -1, fleet: 0 };
  /** Show who trades with whom. */
  roads = false;
  private stars: [number, number, number, number][] = [];
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  /** Territory is painted solid here, then laid down faintly, so overlaps do not show. */
  private land = document.createElement('canvas');
  /** The line around everything under one crown. */
  private rim = document.createElement('canvas');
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
    c.fillStyle = '#12110f';
    c.fillRect(0, 0, this.w, this.h);
    for (const [a, b, r, o] of this.stars) {
      const px = ((a * 1.4 * this.w - this.x * z * 0.12) % (this.w * 1.02) + this.w * 1.02) % (this.w * 1.02);
      const py = ((b * 1.4 * this.h - this.y * z * 0.12) % (this.h * 1.02) + this.h * 1.02) % (this.h * 1.02);
      c.fillStyle = `rgba(236,226,210,${o})`;
      c.fillRect(px, py, r, r);
    }

    // Territory: soft discs per system, merged by colour, then lanes over them.
    const reach = 74 * z, land = this.land, L = land.getContext('2d')!;
    if (land.width !== this.canvas.width || land.height !== this.canvas.height) { land.width = this.canvas.width; land.height = this.canvas.height; }
    L.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    L.clearRect(0, 0, this.w, this.h);
    for (const r of Object.values(s.realms)) {
      if (!r.alive || r.reaver) continue;
      const mine = s.systems.filter(y => y.owner === r.id);
      L.fillStyle = r.liege ? mix(r.color, s.realms[r.liege].color, 0.55) : r.color;
      for (const y of mine) { L.beginPath(); L.arc(this.sx(y.x), this.sy(y.y), reach, 0, Math.PI * 2); L.fill(); }
      for (const [a, b] of s.lanes) {
        const A = s.systems[a], B = s.systems[b];
        if (A.owner !== r.id || B.owner !== r.id) continue;
        const ax = this.sx(A.x), ay = this.sy(A.y), bx = this.sx(B.x), by = this.sy(B.y), d = Math.hypot(bx - ax, by - ay) || 1;
        const nx = (-(by - ay) / d) * reach * 0.55, ny = ((bx - ax) / d) * reach * 0.55;
        L.beginPath(); L.moveTo(ax + nx, ay + ny); L.lineTo(bx + nx, by + ny); L.lineTo(bx - nx, by - ny); L.lineTo(ax - nx, ay - ny); L.fill();
      }
    }
    c.globalAlpha = z < 0.45 ? 0.34 : 0.19;
    c.drawImage(land, 0, 0, this.w, this.h);
    c.globalAlpha = 1;
    this.borders(s, reach);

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
  /** One line around each crown and all its vassals, so an empire reads as one thing. */
  private borders(s: State, reach: number): void {
    const m = this.rim, R = m.getContext('2d')!;
    if (m.width !== this.canvas.width || m.height !== this.canvas.height) { m.width = this.canvas.width; m.height = this.canvas.height; }
    const blob = (list: State['systems'], q: number) => {
      const ids = new Set(list.map(y => y.id));
      for (const y of list) { R.beginPath(); R.arc(this.sx(y.x), this.sy(y.y), q, 0, Math.PI * 2); R.fill(); }
      R.lineWidth = 2 * (reach * 0.55 + q - reach);
      for (const [a, b] of s.lanes) if (ids.has(a) && ids.has(b)) { R.beginPath(); R.moveTo(this.sx(s.systems[a].x), this.sy(s.systems[a].y)); R.lineTo(this.sx(s.systems[b].x), this.sy(s.systems[b].y)); R.stroke(); }
    };
    for (const r of Object.values(s.realms)) {
      if (!r.alive || r.reaver || r.liege || !(r.id === s.player || vassals(s, r.id).length)) continue;
      const list = s.systems.filter(y => y.owner > 0 && crown(s, y.owner) === r.id), wide = r.id === s.player ? 2.6 : 1.8;
      R.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      R.clearRect(0, 0, this.w, this.h);
      R.fillStyle = R.strokeStyle = r.color;
      blob(list, reach + wide);
      R.globalCompositeOperation = 'destination-out'; blob(list, reach); R.globalCompositeOperation = 'source-over';
      this.ctx.globalAlpha = r.id === s.player ? 0.95 : 0.6;
      this.ctx.drawImage(m, 0, 0, this.w, this.h);
    }
    this.ctx.globalAlpha = 1;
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
