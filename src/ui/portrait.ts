// Faces drawn from genes, so children look like their parents. Plain SVG strings.

import { YEAR, type Char, type Resident, type State } from '../dynasty/core.ts';

const SKIN = ['#f3d3bd', '#eabf9f', '#d9a57f', '#c08a62', '#9c6a48', '#7a4e35', '#573626'];
const HAIR = ['#1d1a1c', '#35241c', '#5a3822', '#8a5a2e', '#b98a4a', '#d8b878', '#9c3f22', '#5d5a60'];
const EYES = ['#5a3b22', '#7a5a2c', '#5d7a4a', '#4a7a8c', '#6f8fb8', '#5a5a66'];
const at = (a: string[], v: number) => a[Math.min(a.length - 1, Math.floor(v * a.length))];
function mix(a: string, b: string, t: number): string {
  const p = (h: string, i: number) => parseInt(h.slice(i, i + 2), 16);
  return `#${[1, 3, 5].map(i => Math.round(p(a, i) * (1 - t) + p(b, i) * t).toString(16).padStart(2, '0')).join('')}`;
}
/** Smooth skin tone rather than fixed steps, so mixed children sit in between. */
function ramp(a: string[], v: number): string {
  const x = Math.max(0, Math.min(0.999, v)) * (a.length - 1), i = Math.floor(x);
  return mix(a[i], a[i + 1], x - i);
}

export interface Look { genes: number[]; fem: boolean; years: number; color: string; scar?: boolean; dead?: boolean; held?: boolean; crown?: boolean; worker?: boolean }
const cache = new Map<string, string>();

export function face(l: Look, size = 56): string {
  const y = l.years, bucket = y < 3 ? 1 : y < 9 ? 6 : y < 14 ? 12 : Math.floor(y / 5) * 5;
  const key = `${l.genes.map(g => g.toFixed(2)).join()}|${l.fem}|${bucket}|${l.color}|${+!!l.scar}${+!!l.dead}${+!!l.held}${+!!l.crown}${+!!l.worker}`;
  let body = cache.get(key);
  if (!body) {
    body = draw({ ...l, years: bucket });
    if (cache.size > 1500) cache.clear();
    cache.set(key, body);
  }
  return `<svg class="face${l.dead ? ' dead' : ''}" width="${size}" height="${size}" viewBox="0 0 100 100" aria-hidden="true">${body}</svg>`;
}

function draw(l: Look): string {
  const g = l.genes, y = l.years, kid = y < 14, baby = y < 3;
  const skin = ramp(SKIN, g[0]), shade = mix(skin, '#2a1410', 0.22), dark = mix(skin, '#2a1410', 0.45);
  const grey = y < 40 ? 0 : Math.min(0.95, (y - 40) / 32 + (g[2] - 0.5) * 0.3);
  const hair = mix(at(HAIR, g[1]), '#d9d6d0', Math.max(0, grey));
  const eye = at(EYES, g[3]);
  const wide = (kid ? 25 : 22.5) + g[4] * 6 + (l.fem ? -1.2 : 1);
  const jaw = (kid ? 0.72 : 0.5 + g[5] * 0.34) + (l.fem ? -0.07 : 0.05);
  const top = kid ? 24 : 20, chin = baby ? 70 : kid ? 73 : 77 + g[5] * 4, cx = 50;
  const eyeY = kid ? 52 : 47, eyeX = wide * (0.42 + g[9] * 0.08), eyeR = baby ? 4.4 : kid ? 4 : 3 + g[9] * 0.9;
  const out: string[] = [];
  out.push(`<rect width="100" height="100" fill="${mix(l.color, '#1b1a18', 0.78)}"/>`);
  out.push(`<circle cx="50" cy="46" r="40" fill="${mix(l.color, '#1b1a18', 0.62)}" opacity=".55"/>`);

  const style = Math.min(4, Math.floor(g[8] * 5)), long = l.fem && !baby;
  // Hair behind the head.
  if (long && style !== 1) {
    const len = [84, 0, 74, 92, 66][style];
    out.push(`<path d="M${cx - wide - 5} 44 Q${cx - wide - 7} ${top - 8} ${cx} ${top - 9} Q${cx + wide + 7} ${top - 8} ${cx + wide + 5} 44 L${cx + wide + 6} ${len} Q${cx} ${len + 8} ${cx - wide - 6} ${len} Z" fill="${mix(hair, '#000000', 0.25)}"/>`);
  }
  // Shoulders and collar in house colours.
  const cloth = l.worker ? mix(l.color, '#5a5750', 0.72) : mix(l.color, '#26231f', 0.42);
  const sh = baby ? 26 : kid ? 32 : l.fem ? 39 : 44;
  out.push(`<path d="M${cx - 9} ${chin - 10} h18 v20 h-18z" fill="${shade}"/>`);
  out.push(`<path d="M${cx - sh} 100 Q${cx - sh + 2} 88 ${cx - 13} 84 L${cx} 93 L${cx + 13} 84 Q${cx + sh - 2} 88 ${cx + sh} 100 Z" fill="${cloth}"/>`);
  if (!l.worker) {
    out.push(`<path d="M${cx - 14} 83 L${cx} 94 L${cx + 14} 83 L${cx + 11} 79 L${cx} 88 L${cx - 11} 79 Z" fill="${l.color}"/>`);
    if (!kid) out.push(`<circle cx="${cx - 19}" cy="93" r="2.6" fill="${mix(l.color, '#ffffff', 0.45)}"/>`);
  }
  // Ears, head.
  out.push(`<ellipse cx="${cx - wide}" cy="${eyeY + 4}" rx="3.6" ry="6" fill="${shade}"/><ellipse cx="${cx + wide}" cy="${eyeY + 4}" rx="3.6" ry="6" fill="${shade}"/>`);
  const jw = wide * jaw, jy = chin - 10;
  out.push(`<path d="M${cx - wide} ${eyeY - 4} C${cx - wide} ${top - 4} ${cx + wide} ${top - 4} ${cx + wide} ${eyeY - 4} C${cx + wide} ${jy - 6} ${cx + jw + 4} ${jy} ${cx + jw * 0.7} ${chin - 3} Q${cx} ${chin + 4} ${cx - jw * 0.7} ${chin - 3} C${cx - jw - 4} ${jy} ${cx - wide} ${jy - 6} ${cx - wide} ${eyeY - 4} Z" fill="${skin}"/>`);
  if (kid) out.push(`<ellipse cx="${cx - 14}" cy="${eyeY + 11}" rx="4.5" ry="2.8" fill="#d9705a" opacity=".25"/><ellipse cx="${cx + 14}" cy="${eyeY + 11}" rx="4.5" ry="2.8" fill="#d9705a" opacity=".25"/>`);
  // Age.
  if (y >= 45) out.push(`<path d="M${cx - 13} ${eyeY - 15} q13 -3 26 0" stroke="${shade}" stroke-width="1.1" fill="none"/>`);
  if (y >= 55) out.push(`<path d="M${cx - 12} ${eyeY - 19} q12 -3 24 0 M${cx - 12} ${eyeY + 15} q-3 5 -1 9 M${cx + 12} ${eyeY + 15} q3 5 1 9 M${cx - eyeX - 6} ${eyeY + 2} l-4 2 M${cx + eyeX + 6} ${eyeY + 2} l4 2" stroke="${shade}" stroke-width="1.2" fill="none"/>`);
  // Eyes.
  const lid = mix(skin, '#2a1410', 0.6);
  for (const d of [-1, 1]) {
    const x = cx + d * eyeX;
    out.push(`<ellipse cx="${x}" cy="${eyeY}" rx="${eyeR + 1.8}" ry="${eyeR * (kid ? 0.95 : 0.72)}" fill="#f1ece4"/><circle cx="${x}" cy="${eyeY}" r="${eyeR * 0.72}" fill="${eye}"/><circle cx="${x}" cy="${eyeY}" r="${eyeR * 0.34}" fill="#141210"/><circle cx="${x + 0.9}" cy="${eyeY - 0.9}" r=".7" fill="#fff"/>`);
    out.push(`<path d="M${x - eyeR - 2} ${eyeY - 0.4} Q${x} ${eyeY - eyeR * 1.35} ${x + eyeR + 2} ${eyeY - 0.4}" stroke="${l.fem && !kid ? '#1f1715' : lid}" stroke-width="${l.fem && !kid ? 1.7 : 1.2}" fill="none"/>`);
    const tilt = (g[7] - 0.5) * 4 * d;
    if (!baby) out.push(`<path d="M${x - 6} ${eyeY - 7.5 + tilt} Q${x} ${eyeY - 10.5 - g[7]} ${x + 6} ${eyeY - 7.5 - tilt}" stroke="${mix(hair, '#1a1412', 0.35)}" stroke-width="${(l.fem ? 1.5 : 2.4) + g[7] * 0.7}" fill="none" stroke-linecap="round"/>`);
  }
  // Nose and mouth.
  const nl = (kid ? 6 : 10) + g[6] * 5, nw = (kid ? 2.4 : 3) + g[10] * 2.4;
  out.push(`<path d="M${cx - 1.4} ${eyeY + 2} Q${cx - nw * 0.6} ${eyeY + nl * 0.7} ${cx - nw} ${eyeY + nl} Q${cx} ${eyeY + nl + 3} ${cx + nw} ${eyeY + nl}" stroke="${dark}" stroke-width="1.25" fill="none" stroke-linecap="round" opacity=".8"/>`);
  const my = eyeY + nl + (kid ? 7 : 8.5), mw = 6 + g[11] * 4, smile = (g[11] - 0.4) * 4;
  out.push(`<path d="M${cx - mw} ${my} Q${cx} ${my + 2.4 + smile} ${cx + mw} ${my}" stroke="${mix(skin, '#8a2f2a', l.fem ? 0.62 : 0.45)}" stroke-width="${l.fem ? 2.5 : 1.9}" fill="none" stroke-linecap="round"/>`);
  // Beard.
  if (!l.fem && y >= 20 && g[10] > 0.42) {
    const full = g[10] > 0.7;
    out.push(full
      ? `<path d="M${cx - wide + 1} ${eyeY + 9} Q${cx - wide + 3} ${chin + 2} ${cx} ${chin + 7} Q${cx + wide - 3} ${chin + 2} ${cx + wide - 1} ${eyeY + 9} Q${cx + 13} ${my - 5} ${cx} ${my - 3.5} Q${cx - 13} ${my - 5} ${cx - wide + 1} ${eyeY + 9} Z M${cx - mw - 1} ${my + 0.6} Q${cx} ${my + 6 + smile} ${cx + mw + 1} ${my + 0.6} Q${cx} ${my - 1.5} ${cx - mw - 1} ${my + 0.6} Z" fill="${hair}" fill-rule="evenodd" opacity=".95"/>`
      : `<path d="M${cx - mw} ${my - 3.4} Q${cx} ${my - 6} ${cx + mw} ${my - 3.4} M${cx - 4} ${my + 6} Q${cx} ${my + 11} ${cx + 4} ${my + 6}" stroke="${hair}" stroke-width="3" fill="none" stroke-linecap="round"/>`);
  }
  if (l.scar) out.push(`<path d="M${cx + eyeX - 5} ${eyeY - 12} L${cx + eyeX + 4} ${eyeY + 13}" stroke="${mix(skin, '#ffffff', 0.35)}" stroke-width="1.8" stroke-linecap="round"/><path d="M${cx + eyeX - 4} ${eyeY - 12} L${cx + eyeX + 5} ${eyeY + 13}" stroke="${dark}" stroke-width=".7"/>`);
  // Hair in front.
  if (baby) out.push(`<path d="M${cx - 9} ${top - 1} q9 -7 18 1 q-8 -1 -18 -1z" fill="${hair}"/>`);
  else {
    const bald = !l.fem && y > 42 && g[2] > 0.62;
    const h = top - 7;
    const cut = l.fem
      ? [`M${cx - wide - 3} ${eyeY + 2} Q${cx - wide - 5} ${h} ${cx} ${h - 2} Q${cx + wide + 5} ${h} ${cx + wide + 3} ${eyeY + 2} Q${cx + wide - 3} ${top + 14} ${cx + 3} ${top + 9} Q${cx - wide + 3} ${top + 13} ${cx - wide - 3} ${eyeY + 2}Z`,
        `M${cx - wide - 2} ${eyeY - 4} Q${cx - wide - 3} ${h} ${cx} ${h - 2} Q${cx + wide + 3} ${h} ${cx + wide + 2} ${eyeY - 4} Q${cx + wide - 5} ${top + 8} ${cx} ${top + 7} Q${cx - wide + 5} ${top + 8} ${cx - wide - 2} ${eyeY - 4}Z M${cx - 9} ${h} a9 7 0 1 1 18 0z`,
        `M${cx - wide - 4} ${eyeY + 6} Q${cx - wide - 6} ${h} ${cx} ${h - 3} Q${cx + wide + 6} ${h} ${cx + wide + 4} ${eyeY + 6} Q${cx + wide} ${top + 18} ${cx + wide - 6} ${top + 13} L${cx - wide + 6} ${top + 13} Q${cx - wide} ${top + 18} ${cx - wide - 4} ${eyeY + 6}Z`,
        `M${cx - wide - 4} ${eyeY + 14} Q${cx - wide - 7} ${h} ${cx - 4} ${h - 2} Q${cx + wide + 6} ${h} ${cx + wide + 4} ${eyeY + 14} Q${cx + wide - 1} ${top + 12} ${cx - 8} ${top + 5} Q${cx - wide + 2} ${top + 14} ${cx - wide - 4} ${eyeY + 14}Z`,
        `M${cx - wide - 4} ${eyeY + 8} Q${cx - wide - 6} ${h} ${cx} ${h - 3} Q${cx + wide + 6} ${h} ${cx + wide + 4} ${eyeY + 8} Q${cx + wide - 2} ${top + 10} ${cx + 9} ${top + 7} Q${cx - 4} ${top + 17} ${cx - wide - 4} ${eyeY + 8}Z`][style]
      : bald ? `M${cx - wide - 2} ${eyeY + 2} Q${cx - wide - 4} ${top + 10} ${cx - wide + 4} ${top + 7} Q${cx - wide + 1} ${eyeY - 8} ${cx - wide + 1} ${eyeY + 2}Z M${cx + wide + 2} ${eyeY + 2} Q${cx + wide + 4} ${top + 10} ${cx + wide - 4} ${top + 7} Q${cx + wide - 1} ${eyeY - 8} ${cx + wide - 1} ${eyeY + 2}Z`
        : [`M${cx - wide - 2} ${eyeY} Q${cx - wide - 4} ${h + 1} ${cx} ${h - 1} Q${cx + wide + 4} ${h + 1} ${cx + wide + 2} ${eyeY} Q${cx + wide - 2} ${top + 11} ${cx} ${top + 8} Q${cx - wide + 2} ${top + 11} ${cx - wide - 2} ${eyeY}Z`,
          `M${cx - wide - 2} ${eyeY - 2} Q${cx - wide - 3} ${h - 2} ${cx + 4} ${h - 4} Q${cx + wide + 6} ${h} ${cx + wide + 2} ${eyeY - 2} Q${cx + wide - 3} ${top + 9} ${cx + 8} ${top + 9} Q${cx - 8} ${top + 2} ${cx - wide - 2} ${eyeY - 2}Z`,
          `M${cx - wide - 1} ${eyeY - 5} Q${cx - wide} ${h + 3} ${cx} ${h + 2} Q${cx + wide} ${h + 3} ${cx + wide + 1} ${eyeY - 5} Q${cx + wide - 4} ${top + 7} ${cx} ${top + 6} Q${cx - wide + 4} ${top + 7} ${cx - wide - 1} ${eyeY - 5}Z`,
          `M${cx - wide - 4} ${eyeY + 12} Q${cx - wide - 6} ${h} ${cx} ${h - 2} Q${cx + wide + 6} ${h} ${cx + wide + 4} ${eyeY + 12} Q${cx + wide} ${top + 14} ${cx + 5} ${top + 7} Q${cx - wide} ${top + 14} ${cx - wide - 4} ${eyeY + 12}Z`,
          `M${cx - 9} ${top + 7} Q${cx - 12} ${h - 6} ${cx} ${h - 8} Q${cx + 12} ${h - 6} ${cx + 9} ${top + 7} Q${cx} ${top + 3} ${cx - 9} ${top + 7}Z`][style];
    out.push(`<path d="${cut}" fill="${hair}"/>`);
  }
  if (l.crown) out.push(`<path d="M${cx - 15} ${top - 1} L${cx - 17} ${top - 11} L${cx - 8} ${top - 6} L${cx} ${top - 14} L${cx + 8} ${top - 6} L${cx + 17} ${top - 11} L${cx + 15} ${top - 1} Q${cx} ${top - 5} ${cx - 15} ${top - 1}Z" fill="#e0b860" stroke="#7a5a22" stroke-width=".8"/>`);
  if (l.held) out.push('<path d="M22 0V100M41 0V100M60 0V100M79 0V100" stroke="#14120f" stroke-width="3.4" opacity=".8"/>');
  return out.join('');
}

export function charFace(s: State, c: Char, size = 56): string {
  const r = s.realms[c.realm], own = s.dyns[c.dyn]?.color;
  return face({
    genes: c.genes, fem: c.fem, years: ((c.died || s.day) - c.born) / YEAR, color: own || r?.color || '#8a847a', scar: c.scar, dead: !!c.died,
    held: !!c.heldBy && !c.ward, crown: !c.died && !!r?.alive && r.ruler === c.id,
  }, size);
}
export const resFace = (s: State, p: Resident, size = 40) =>
  face({ genes: p.genes, fem: p.fem, years: (s.day - p.born) / YEAR, color: s.realms[s.player].color, worker: true }, size);
