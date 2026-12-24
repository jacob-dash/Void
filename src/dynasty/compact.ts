// What happens above the single oath: how many vassals a crown can hold, how a vassal becomes
// part of the realm for good, and what vassals do about it together. A strong vassal pays less
// and is listened to, a weak one is swallowed, so they arm, and they find each other.

import {
  YEAR, alive, chance, clamp, crown, enemiesOf, governed, has, held, log, near, points, queueEvent, reachOf, realmPower, ruler, seated, vassals, warBetween,
  type Bloc, type Realm, type State,
} from './core.ts';
import { inLaw, opinion, remember } from './people.ts';
import { lawTick, level, shake } from './law.ts';
import { TRIBUTE, holdMax, patrons, place, fealty, unbind } from './vassals.ts';
import { joinWar, kneel, startWar } from './war.ts';

// ---- How far a crown reaches -----------------------------------------------------------------

/** Oaths a crown can keep: what makes this grow is a realm of your own, not more oaths. */
export function crownReach(s: State, r: Realm): number {
  return 2 + Math.floor((ruler(s, r)?.skills.charm ?? 4) / 5) + Math.floor(held(s, r.id).length / 5) + (seated(s, r, 'envoy') ? 1 : 0) + Math.floor((r.law?.level ?? 0) / 2);
}
export const overReach = (s: State, r: Realm) => r.liege ? 0 : Math.max(0, vassals(s, r.id).length - crownReach(s, r));
/** A vassal's own strength against the crown's. From about a third up they are hard to press. */
export const standing = (s: State, v: Realm) => realmPower(s, v.id) / Math.max(250, realmPower(s, v.liege));
/** The share of what a vassal makes that really arrives. */
export const dues = (s: State, v: Realm) => TRIBUTE[v.oath!.tax] * (1 - clamp((standing(s, v) - 0.35) * 0.8, 0, 0.6)) * Math.max(0.4, 1 - 0.1 * overReach(s, s.realms[v.liege])) * (1 + 0.05 * level(s.realms[crown(s, v.id)]));

// ---- Drawing a vassal into the realm ------------------------------------------------------------

/** Credits every 30 days. */
export const mergeCost = (s: State, v: Realm) => 10 + 8 * held(s, v.id).length;
export const merging = (s: State, r: Realm) => vassals(s, r.id).filter(v => v.oath!.merge >= 0);
export const charter = (s: State, r: number) => (s.told[`charter${r}`] ?? 0) - s.day;
/** Percent every 30 days, a quarter of a year. Good stewards, family ties and real loyalty make it go faster. */
export function mergeRate(s: State, v: Realm): number {
  const top = s.realms[v.liege], q = fealty(s, v);
  if (q < 0) return 0;
  return (2.4 + 0.17 * (seated(s, top, 'steward')?.skills.steward ?? 0) + (v.dyn === top.dyn || inLaw(s, ruler(s, v), ruler(s, top)) ? 1.2 : 0) + q / 60 + (held(s, v.id).length === 1 ? 1.2 : 0)) / crowded(s, top);
}
/** More governed worlds than anybody can keep an eye on: drawing in still more takes longer and longer. */
export const crowded = (s: State, top: Realm) => 1 + 0.2 * Math.max(0, governed(s, top.id) - reachOf(s, top));
/** How many vassals can be drawn in at once: a big realm swallows faster. */
export const mergeRoom = (s: State, r: Realm) => 1 + ((seated(s, r, 'steward')?.skills.steward ?? 0) >= 8 ? 1 : 0) + Math.floor(held(s, r.id).length / 12);
export function mergeBlock(s: State, v: Realm): string {
  const top = s.realms[v.liege], o = v.oath;
  if (!top || !o) return 'Not a vassal';
  if (o.merge >= 0) return 'Already under way';
  const wait = 2 * YEAR - (s.day - o.since);
  if (charter(s, top.id) > 0) return `You signed a charter: not for ${Math.ceil(charter(s, top.id) / YEAR)} more years`;
  if (wait > 0) return `Sworn too short a time. Wait ${Math.ceil(wait / 10)} months`;
  if (merging(s, top).length >= mergeRoom(s, top)) return `${mergeRoom(s, top)} at a time. A steward of 8 allows one more, and so do every 12 worlds of your own`;
  if (top.bloc?.members.includes(v.id)) return `Stands with the others in the ${blocName(s, top)}`;
  if (!held(s, v.id).some(y => near(s, y.id).some(n => s.systems[n].owner === top.id))) return 'No world of theirs touches your own land';
  if (held(s, v.id).some(y => y.occ)) return 'Free their occupied worlds first';
  return fealty(s, v) < 10 ? 'Not loyal enough (needs 10)' : '';
}
export function startMerge(s: State, v: Realm): string {
  const no = mergeBlock(s, v), top = s.realms[v.liege];
  if (no) return no;
  v.oath!.merge = 0;
  log(s, 'realm', `${top.name} begins to draw ${v.name} into the realm. The other vassals are watching.`, top.id === s.player);
  return '';
}
function mergeTick(s: State, v: Realm): void {
  const top = s.realms[v.liege], o = v.oath!;
  if (o.merge < 0) return;
  const cost = mergeCost(s, v), rate = mergeRate(s, v);
  if (rate <= 0 || top.credits < cost) return;
  top.credits -= cost;
  o.merge += enemiesOf(s, v.id).length ? rate / 2 : rate;
  if (o.merge < 100) return;
  // Their best fleet enters the crown's service; the rest becomes the family's guard.
  const best = s.fleets.filter(f => f.realm === v.id && !f.levy && !f.fort && !f.rout).sort((a, b) => points(b.ships) - points(a.ships))[0], c = ruler(s, v), n = held(s, v.id).length;
  if (best) { best.realm = top.id; best.cmd = 0; best.post = -1; best.name = `${v.name.replace(/^House /, '').replace(/ of .*/, '')} Fleet`; }
  kneel(s, v, top, true);
  s.told[`swallow${top.id}`] = s.day + 6 * YEAR;
  log(s, 'realm', `${c.name}'s ${n} world${n > 1 ? 's are' : ' is'} part of ${top.name} now, for good.`, top.id === s.player);
}

// ---- Vassals finding each other --------------------------------------------------------------------

export const blocName = (s: State, r: Realm) => `${s.systems[s.realms[r.bloc!.leader]?.seat]?.name ?? ''} Compact`;
/** How much a vassal wants company. Above JOIN they look for it. */
export const JOIN = 20;
export function pull(s: State, v: Realm): number {
  const top = s.realms[v.liege], c = ruler(s, v), hot = has(c, 'proud') || has(c, 'ambitious') || c.motive === 'crown';
  let n = 8 - fealty(s, v) * 0.45 + (hot ? 10 : 0) + (has(c, 'sly') ? 5 : 0) - (has(c, 'content') ? 15 : 0) - (has(c, 'honest') ? 8 : 0) + Math.min(32, overReach(s, top) * 8);
  if ((s.told[`swallow${top.id}`] ?? 0) > s.day || v.oath!.merge >= 0) n += 10;
  const own = vassals(s, top.id).reduce((k, x) => k + realmPower(s, x.id), 0);
  if (own > realmPower(s, top.id)) n += 9;
  const lead = top.bloc && s.realms[top.bloc.leader];
  if (lead && lead.id !== v.id && lead.alive) n += opinion(s, c, ruler(s, lead)) * 0.2;
  return n;
}
/** The compact's ships against everything the crown could still count on. */
export function blocRatio(s: State, r: Realm): number {
  const m = new Set(r.bloc?.members ?? []);
  let own = realmPower(s, r.id), theirs = 0;
  for (const v of vassals(s, r.id)) if (m.has(v.id)) theirs += realmPower(s, v.id); else own += realmPower(s, v.id) * 0.6;
  return theirs / Math.max(250, own);
}
function leaderOf(s: State, ids: number[]): number {
  const v = (id: number) => { const r = s.realms[id], c = ruler(s, r); return c.skills.charm + c.skills.guile + realmPower(s, id) / 300 + (has(c, 'ambitious') ? 3 : 0); };
  return ids.slice().sort((a, b) => v(b) - v(a) || a - b)[0];
}
export function leaveBloc(s: State, r: Realm, id: number): void {
  const b = r.bloc;
  if (!b) return;
  b.members = b.members.filter(m => m !== id);
  if (b.members.length < 2) { r.bloc = null; return; }
  if (!b.members.includes(b.leader)) b.leader = leaderOf(s, b.members);
}
/** Monthly, for every crown with vassals. */
export function crownTick(s: State, r: Realm, own: boolean): void {
  const vs = vassals(s, r.id);
  for (const v of vs) { v.oath!.dues = dues(s, v); mergeTick(s, v); }
  if (own) {
    aiMerge(s, r);
    // Too many oaths: the weakest is handed to a neighbour of its own kind.
    if (!r.liege && (overReach(s, r) || (vs.length > 2 && chance(s, 0.05)))) for (const v of vs.slice().sort((a, b) => realmPower(s, a.id) - realmPower(s, b.id))) { const p = v.liege === r.id ? patrons(s, v)[0] : undefined; if (p) { place(s, v, p); break; } }
  }
  if (!r.liege) { lawTick(s, r, own); blocTick(s, r, own); }
}
function aiMerge(s: State, r: Realm): void {
  if (merging(s, r).length >= mergeRoom(s, r) || r.credits < 90 || enemiesOf(s, r.id).length || !chance(s, has(ruler(s, r), 'patient') ? 0.12 : 0.07)) return;
  // A content vassal is worth more than its land. Drawn in only to make room, or when there is hardly a realm left.
  const full = vassals(s, r.id).length >= (r.liege ? holdMax(s, r) : crownReach(s, r));
  const v = vassals(s, r.id).filter(x => (full || held(s, x.id).length === 1) && !mergeBlock(s, x)).sort((a, b) => fealty(s, b) - fealty(s, a))[0];
  if (v) startMerge(s, v);
}
function blocTick(s: State, r: Realm, own: boolean): void {
  const vs = vassals(s, r.id), b = r.bloc;
  if (!b) {
    const list = vs.filter(v => pull(s, v) > JOIN && fealty(s, v) < 30);
    if (list.length < 2 || charter(s, r.id) > 0 || !chance(s, 0.15)) return;
    const ids = list.map(v => v.id);
    r.bloc = { leader: leaderOf(s, ids), members: ids, heat: 10, since: s.day, asked: 0 };
    log(s, 'realm', `${ruler(s, s.realms[r.bloc.leader]).name} brings the vassals of ${r.name} together: the ${blocName(s, r)}.`, r.id === s.player);
    if (!own) queueEvent(s, 'blocNew', { leader: r.bloc.leader });
    return;
  }
  for (const id of b.members.slice()) { const v = s.realms[id]; if (!v?.alive || v.liege !== r.id || pull(s, v) < 2) leaveBloc(s, r, id); if (!r.bloc) break; }
  if (!r.bloc) { log(s, 'realm', `The vassals of ${r.name} go their own ways again.`, r.id === s.player); return; }
  for (const v of vs) if (v.alive && !b.members.includes(v.id) && pull(s, v) > JOIN && fealty(s, v) < 30 && chance(s, 0.3)) b.members.push(v.id);
  const q = blocRatio(s, r);
  b.heat = clamp(b.heat + clamp((q - 0.4) * 13, -5, 8) + (enemiesOf(s, r.id).length ? 2 : 0) + Math.min(5, overReach(s, r)) - 0.8 * level(r), 0, 100);
  if (b.heat < 100) return;
  if (!own) {
    if (b.asked && s.day - b.asked < 2 * YEAR) riseUp(s, r);
    else if (!s.events.some(e => e.kind === 'blocAsk')) { b.asked = s.day; b.heat = 60; queueEvent(s, 'blocAsk', {}); }
    return;
  }
  const c = ruler(s, r), soft = 0.45 + (has(c, 'craven') ? 0.2 : 0) + (has(c, 'kind') ? 0.15 : 0) - (has(c, 'proud') ? 0.25 : 0) + (q > 1 ? 0.2 : 0);
  if (chance(s, soft)) grantCharter(s, r); else riseUp(s, r);
}
export const CHARTER_YEARS = 8;
/** Every member gets lighter dues and a free hand, and nobody is swallowed for a while. */
export function grantCharter(s: State, r: Realm): void {
  for (const id of r.bloc?.members ?? []) {
    const v = s.realms[id];
    if (!v?.oath) continue;
    v.oath.tax = 0; v.oath.duty = Math.min(1, v.oath.duty); v.oath.wars = true; v.oath.plot = 0; v.oath.merge = -1;
    remember(s, ruler(s, v), ruler(s, r), 18, 'Signed the charter', 8);
  }
  for (const v of vassals(s, r.id)) v.oath!.merge = -1;
  log(s, 'realm', `${r.name} signs a charter with its vassals.`, r.id === s.player);
  s.told[`charter${r.id}`] = s.day + CHARTER_YEARS * YEAR;
  r.bloc = null;
}
/** They know what is in your treasury. */
export const splitCost = (s: State, r: Realm) => (r.bloc ? Math.round((has(ruler(s, s.realms[r.bloc.leader]), 'greedy') ? 70 : 100) + realmPower(s, r.bloc.leader) * 0.05 + Math.max(0, r.credits) * 0.08) : 0);
/** Pay the one who holds it together to let go. */
export function splitBloc(s: State, r: Realm): void {
  const b = r.bloc, v = b && s.realms[b.leader];
  if (!b || !v) return;
  const n = splitCost(s, r);
  r.credits -= n; v.credits += n;
  remember(s, ruler(s, v), ruler(s, r), 34, 'Bought my friendship, and paid well', 10);
  for (const m of b.members) if (m !== v.id) remember(s, ruler(s, s.realms[m]), ruler(s, v), -30, 'Sold us to the crown', 15);
  log(s, 'realm', `${ruler(s, v).name} takes your credits and leaves the ${blocName(s, r)}.`, r.id === s.player);
  leaveBloc(s, r, v.id);
  if (r.bloc) r.bloc.heat = 25;
}
/** All of them at once, sworn to each other. */
export function riseUp(s: State, r: Realm): void {
  const b = r.bloc;
  if (!b) return;
  const ids = b.members.filter(id => s.realms[id]?.alive && s.realms[id].liege === r.id), lead = ids.includes(b.leader) ? b.leader : ids[0], name = blocName(s, r);
  r.bloc = null;
  if (!ids.length) return;
  shake(s, r, 50);
  for (const id of ids) unbind(s.realms[id]);
  for (const id of ids) for (const k of ids) if (id < k && !s.pacts.some(p => p.includes(id) && p.includes(k))) s.pacts.push([id, k]);
  log(s, 'realm', `The ${name} rises against ${r.name}: ${ids.map(id => s.realms[id].name).join(', ')}.`, true);
  const w = startWar(s, lead, r.id, { kind: 'freedom' });
  if (w) for (const id of ids) if (id !== lead && !warBetween(s, id, r.id)) joinWar(s, w, id, 1);
}
/** When a coalition marches, the unhappiest vassals of its target change sides. */
export function turnVassals(s: State, r: Realm): number[] {
  const out = vassals(s, r.id).filter(v => (r.bloc?.members.includes(v.id) ? fealty(s, v) < 5 : fealty(s, v) < -25) && alive(ruler(s, v)));
  for (const v of out) { leaveBloc(s, r, v.id); unbind(v); log(s, 'war', `${v.name} goes over to the coalition against ${r.name}.`, r.id === s.player || crown(s, s.player) === r.id); }
  return out.map(v => v.id);
}
export type { Bloc };
