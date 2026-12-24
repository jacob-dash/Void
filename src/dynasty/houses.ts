// Putting other houses in place: new families raised to a world of their own, relatives of
// friendly rulers invited over, a lord set free as a client house, or your candidate on a beaten throne.

import {
  YEAR, adult, clamp, fullName, has, hostile, isLord, isRuler, log, me, int, ruler, type Char, type Plan, type Realm, type Skill, type State,
} from './core.ts';
import { birth, children, court, loyalty, makeChar, marry, newDyn, newMinorDyn, opinion, remember, single, type Reason } from './people.ts';
import { release, secede } from './war.ts';
import type { Offer } from './actions.ts';
import { grant } from './politics.ts';

export const NEW_HOUSE = 60;
type Style = Exclude<Plan, ''>;
const SKILL: Record<Style, Skill> = { fortress: 'command', industry: 'steward', hub: 'charm' };

/** A new family: head, partner, children. The same seed gives the same people, so they can be shown first. */
function raise(s: State, style: Style, seed: number): Char {
  const keep = s.rng;
  s.rng = seed | 0 || 1;
  const k = SKILL[style], c = makeChar(s, { dyn: newDyn(s), realm: s.player, years: int(s, 28, 44) });
  c.skills[k] = int(s, 7, 9);
  for (const o of ['command', 'steward', 'charm', 'guile'] as Skill[]) if (o !== k) c.skills[o] = Math.min(c.skills[o], c.skills[k] - 1);
  const w = makeChar(s, { dyn: newMinorDyn(s), realm: s.player, fem: !c.fem, years: clamp(Math.floor((s.day - c.born) / YEAR) - int(s, 0, 4), 22, 42) });
  marry(s, c, w);
  const [mo, fa] = c.fem ? [c, w] : [w, c];
  const span = Math.max(1, Math.floor((s.day - mo.born) / YEAR) - 20);
  for (let i = 0, n = int(s, 1, 3); i < n; i++) {
    const kid = birth(s, mo, fa);
    kid.born = Math.floor(s.day - int(s, 0, span) * YEAR - int(s, 1, 80));
  }
  s.rng = keep;
  return c;
}
export interface Hopeful { style: Style; seed: number; s: State; c: Char }
/** Three families who would take a world today. Nothing in the real galaxy changes yet. */
export function hopefuls(s: State): Hopeful[] {
  return (['fortress', 'industry', 'hub'] as const).map((style, i) => {
    const seed = Math.floor(s.day / 60) * 7919 + i * 104729 + 17, t = structuredClone(s);
    return { style, seed, s: t, c: raise(t, style, seed) };
  });
}
export function installNew(s: State, sys: number, style: Style, seed: number): string {
  const r = me(s);
  if (r.credits < NEW_HOUSE) return `Needs ${NEW_HOUSE} credits`;
  r.credits -= NEW_HOUSE;
  const c = raise(s, style, seed);
  grant(s, r, sys, c.id);
  remember(s, c, ruler(s, r), 24, 'Raised us from nothing', 25, true);
  log(s, 'realm', `House ${s.dyns[c.dyn].name} is raised. ${fullName(s, c)} takes ${s.systems[sys].name}.`, true);
  return '';
}

/** Grown, unattached relatives of other rulers who might come and hold land for you. */
export function invitees(s: State): Char[] {
  const boss = ruler(s, me(s));
  const like = (c: Char) => opinion(s, ruler(s, s.realms[c.realm]), boss);
  return Object.values(s.chars).filter(c => {
    const r = s.realms[c.realm];
    return c.realm !== s.player && r?.alive && !r.reaver && r.dyn === c.dyn && r.heir !== c.id && !c.heldBy
      && single(s, c) && !isRuler(s, c) && !isLord(s, c) && !hostile(s, c.realm, s.player);
  }).sort((a, b) => like(b) - like(a));
}
export function inviteOffer(s: State, c: Char): Offer {
  const boss = ruler(s, me(s)), head = ruler(s, s.realms[c.realm]), out: Reason[] = [];
  const a = Math.round(opinion(s, c, boss) * 0.5), b = Math.round(opinion(s, head, boss) * 0.5);
  if (a) out.push({ v: a, text: 'What they think of you' });
  if (b) out.push({ v: b, text: `What ${head.name} thinks of you` });
  out.push({ v: 15, text: 'A world of their own' });
  if (has(c, 'ambitious')) out.push({ v: 12, text: 'Ambitious' });
  if (has(c, 'content')) out.push({ v: -10, text: 'Happy where they are' });
  if (children(s, head).some(k => k.id === c.id)) out.push({ v: -8, text: `${head.name} would miss them` });
  out.push({ v: -10, text: 'Leaving home' });
  return { ok: out.reduce((n, r) => n + r.v, 0) >= 0, reasons: out, block: '' };
}
/** Out of every post and fleet they hold. */
function relieve(s: State, id: number): void {
  for (const r of Object.values(s.realms)) for (const p of Object.keys(r.council) as (keyof Realm['council'])[]) if (r.council[p] === id) r.council[p] = 0;
  for (const f of s.fleets) if (f.cmd === id) f.cmd = 0;
}
export function installInvited(s: State, sys: number, c: Char): void {
  const home = s.realms[c.realm], boss = ruler(s, me(s));
  relieve(s, c.id);
  c.realm = s.player;
  grant(s, me(s), sys, c.id);
  remember(s, ruler(s, home), boss, 16, `Gave ${c.name} a world`, 15, true);
  log(s, 'realm', `${fullName(s, c)} of ${home.name} comes to hold ${s.systems[sys].name} for you.`, true);
}

/** Why a lord cannot be set up as a house of their own, sworn to you ('' = can). */
export function freeBlock(s: State, id: number): string {
  const r = me(s);
  if (!r.lords[id]) return 'Not one of your lords';
  if (loyalty(s, r, id) < 20) return 'Needs loyalty 20 or more';
  if (r.lords[id].plot > 20) return 'They are plotting';
  return s.systems.some(y => y.lord === id && y.occ) ? 'Their land is occupied' : '';
}
/** They leave your court, keep their worlds, pay tribute and fight beside you. */
export function setFree(s: State, id: number): Realm | null {
  const r = me(s), c = s.chars[id], n = secede(s, r, [id], false, true);
  if (!n) return null;
  bind(s, n, r);
  remember(s, c, ruler(s, r), 30, 'Made us a house in our own right', 25, true);
  return n;
}
export function bind(s: State, client: Realm, liege: Realm): void {
  client.liege = liege.id;
  client.tributeTo = liege.id;
  client.tributeUntil = s.day + 500 * YEAR;
  if (!s.pacts.some(p => p.includes(client.id) && p.includes(liege.id))) s.pacts.push([liege.id, client.id]);
}
export function unbind(s: State, client: Realm): void {
  if (client.tributeTo === client.liege) client.tributeTo = 0;
  s.pacts = s.pacts.filter(p => !(p.includes(client.id) && p.includes(client.liege)));
  client.liege = 0;
}

/** Who you could put on a beaten house's throne. */
export function pretenders(s: State, loser: Realm): Char[] {
  const r = me(s), boss = ruler(s, r);
  const ok = (c: Char) => adult(s, c) && !c.died && !isRuler(s, c) && !isLord(s, c) && c.spouse !== r.ruler && !(s.chars[c.spouse] && (isLord(s, s.chars[c.spouse]) || isRuler(s, s.chars[c.spouse])));
  const theirs = court(s, loser.id).filter(c => ok(c) && c.dyn === loser.dyn && (!c.heldBy || c.heldBy === r.id) && opinion(s, c, boss) > -10);
  const ours = court(s, r.id).filter(c => ok(c) && !c.heldBy);
  const v = (c: Char) => (c.dyn === loser.dyn ? 20 : c.dyn === r.dyn ? 12 : 0) + opinion(s, c, boss) * 0.3 + c.skills.charm + c.skills.steward;
  return [...new Set([...theirs, ...ours])].sort((a, b) => v(b) - v(a)).slice(0, 8);
}
/** The winner's candidate takes the loser's chair and rules as a client; the old ruler is led away. */
export function installRuler(s: State, lr: Realm, wr: Realm, c: Char): void {
  const old = ruler(s, lr), boss = ruler(s, wr), own = c.dyn === lr.dyn, seat = s.systems[lr.seat].name;
  if (c.heldBy) release(s, c);
  const party = [c, s.chars[c.spouse], ...children(s, c).filter(k => !adult(s, k))].filter(x => x && !x.died && !isLord(s, x) && !isRuler(s, x));
  for (const x of party) { relieve(s, x.id); x.realm = lr.id; }
  if (wr.heir === c.id) wr.heir = 0;
  if (!own) {
    // A branch of its own, so the two houses inherit separately from here on.
    const was = c.dyn, d = newDyn(s, lr.color, `${s.dyns[was].name}-${seat}`);
    for (const x of party) if (x.dyn === was) x.dyn = d;
    lr.dyn = d; lr.name = `House ${s.dyns[d].name}`;
  }
  relieve(s, old.id);
  lr.ruler = c.id; lr.heir = 0;
  old.heldBy = wr.id;
  remember(s, old, boss, -50, 'Took my chair and gave it away', 25, true);
  remember(s, c, boss, 50, 'Put me in this chair', 30, true);
  for (const id in lr.lords) {
    lr.lords[id].plot = clamp(lr.lords[id].plot + 25, 0, 90);
    remember(s, s.chars[id], c, -12, 'Was put over us by strangers', 12);
  }
  bind(s, lr, wr);
  wr.renown += 6;
  log(s, 'realm', `${wr.name} puts ${fullName(s, c)} in the chair at ${seat}. ${fullName(s, old)} is led away.`, wr.id === s.player || lr.id === s.player);
}
export const clients = (s: State, r: number) => Object.values(s.realms).filter(x => x.alive && x.liege === r);
