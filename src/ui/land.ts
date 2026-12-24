// Who owns the space between the stars. Every point of the galaxy belongs to the nearest
// system, so realms meet at a border instead of floating apart. The cells are worked out once
// per galaxy, the colours only when land changes hands, and the picture only when the view moves.

import { crown, type State } from '../dynasty/core.ts';
import { PEOPLES, cultOf } from '../dynasty/culture.ts';

/** Space further than this from any system belongs to nobody at all. */
const REACH = 165;
type Pt = [number, number];
interface Edge { to: number; line: Pt[] }
interface Area { path: Path2D; rim: Path2D; inner: Path2D; fill: string; line: string; mine: boolean; wild: boolean }

/** Halfway between two colours: a vassal's land looks like a shade of its crown's. */
export function mix(a: string, b: string, k = 0.5): string {
  const v = (h: string, i: number) => parseInt(h.slice(1 + i * 2, 3 + i * 2), 16);
  return `#${[0, 1, 2].map(i => Math.round(v(a, i) * (1 - k) + v(b, i) * k).toString(16).padStart(2, '0')).join('')}`;
}
/** Straight cell walls look like a diagram. This bends them, the same way for both neighbours. */
const bend = ([x, y]: Pt): Pt => [
  x + 9 * Math.sin(y / 31 + x / 83) + 4.5 * Math.sin(y / 13.7 - x / 29),
  y + 9 * Math.sin(x / 34 - y / 77) + 4.5 * Math.sin(x / 15.1 + y / 27),
];

/** The cell of each system: its walls, and which system is on the other side (-1 = open void). */
export function cells(sites: { x: number; y: number }[]): Edge[][] {
  const n = sites.length;
  if (!n) return [];
  const xs = sites.map(p => p.x), ys = sites.map(p => p.y), all: Pt[] = sites.map(p => [p.x, p.y]);
  // Points in the void keep the outer systems from owning everything out to the horizon.
  // Only the void outside: a gap in the middle of the galaxy goes to whoever lives around it.
  const step = REACH * 0.62, x0 = Math.min(...xs) - REACH * 2.5, y0 = Math.min(...ys) - REACH * 2.5, w = Math.ceil((Math.max(...xs) + REACH * 2.5 - x0) / step), h = Math.ceil((Math.max(...ys) + REACH * 2.5 - y0) / step);
  const seen = new Set([0]), open = [0];
  while (open.length) {
    const k = open.pop()!, i = k % w, j = (k - i) / w, x = x0 + i * step, y = y0 + j * step;
    if (sites.some(p => (p.x - x) ** 2 + (p.y - y) ** 2 <= (REACH * 1.25) ** 2)) continue;
    all.push([x, y]);
    for (const [a, b] of [[i - 1, j], [i + 1, j], [i, j - 1], [i, j + 1]]) if (a >= 0 && b >= 0 && a < w && b < h && !seen.has(b * w + a)) { seen.add(b * w + a); open.push(b * w + a); }
  }
  return sites.map((p, i) => {
    const far = REACH * 2.8;
    let poly: { p: Pt; to: number }[] = [[-far, -far], [far, -far], [far, far], [-far, far]].map(([a, b]) => ({ p: [p.x + a, p.y + b] as Pt, to: -1 }));
    const others = all.map((q, j) => ({ q, j, d: Math.hypot(q[0] - p.x, q[1] - p.y) })).filter(o => o.j !== i && o.d < far * 3 && o.d > 0).sort((a, b) => a.d - b.d);
    for (const { q, j, d } of others) {
      if (d / 2 > Math.max(...poly.map(v => Math.hypot(v.p[0] - p.x, v.p[1] - p.y)))) break;
      const nx = (q[0] - p.x) / d, ny = (q[1] - p.y) / d, side = (v: Pt) => (v[0] - p.x) * nx + (v[1] - p.y) * ny - d / 2;
      const next: typeof poly = [];
      // Each corner carries the wall that starts at it.
      poly.forEach((a, k) => {
        const b = poly[(k + 1) % poly.length], sa = side(a.p), sb = side(b.p);
        const cut = (): Pt => { const t = sa / (sa - sb); return [a.p[0] + (b.p[0] - a.p[0]) * t, a.p[1] + (b.p[1] - a.p[1]) * t]; };
        if (sa <= 0) { next.push(a); if (sb > 0) next.push({ p: cut(), to: j < n ? j : -1 }); } else if (sb <= 0) next.push({ p: cut(), to: a.to });
      });
      poly = next;
      if (poly.length < 3) break;
    }
    return poly.map((a, k) => {
      const b = poly[(k + 1) % poly.length], m = Math.max(1, Math.ceil(Math.hypot(b.p[0] - a.p[0], b.p[1] - a.p[1]) / 14)), line: Pt[] = [];
      for (let t = 0; t <= m; t++) line.push(bend([a.p[0] + ((b.p[0] - a.p[0]) * t) / m, a.p[1] + ((b.p[1] - a.p[1]) * t) / m]));
      return { to: a.to, line };
    });
  });
}

export class Land {
  private shape = ''; private look = ''; private view = '';
  private cell: Edge[][] = [];
  private areas: Area[] = [];
  private held: { path: Path2D; color: string }[] = [];
  private folk: { path: Path2D; color: string; on: boolean }[] = [];
  private pic = document.createElement('canvas');
  private sky: HTMLCanvasElement | null = null;

  /** Dust and gas behind everything, so the void is not a flat black. */
  private dust(): HTMLCanvasElement {
    const c = document.createElement('canvas'), w = (c.width = 320), h = (c.height = 200), x = c.getContext('2d')!, img = x.createImageData(w, h);
    const hash = (a: number, b: number) => { const v = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return v - Math.floor(v); };
    const ease = (t: number) => t * t * (3 - 2 * t);
    // Wraps round at the edges, because it is laid out in tiles.
    const noise = (u: number, v: number, k: number) => {
      const a = Math.floor(u * k), b = Math.floor(v * k), s = ease(u * k - a), t = ease(v * k - b), g = (i: number, j: number) => hash(((i % k) + k) % k + k * 7, ((j % k) + k) % k);
      return (g(a, b) * (1 - s) + g(a + 1, b) * s) * (1 - t) + (g(a, b + 1) * (1 - s) + g(a + 1, b + 1) * s) * t;
    };
    const cloud = (u: number, v: number, k: number) => noise(u, v, k) * 0.5 + noise(u, v, k * 2) * 0.28 + noise(u, v, k * 4) * 0.14 + noise(u, v, k * 8) * 0.08;
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      const warm = Math.max(0, cloud(i / w, j / h, 4) - 0.44) * 2.1, cold = Math.max(0, cloud(i / w + 0.37, j / h + 0.61, 3) - 0.46) * 2, o = (j * w + i) * 4;
      img.data[o] = 18 + warm * 58 + cold * 14; img.data[o + 1] = 17 + warm * 33 + cold * 26; img.data[o + 2] = 15 + warm * 22 + cold * 36; img.data[o + 3] = 255;
    }
    x.putImageData(img, 0, 0);
    return c;
  }

  private colours(s: State): void {
    const groups = new Map<number, number[]>();
    for (const y of s.systems) { const r = s.realms[y.owner], id = r && r.alive && !r.reaver ? r.id : 0; groups.set(id, [...(groups.get(id) ?? []), y.id]); }
    const top = (id: number) => { const o = s.realms[s.systems[id].owner]; return o && o.alive && !o.reaver ? crown(s, o.id) : 0; };
    this.areas = [...groups].map(([id, list]) => {
      const path = new Path2D(), rim = new Path2D(), inner = new Path2D(), r = s.realms[id], boss = r && s.realms[crown(s, id)];
      for (const q of list) {
        let first = true;
        for (const e of this.cell[q]) {
          for (const [x, y] of e.line) { if (first) path.moveTo(x, y); else path.lineTo(x, y); first = false; }
          // Unclaimed space shows each system's own patch: that is what there is to take.
          if (id && e.to >= 0 && s.systems[e.to].owner === s.systems[q].owner) continue;
          // Within one crown a thin line, between crowns a heavy one.
          const same = e.to >= 0 && top(e.to) === top(q), to = same ? inner : rim;
          e.line.forEach(([x, y], i) => (i ? to.lineTo(x, y) : to.moveTo(x, y)));
        }
        path.closePath();
      }
      return { path, rim, inner, fill: r ? (r.liege ? mix(r.color, boss!.color, 0.55) : r.color) : '#8a8172', line: boss?.color ?? '#b8ad9a', mine: !!r && crown(s, id) === s.player, wild: !r };
    }).sort((a, b) => Number(b.wild) - Number(a.wild) || Number(a.mine) - Number(b.mine));
    const by = new Map<string, number[]>();
    for (const y of s.systems) { const k = `${cultOf(y)}|${y.owner > 0 ? 1 : 0}`; by.set(k, [...(by.get(k) ?? []), y.id]); }
    this.folk = [...by].map(([k, list]) => {
      const path = new Path2D();
      for (const q of list) { let first = true; for (const e of this.cell[q]) for (const [a, b] of e.line) { if (first) path.moveTo(a, b); else path.lineTo(a, b); first = false; } path.closePath(); }
      const [id, on] = k.split('|');
      return { path, color: PEOPLES[id].color, on: on === '1' };
    });
    this.held = s.systems.filter(y => y.occ && s.realms[y.occ]).map(y => {
      const path = new Path2D(); let first = true;
      for (const e of this.cell[y.id]) for (const [a, b] of e.line) { if (first) path.moveTo(a, b); else path.lineTo(a, b); first = false; }
      return { path, color: s.realms[y.occ].color };
    });
  }

  /** Paint the land for this view. `x`, `y` is the world point in the middle, `oy` a shift down in pixels. */
  draw(to: CanvasRenderingContext2D, s: State, v: { x: number; y: number; zoom: number; w: number; h: number; dpr: number; oy: number }, folk = false): void {
    const last = s.systems[s.systems.length - 1], shape = `${s.systems.length}|${s.systems[0].x}|${s.systems[0].y}|${last.x}|${last.y}`;
    if (shape !== this.shape) { this.shape = shape; this.cell = cells(s.systems); this.look = ''; }
    let look = '';
    for (const y of s.systems) look += `${y.owner}${y.occ ? `o${y.occ}` : ''}${folk ? y.cult : ''},`;
    for (const id in s.realms) { const r = s.realms[id]; look += `${r.alive ? r.liege : 'x'}${r.color},`; }
    if (look !== this.look) { this.look = look; this.view = ''; this.colours(s); }
    const view = `${folk},${v.x},${v.y},${v.zoom},${v.w},${v.h},${v.dpr}`;
    if (view !== this.view) { this.view = view; this.paint(v, folk); }
    to.drawImage(this.pic, 0, 0, v.w, v.h);
  }
  private paint({ x, y, zoom: z, w, h, dpr, oy }: { x: number; y: number; zoom: number; w: number; h: number; dpr: number; oy: number }, folk = false): void {
    const m = this.pic, W = Math.round(w * dpr), H = Math.round(h * dpr);
    if (m.width !== W || m.height !== H) { m.width = W; m.height = H; }
    const c = m.getContext('2d')!;
    // The dust hangs far behind the stars, so it hardly moves with the map.
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.globalAlpha = 1; c.imageSmoothingEnabled = true; c.imageSmoothingQuality = 'high';
    this.sky ??= this.dust();
    const tw = Math.max(1500, w * 1.1), th = tw * 0.625, wrap = (a: number, b: number) => ((a % b) + b) % b;
    for (let ty = -wrap(y * z * 0.25, th); ty < h; ty += th) for (let tx = -wrap(x * z * 0.25, tw); tx < w; tx += tw) c.drawImage(this.sky, Math.floor(tx), Math.floor(ty), Math.ceil(tw) + 1, Math.ceil(th) + 1);
    c.setTransform(dpr * z, 0, 0, dpr * z, dpr * (w / 2 - x * z), dpr * (h / 2 + oy - y * z));
    c.lineJoin = c.lineCap = 'round';
    const px = 1 / z, out = z < 0.45;
    if (folk) for (const f of this.folk) { c.fillStyle = f.color; c.globalAlpha = f.on ? 0.55 : 0.22; c.fill(f.path); }
    for (const a of this.areas) {
      c.save();
      c.clip(a.path);
      if (folk) { c.strokeStyle = a.line; c.lineWidth = (a.wild ? 1 : a.mine ? 6 : 4) * px; c.globalAlpha = a.wild ? 0.2 : 1; c.stroke(a.rim); c.restore(); continue; }
      c.fillStyle = a.fill; c.globalAlpha = a.wild ? (out ? 0.4 : 0.28) : out ? 0.42 : 0.27;
      c.fillRect(x - w * px, y - h * px, w * 2 * px, h * 2 * px);
      // Colour gathers towards the border, on our own side of it only.
      c.strokeStyle = a.line;
      if (!a.wild) for (const [wide, o] of out ? [[46, 0.12], [24, 0.2]] : [[56, 0.05], [47, 0.05], [38, 0.06], [30, 0.06], [22, 0.07], [15, 0.08], [8, 0.09]]) { c.lineWidth = Math.max(wide, wide * 0.4 * px); c.globalAlpha = o; c.stroke(a.rim); }
      c.lineWidth = (a.wild ? 1.2 : a.mine ? 5.5 : 3.6) * px; c.globalAlpha = a.wild ? 0.4 : a.mine ? 1 : 0.8; c.stroke(a.rim);
      c.lineWidth = 1.6 * px; c.globalAlpha = a.wild ? 0.13 : 0.45; c.stroke(a.inner);
      c.restore();
    }
    // Occupied land is striped in the colour of whoever stands on it.
    for (const o of this.held) {
      c.save(); c.clip(o.path); c.strokeStyle = o.color; c.globalAlpha = 0.45; c.lineWidth = 7; c.beginPath();
      const gap = 20;
      for (let k = Math.floor((x - y - (w + h) * px) / gap) * gap; k < x - y + (w + h) * px; k += gap) { c.moveTo(k + y - h * px, y - h * px); c.lineTo(k + y + h * px, y + h * px); }
      c.stroke(); c.restore();
    }
    c.globalAlpha = 1;
  }
}
