// Institutions: what turns a heap of personal oaths into a realm people believe in. They grow
// slowly while vassals are content, are founded one after another, and outlive the ruler.

import { clamp, crown, held, log, ruler, seated, vassals, type Realm, type State } from './core.ts';
import { fealty } from './vassals.ts';

export interface Law { name: string; text: string }
/** Index = level. Every step keeps what the ones before it gave. */
export const LAWS: Law[] = [
  { name: 'Personal oaths', text: 'Everything rests on who likes whom, and dies with them.' },
  { name: 'Court of Oaths', text: 'Quarrels between vassals are heard and written down. Your vassals may hold two vassals of their own.' },
  { name: 'Common Law', text: 'The same law in every hall. You can keep one more oath.' },
  { name: 'Great Council', text: 'Vassals sit in it and respect what it decides. Yours may hold three vassals of their own.' },
  { name: 'Legitimate Realm', text: 'Nobody alive remembers it any other way. One more oath, and your vassals may hold four.' },
];
export const LAW_MAX = LAWS.length - 1;
/** Loyalty every vassal gains per level. */
export const RESPECT = 7;
export const level = (r: Realm) => r.law?.level ?? 0;
/** How much of a shock a new ruler still is. */
export const shock = (r: Realm) => 1 - 0.18 * level(r);
export const foundCost = (r: Realm) => 60 * (level(r) + 1);

/** Percent every 30 days on the way to the next step, with reasons. */
export function growth(s: State, r: Realm): { v: number; text: string }[] {
  const vs = vassals(s, r.id), good = vs.filter(v => fealty(s, v) >= 15).length, bad = vs.filter(v => fealty(s, v) < 0).length, c = ruler(s, r);
  if (!vs.length || level(r) >= LAW_MAX) return [];
  const slow = 1 / (1 + 0.35 * level(r)), out = [{ v: 1.2 * slow, text: 'Habit' }];
  if (good) out.push({ v: Math.min(6, good) * 0.6 * slow, text: `${good} content vassal${good > 1 ? 's' : ''}` });
  if (c.skills.charm > 4) out.push({ v: (c.skills.charm - 4) * 0.15 * slow, text: `${c.name}'s charm` });
  if (seated(s, r, 'envoy')) out.push({ v: 0.4 * slow, text: 'An envoy on the council' });
  if (bad) out.push({ v: -1.1 * bad, text: `${bad} unhappy vassal${bad > 1 ? 's' : ''}` });
  return out;
}
export const grows = (s: State, r: Realm) => growth(s, r).reduce((n, x) => n + x.v, 0);
export function foundBlock(s: State, r: Realm): string {
  if (level(r) >= LAW_MAX) return 'Nothing left to found';
  if (!vassals(s, r.id).length) return 'Needs at least one vassal';
  if ((r.law?.grow ?? 0) < 100) return 'The realm is not ready yet';
  return r.credits < foundCost(r) ? `Needs ${foundCost(r)} credits` : '';
}
export function found(s: State, r: Realm): string {
  const no = foundBlock(s, r);
  if (no) return no;
  r.credits -= foundCost(r);
  r.law = { level: level(r) + 1, grow: 0 };
  r.renown += 6;
  log(s, 'realm', `${r.name} founds its ${LAWS[r.law.level].name}.`, crown(s, s.player) === r.id);
  return '';
}
/** Broken oaths and heavy hands set it back; one step can be lost at a time. */
export function shake(s: State, r: Realm, n: number): void {
  const l = r.law;
  if (!l) return;
  l.grow -= n;
  if (l.grow >= 0) return;
  if (!l.level) { l.grow = 0; return; }
  l.level--; l.grow = 60;
  log(s, 'realm', `The ${LAWS[l.level + 1].name} of ${r.name} means nothing any more.`, r.id === s.player);
}
/** Monthly, for free crowns. */
export function lawTick(s: State, r: Realm, own: boolean): void {
  const l = r.law ??= { level: 0, grow: 0 };
  l.grow = clamp(l.grow + grows(s, r), 0, 100);
  if (own && l.grow >= 100 && r.credits > foundCost(r) + 60) found(s, r);
}

/** What a realm is in the order of things: a crown over kingdoms, a kingdom over houses, a house. */
export function tier(s: State, r: Realm): string {
  const n = vassals(s, r.id), deep = n.some(v => vassals(s, v.id).length > 0);
  if (r.liege) return n.length ? 'Kingdom under a crown' : s.realms[r.liege]?.liege ? 'House sworn to a kingdom' : 'Sworn house';
  return deep ? 'High crown over kingdoms' : n.length ? 'Crown' : held(s, r.id).length > 5 ? 'Free realm' : 'Free house';
}
