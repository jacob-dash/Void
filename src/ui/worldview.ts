// One world up close. Everything built there can be seen: city lights for works, a wall that
// closes around the planet stage by stage, docks, the garrison, and whoever is besieging it.

import { hostile, near, shipCount, type Build, type State, type Sys } from '../dynasty/core.ts';
import { BUILD, FORT, WORKS_MAX, buildBlock, buildCost, garrCap, gate, has, levelOf, maxOf, sites, used } from '../dynasty/worlds.ts';

type Kind = Sys['kind'];
/** Deep, low, high and top colours of the surface. */
const SKIN: Record<Kind, [number, number, number][]> = {
  food: [[24, 52, 74], [38, 84, 102], [86, 118, 70], [156, 150, 98]],
  ore: [[52, 36, 28], [98, 64, 44], [146, 98, 64], [188, 146, 104]],
  fuel: [[38, 74, 88], [72, 120, 132], [118, 160, 162], [178, 200, 192]],
  trade: [[30, 44, 72], [46, 70, 100], [128, 116, 88], [190, 174, 134]],
};
const TILT = 0.34, SEG = Math.PI / 3, GAP = 0.05;
interface Hot { kind: Build | 'lane'; id: number; x: number; y: number; r: number }

/** Smooth noise on a sphere, cheap enough to paint a planet once and keep it. */
function noise(seed: number): (x: number, y: number, z: number) => number {
  const h = (x: number, y: number, z: number) => { let n = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 1440662683) ^ Math.imul(seed, 1274126177); n = Math.imul(n ^ (n >>> 15), 2246822519); n = Math.imul(n ^ (n >>> 13), 3266489917); return ((n ^ (n >>> 16)) >>> 0) / 4294967295; };
  const f = (t: number) => t * t * (3 - 2 * t), mix = (a: number, b: number, t: number) => a + (b - a) * t;
  return (x, y, z) => {
    const X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z), u = f(x - X), v = f(y - Y), w = f(z - Z);
    const e = (k: number) => mix(mix(h(X, Y, Z + k), h(X + 1, Y, Z + k), u), mix(h(X, Y + 1, Z + k), h(X + 1, Y + 1, Z + k), u), v);
    return mix(e(0), e(1), w);
  };
}

export class WorldView {
  hover: Hot | null = null;
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private w = 1; private h = 1; private dpr = 1;
  private hots: Hot[] = [];
  private skin: { id: number; r: number; img: HTMLCanvasElement } | null = null;
  private stars: [number, number, number, number][] = [];

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d')!;
    let q = 11;
    const r = () => { q = (q * 16807) % 2147483647; return q / 2147483647; };
    for (let i = 0; i < 420; i++) this.stars.push([r(), r(), 0.4 + r() * r() * 1.6, 0.15 + r() * 0.5]);
  }
  resize(): void {
    this.dpr = Math.min(2, window.devicePixelRatio || 1);
    this.w = this.canvas.clientWidth; this.h = this.canvas.clientHeight;
    this.canvas.width = Math.round(this.w * this.dpr);
    this.canvas.height = Math.round(this.h * this.dpr);
  }
  pick(x: number, y: number): Hot | null {
    for (let i = this.hots.length - 1; i >= 0; i--) { const k = this.hots[i]; if (Math.hypot(k.x - x, k.y - y) < k.r) return k; }
    return null;
  }

  /** Lit from the upper left; the dark side is where city lights show. */
  private paint(y: Sys, r: number): HTMLCanvasElement {
    if (this.skin?.id === y.id && this.skin.r === r) return this.skin.img;
    const img = document.createElement('canvas'), n = Math.ceil(r * 2 * this.dpr), R = n / 2, c = SKIN[y.kind], f = noise(y.id * 97 + 13);
    img.width = img.height = n;
    // Six layers, each turned against the last so the grid underneath never shows.
    const land = (x: number, v: number, z: number) => { let n = 0, amp = 0.5, a = x * 2.2 + 7, b = v * 2.2 + 3, e = z * 2.2 + 5; for (let o = 0; o < 6; o++) { n += f(a, b, e) * amp; amp *= 0.5; [a, b, e] = [a * 1.44 + b * 1.36 + 3.1, -a * 1.23 + b * 1.1 + e * 1.12 + 1.7, a * 0.62 - b * 0.99 + e * 1.62 + 5.3]; } return n; };
    const g = img.getContext('2d')!, d = g.createImageData(n, n), p = d.data;
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const x = (i + 0.5 - R) / R, v = (j + 0.5 - R) / R, q = x * x + v * v;
      if (q > 1) continue;
      const z = Math.sqrt(1 - q), k = (j * n + i) * 4;
      let t = y.kind === 'fuel'
        ? 0.5 + 0.5 * Math.sin((v + 0.09 * f(x * 3 + 9, v * 9, z * 3)) * 21) * 0.7 + (f(x * 5, v * 16, z * 5) - 0.5) * 0.4
        : land(x, v, z);
      t = Math.max(0, Math.min(0.999, y.kind === 'fuel' ? t : (t - 0.26) * 2)) * 3;
      const a = c[Math.floor(t)], b = c[Math.min(3, Math.floor(t) + 1)], m = t % 1;
      const cloud = y.kind === 'food' || y.kind === 'trade' ? Math.max(0, f(x * 3 + 40, v * 6 + 40, z * 3) - 0.58) * 1.9 : 0;
      const sun = Math.max(0, -0.55 * x - 0.5 * v + 0.67 * z), lit = 0.07 + 1.02 * sun, edge = Math.min(1, (1 - Math.sqrt(q)) * R * 0.8);
      for (let e = 0; e < 3; e++) p[k + e] = (a[e] + (b[e] - a[e]) * m + (225 - a[e]) * cloud) * lit;
      p[k + 3] = 255 * edge;
    }
    g.putImageData(d, 0, 0);
    this.skin = { id: y.id, r, img };
    return img;
  }

  draw(s: State, id: number, now: number): void {
    if (!this.canvas.width) return;
    const c = this.ctx, y = s.systems[id], own = y.owner === s.player, owner = s.realms[y.owner], color = owner?.color ?? '#8a847a';
    c.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    c.fillStyle = '#100f0e'; c.fillRect(0, 0, this.w, this.h);
    for (const [a, b, r, o] of this.stars) { c.fillStyle = `rgba(236,226,210,${o})`; c.fillRect(a * this.w, b * this.h, r, r); }
    // Between the two side panels.
    const L = 290, Rr = 340, cx = L + (this.w - L - Rr) / 2, cy = 52 + (this.h - 52) / 2, free = Math.min(this.w - L - Rr, this.h - 90);
    const r = Math.round(Math.max(70, Math.min(170, free * 0.215))), ring = r * 1.62;
    this.hots = [];

    this.lanes(s, y, cx, cy, ring * 1.42, now);
    const glow = c.createRadialGradient(cx, cy, r * 0.9, cx, cy, r * 1.35);
    glow.addColorStop(0, y.kind === 'ore' ? 'rgba(201,143,95,.24)' : 'rgba(143,179,201,.3)'); glow.addColorStop(1, 'rgba(143,179,201,0)');
    c.fillStyle = glow; c.beginPath(); c.arc(cx, cy, r * 1.35, 0, 7); c.fill();

    this.wall(y, cx, cy, ring, color, own, true, now);
    c.drawImage(this.paint(y, r), cx - r, cy - r, r * 2, r * 2);
    this.cities(s, y, cx, cy, r, own);
    this.wall(y, cx, cy, ring, color, own, false, now);
    this.garrison(y, cx, cy, ring, color, now);
    this.dock(s, y, 'base', cx - ring * 1.02, cy + r * 1.12, color, own, now);
    this.dock(s, y, 'port', cx + ring * 1.02, cy + r * 1.12, color, own, now);
    this.moons(y, cx, cy, r, color, now);
    this.fleets(s, y, cx, cy, ring, now);
    if (own) {
      // One clear handle for the wall, since the ring itself is large.
      const at = { x: cx, y: cy + ring * TILT + 34 }, on = this.hover?.kind === 'fort';
      this.hots.push({ kind: 'fort', id: 0, ...at, r: 30 });
      this.label(s, y, 'fort', at.x, at.y, on);
    }
  }

  private label(s: State, y: Sys, k: Build, x: number, py: number, on: boolean): void {
    const c = this.ctx, lvl = levelOf(y, k), max = maxOf(y, k);
    const name = k === 'fort' ? (lvl ? FORT[lvl].name : 'No fortress') : BUILD[k].name, job = y.job?.kind === k ? y.job : null;
    const no = buildBlock(s, s.realms[s.player], y, k), cost = buildCost(y, k);
    const line = job ? `${Math.ceil(job.left)} days left` : lvl >= max ? (max > 1 ? 'complete' : 'built') : no || `${k === 'fort' ? `${FORT[lvl + 1].name}: ` : ''}${cost.alloy} alloy, ${cost.credits} credits`;
    c.textAlign = 'center';
    c.font = '600 13px "Segoe UI", sans-serif'; c.lineWidth = 4; c.strokeStyle = 'rgba(16,15,14,.85)';
    const t = `${name}${max > 1 ? ` ${lvl}/${max}` : ''}`;
    c.strokeText(t, x, py); c.fillStyle = on ? '#e48a6c' : '#ece8e1'; c.fillText(t, x, py);
    c.font = '12px "Segoe UI", sans-serif'; c.strokeText(line, x, py + 16);
    c.fillStyle = job ? '#d9a657' : !no ? '#7fbf8f' : '#8a847a'; c.fillText(line, x, py + 16);
    if (job) { c.fillStyle = '#2a2926'; c.fillRect(x - 40, py + 22, 80, 4); c.fillStyle = '#d9a657'; c.fillRect(x - 40, py + 22, 80 * (1 - job.left / job.total), 4); }
  }

  /** Roads out: where each lane goes, and whether this world holds it shut. */
  private lanes(s: State, y: Sys, cx: number, cy: number, d: number, now: number): void {
    const c = this.ctx, shut = gate(y);
    // The docks sit low on both sides; lanes that way swing down past them.
    const clear = (a: number) => (a > 0.3 && a < 0.92 ? (a < 0.6 ? 0.28 : 0.95) : a > 2.22 && a < 2.84 ? (a > 2.54 ? 2.86 : 2.19) : a);
    for (const id of near(s, y.id)) {
      const o = s.systems[id], a = clear(Math.atan2(o.y - y.y, o.x - y.x)), ux = Math.cos(a), uy = Math.sin(a) * 0.78, r = s.realms[o.owner];
      const x1 = cx + ux * d * 0.62, y1 = cy + uy * d * 0.62, x2 = Math.max(326, Math.min(this.w - 376, cx + ux * d * 1.12)), y2 = cy + uy * d * 1.12, foe = !!r && hostile(s, r.id, y.owner), on = this.hover?.kind === 'lane' && this.hover.id === id;
      c.strokeStyle = foe ? 'rgba(224,108,108,.65)' : 'rgba(184,178,168,.32)'; c.lineWidth = 2; c.setLineDash([3, 9]); c.lineDashOffset = -now / 60;
      c.beginPath(); c.moveTo(x1, y1); c.lineTo(x2, y2); c.stroke(); c.setLineDash([]);
      if (shut) { const mx = cx + ux * d * 0.86, my = cy + uy * d * 0.86, l = Math.hypot(ux, uy), nx = -uy / l, ny = ux / l; c.strokeStyle = s.realms[y.owner].color; c.lineWidth = 5; c.beginPath(); c.moveTo(mx - nx * 15, my - ny * 15); c.lineTo(mx + nx * 15, my + ny * 15); c.stroke(); }
      this.hots.push({ kind: 'lane', id, x: x2, y: y2 + 6, r: 24 });
      c.fillStyle = r?.color ?? '#6d685f'; c.beginPath(); c.arc(x2, y2, 5, 0, 7); c.fill();
      c.textAlign = 'center'; c.font = '12px "Segoe UI", sans-serif'; c.lineWidth = 3; c.strokeStyle = 'rgba(16,15,14,.85)';
      c.strokeText(o.name, x2, y2 + 19); c.fillStyle = on ? '#e48a6c' : foe ? '#e06c6c' : '#b8b2a8'; c.fillText(o.name, x2, y2 + 19);
    }
  }

  /** Six stretches of wall. The far half is drawn before the planet, the near half after it. */
  private wall(y: Sys, cx: number, cy: number, R: number, color: string, own: boolean, back: boolean, now: number): void {
    const c = this.ctx, next = y.job?.kind === 'fort' ? y.bastion : own ? y.bastion : -1;
    for (let i = 0; i < maxOf(y, 'fort'); i++) {
      // Built from the front outwards, so the first stages can be seen.
      const at = Math.PI / 2 + [0, 1, -1, 2, -2, 3][i] * SEG, a0 = at - SEG / 2 + GAP, a1 = at + SEG / 2 - GAP, far = Math.sin(at) < 0.01;
      if (far !== back) continue;
      if (i >= y.bastion) {
        if (i !== next) { if (!own) continue; c.strokeStyle = 'rgba(138,132,122,.16)'; } else c.strokeStyle = this.hover?.kind === 'fort' ? 'rgba(228,138,108,.95)' : y.job?.kind === 'fort' ? 'rgba(217,166,87,.8)' : 'rgba(184,178,168,.45)';
        c.lineWidth = 2; c.setLineDash([6, 6]); c.beginPath(); c.ellipse(cx, cy, R, R * TILT, 0, a0, a1); c.stroke(); c.setLineDash([]);
        continue;
      }
      const thick = 9 + y.bastion * 1.2, shade = back ? 0.6 : 1;
      c.globalAlpha = shade;
      c.strokeStyle = '#4a4742'; c.lineWidth = thick; c.beginPath(); c.ellipse(cx, cy, R, R * TILT, 0, a0, a1); c.stroke();
      c.strokeStyle = '#8a847a'; c.lineWidth = 2; c.beginPath(); c.ellipse(cx, cy - thick / 2, R, R * TILT, 0, a0, a1); c.stroke();
      c.strokeStyle = color; c.lineWidth = 2.5; c.beginPath(); c.ellipse(cx, cy, R, R * TILT, 0, a0 + 0.05, a1 - 0.05); c.stroke();
      const guns = y.bastion >= 3 ? 5 : 3;
      for (let g = 0; g < guns; g++) {
        const a = a0 + ((g + 0.5) / guns) * (a1 - a0), px = cx + Math.cos(a) * R, py = cy + Math.sin(a) * R * TILT;
        c.fillStyle = '#b8b2a8'; c.fillRect(px - 3, py - thick / 2 - 6, 6, 7);
        if (y.siege > 0 && !y.occ && y.garr > 0 && Math.sin(now / 90 + g * 2.1 + i * 1.7) > 0.72) { c.strokeStyle = 'rgba(255,214,150,.9)'; c.lineWidth = 1.5; c.beginPath(); c.moveTo(px, py - thick / 2 - 6); c.lineTo(px + Math.cos(a) * 80, py - thick / 2 - 6 + Math.sin(a) * 40 - 18); c.stroke(); }
      }
      c.globalAlpha = 1;
    }
    if (y.bastion >= 4) for (let i = 0; i < 40; i++) {
      const a = i * 2.399 + now / 60000, d = R * (1.16 + ((i * 37) % 17) / 90), far = Math.sin(a) < 0;
      if (far !== back) continue;
      c.fillStyle = `rgba(224,108,108,${0.4 + 0.4 * Math.sin(now / 400 + i)})`; c.fillRect(cx + Math.cos(a) * d - 1.5, cy + Math.sin(a) * d * TILT - 1.5, 3, 3);
    }
  }

  /** The single-stage buildings, on platforms above the planet. */
  private moons(y: Sys, cx: number, cy: number, r: number, color: string, now: number): void {
    const c = this.ctx, list = (['foundry', 'yard', 'barracks', 'academy'] as const).filter(k => has(y, k) || y.job?.kind === k);
    list.forEach((k, i) => {
      const a = -Math.PI / 2 + (i - (list.length - 1) / 2) * 0.62, x = cx + Math.cos(a) * r * 1.32, py = cy + Math.sin(a) * r * 1.32, busy = y.job?.kind === k ? y.job : null;
      c.save(); c.translate(x, py); c.lineWidth = 2; c.strokeStyle = busy ? '#d9a657' : '#b8b2a8'; c.fillStyle = '#34312c';
      if (busy) c.setLineDash([4, 4]);
      c.beginPath(); c.ellipse(0, 9, 23, 6, 0, 0, 7); c.fill(); c.stroke();
      c.beginPath();
      if (k === 'foundry') { c.rect(-13, -7, 26, 14); c.moveTo(-6, -7); c.lineTo(-6, -17); c.moveTo(6, -7); c.lineTo(6, -17); }
      else if (k === 'yard') { c.moveTo(-15, 7); c.lineTo(-15, -14); c.lineTo(15, -14); c.lineTo(15, 7); c.moveTo(0, -14); c.lineTo(0, -5); }
      else if (k === 'barracks') { c.moveTo(-15, 7); c.lineTo(-15, -8); c.lineTo(0, -16); c.lineTo(15, -8); c.lineTo(15, 7); }
      else { c.arc(0, 0, 13, Math.PI, 0); c.lineTo(13, 7); c.lineTo(-13, 7); c.closePath(); }
      c.fill(); c.stroke(); c.setLineDash([]);
      if (!busy) {
        c.fillStyle = k === 'foundry' ? `rgba(255,150,80,${0.65 + 0.3 * Math.sin(now / 300)})` : k === 'academy' ? '#8fb3c9' : color;
        if (k === 'yard') { const q = ((now / 40) % 24) - 12; c.beginPath(); c.moveTo(9, 1); c.lineTo(-9, -4); c.lineTo(-9, 6); c.fill(); c.fillRect(q, -14, 3, 4); } else c.fillRect(-5, -2, 10, 7);
      }
      c.restore();
      c.textAlign = 'center'; c.font = '12px "Segoe UI", sans-serif'; c.lineWidth = 3; c.strokeStyle = 'rgba(16,15,14,.85)';
      const t = busy ? `${BUILD[k].name}, ${Math.ceil(busy.left)} days` : BUILD[k].name;
      c.strokeText(t, x, py + 29); c.fillStyle = busy ? '#d9a657' : '#b8b2a8'; c.fillText(t, x, py + 29);
    });
  }

  private cities(s: State, y: Sys, cx: number, cy: number, r: number, own: boolean): void {
    const c = this.ctx, spots = [[0.36, 0.22], [-0.2, 0.42], [0.5, -0.24], [-0.34, -0.12]], seat = s.realms[y.owner]?.seat === y.id;
    for (let i = 0; i < WORKS_MAX; i++) {
      const [u, v] = spots[i], x = cx + u * r, py = cy + v * r, built = i < y.works, next = i === y.works && own && (i > 0 || y.job?.kind === 'works' || used(y) < sites(s, y));
      if (built) {
        const n = seat ? 46 : 30;
        for (let k = 0; k < n; k++) {
          const a = k * 2.399, d = Math.sqrt(k / n) * r * 0.19, q = ((k * 7919 + i * 31) % 100) / 100;
          c.fillStyle = `rgba(255,${190 + q * 40},${120 + q * 60},${0.35 + q * 0.6})`; const z = q > 0.8 ? 2.4 : 1.5;
          c.fillRect(x + Math.cos(a) * d, py + Math.sin(a) * d * 0.8, z, z);
        }
        const g = c.createRadialGradient(x, py, 0, x, py, r * 0.24); g.addColorStop(0, 'rgba(255,200,130,.28)'); g.addColorStop(1, 'rgba(255,200,130,0)'); c.fillStyle = g; c.beginPath(); c.arc(x, py, r * 0.24, 0, 7); c.fill();
      } else if (next) {
        const on = this.hover?.kind === 'works', busy = y.job?.kind === 'works';
        c.strokeStyle = on ? '#e48a6c' : busy ? '#d9a657' : 'rgba(236,232,225,.55)'; c.lineWidth = 1.6; c.setLineDash([4, 4]); c.beginPath(); c.arc(x, py, r * 0.17, 0, 7); c.stroke(); c.setLineDash([]);
        if (busy) { c.lineWidth = 3; c.beginPath(); c.arc(x, py, r * 0.17, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * (1 - y.job!.left / y.job!.total)); c.stroke(); }
        c.fillStyle = c.strokeStyle; c.font = '600 12px "Segoe UI", sans-serif'; c.textAlign = 'center'; c.fillText('Works', x, py + 4);
        this.hots.push({ kind: 'works', id: i, x, y: py, r: r * 0.19 });
      }
    }
  }

  private dock(s: State, y: Sys, k: 'base' | 'port', x: number, py: number, color: string, own: boolean, now: number): void {
    const c = this.ctx, built = k === 'base' ? y.depot >= 0 : y.port > 0, on = this.hover?.kind === k, busy = y.job?.kind === k;
    if (!built && (!own || (!busy && used(y) >= sites(s, y)))) return;
    c.save(); c.translate(x, py);
    c.strokeStyle = built ? '#8a847a' : on ? '#e48a6c' : busy ? '#d9a657' : 'rgba(184,178,168,.5)'; c.lineWidth = built ? 3 : 1.6;
    if (!built) c.setLineDash([4, 4]);
    if (k === 'base') {
      c.beginPath(); c.moveTo(-34, 0); c.lineTo(34, 0); for (const q of [-24, -8, 8, 24]) { c.moveTo(q, -15); c.lineTo(q, 15); } c.stroke();
      c.setLineDash([]);
      if (built) {
        c.fillStyle = '#4a4742'; c.fillRect(-8, -8, 16, 16); c.strokeStyle = color; c.lineWidth = 2; c.strokeRect(-8, -8, 16, 16);
        // Lit berths show how full the supply store is.
        for (let i = 0; i < 8; i++) { c.fillStyle = i < Math.ceil((y.depot / 150) * 8) ? '#7fbf8f' : '#3a3834'; c.fillRect(-30 + i * 8, 18, 5, 4); }
      }
    } else {
      c.beginPath(); c.ellipse(0, 0, 32, 15, 0, 0, 7); c.stroke(); c.beginPath(); c.moveTo(0, -22); c.lineTo(0, 22); c.stroke(); c.setLineDash([]);
      if (built) {
        c.fillStyle = color; c.beginPath(); c.arc(0, 0, 6, 0, 7); c.fill();
        for (let i = 0; i < 6; i++) { const a = now / 2600 + (i * Math.PI) / 3; c.fillStyle = '#e0c060'; c.beginPath(); c.arc(Math.cos(a) * 32, Math.sin(a) * 15, 2.4, 0, 7); c.fill(); }
      }
    }
    c.restore();
    if (own) { this.hots.push({ kind: k, id: 0, x, y: py + 8, r: 42 }); this.label(s, y, k, x, py + 42, !!on); }
  }

  /** Every ship here stands for about a hundred strength of garrison. */
  private garrison(y: Sys, cx: number, cy: number, R: number, color: string, now: number): void {
    const c = this.ctx, full = Math.round(garrCap(y) / 100), n = Math.round(y.garr / 100);
    for (let i = 0; i < full; i++) {
      const a = Math.PI * 0.5 + (i - (full - 1) / 2) * Math.min(0.13, 4.4 / full) + Math.sin(now / 2400 + i) * 0.01, d = R * 1.1;
      const x = cx + Math.cos(a) * d, py = cy + Math.sin(a) * d * TILT - 20 - (i % 2) * 8;
      c.fillStyle = i < n ? color : 'rgba(138,132,122,.25)';
      c.beginPath(); c.moveTo(x, py - 6); c.lineTo(x + 4, py + 4); c.lineTo(x - 4, py + 4); c.fill();
    }
  }
  private fleets(s: State, y: Sys, cx: number, cy: number, R: number, now: number): void {
    const c = this.ctx, row = [0, 0];
    for (const f of s.fleets) {
      if (f.sys !== y.id || f.path.length || shipCount(f) < 1) continue;
      const foe = !!y.owner && hostile(s, f.realm, y.owner), side = foe ? 1 : 0, k = row[side]++;
      const x0 = cx + (foe ? 1 : -1) * R * 0.98, y0 = cy - R * 0.72 - k * 34, n = Math.max(3, Math.min(22, Math.round(shipCount(f) / 6)));
      c.fillStyle = s.realms[f.realm].color;
      for (let i = 0; i < n; i++) {
        const x = x0 + ((i % 11) - Math.min(n, 11) / 2) * 11, py = y0 + Math.floor(i / 11) * 11 + Math.sin(now / 900 + i) * 1.5, q = foe ? -1 : 1;
        c.beginPath(); c.moveTo(x + 6 * q, py); c.lineTo(x - 4 * q, py - 3.5); c.lineTo(x - 4 * q, py + 3.5); c.fill();
        if (foe && y.siege > 0 && Math.sin(now / 110 + i * 3.3) > 0.86) { c.strokeStyle = 'rgba(224,108,108,.8)'; c.lineWidth = 1.2; c.beginPath(); c.moveTo(x, py); c.lineTo(cx + R * 0.45 - i * 9, cy - R * 0.12); c.stroke(); }
      }
      c.font = '12px "Segoe UI", sans-serif'; c.textAlign = 'center'; c.fillStyle = foe ? '#e06c6c' : '#b8b2a8'; c.fillText(f.name, x0, y0 - 11);
    }
  }
}
export const roomLeft = (s: State, y: Sys) => Math.max(0, sites(s, y) - used(y));
