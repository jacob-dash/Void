// What a person's skills are worth in each job, and teaching the next generation. A pupil learns
// one skill from one teacher, year by year, up to about what the teacher knows.

import { YEAR, adult, age, alive, chance, grip, log, reachOf, type Char, type Realm, type Skill, type State } from './core.ts';
import { remember } from './people.ts';
import { crownReach } from './compact.ts';
import { count } from './worlds.ts';

export const SKILLS: Skill[] = ['command', 'steward', 'charm', 'guile'];
export const SKILL_NAME: Record<Skill, string> = { command: 'Command', steward: 'Steward', charm: 'Charm', guile: 'Guile' };
const plus = (n: number, unit = '') => `${n >= 0 ? '+' : ''}${Math.round(n * 10) / 10}${unit}`;
/** What this much of a skill does, job by job. */
export function skillUse(k: Skill, n: number): [string, string][] {
  if (k === 'command') return [['Leading a fleet', `${plus((n - 5) * 3.5, '%')} strength`], ['As marshal', `${plus(n, '%')} strength for every fleet, crews recover ${n * 6}% faster`]];
  if (k === 'steward') return [['As ruler', `runs ${3 + Math.floor(n / 4)} worlds alone, keeps an eye on ${5 + Math.floor(n / 2)} governed ones`], ['As steward', `runs ${n >= 8 ? 2 : 1} more, keeps an eye on ${Math.floor(n / 3)} more`], ['As governor', `${plus((n - 5) * 3, '%')} yield`]];
  if (k === 'charm') return [['As ruler', `everyone likes you ${plus((n - 5) * 2)}, keeps ${2 + Math.floor(n / 5)} vassals before counting land`], ['As envoy', `other rulers like you ${plus(Math.max(0, n - 4) * 2)}, one more vassal`]];
  return [['As ruler', `plots grow ${n * 2}% slower`], ['As spymaster', `plots grow ${n * 5}% slower, and better at stirring up trouble abroad`]];
}
/** What the realm could carry with somebody else in the chair. */
export function inChair(s: State, r: Realm, c: Char): { grip: number; reach: number; vassals: number; liked: number } {
  const was = r.ruler;
  r.ruler = c.id;
  const out = { grip: grip(s, r), reach: reachOf(s, r), vassals: crownReach(s, r), liked: (c.skills.charm - 5) * 2 };
  r.ruler = was;
  return out;
}

// ---- Teaching ------------------------------------------------------------------------------

export const PUPILS = 3;
export const FROM = 6, UNTIL = 30;
export const young = (s: State, c: Char) => !c.died && age(s, c) >= FROM && age(s, c) < UNTIL;
export const best = (c: Char): Skill => SKILLS.slice().sort((a, b) => c.skills[b] - c.skills[a])[0];
export const subject = (c: Char): Skill => c.focus || best(c);
const pupils = (s: State, id: number) => Object.values(s.chars).filter(c => c.mentor === id && young(s, c));
/** Highest this teacher can bring them to. A child can outgrow the teacher by one. */
export const limit = (s: State, c: Char, m: Char) => Math.min(10, m.skills[subject(c)] + (adult(s, c) ? 0 : 1));
/** Why this person cannot teach that one ('' = can). */
export function teachBlock(s: State, c: Char, m: Char): string {
  if (m.id === c.id || m.died || m.heldBy || m.realm !== c.realm || age(s, m) < 21) return 'Cannot teach';
  if (limit(s, c, m) <= c.skills[subject(c)]) return 'Has nothing left to teach them';
  return pupils(s, m.id).filter(p => p !== c).length >= PUPILS ? `Has ${PUPILS} pupils already` : '';
}
export const teachers = (s: State, c: Char): Char[] => Object.values(s.chars).filter(m => m.realm === c.realm && !teachBlock(s, c, m)).sort((a, b) => b.skills[subject(c)] - a.skills[subject(c)]);
export const teacher = (s: State, c: Char): Char | undefined => { const m = s.chars[c.mentor ?? 0]; return alive(m) && m.realm === c.realm && !m.heldBy ? m : undefined; };
/** Chance of one more point this year. */
export function learns(s: State, c: Char): number {
  const m = teacher(s, c), k = subject(c);
  if (!m || c.heldBy || c.skills[k] >= limit(s, c, m)) return 0;
  return Math.min(0.9, (adult(s, c) ? 0.05 + 0.02 * m.skills[k] : 0.06 + 0.026 * m.skills[k]) * (count(s, c.realm, 'academy') ? 1.5 : 1));
}
/** Everybody of the family who is learning nothing gets the best teacher free. */
export function findTeachers(s: State, r: Realm): number {
  let n = 0;
  for (const c of Object.values(s.chars)) {
    if (c.realm !== r.id || c.dyn !== r.dyn || !young(s, c) || c.heldBy || c.id === r.ruler || learns(s, c) > 0) continue;
    const m = teachers(s, c)[0];
    if (m && c.mentor !== m.id) { c.mentor = m.id; n++; }
  }
  return n;
}
/** Once a year for every pupil. */
export function schoolTick(s: State): void {
  const day = Math.floor(s.day), turns = YEAR / 10;
  if (day % 10) return;
  if (day % YEAR === 40) for (const r of Object.values(s.realms)) if (r.alive && !r.reaver && (r.id !== s.player || s.autopilot || r.autoBuild?.school !== false)) findTeachers(s, r);
  for (const key in s.chars) {
    const c = s.chars[key];
    if (c.died || !c.mentor || c.id % turns !== (day / 10) % turns) continue;
    const m = teacher(s, c);
    if (!m || !young(s, c)) { c.mentor = 0; continue; }
    const p = learns(s, c), k = subject(c);
    if (!p || !chance(s, p)) continue;
    c.skills[k]++;
    remember(s, c, m, 8, 'Taught me what I know', 15);
    if (c.realm === s.player && c.dyn === s.realms[s.player].dyn) log(s, 'family', `${c.name} learns from ${m.name}: ${SKILL_NAME[k]} is ${c.skills[k]} now.`, true);
  }
}
