// Vassals: realms of their own under somebody's crown. They keep their name, colour, fleet and
// lords, build and scheme as they like, and owe what their oath says. The oath can be changed,
// and a vassal who has had enough of it leaves, with or without a war.

import {
  COVER, YEAR, allied, chance, clamp, crown, rank, serves, under, enemiesOf, fullName, has, held, log, me, near, neighbours, nearest, points, queueEvent, realmPower, ruler, vassals,
  type Fleet, type Oath, type Realm, type State,
} from './core.ts';
import { split, type Offer } from './actions.ts';
import { orderFleet } from './economy.ts';
import { reasons, remember, sum, type Reason } from './people.ts';
import { charter, crownReach, dues, leaveBloc, overReach } from './compact.ts';
import { RESPECT, level, shake } from './law.ts';
import { ANGER } from './order.ts';
import { give, quitWar, secede, sideOf, startWar } from './war.ts';
import { closeness, isHead, realmCult } from './culture.ts';

/** Share of everything a vassal produces that goes to the crown. */
export const TRIBUTE = [0.12, 0.26, 0.42];
export const newOath = (since: number): Oath => ({ tax: 1, duty: 2, wars: false, plot: 0, asked: 0, since, merge: -1, dues: TRIBUTE[1] });

/** How deep a tree of oaths goes: a crown, its vassals, and theirs. */
export const DEEPEST = 2;
/** Vassals this realm may hold. A free crown can overreach, a vassal cannot, and the lowest tier holds none. */
export function holdMax(s: State, r: Realm): number {
  const k = rank(s, r.id);
  return k === 0 ? crownReach(s, r) : k >= DEEPEST ? 0 : [1, 2, 2, 3, 4][level(s.realms[crown(s, r.id)])] ?? 1;
}
export const roomUnder = (s: State, r: Realm) => rank(s, r.id) === 0 || vassals(s, r.id).length < holdMax(s, r);
/** Who really receives an oath sworn to this realm: itself if it may hold one more, else its liege. */
export function taker(s: State, to: Realm): Realm { let t = to; while (t.liege && !roomUnder(s, t)) t = s.realms[t.liege]; return t; }

/** Sworn to somebody who is sworn himself: whoever no longer fits moves up a step or goes free, the least loyal first. */
function trim(s: State, v: Realm, top: Realm): void {
  const own = vassals(s, v.id).map(x => ({ x, q: fealty(s, x) })).sort((a, b) => b.q - a.q);
  own.forEach(({ x, q }, i) => {
    if (i >= holdMax(s, v)) {
      if (q < 10 || !roomUnder(s, top)) {
        unbind(x);
        log(s, 'realm', `${x.name} stops listening to ${v.name}, who has a master now. It is a free realm.`, crown(s, top.id) === s.player || v.id === s.player);
        return;
      }
      x.liege = top.id; x.oath = newOath(s.day);
    }
    trim(s, x, s.realms[x.liege]);
  });
}

/** v swears to a realm. Its own vassals stay with it as far as its new place allows. */
export function bind(s: State, v: Realm, to: Realm): void {
  const top = taker(s, to);
  if (v === top || !top?.alive || serves(s, top.id, v.id)) return;
  v.liege = top.id; v.oath = newOath(s.day); v.tributeTo = 0; v.bloc = null;
  trim(s, v, top);
  if (top.id !== s.player || s.autopilot) v.oath.wars = true;
  // The crown speaks for them now: pacts of their own are over.
  s.pacts = s.pacts.filter(p => crown(s, p[0]) !== crown(s, p[1]) && !p.includes(v.id));
  if (s.deals) s.deals = s.deals.filter(d => crown(s, d.a) !== crown(s, d.b));
  // Nobody under one crown fights each other.
  for (const w of s.wars.slice()) for (const x of under(s, crown(s, top.id))) {
    const mine = sideOf(w, x.id);
    if (mine && (mine === 1 ? w.def : w.att).some(m => crown(s, m) === crown(s, top.id))) quitWar(s, w, x.id);
  }
  for (const y of s.systems) if (y.occ && crown(s, y.occ) === crown(s, y.owner)) y.occ = 0;
  if (s.league) {
    s.league.members = s.league.members.filter(m => m !== v.id);
    if (s.league.target === v.id) s.league = null;
  }
}
export function unbind(v: Realm): void { v.liege = 0; v.oath = null; }

/** Vassals of the same crown who could take this one under them: next door, stronger, with an oath to spare. */
export const patrons = (s: State, v: Realm): Realm[] => vassals(s, v.liege).filter(x => x !== v && !vassals(s, v.id).length && roomUnder(s, x) && neighbours(s, v.id).includes(x.id) && realmPower(s, x.id) >= realmPower(s, v.id) * 0.8 && x.oath!.merge < 0 && v.oath!.merge < 0);
/** The crown hands an oath down: v answers to another vassal from now on, and frees a place at the top. */
export function place(s: State, v: Realm, to: Realm): void {
  const top = s.realms[v.liege], boss = ruler(s, top);
  leaveBloc(s, top, v.id);
  bind(s, v, to);
  remember(s, ruler(s, to), boss, 18, `Put ${v.name} under us`, 14);
  remember(s, ruler(s, v), boss, -12, 'Handed me to somebody else', 8);
  log(s, 'realm', `${top.name} puts ${v.name} under ${to.name}.`, top.id === s.player);
}

/** A whole house bends the knee and keeps what it has. */
export function submit(s: State, r: Realm, to: Realm, willing: boolean): void {
  const top = taker(s, to), b = ruler(s, r);
  bind(s, r, to);
  if (!r.liege) return;
  if (willing) remember(s, b, ruler(s, top), 25, 'Took us in when we stood alone', 15);
  else remember(s, b, ruler(s, top), -22, 'Made me kneel', 14);
  top.renown += 8;
  log(s, 'realm', willing ? `${r.name} swears itself to ${top.name} and becomes its vassal.` : `${fullName(s, b)} kneels. ${r.name} is a vassal of ${top.name} now.`, top.id === s.player);
}

/** One of your lords becomes a realm of their own under your crown, worlds and all. */
export function makeVassal(s: State, id: number): Realm | null {
  const r = me(s), c = s.chars[id];
  for (const f of s.fleets) if (f.cmd === id) f.cmd = 0;
  for (const p of Object.keys(r.council) as (keyof Realm['council'])[]) if (r.council[p] === id) r.council[p] = 0;
  if (r.heir === id) r.heir = 0;
  const v = secede(s, r, [id], false, true);
  if (!v) return null;
  bind(s, v, r);
  remember(s, c, ruler(s, r), 30, 'Made us a house in our own right', 25, true);
  return v;
}
/** Hand one of your own worlds to a vassal. */
export function cede(s: State, sys: number, v: Realm): void {
  const y = s.systems[sys], plan = y.plan;
  give(s, sys, v.id, ANGER.given);
  y.plan = plan;
  remember(s, ruler(s, v), ruler(s, me(s)), 20, `Gave us ${y.name}`, 14);
  log(s, 'realm', `${y.name} passes to your vassal ${v.name}.`, true);
}

// ---- What they think of it -----------------------------------------------------------------------

/** Why a vassal stays, or will not much longer. */
export function oathReasons(s: State, v: Realm): Reason[] {
  const top = s.realms[v.liege], o = v.oath!, c = ruler(s, v), out = reasons(s, c, ruler(s, top));
  const hot = has(c, 'proud') || has(c, 'ambitious') || has(c, 'bold');
  if (o.tax === 0) out.push({ v: has(c, 'greedy') ? 18 : 10, text: 'Light tribute' });
  else out.push({ v: o.tax === 1 ? -4 : has(c, 'greedy') ? -30 : -20, text: o.tax === 1 ? 'Pays tribute' : 'Heavy tribute' });
  if (o.duty !== 1) out.push({ v: o.duty ? -7 : 8, text: o.duty ? 'Has to fight in every war of the crown' : 'Left out of the wars of the crown' });
  out.push(o.wars ? { v: hot ? 10 : 4, text: 'Free to pick their own fights' } : { v: hot ? -12 : -3, text: 'Not allowed wars of their own' });
  const near2 = closeness(realmCult(s, v), realmCult(s, top));
  if (near2 === 2 && isHead(s, top)) out.push({ v: 8, text: 'You are the head of our people' });
  else if (!near2) out.push({ v: -8, text: 'You are not one of us' });
  if (has(c, 'ambitious')) out.push({ v: -12, text: 'Ambitious' });
  if (has(c, 'content')) out.push({ v: 14, text: 'Content' });
  const q = realmPower(s, v.id) / Math.max(200, realmPower(s, top.id));
  if (q > 0.5) out.push({ v: -Math.round(clamp((q - 0.4) * 45, 5, 50)), text: 'Strong enough to stand alone' });
  else if (q < 0.2) out.push({ v: 8, text: 'Would be alone without you' });
  const over = overReach(s, top);
  if (over) out.push({ v: -Math.min(48, over * 12), text: 'More oaths than the crown can keep' });
  if (o.merge >= 0) out.push({ v: has(c, 'content') || has(c, 'humble') ? -4 : -12, text: 'Being drawn into the realm' });
  else if ((s.told[`swallow${top.id}`] ?? 0) > s.day) out.push({ v: hot ? -14 : -8, text: 'Saw another vassal swallowed' });
  const l = level(s.realms[crown(s, top.id)]);
  if (l) out.push({ v: l * RESPECT, text: 'Respects the institutions' });
  const years = Math.floor((s.day - o.since) / YEAR);
  if (years >= 4) out.push({ v: Math.min(10, Math.floor(years / 4) * 2), text: `Sworn for ${years} years` });
  if (vassals(s, v.id).length) out.push({ v: 6, text: 'Holds vassals of their own' });
  if (charter(s, top.id) > 0) out.push({ v: 10, text: 'The charter protects us' });
  if (top.bloc?.members.includes(v.id)) out.push({ v: -6, text: 'Sworn to the other vassals too' });
  const lands = held(s, v.id).map(y => y.id);
  if (s.fleets.some(f => f.realm === top.id && !f.levy && !f.rout && nearest(s, f.sys, lands) <= COVER)) out.push({ v: 8, text: 'Your fleet is close by' });
  else if (lands.some(y => near(s, y).some(k => { const p = s.systems[k].owner; return p > 0 && !s.realms[p].reaver && p !== v.id && !allied(s, p, v.id); }))) out.push({ v: -8, text: 'Holds the border without your help' });
  if (v.weary > 35) out.push({ v: -Math.round((v.weary - 25) / 3), text: 'Tired of war' });
  if (s.day - top.reign < 5 * YEAR && top.born !== top.reign) out.push({ v: -10, text: 'You are new to the chair' });
  return out;
}
export const fealty = (s: State, v: Realm) => clamp(sum(oathReasons(s, v)), -100, 100);

/** Does this vassal come when the crown is at war? */
export function answers(s: State, v: Realm, attacked: boolean): boolean {
  if (!v.oath || v.oath.duty < (attacked ? 1 : 2)) return false;
  if (fealty(s, v) >= -20) return true;
  if (v.liege === s.player) log(s, 'war', `${v.name} does not answer your call.`, true);
  return false;
}

export type Wish = 'tax' | 'wars' | 'duty' | 'gift';
export const WISH: Record<Wish, string> = { tax: 'lower tribute', wars: 'the right to wage wars of their own', duty: 'fewer wars to fight for you', gift: '80 credits to put things right' };
export function vassalWish(s: State, v: Realm): Wish {
  const o = v.oath!, c = ruler(s, v);
  if (!o.wars && (has(c, 'proud') || has(c, 'ambitious') || has(c, 'bold'))) return 'wars';
  return o.tax > 0 ? 'tax' : o.duty === 2 ? 'duty' : !o.wars ? 'wars' : 'gift';
}
export function easeOath(s: State, v: Realm, w: Wish): void {
  const o = v.oath!, top = s.realms[v.liege];
  if (w === 'tax') o.tax = Math.max(0, o.tax - 1);
  else if (w === 'wars') o.wars = true;
  else if (w === 'duty') o.duty = Math.max(0, o.duty - 1);
  else { top.credits -= 80; v.credits += 80; }
  remember(s, ruler(s, v), ruler(s, top), 20, 'Listened when we spoke up', 8);
  o.plot = Math.min(o.plot, 10); o.asked = s.day; o.dues = dues(s, v);
}
/** Out from under the crown. */
export function breakAway(s: State, v: Realm, fight: boolean): void {
  const top = s.realms[v.liege];
  if (!top) return;
  leaveBloc(s, top, v.id);
  shake(s, s.realms[crown(s, top.id)], fight ? 35 : 15);
  unbind(v);
  log(s, 'realm', `${v.name} no longer answers to ${top.name}${fight ? ', and says so with guns' : ''}.`, top.id === s.player);
  if (fight) startWar(s, v.id, top.id, { kind: 'freedom' });
}

/** Monthly: an unhappy vassal works its way towards the door. */
export function vassalTick(s: State, v: Realm): void {
  const top = s.realms[v.liege], o = v.oath;
  if (!top?.alive || !o) { unbind(v); return; }
  const c = ruler(s, v), q = fealty(s, v);
  const mult = (has(c, 'sly') ? 1.3 : 1) * (has(c, 'honest') ? 0.7 : 1) * (has(c, 'ambitious') ? 1.3 : 1);
  o.plot = clamp(o.plot + (q < 0 ? (3 - q / 7) * mult * (1 - 0.1 * level(s.realms[crown(s, v.id)])) : -7), 0, 100);
  if (o.plot < 100) return;
  // Nobody rises alone against a rested giant.
  if (realmPower(s, v.id) < realmPower(s, top.id) * 0.25 && !enemiesOf(s, top.id).length && !has(c, 'bold')) { o.plot = 88; return; }
  if (top.id === s.player && !s.autopilot) {
    if (o.asked && s.day - o.asked < 2 * YEAR) breakAway(s, v, true);
    else if (!s.events.some(e => e.kind === 'oath')) { o.asked = s.day; o.plot = 70; queueEvent(s, 'oath', { realm: v.id, wish: vassalWish(s, v) }); }
    return;
  }
  const b = ruler(s, top), soft = 0.4 + (has(b, 'kind') ? 0.15 : 0) + (has(b, 'craven') ? 0.2 : 0) - (has(b, 'proud') ? 0.2 : 0);
  if (s.day - o.asked > 4 * YEAR && chance(s, soft)) easeOath(s, v, vassalWish(s, v));
  else breakAway(s, v, !chance(s, 0.35));
}

// ---- What the player can ask of them -------------------------------------------------------------------

export function setOath(s: State, v: Realm, k: 'tax' | 'duty' | 'wars', n: number): void {
  const o = v.oath!;
  const was = k === 'wars' ? Number(!o.wars) : o[k], now = k === 'wars' ? Number(!n) : n;
  if (k === 'wars') o.wars = !!n; else o[k] = n;
  o.dues = dues(s, v);
  if (now > was) shake(s, me(s), 6);
  if (now > was) remember(s, ruler(s, v), ruler(s, me(s)), -10, 'Tightened our oath', 6);
}
const biggest = (s: State, v: Realm): Fleet | undefined => s.fleets.filter(f => f.realm === v.id && !f.levy && !f.rout && !f.fort && !(f.path.length && f.t > 0) && f.wings.reduce((a, b) => a + b, 0) >= 2).sort((a, b) => points(b.ships) - points(a.ships))[0];
export function shipsOffer(s: State, v: Realm): Offer {
  const out: Reason[] = [{ v: Math.round(fealty(s, v) * 0.6), text: 'Their loyalty' }, { v: -14, text: 'They paid for those ships' }];
  if (me(s).peak > 500 && realmPower(s, s.player) < me(s).peak * 0.5) out.push({ v: 14, text: 'They know what you have lost' });
  if (enemiesOf(s, v.id).length) out.push({ v: -12, text: 'At war themselves' });
  const wait = (s.told[`ships${v.id}`] ?? 0) - s.day;
  const block = wait > 0 ? `They sent ships lately. Ask again in ${Math.ceil(wait / 10)} months.` : !biggest(s, v) ? 'They have no fleet to share' : '';
  return { ok: !block && sum(out) >= 0, reasons: out, block };
}
/** About a third of their largest fleet flies to you and stays. */
export function sendShips(s: State, v: Realm): Fleet | null {
  const f = biggest(s, v);
  if (!f) return null;
  const take = f.wings.map(w => Math.floor(w / 3));
  if (!take.some(Boolean)) take[f.wings.findIndex(w => w > 0)] = 1;
  const g = split(s, f, take);
  if (!g) return null;
  g.realm = s.player; g.cmd = 0; g.path = []; g.t = 0;
  g.name = `${v.name.replace(/^House /, '')} Contingent`;
  orderFleet(s, g, me(s).seat);
  s.told[`ships${v.id}`] = s.day + 3 * YEAR;
  remember(s, ruler(s, v), ruler(s, me(s)), -8, 'Asked for our ships', 5);
  log(s, 'war', `${v.name} sends you ships, ${Math.round(points(g.ships))} strength. They are on their way.`, true);
  return g;
}
export function letGo(s: State, v: Realm): void {
  leaveBloc(s, me(s), v.id);
  unbind(v);
  remember(s, ruler(s, v), ruler(s, me(s)), 25, 'Released us from our oath', 20, true);
  log(s, 'realm', `You release ${v.name} from its oath. It is a free realm now.`, true);
}
