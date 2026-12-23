// The station as a cutaway: rooms on a grid and people walking between them.
// People's positions are only for show; the sim knows who works where.

import type { Module, Resident, State } from '../dynasty/core.ts';
import { GRID_H, GRID_W, MODS, aboard, canPlace, power, ready, workers } from '../dynasty/station.ts';

interface Walker { x: number; y: number; path: [number, number][]; next: number; room: number }
const hash = (n: number) => { const x = Math.sin(n * 127.1) * 43758.5453; return x - Math.floor(x); };

export class StationView {
  placing = '';
  sel = 0;
  hoverCell: [number, number] = [-1, -1];
  hoverPerson = 0;
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private w = 1; private h = 1; private dpr = 1;
  private cell = 60; private ox = 0; private oy = 0;
  private walkers = new Map<number, Walker>();
  private last = 0;

  constructor(canvas: HTMLCanvasElement) { this.canvas = canvas; this.ctx = canvas.getContext('2d')!; }
  resize(): void {
    this.dpr = Math.min(2, window.devicePixelRatio || 1);
    this.w = this.canvas.clientWidth; this.h = this.canvas.clientHeight;
    this.canvas.width = Math.round(this.w * this.dpr); this.canvas.height = Math.round(this.h * this.dpr);
    const left = 290, right = 340, top = 70, bottom = 130;
    this.cell = Math.max(26, Math.min((this.w - left - right) / GRID_W, (this.h - top - bottom) / GRID_H));
    this.ox = left + (this.w - left - right - this.cell * GRID_W) / 2;
    this.oy = top + (this.h - top - bottom - this.cell * GRID_H) / 2;
  }
  cellAt(px: number, py: number): [number, number] { return [Math.floor((px - this.ox) / this.cell), Math.floor((py - this.oy) / this.cell)]; }
  modAt(s: State, px: number, py: number): Module | undefined {
    const [x, y] = this.cellAt(px, py);
    return s.station.mods.find(m => x >= m.x && y >= m.y && x < m.x + MODS[m.kind].w && y < m.y + MODS[m.kind].h);
  }
  /** Top-left cell for the room being placed, centred on the cursor. */
  spot(px: number, py: number): [number, number] {
    const d = MODS[this.placing];
    return [Math.round((px - this.ox) / this.cell - d.w / 2), Math.round((py - this.oy) / this.cell - d.h / 2)];
  }
  personAt(px: number, py: number): number {
    let best = 0, bd = 11;
    for (const [id, k] of this.walkers) { const d = Math.hypot(this.ox + k.x * this.cell - px, this.oy + k.y * this.cell - py); if (d < bd) { bd = d; best = id; } }
    return best;
  }

  private inside(m: Module, seed: number): [number, number] {
    const d = MODS[m.kind];
    return [m.x + 0.2 + hash(seed) * (d.w - 0.4), m.y + 0.42 + hash(seed + 9) * (d.h - 0.6)];
  }
  /** Walk room to room through shared walls. */
  private walk(s: State, from: number, to: number, seed: number): [number, number][] {
    const mods = s.station.mods, prev = new Map<number, number>([[from, 0]]), open = [from];
    while (open.length) {
      const a = open.shift()!;
      if (a === to) break;
      const A = mods.find(m => m.id === a);
      if (!A) break;
      for (const B of mods) if (!prev.has(B.id) && ready(s, B) && door(A, B)) { prev.set(B.id, a); open.push(B.id); }
    }
    const chain = [to];
    for (let c = to; prev.get(c);) { c = prev.get(c)!; chain.unshift(c); }
    const out: [number, number][] = [];
    for (let i = 1; i < chain.length; i++) {
      const A = mods.find(m => m.id === chain[i - 1]), B = mods.find(m => m.id === chain[i]);
      const p = A && B && door(A, B);
      if (p) out.push(p);
    }
    const end = mods.find(m => m.id === to);
    if (end) out.push(this.inside(end, seed));
    return out;
  }
  private step(s: State, now: number, moving: boolean): void {
    const dt = Math.min(0.1, (now - this.last) / 1000); this.last = now;
    const live = new Set<number>();
    const rooms = s.station.mods.filter(m => ready(s, m));
    const of = (k: string) => rooms.filter(m => m.kind === k);
    for (const p of aboard(s)) {
      live.add(p.id);
      let k = this.walkers.get(p.id);
      if (!k) {
        const home = rooms.find(m => m.id === p.job) ?? of('commons')[0] ?? rooms[0];
        const [x, y] = this.inside(home, p.id);
        k = { x, y, path: [], next: now + hash(p.id) * 9000, room: home.id };
        this.walkers.set(p.id, k);
      }
      if (!moving) continue;
      if (!k.path.length && now > k.next) {
        // A loose shift pattern: mostly work, then company, then bed.
        const turn = Math.floor(now / 11000 + hash(p.id) * 3) % 4;
        const pickFrom = (l: Module[]) => l[Math.floor(hash(p.id + Math.floor(now / 11000)) * l.length)];
        const goal = turn < 2 ? rooms.find(m => m.id === p.job) ?? pickFrom(of('commons')) : turn === 2 ? pickFrom([...of('commons'), ...of('garden')]) : pickFrom(of('quarters'));
        const to = goal ?? rooms[0];
        k.path = this.walk(s, k.room, to.id, p.id + Math.floor(now / 4000));
        k.room = to.id;
        k.next = now + 3500 + hash(p.id + now) * 7000;
      }
      const t = k.path[0];
      if (t) {
        const dx = t[0] - k.x, dy = t[1] - k.y, d = Math.hypot(dx, dy), v = 1.5 * dt;
        if (d <= v) { [k.x, k.y] = t; k.path.shift(); } else { k.x += (dx / d) * v; k.y += (dy / d) * v; }
      }
    }
    for (const id of this.walkers.keys()) if (!live.has(id)) this.walkers.delete(id);
  }

  draw(s: State, now: number, moving: boolean): void {
    this.step(s, now, moving);
    const c = this.ctx, q = this.cell;
    c.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    c.fillStyle = '#12110f'; c.fillRect(0, 0, this.w, this.h);
    for (let i = 0; i < 260; i++) { c.fillStyle = `rgba(236,226,210,${0.1 + hash(i + 3) * 0.35})`; c.fillRect(hash(i) * this.w, hash(i + 500) * this.h, 1.2, 1.2); }
    const X = (x: number) => this.ox + x * q, Y = (y: number) => this.oy + y * q;
    const dim = power(s).used > power(s).made;

    if (this.placing) {
      c.strokeStyle = 'rgba(184,178,168,.12)'; c.lineWidth = 1;
      for (let x = 0; x <= GRID_W; x++) { c.beginPath(); c.moveTo(X(x), Y(0)); c.lineTo(X(x), Y(GRID_H)); c.stroke(); }
      for (let y = 0; y <= GRID_H; y++) { c.beginPath(); c.moveTo(X(0), Y(y)); c.lineTo(X(GRID_W), Y(y)); c.stroke(); }
    }
    // Hull behind everything.
    c.fillStyle = '#3a3834';
    for (const m of s.station.mods) { const d = MODS[m.kind]; round(c, X(m.x) - 5, Y(m.y) - 5, d.w * q + 10, d.h * q + 10, 9); c.fill(); }
    for (const m of s.station.mods) {
      const d = MODS[m.kind], x = X(m.x) + 2, y = Y(m.y) + 2, w = d.w * q - 4, h = d.h * q - 4, done = ready(s, m);
      c.save();
      round(c, x, y, w, h, 5); c.clip();
      const g = c.createLinearGradient(0, y, 0, y + h);
      g.addColorStop(0, d.color); g.addColorStop(1, shade(d.color, -0.35));
      c.globalAlpha = done ? (m.on ? 1 : 0.45) : 0.28; c.fillStyle = g; c.fillRect(x, y, w, h);
      if (done) { c.globalAlpha = m.on ? (dim ? 0.5 : 1) : 0.4; furnish(c, m.kind, x, y, w, h, q, now, m.on && !dim && (d.jobs === 0 || workers(s, m.id) > 0)); }
      c.restore();
      if (!done) {
        c.strokeStyle = '#d9a657'; c.setLineDash([5, 4]); c.lineWidth = 1.5; round(c, x + 1, y + 1, w - 2, h - 2, 5); c.stroke(); c.setLineDash([]);
        const t = 1 - (m.done - s.day) / d.days;
        c.fillStyle = 'rgba(18,17,15,.6)'; c.fillRect(x + 6, y + h - 10, w - 12, 4); c.fillStyle = '#d9a657'; c.fillRect(x + 6, y + h - 10, (w - 12) * Math.max(0, Math.min(1, t)), 4);
      }
      c.fillStyle = 'rgba(236,232,225,.82)'; c.textAlign = 'left'; c.font = `600 ${Math.max(9, Math.min(12, q * 0.2))}px "Segoe UI", sans-serif`;
      c.fillText(d.w === 1 && q < 58 ? d.name.split(' ')[0] : d.name, x + 5, y + 13);
      if (done && d.jobs) { c.textAlign = 'right'; c.fillStyle = workers(s, m.id) ? 'rgba(236,232,225,.6)' : '#e0a06c'; if (d.w > 1) c.fillText(`${workers(s, m.id)}/${d.jobs}`, x + w - 5, y + 13); }
      if (m.id === this.sel) { c.strokeStyle = '#ece8e1'; c.lineWidth = 2; round(c, x - 1, y - 1, w + 2, h + 2, 6); c.stroke(); }
    }
    // Doorways.
    c.fillStyle = '#d8c9a8';
    for (let i = 0; i < s.station.mods.length; i++) for (let j = i + 1; j < s.station.mods.length; j++) {
      const a = s.station.mods[i], b = s.station.mods[j];
      const p = ready(s, a) && ready(s, b) && door(a, b);
      if (p) { c.globalAlpha = 0.5; const v = Number.isInteger(p[0]); c.fillRect(X(p[0]) - (v ? 3 : 6), Y(p[1]) - (v ? 6 : 3), v ? 6 : 12, v ? 12 : 6); c.globalAlpha = 1; }
    }
    // People.
    const r = s.realms[s.player], list = aboard(s);
    for (const p of list) {
      const k = this.walkers.get(p.id);
      if (!k) continue;
      const x = X(k.x), y = Y(k.y), z = Math.max(0.75, q / 62), bob = k.path.length ? Math.sin(now / 90 + p.id) * 1.2 : 0;
      const hot = p.id === this.hoverPerson;
      c.fillStyle = 'rgba(0,0,0,.35)'; c.beginPath(); c.ellipse(x, y + 7 * z, 4.5 * z, 1.8 * z, 0, 0, 7); c.fill();
      c.fillStyle = shade(r.color, hash(p.id) * 0.5 - 0.4); round(c, x - 3.6 * z, y - 2 * z + bob, 7.2 * z, 9 * z, 2.6 * z); c.fill();
      c.fillStyle = skin(p); c.beginPath(); c.arc(x, y - 4.6 * z + bob, 3.5 * z, 0, 7); c.fill();
      c.fillStyle = hairOf(p); c.beginPath(); c.arc(x, y - 5.6 * z + bob, 3.5 * z, Math.PI * 1.02, Math.PI * 1.98); c.fill();
      if (p.mood < 30 || hot) { c.fillStyle = p.mood < 30 ? '#e06c6c' : '#7fbf8f'; c.beginPath(); c.arc(x + 5 * z, y - 9 * z, 1.9 * z, 0, 7); c.fill(); }
      if (hot) { c.strokeStyle = '#fff'; c.lineWidth = 1.2; c.beginPath(); c.arc(x, y, 11 * z, 0, 7); c.stroke(); c.textAlign = 'center'; c.font = '600 12px "Segoe UI", sans-serif'; c.fillStyle = '#fff'; c.fillText(p.name, x, y - 15 * z); }
    }
    // Ghost of the room being placed.
    if (this.placing && this.hoverCell[0] > -5) {
      const d = MODS[this.placing], [x, y] = this.hoverCell, bad = canPlace(s, this.placing, x, y);
      c.globalAlpha = 0.55; c.fillStyle = bad ? '#a04040' : d.color; round(c, X(x), Y(y), d.w * q, d.h * q, 6); c.fill();
      c.globalAlpha = 1; c.strokeStyle = bad ? '#e06c6c' : '#7fbf8f'; c.lineWidth = 2; c.stroke();
      c.fillStyle = '#fff'; c.textAlign = 'center'; c.font = '600 12px "Segoe UI", sans-serif'; c.fillText(bad || d.name, X(x + d.w / 2), Y(y) - 7);
    }
  }
}

/** Middle of the wall two rooms share. */
function door(a: Module, b: Module): [number, number] | null {
  const A = MODS[a.kind], B = MODS[b.kind];
  const x0 = Math.max(a.x, b.x), x1 = Math.min(a.x + A.w, b.x + B.w), y0 = Math.max(a.y, b.y), y1 = Math.min(a.y + A.h, b.y + B.h);
  if (x1 === x0 && y1 > y0) return [x0, (y0 + y1) / 2 + 0.001];
  if (y1 === y0 && x1 > x0) return [(x0 + x1) / 2 + 0.001, y0];
  return null;
}
function round(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void { c.beginPath(); c.roundRect(x, y, w, h, r); }
function shade(hex: string, k: number): string {
  const v = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16)).map(n => Math.round(k < 0 ? n * (1 + k) : n + (255 - n) * k));
  return `rgb(${v.join(',')})`;
}
const SK = ['#f3d3bd', '#eabf9f', '#d9a57f', '#c08a62', '#9c6a48', '#7a4e35', '#573626'], HR = ['#1d1a1c', '#35241c', '#5a3822', '#8a5a2e', '#b98a4a', '#d8b878', '#9c3f22', '#5d5a60'];
const skin = (p: Resident) => SK[Math.min(6, Math.floor(p.genes[0] * 7))];
const hairOf = (p: Resident) => HR[Math.min(7, Math.floor(p.genes[1] * 8))];

function furnish(c: CanvasRenderingContext2D, kind: string, x: number, y: number, w: number, h: number, q: number, now: number, busy: boolean): void {
  const b = y + h, u = q / 60, t = now / 1000;
  const box = (px: number, py: number, pw: number, ph: number, col: string) => { c.fillStyle = col; c.fillRect(px, py, pw, ph); };
  c.fillStyle = 'rgba(0,0,0,.22)'; c.fillRect(x, b - 7 * u, w, 7 * u);
  switch (kind) {
    case 'hall': {
      for (let i = 0; i < 4; i++) box(x + w * (0.1 + i * 0.25), y + 20 * u, 8 * u, h * 0.42, i % 2 ? '#d97757' : '#8a4a34');
      box(x + w / 2 - 12 * u, b - 46 * u, 24 * u, 38 * u, '#c9a24d'); box(x + w / 2 - 8 * u, b - 26 * u, 16 * u, 18 * u, '#7a3326');
      box(x + w * 0.2, b - 18 * u, w * 0.18, 5 * u, '#3a2418'); box(x + w * 0.63, b - 18 * u, w * 0.18, 5 * u, '#3a2418'); break;
    }
    case 'quarters': for (let i = 0; i < 3; i++) { const px = x + 10 * u + i * (w - 14 * u) / 3; box(px, b - 16 * u, 28 * u, 7 * u, '#cfc6b4'); box(px, b - 19 * u, 8 * u, 4 * u, '#fff'); box(px, b - 31 * u, 28 * u, 5 * u, '#b9a98c'); } break;
    case 'farm': for (let i = 0; i < 7; i++) { const px = x + 9 * u + i * (w - 16 * u) / 7; box(px, b - 14 * u, 11 * u, 5 * u, '#3a2a1c'); c.fillStyle = '#9fd07f'; const s = 7 + Math.sin(t + i) * 1.2; c.beginPath(); c.ellipse(px + 5.5 * u, b - 18 * u, 4.5 * u, s * u * 0.75, 0, 0, 7); c.fill(); } c.fillStyle = busy ? 'rgba(230,150,220,.28)' : 'rgba(80,80,80,.2)'; c.fillRect(x, y + 17 * u, w, 4 * u); break;
    case 'smelter': {
      box(x + w * 0.28, b - 62 * u, w * 0.44, 54 * u, '#3a2c24'); const g = busy ? 0.7 + Math.sin(t * 7) * 0.2 : 0.12;
      c.fillStyle = `rgba(255,150,60,${g})`; c.beginPath(); c.ellipse(x + w / 2, b - 28 * u, 17 * u, 13 * u, 0, 0, 7); c.fill();
      if (busy) for (let i = 0; i < 5; i++) { const k = (t * 0.7 + i * 0.2) % 1; box(x + w / 2 + Math.sin(i * 9 + t) * 12 * u, b - 40 * u - k * 34 * u, 2 * u, 2 * u, `rgba(255,190,90,${1 - k})`); }
      box(x + 8 * u, b - 16 * u, 16 * u, 9 * u, '#c98f5f'); box(x + w - 25 * u, b - 14 * u, 17 * u, 7 * u, '#c9ccd2'); break;
    }
    case 'reactor': { const g = 0.45 + Math.sin(t * 2.2) * 0.2; box(x + w * 0.24, y + 22 * u, w * 0.52, h - 34 * u, '#2c2a22'); c.fillStyle = `rgba(120,220,255,${busy ? g : 0.2})`; c.fillRect(x + w * 0.36, y + 30 * u, w * 0.28, h - 50 * u); break; }
    case 'dock': for (let i = 0; i < 3; i++) { const px = x + 14 * u + i * (w - 20 * u) / 3; c.fillStyle = '#a7a396'; c.beginPath(); c.moveTo(px, b - 10 * u); c.lineTo(px + 32 * u, b - 10 * u); c.lineTo(px + 39 * u, b - 17 * u); c.lineTo(px + 30 * u, b - 25 * u); c.lineTo(px + 3 * u, b - 25 * u); c.fill(); box(px + 7 * u, b - 22 * u, 13 * u, 9 * u, ['#c98f5f', '#8fbf7a', '#6fb3c7'][i]); } break;
    case 'yard': {
      c.fillStyle = '#8f8ab8'; c.beginPath(); c.moveTo(x + w * 0.16, b - 20 * u); c.lineTo(x + w * 0.7, b - 20 * u); c.lineTo(x + w * 0.87, b - 32 * u); c.lineTo(x + w * 0.66, b - 48 * u); c.lineTo(x + w * 0.2, b - 44 * u); c.fill();
      c.strokeStyle = '#d9a657'; c.lineWidth = 2 * u; c.beginPath(); c.moveTo(x + w * 0.1, y + 20 * u); c.lineTo(x + w * 0.9, y + 20 * u); const cr = x + w * (0.5 + Math.sin(t * 0.5) * 0.3); c.moveTo(cr, y + 20 * u); c.lineTo(cr, y + 42 * u); c.stroke();
      if (busy && Math.sin(t * 13) > 0.2) { c.fillStyle = '#fff3c0'; c.beginPath(); c.arc(cr, b - 45 * u, 3.4 * u, 0, 7); c.fill(); } break;
    }
    case 'commons': box(x + w * 0.62, b - 32 * u, w * 0.32, 24 * u, '#5a3322'); for (let i = 0; i < 4; i++) box(x + w * 0.65 + i * 7 * u, b - 41 * u, 3 * u, 8 * u, ['#8fbf7a', '#e0c060', '#c96f8a', '#6fb3c7'][i]); for (const k of [0.14, 0.38]) { box(x + w * k, b - 22 * u, 20 * u, 3 * u, '#c9a47a'); box(x + w * k + 8 * u, b - 19 * u, 4 * u, 11 * u, '#8a6a4a'); } for (let i = 0; i < 8; i++) { c.fillStyle = `rgba(255,210,130,${0.5 + Math.sin(t * 2 + i) * 0.25})`; c.beginPath(); c.arc(x + (i + 0.5) * w / 8, y + 22 * u + Math.sin(i * 1.3) * 4 * u, 2 * u, 0, 7); c.fill(); } break;
    case 'garden': box(x + 6 * u, b - 14 * u, w - 12 * u, 7 * u, '#4a3626'); box(x + w / 2 - 2.5 * u, b - 48 * u, 5 * u, 36 * u, '#6a4a30'); c.fillStyle = '#7fc08a'; for (const [dx, dy, r] of [[0, -54, 15], [-10, -43, 10], [10, -45, 11]]) { c.beginPath(); c.arc(x + w / 2 + dx * u + Math.sin(t * 0.8) * u, b + dy * u, r * u, 0, 7); c.fill(); } break;
    case 'clinic': box(x + 12 * u, b - 16 * u, 34 * u, 8 * u, '#e8e4da'); box(x + w - 30 * u, b - 36 * u, 18 * u, 18 * u, '#e8e4da'); box(x + w - 23 * u, b - 34 * u, 4 * u, 14 * u, '#d05a50'); box(x + w - 28 * u, b - 29 * u, 14 * u, 4 * u, '#d05a50'); break;
    case 'guard': box(x + w * 0.2, b - 30 * u, 4 * u, 22 * u, '#c9c4b8'); box(x + w * 0.38, b - 30 * u, 4 * u, 22 * u, '#c9c4b8'); box(x + w * 0.6, b - 25 * u, 14 * u, 17 * u, '#8a5a4a'); break;
    case 'vault': c.strokeStyle = '#c9b88a'; c.lineWidth = 3 * u; c.beginPath(); c.arc(x + w / 2, y + h * 0.6, 12 * u, 0, 7); c.moveTo(x + w / 2 - 12 * u, y + h * 0.6); c.lineTo(x + w / 2 + 12 * u, y + h * 0.6); c.stroke(); break;
    case 'office': box(x + w * 0.28, b - 23 * u, w * 0.42, 5 * u, '#8a6a4a'); box(x + w * 0.32, b - 18 * u, 4 * u, 10 * u, '#6a4a30'); box(x + w * 0.62, b - 18 * u, 4 * u, 10 * u, '#6a4a30'); for (let i = 0; i < 5; i++) box(x + 8 * u + i * 5 * u, b - 34 * u, 4 * u, 12 * u, ['#d97757', '#6fa3c7', '#c9a24d', '#8fbf7a', '#a884c9'][i]); break;
  }
}
