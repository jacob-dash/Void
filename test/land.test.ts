// The map: every bit of space inside the galaxy belongs to a system, and neighbours share the same wall.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { newState } from '../src/dynasty/gen.ts';
import { cells } from '../src/ui/land.ts';

const inside = (poly: [number, number][], x: number, y: number) => {
  let on = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const [ax, ay] = poly[i], [bx, by] = poly[j]; if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) on = !on; }
  return on;
};
for (const [seed, size] of [[5, 'small'], [77, 'huge']] as const) test(`no holes between the systems, ${size}`, () => {
  const s = newState({ seed, size }), c = cells(s.systems), poly = c.map(e => e.flatMap(q => q.line));
  // Every lane runs over land the whole way.
  for (const [a, b] of s.lanes) for (let t = 0.05; t < 1; t += 0.1) {
    const A = s.systems[a], B = s.systems[b], x = A.x + (B.x - A.x) * t, y = A.y + (B.y - A.y) * t;
    assert.ok(poly.some(p => inside(p, x, y)), `hole between ${A.name} and ${B.name}`);
  }
  c.forEach((e, i) => { assert.ok(inside(poly[i], s.systems[i].x, s.systems[i].y), `${s.systems[i].name} lies outside its own cell`); for (const q of e) if (q.to >= 0) assert.ok(c[q.to].some(o => o.to === i), 'a wall with one side'); });
});
