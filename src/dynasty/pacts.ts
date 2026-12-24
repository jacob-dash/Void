// Pacts between free realms: what makes one, what keeps it, and what a crown's word means for its
// vassals. Nobody swears to a neighbour just because they like them: there has to be a reason, a
// house can only keep a few, and whoever eats its neighbours one at a time runs out of friends.

import {
  YEAR, clamp, crown, enemiesOf, has, hostile, log, me, neighbours, pact, realmPower, ruler, under, warBetween,
  type Realm, type State,
} from './core.ts';
import { inLaw, opinion, remember, sum, type Reason } from './people.ts';
import { hasDeal } from './deals.ts';
import { makePeace, noTerms, quitWar, sideOf } from './war.ts';

/** Pacts one realm can keep. */
export const PACTS = 2;
export const pactsOf = (s: State, r: number): number[] => s.pacts.filter(p => p.includes(r)).map(p => (p[0] === r ? p[1] : p[0]));
/** A crown with everybody under it. */
const whole = (s: State, r: number) => realmPower(s, r) + under(s, r).reduce((n, v) => n + realmPower(s, v.id) * 0.6, 0);

/** Wars of conquest a realm began in the last eight years. */
export const raids = (s: State, r: Realm) => (r.began ?? []).filter(d => s.day - d < 8 * YEAR).length;

/** Somebody next to both, much stronger than either, whom both have reason to fear. */
export function threat(s: State, a: Realm, b: Realm): Realm | undefined {
  const mine = Math.max(whole(s, a.id), whole(s, b.id)), next = new Set(neighbours(s, b.id).map(id => crown(s, id)));
  let out: Realm | undefined, top = mine * 1.2;
  for (const id of new Set(neighbours(s, a.id).map(x => crown(s, x)))) {
    const t = s.realms[id];
    if (!next.has(id) || !t?.alive || t.reaver || id === a.id || id === b.id || pact(s, id, a.id) || pact(s, id, b.id)) continue;
    const p = whole(s, id) * (1 + 0.15 * Math.min(3, raids(s, t)));
    if (p > top && Math.min(opinion(s, ruler(s, a), ruler(s, t)), opinion(s, ruler(s, b), ruler(s, t))) < 25) { top = p; out = t; }
  }
  return out;
}

/** Why r would stand by p, or not. The same list decides whether a pact lasts. */
export function pactReasons(s: State, r: Realm, p = me(s)): Reason[] {
  const b = ruler(s, r), a = ruler(s, p), out: Reason[] = [];
  const v = Math.round(opinion(s, b, a) * 0.6);
  if (v) out.push({ v, text: 'What they think of you' });
  let cause = 0;
  const add = (n: number, text: string) => { cause++; out.push({ v: n, text }); };
  if (enemiesOf(s, r.id).some(e => enemiesOf(s, p.id).includes(e))) add(25, 'Fighting the same enemy');
  const t = threat(s, r, p);
  if (t) add(20, `Both of you live next to ${t.name}`);
  if (s.league && s.league.target !== p.id && s.league.target !== r.id && s.league.members.includes(r.id) && s.league.members.includes(p.id)) add(15, 'In one League');
  if (inLaw(s, b, a) || Object.values(s.chars).some(c => !c.died && c.spouse && c.dyn === r.dyn && s.chars[c.spouse]?.dyn === p.dyn)) add(16, 'Joined by marriage');
  if (!cause) out.push({ v: -18, text: 'No common enemy, no marriage: what would it be for?' });
  if (s.league?.members.includes(r.id) && s.league.target === p.id) out.push({ v: -25, text: 'Sworn to the League against you' });
  if (b.motive === 'safety') out.push({ v: 10, text: 'Wants a quiet border' });
  if (b.motive === 'crown') out.push({ v: -14, text: 'Would rather stand alone' });
  // A protector is welcome. A giant next door is what pacts are made against.
  const q = whole(s, p.id) / Math.max(200, whole(s, r.id));
  const n = Math.round(q < 0.8 ? (q - 0.8) * 20 : q < 1.5 ? (q - 0.8) * 12 : 8 - (q - 1.5) * (has(b, 'craven') ? 6 : 16));
  if (n) out.push({ v: clamp(n, -30, 8), text: q < 0.8 ? 'You look weak' : n > 0 ? 'You are worth having' : 'You are what they are afraid of' });
  const wars = raids(s, p);
  if (wars > 1) out.push({ v: -Math.min(40, 10 * (wars - 1)), text: `You began ${wars} wars in eight years` });
  const more = pactsOf(s, p.id).filter(x => x !== r.id).length;
  if (more) out.push({ v: -10 * more, text: more > 1 ? `You are sworn to ${more} others` : 'You are sworn to somebody else too' });
  return out;
}
/** Below this a pact is on its last legs. */
export const LAPSE = -5;
export const pactHolds = (s: State, r: Realm, p = me(s)) => sum(pactReasons(s, r, p));
/** Why there is no asking at all ('' = ask). */
export function pactBlock(s: State, r: Realm, p = me(s)): string {
  if (pact(s, p.id, r.id)) return 'Already sworn';
  if (crown(s, p.id) === crown(s, r.id)) return 'Under one crown already';
  if (p.liege) return 'Your crown speaks for you';
  if (r.liege) return `${s.realms[r.liege].name} speaks for them`;
  if (hostile(s, p.id, r.id)) return 'You are at war';
  if (pactsOf(s, p.id).length >= PACTS) return `You have ${PACTS} pacts already, and nobody believes in more`;
  if (pactsOf(s, r.id).length >= PACTS) return `They have ${PACTS} pacts already`;
  const foe = pactsOf(s, r.id).find(x => warBetween(s, x, p.id));
  return foe ? `Sworn to ${s.realms[foe].name}, who is at war with you` : '';
}
/** A vassal at war with a new friend of its crown comes home, and the other way round. */
export function calmTrees(s: State, a: number, b: number): void {
  for (const w of s.wars.slice()) {
    const one = (id: number) => (crown(s, id) === a ? 1 : crown(s, id) === b ? 2 : 0), x = one(w.att[0]), y = one(w.def[0]);
    if (x && y && x !== y) { const up = w.score >= 0; makePeace(s, w, up ? w.att[0] : w.def[0], up ? w.def[0] : w.att[0], noTerms()); continue; }
    for (const id of w.att.concat(w.def)) {
      const k = one(id), other = sideOf(w, id) === 1 ? w.def : w.att;
      if (k && s.realms[id].liege && other.some(o => one(o) === 3 - k)) quitWar(s, w, id);
    }
  }
}

/**
 * Does somebody's word keep r from attacking n? A pact between two crowns covers everyone under
 * them. A vassal also leaves alone whoever its crown guards, and whoever it was told to.
 */
export function offLimits(s: State, r: Realm, n: Realm): boolean {
  const a = crown(s, r.id), b = crown(s, n.id);
  if (a === b) return false;
  if (pact(s, a, b)) return true;
  return a !== r.id && (hasDeal(s, 'guard', a, n.id) || hasDeal(s, 'guard', a, b) || !!s.realms[a].spare?.some(x => x === b || x === n.id));
}

/** Sworn to both sides of a new war: which one they come for (0 = neither). They side with the attacked unless they like them far less. */
export const torn = (s: State, r: Realm, att: Realm, def: Realm): 1 | 0 | -1 => (opinion(s, ruler(s, r), ruler(s, def)) + 15 >= opinion(s, ruler(s, r), ruler(s, att)) && r.weary < 60 ? -1 : 0);

/**
 * Free realms next to both who can see that they are next: somebody much bigger than them starts
 * the second war of conquest in a few years. They may come to the victim's help without any pact.
 */
export function fearful(s: State, att: Realm, def: Realm): Realm[] {
  if (crown(s, att.id) !== att.id) return [];
  return [...new Set(neighbours(s, def.id).map(x => crown(s, x)))].map(id => s.realms[id]).filter(r => r?.alive && !r.reaver && r.id !== att.id && r.id !== crown(s, def.id) && r.id !== s.player && !pact(s, r.id, att.id)
    && neighbours(s, att.id).some(x => crown(s, x) === r.id) && r.weary < 30 && !enemiesOf(s, r.id).length && whole(s, att.id) > 1.2 * whole(s, r.id) && opinion(s, ruler(s, r), ruler(s, def)) > -10 && opinion(s, ruler(s, r), ruler(s, att)) < 25);
}

/** Everybody next to the victim takes note when somebody bigger than them starts yet another war. */
export function takeNote(s: State, att: Realm, def: Realm): void {
  const n = raids(s, att);
  if (n < 2) return;
  const p = whole(s, att.id);
  for (const id of new Set(neighbours(s, def.id).map(x => crown(s, x)))) {
    const r = s.realms[id];
    if (!r?.alive || r.reaver || id === crown(s, att.id) || id === crown(s, def.id) || p < whole(s, id) * 1.2 || opinion(s, ruler(s, r), ruler(s, def)) < -20) continue;
    remember(s, ruler(s, r), ruler(s, att), -6 * Math.min(3, n - 1), 'Takes our neighbours one at a time', 6);
  }
}

// ---- Calling a vassal off ------------------------------------------------------------------------

/** Wars this vassal began, with its crown not in them. */
export const ownWars = (s: State, v: Realm) => s.wars.filter(w => w.att[0] === v.id && !sideOf(w, v.liege));
export function callOff(s: State, v: Realm): number {
  const list = ownWars(s, v), top = s.realms[v.liege];
  for (const w of list) makePeace(s, w, w.score >= 0 ? w.att[0] : w.def[0], w.score >= 0 ? w.def[0] : w.att[0], noTerms());
  if (list.length) {
    remember(s, ruler(s, v), ruler(s, top), -14, 'Called me off a war of mine', 8);
    log(s, 'war', `At the word of ${top.name}, ${v.name} breaks off its war.`, top.id === s.player);
  }
  return list.length;
}
/** Tell your vassals to leave a realm alone, or that they may do as they like. */
export function toggleSpare(s: State, n: number): boolean {
  const p = me(s), on = !p.spare?.includes(n);
  p.spare = on ? [...(p.spare ?? []), n] : p.spare!.filter(x => x !== n);
  return on;
}
