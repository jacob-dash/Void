// Claimants: people who were born to a chair somebody else sits in. They run, somebody takes them
// in, and whoever does has a reason for war and a friendly face to put on that throne.

import {
  YEAR, adult, alive, chance, clamp, fullName, has, isLord, isRuler, log, me, neighbours, queueEvent, realmList, ruler,
  type Char, type Goal, type Realm, type State,
} from './core.ts';
import { children, kin, opinion, remember, type Reason } from './people.ts';
import type { Offer } from './actions.ts';

export function giveClaim(c: Char, realm: number, day: number, why: string, strong: boolean): void {
  const old = c.claims?.find(x => x.realm === realm);
  if (old) { if (strong && !old.strong) { old.strong = true; old.why = why; } return; }
  c.claims = [...(c.claims ?? []), { realm, why, day, strong }];
}
export const claimOn = (c: Char | undefined, realm: number) => c?.claims?.find(x => x.realm === realm);
/** Everyone alive with a claim on this chair who does not sit in one, the best first. */
export const claimants = (s: State, realm: number): Char[] => Object.values(s.chars).filter(c => !c.died && !!claimOn(c, realm) && !isRuler(s, c))
  .sort((a, b) => Number(claimOn(b, realm)!.strong) - Number(claimOn(a, realm)!.strong) || a.born - b.born);
export interface Hosted { c: Char; realm: Realm; strong: boolean; why: string }
/** Claims somebody at this court (or in its cells) could press right now. */
export function hosted(s: State, host: number): Hosted[] {
  const out: Hosted[] = [];
  for (const k in s.chars) {
    const c = s.chars[k];
    if (!c.claims?.length || c.died || (c.heldBy ? c.heldBy !== host : c.realm !== host) || !adult(s, c) || isRuler(s, c) || isLord(s, c)) continue;
    for (const x of c.claims) { const r = s.realms[x.realm]; if (r?.alive && r.id !== host) out.push({ c, realm: r, strong: x.strong, why: x.why }); }
  }
  return out;
}

/** After a succession: who else had a right to it. */
export function passedBy(s: State, r: Realm, dead: Char, next: Char): void {
  const kids = children(s, dead).filter(c => !c.died && c.id !== next.id).sort((a, b) => a.born - b.born), ownKid = next.father === dead.id || next.mother === dead.id;
  const first = kids[0];
  if (first) giveClaim(first, r.id, s.day, `${first.fem ? 'Daughter' : 'Son'} of ${dead.name}, who ruled before ${next.name}`, !ownKid || first.born < next.born);
  const sib = Object.values(s.chars).filter(c => !c.died && c.id !== next.id && c.dyn === dead.dyn && !kids.includes(c) && kin(c, dead) && adult(s, c)).sort((a, b) => a.born - b.born)[0];
  if (sib) giveClaim(sib, r.id, s.day, `${sib.fem ? 'Sister' : 'Brother'} of ${dead.name}, who ruled before ${next.name}`, false);
}
/** After somebody was thrown out of their chair. */
export function thrownOut(s: State, r: Realm, old: Char): void {
  giveClaim(old, r.id, s.day, `Ruled ${r.name} until the chair was taken away`, true);
  const heir = children(s, old).filter(c => !c.died && c.id !== r.ruler).sort((a, b) => a.born - b.born)[0];
  if (heir) giveClaim(heir, r.id, s.day, `${heir.fem ? 'Daughter' : 'Son'} of ${old.name}, the last rightful ruler`, true);
}

// ---- Taking them in ---------------------------------------------------------------------------

export const SHELTER = 30;
export function shelterOffer(s: State, c: Char, realm: number): Offer {
  const boss = ruler(s, me(s)), r = s.realms[realm], now = s.realms[c.realm], lord = now?.alive ? ruler(s, now) : undefined, out: Reason[] = [];
  const a = Math.round(opinion(s, c, boss) * 0.5);
  if (a) out.push({ v: a, text: 'What they think of you' });
  out.push({ v: 14, text: 'Somebody takes their claim seriously' });
  if (claimOn(c, realm)?.strong) out.push({ v: 8, text: 'Feels robbed' });
  if (lord && lord.id !== c.id) { const b = -Math.round(opinion(s, c, lord) * 0.4); if (b) out.push({ v: b, text: `What they think of ${lord.name}` }); }
  if (has(c, 'ambitious')) out.push({ v: 14, text: 'Ambitious' });
  if (has(c, 'content')) out.push({ v: -16, text: 'Content' });
  if (has(c, 'honest')) out.push({ v: -6, text: 'Keeps their word' });
  out.push({ v: -12, text: 'Leaving everything behind' });
  const block = c.realm === s.player ? 'Lives at your court' : c.heldBy ? 'Held prisoner' : isRuler(s, c) ? 'Rules a realm' : isLord(s, c) ? 'Holds lands of their own' : !adult(s, c) ? 'Still a child' : !r?.alive ? 'That realm is gone' : me(s).credits < SHELTER ? `Needs ${SHELTER} credits` : '';
  return { ok: !block && out.reduce((n, x) => n + x.v, 0) >= 0, reasons: out, block };
}
/** They move to a new court with their partner and small children. */
export function moveTo(s: State, c: Char, host: Realm): void {
  const from = c.realm, r0 = s.realms[from];
  const party = [c, s.chars[c.spouse], ...children(s, c).filter(k => !adult(s, k))].filter(x => x && !x.died && x.realm === from && !isLord(s, x) && !isRuler(s, x));
  for (const x of party) {
    for (const f of s.fleets) if (f.cmd === x.id) f.cmd = 0;
    if (r0) { for (const p of Object.keys(r0.council) as (keyof Realm['council'])[]) if (r0.council[p] === x.id) r0.council[p] = 0; if (r0.heir === x.id) r0.heir = 0; }
    x.realm = host.id; x.mentor = 0;
  }
  const boss = ruler(s, host);
  remember(s, c, boss, 26, 'Took me in when I had nothing', 20);
  for (const x of c.claims ?? []) { const r = s.realms[x.realm]; if (r?.alive && r.id !== host.id) remember(s, ruler(s, r), boss, x.strong ? -16 : -9, `Shelters ${c.name}, who wants my chair`, 8); }
  log(s, 'world', `${fullName(s, c)} finds shelter with ${host.name}.`, host.id === s.player || from === s.player);
}
export function shelter(s: State, c: Char): void { me(s).credits -= SHELTER; moveTo(s, c, me(s)); }

/** Now and then one of them packs in the night. */
export function exileTick(s: State): void {
  for (const r of realmList(s)) {
    if (!chance(s, 0.12)) continue;
    const boss = ruler(s, r);
    const c = claimants(s, r.id).find(x => x.realm === r.id && adult(s, x) && !x.heldBy && !isLord(s, x) && x.spouse !== r.ruler && (claimOn(x, r.id)!.strong || has(x, 'ambitious') || opinion(s, x, boss) < 0) && opinion(s, x, boss) < 45);
    if (!c) continue;
    const v = (h: Realm) => opinion(s, c, ruler(s, h)) * 0.5 - opinion(s, ruler(s, h), boss) * 0.6;
    const host = neighbours(s, r.id).map(id => s.realms[id]).filter(h => h?.alive && h.id !== r.liege && h.liege !== r.id).sort((a, b) => v(b) - v(a))[0];
    if (!host || v(host) < -12) continue;
    if (host.id !== s.player || s.autopilot) moveTo(s, c, host);
    else if ((s.told.exile ?? 0) < s.day) { s.told.exile = s.day + 3 * YEAR; queueEvent(s, 'exile', { who: c.id, realm: r.id }); }
  }
}

// ---- What they promise ------------------------------------------------------------------------------

export const PROMISE = [
  { name: 'Client state', text: 'Light tribute, ships only when you are attacked, wars of their own.', tax: 0, duty: 1, wars: true },
  { name: 'Full vassal', text: 'Fair tribute, and ships in every war of yours.', tax: 1, duty: 2, wars: false },
];
/** Would they swear that, in return for a throne? */
export function promiseOffer(s: State, c: Char, host: Realm, full: number): Offer {
  const out: Reason[] = [{ v: 20, text: 'You give them a throne' }, { v: Math.round(opinion(s, c, ruler(s, host)) * 0.5), text: 'What they think of you' }];
  if (full) out.push({ v: -22, text: 'A full oath' });
  if (has(c, 'proud')) out.push({ v: -12, text: 'Proud' });
  if (has(c, 'ambitious')) out.push({ v: -8, text: 'Ambitious' });
  if (has(c, 'humble') || has(c, 'content')) out.push({ v: 8, text: 'Asks for little' });
  return { ok: out.reduce((n, x) => n + x.v, 0) >= 0, reasons: out, block: '' };
}
export const bestPromise = (s: State, c: Char, host: Realm) => (promiseOffer(s, c, host, 1).ok ? 1 : 0);
/** What it costs at the table to put this person in that chair. A right to it makes it cheap. */
export function throneCost(s: State, goal: Goal, realm: number, id: number): number {
  const x = claimOn(s.chars[id], realm);
  return x ? clamp((x.strong ? 18 : 24) - (goal.kind === 'throne' && goal.who === id ? 6 : 0), 8, 36) : 36;
}
/** The person a war is fought for, if they can still take the chair. */
export function candidate(s: State, g: Goal): Char | undefined {
  const c = g.kind === 'throne' ? s.chars[g.who] : undefined;
  return alive(c) && !isRuler(s, c) && !isLord(s, c) && adult(s, c) ? c : undefined;
}
