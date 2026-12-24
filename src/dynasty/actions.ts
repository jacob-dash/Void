// Everything the player can ask of another person, with the reasoning shown
// before asking. Same rules the AI houses live by; no hidden rolls.

import {
  YEAR, allied, clamp, enemiesOf, fullName, has, held, hostile, isLord, isRuler, log, me, near, realmPower, ruler,
  POSTS, seatOf, seated, type Char, type Fleet, type Post, type Realm, type State,
} from './core.ts';
import { BASTION, DEPOT, HAULER, WORKS } from './economy.ts';
import { bestCommander, makeFleet } from './gen.ts';
import { kin, kill, makeChar, marry, newMinorDyn, opinion, remember, single, sum, type Reason } from './people.ts';
import { MODS, berths, canPlace } from './station.ts';
import { hostage, joinWar, kneel, release, sideOf } from './war.ts';

export interface Offer { ok: boolean; reasons: Reason[]; block: string }
const offer = (reasons: Reason[], need = 0, block = ''): Offer => {
  if (need) reasons.push({ v: -need, text: 'A lot to ask' });
  return { ok: !block && sum(reasons) >= 0, reasons, block };
};
const feel = (s: State, r: Realm, k = 0.5): Reason[] => {
  const v = Math.round(opinion(s, ruler(s, r), ruler(s, me(s))) * k);
  return v ? [{ v, text: 'What they think of you' }] : [];
};

export function pactOffer(s: State, r: Realm): Offer {
  const p = me(s), b = ruler(s, r), out = feel(s, r, 0.8);
  if (enemiesOf(s, r.id).some(e => enemiesOf(s, p.id).includes(e))) out.push({ v: 25, text: 'Fighting the same enemy' });
  if (s.league && s.league.target !== p.id && s.league.target !== r.id) out.push({ v: 10, text: 'Everyone needs friends just now' });
  if (s.league?.members.includes(r.id) && s.league.target === p.id) out.push({ v: -25, text: 'Sworn to the League against you' });
  if (b.motive === 'safety') out.push({ v: 14, text: 'Wants a quiet border' });
  if (b.motive === 'crown') out.push({ v: -14, text: 'Would rather stand alone' });
  if (Object.values(s.chars).some(c => !c.died && c.spouse && c.dyn === r.dyn && s.chars[c.spouse]?.dyn === p.dyn)) out.push({ v: 16, text: 'Joined by marriage' });
  const ratio = realmPower(s, p.id) / Math.max(200, realmPower(s, r.id));
  out.push({ v: Math.round(clamp((ratio - 0.8) * 12, -12, 14)), text: ratio > 0.8 ? 'You are worth having' : 'You look weak' });
  return offer(out, 25, allied(s, p.id, r.id) ? 'Already sworn' : hostile(s, p.id, r.id) ? 'You are at war' : '');
}
export function swearPact(s: State, r: Realm): void {
  s.pacts.push([s.player, r.id]);
  if (s.league?.target === s.player) s.league.members = s.league.members.filter(m => m !== r.id);
  log(s, 'world', `You and ${r.name} swear a pact: attack one, fight both.`, true);
}
export function breakPact(s: State, r: Realm): void {
  s.pacts = s.pacts.filter(p => !(p.includes(r.id) && p.includes(s.player)));
  remember(s, ruler(s, r), ruler(s, me(s)), -20, 'Walked away from our pact', 10);
  log(s, 'world', `You end your pact with ${r.name}.`, true);
}

export function matchOffer(s: State, mine: Char, theirs: Char): Offer {
  const r = s.realms[theirs.realm], p = me(s), b = ruler(s, r), out = feel(s, r, 0.7);
  if (b.motive === 'legacy') out.push({ v: 25, text: 'Dreams of grandchildren on thrones' });
  if (has(b, 'proud') && p.renown < r.renown) out.push({ v: -12, text: 'Thinks your house is beneath them' });
  out.push({ v: Math.round(clamp((p.renown - r.renown) / 4, -12, 14)), text: p.renown >= r.renown ? 'Your house has a name' : 'Your house is little known' });
  if (isRuler(s, mine)) out.push({ v: 16, text: 'Marrying the head of the house' });
  else if (s.realms[s.player].heir === mine.id || mine.father === p.ruler || mine.mother === p.ruler) out.push({ v: 8, text: 'Close to your chair' });
  const gap = Math.abs(mine.born - theirs.born) / YEAR;
  if (gap > 8) out.push({ v: -Math.round(gap - 6) * 2, text: 'The age gap' });
  if (r.id !== p.id && theirs.dyn === r.dyn) out.push({ v: -8, text: 'Would miss them at home' });
  const block = !single(s, mine) ? `${mine.name} is not free to marry` : !single(s, theirs) ? `${theirs.name} is not free to marry`
    : mine.fem === theirs.fem ? 'This match would have no heirs' : kin(mine, theirs) ? 'Too closely related'
      : hostile(s, p.id, r.id) ? 'You are at war' : '';
  return offer(out, 0, block);
}
export function wed(s: State, mine: Char, theirs: Char): void {
  const r = s.realms[theirs.realm];
  const home = isRuler(s, theirs) ? r.id : s.player;
  marry(s, mine, theirs, home);
  if (r.id !== s.player) {
    remember(s, ruler(s, r), ruler(s, me(s)), 22, `${mine.name} and ${theirs.name} joined our houses`, 20, true);
    if (s.league?.target === s.player) s.league.members = s.league.members.filter(m => m !== r.id);
  }
  me(s).renown += 5;
  log(s, 'family', `${fullName(s, mine)} marries ${fullName(s, theirs)}.`, true);
}
/** Everyone abroad (and at court) this person could marry. */
export function matches(s: State, mine: Char): Char[] {
  return Object.values(s.chars).filter(c => c.fem !== mine.fem && single(s, c) && !kin(c, mine) && c.dyn !== mine.dyn && Math.abs(c.born - mine.born) < 14 * YEAR
    && s.realms[c.realm]?.alive && !hostile(s, c.realm, s.player) && !(isRuler(s, c) && isRuler(s, mine)) && !(isLord(s, c) && isRuler(s, mine) && c.realm !== s.player));
}

export const MATCHMAKER = 40;
/** No house has anyone free? A matchmaker always knows somebody, without an alliance attached. */
export function findMatch(s: State, c: Char): string {
  const r = me(s);
  if (r.credits < MATCHMAKER) return `Needs ${MATCHMAKER} credits`;
  r.credits -= MATCHMAKER;
  const o = makeChar(s, { dyn: newMinorDyn(s), realm: s.player, fem: !c.fem, years: clamp(Math.round((s.day - c.born) / YEAR) - 2, 18, 38) });
  marry(s, c, o, s.player);
  log(s, 'family', `${fullName(s, c)} marries ${fullName(s, o)}, of no great family.`, true);
  return '';
}

export function fealtyOffer(s: State, r: Realm): Offer {
  const p = me(s), b = ruler(s, r), out = feel(s, r, 0.5);
  const ratio = realmPower(s, p.id) / Math.max(150, realmPower(s, r.id));
  out.push({ v: Math.round(clamp((ratio - 1) * 16, -40, 48)), text: ratio >= 1 ? 'You could crush them' : 'They could crush you' });
  const n = held(s, r.id).length;
  if (n > 2) out.push({ v: -(n - 2) * 12, text: 'Still a real power' });
  if (r.weary > 20) out.push({ v: Math.round(r.weary / 4), text: 'Tired of war' });
  if (enemiesOf(s, r.id).length) out.push({ v: 14, text: 'Under attack and alone' });
  if (has(b, 'proud')) out.push({ v: -16, text: 'Proud' });
  if (has(b, 'craven')) out.push({ v: 12, text: 'Craven' });
  if (has(b, 'ambitious') || b.motive === 'crown') out.push({ v: -14, text: 'Wants to rule, not serve' });
  return offer(out, 30, hostile(s, p.id, r.id) ? 'Settle it at the peace table' : '');
}
export const acceptFealty = (s: State, r: Realm) => kneel(s, r, me(s), true);

export const giftCost = 60;
export function gift(s: State, r: Realm): string {
  const p = me(s);
  if (p.credits < giftCost) return `Needs ${giftCost} credits`;
  p.credits -= giftCost; r.credits += giftCost;
  const b = ruler(s, r);
  remember(s, b, ruler(s, p), has(b, 'greedy') || b.motive === 'wealth' ? 22 : 13, 'Sent a generous gift', 5);
  log(s, 'world', `You send ${r.name} a gift of ${giftCost} credits.`, true);
  return '';
}

export function callAlly(s: State, r: Realm): Offer {
  const w = s.wars.find(x => sideOf(x, s.player) && !sideOf(x, r.id));
  const foe = w ? s.realms[sideOf(w, s.player) === 1 ? w.def[0] : w.att[0]] : undefined;
  const out = feel(s, r, 0.6);
  if (foe) out.push({ v: -Math.round(opinion(s, ruler(s, r), ruler(s, foe)) * 0.4), text: `What they think of ${foe.name}` });
  if (r.weary > 15) out.push({ v: -Math.round(r.weary / 2), text: 'Tired of war' });
  const mine = w ? sideOf(w, s.player) : 0;
  if (mine === -1) out.push({ v: 20, text: 'You were attacked' });
  return offer(out, 10, !w ? 'You are not at war' : !allied(s, r.id, s.player) ? 'No pact between you' : foe && hostage(s, r.id, foe.id) ? 'The enemy holds a ward of theirs' : '');
}
export function doCallAlly(s: State, r: Realm): void {
  const w = s.wars.find(x => sideOf(x, s.player) && !sideOf(x, r.id));
  if (w) joinWar(s, w, r.id, sideOf(w, s.player) as 1 | -1);
}

export function warBlock(s: State, r: Realm): string {
  if (hostile(s, s.player, r.id)) return 'Already at war';
  if (hostage(s, s.player, r.id)) return `They hold ${hostage(s, s.player, r.id)!.name}`;
  return '';
}
/** Systems of theirs worth claiming, nearest first. */
export function claims(s: State, r: Realm): number[] {
  return held(s, r.id).filter(y => y.id !== r.seat).sort((a, b) => {
    const d = (id: number) => (near(s, id).some(n => s.systems[n].owner === s.player) ? 0 : 1);
    return d(a.id) - d(b.id) || b.rich - a.rich;
  }).map(y => y.id);
}

// ---- Captives in our hands ----------------------------------------------------------

export function ransomPrice(s: State, c: Char): number {
  const r = s.realms[c.realm];
  return Math.round(clamp((isRuler(s, c) ? 150 : c.dyn === r?.dyn ? 90 : 45), 20, Math.max(30, (r?.credits ?? 0) + 40)));
}
export function doRansom(s: State, c: Char): void {
  const r = s.realms[c.realm], n = ransomPrice(s, c);
  if (r?.alive) r.credits -= n;
  me(s).credits += n;
  release(s, c);
  log(s, 'family', `${fullName(s, c)} is ransomed home for ${n} credits.`, true);
}
export function doRelease(s: State, c: Char): void {
  const r = s.realms[c.realm];
  release(s, c);
  const boss = ruler(s, me(s));
  remember(s, c, boss, 38, 'Let me go when you could have killed me', 25);
  if (r?.alive && r.ruler !== c.id) remember(s, ruler(s, r), boss, 24, `Sent ${c.name} home unharmed`, 15, true);
  log(s, 'family', `You send ${fullName(s, c)} home without a price.`, true);
}
export function doExecute(s: State, c: Char): void {
  const boss = ruler(s, me(s)), home = s.realms[c.realm];
  log(s, 'family', `${fullName(s, c)} is executed on your order.`, true);
  kill(s, c, `was executed by ${me(s).name}`, boss.id);
  for (const r of Object.values(s.realms)) {
    if (!r.alive || r.reaver || r.id === s.player) continue;
    const b = ruler(s, r);
    if (has(b, 'kind')) remember(s, b, boss, -22, 'Executes prisoners', 12);
    else if (has(b, 'cruel')) remember(s, b, boss, 8, 'Does what has to be done', 8);
    else if (r !== home) remember(s, b, boss, -7, 'Executes prisoners', 8);
  }
}
/** Turn a captive to our side, if they have reason to come. */
export function recruitOffer(s: State, c: Char): Offer {
  const boss = ruler(s, me(s)), theirs = s.realms[c.realm]?.alive ? ruler(s, s.realms[c.realm]) : undefined;
  const out: Reason[] = [{ v: Math.round(opinion(s, c, boss) * 0.6), text: 'What they think of you' }];
  if (theirs) out.push({ v: -Math.round(opinion(s, c, theirs) * 0.7), text: `Loyalty to ${theirs.name}` });
  if (has(c, 'ambitious')) out.push({ v: 12, text: 'Ambitious' });
  if (has(c, 'honest')) out.push({ v: -15, text: 'Keeps their word' });
  return offer(out, 5, isRuler(s, c) ? 'A ruler will not serve' : isLord(s, c) ? 'Holds lands of their own' : '');
}
export function doRecruit(s: State, c: Char): void {
  const r = s.realms[c.realm];
  if (r?.alive) remember(s, ruler(s, r), c, -40, 'Turned their coat', 20);
  release(s, c);
  c.realm = s.player; c.spouse = 0;
  for (const id in s.chars) if (s.chars[id].spouse === c.id) s.chars[id].spouse = 0;
  remember(s, c, ruler(s, me(s)), 20, 'Gave me a second life', 15);
  log(s, 'family', `${fullName(s, c)} swears service to you.`, true);
}

// ---- Buying things --------------------------------------------------------------------

const pay = (r: Realm, c: { alloy: number; credits: number }) => { r.alloy -= c.alloy; r.credits -= c.credits; };
export const lacks = (r: Realm, c: { alloy: number; credits: number }) =>
  (r.alloy < c.alloy ? `Needs ${c.alloy} alloy` : r.credits < c.credits ? `Needs ${c.credits} credits` : '');

export const worksCost = (lvl: number) => ({ alloy: WORKS.alloy * (lvl + 1) * 0.6 + 14, credits: WORKS.credits * (lvl + 1) * 0.6 + 12 });
export function buyWorks(s: State, id: number): string {
  const y = s.systems[id], r = me(s), c = worksCost(y.works);
  c.alloy = Math.round(c.alloy); c.credits = Math.round(c.credits);
  const no = y.works >= WORKS.max ? 'Fully built' : lacks(r, c);
  if (no) return no;
  pay(r, c); y.works++;
  if (y.lord) remember(s, s.chars[y.lord], ruler(s, r), 10, `Built up ${y.name}`, 6);
  return '';
}
export function buyDepot(s: State, id: number): string {
  const y = s.systems[id], no = y.depot >= 0 ? 'Already built' : lacks(me(s), DEPOT);
  if (no) return no;
  pay(me(s), DEPOT); y.depot = 0;
  return '';
}
export function buyBastion(s: State, id: number): string {
  const y = s.systems[id], no = y.bastion >= BASTION.max ? 'Fully built' : lacks(me(s), BASTION);
  if (no) return no;
  pay(me(s), BASTION); y.bastion++;
  return '';
}
export function haulerBlock(s: State): string {
  const r = me(s);
  return r.haulers >= berths(s) ? 'No free berth. Build a dock.' : lacks(r, HAULER);
}
export function buyHauler(s: State): string {
  const no = haulerBlock(s);
  if (!no) { pay(me(s), HAULER); me(s).haulers++; }
  return no;
}
export function buyModule(s: State, kind: string, x: number, y: number): string {
  const d = MODS[kind];
  const no = canPlace(s, kind, x, y) || lacks(me(s), d);
  if (no) return no;
  pay(me(s), d);
  s.station.mods.push({ id: s.next++, kind, x, y, done: s.day + d.days, on: true });
  return '';
}
export function scrapModule(s: State, id: number): string {
  const m = s.station.mods.find(q => q.id === id);
  if (!m || m.kind === 'hall') return 'The Great Hall stays';
  // Refuse if it would cut the station in two.
  const rest = s.station.mods.filter(q => q !== m);
  const seen = new Set([rest[0]]), open = [rest[0]];
  while (open.length) {
    const a = open.pop()!;
    for (const b of rest) if (!seen.has(b)) {
      const da = MODS[a.kind], db = MODS[b.kind];
      const ox = Math.min(a.x + da.w, b.x + db.w) - Math.max(a.x, b.x), oy = Math.min(a.y + da.h, b.y + db.h) - Math.max(a.y, b.y);
      if ((ox === 0 && oy > 0) || (oy === 0 && ox > 0)) { seen.add(b); open.push(b); }
    }
  }
  if (seen.size !== rest.length) return 'That would cut the station in two';
  s.station.mods = rest;
  me(s).alloy += MODS[m.kind].alloy * 0.5;
  return '';
}

// ---- Council and fleets -------------------------------------------------------------------

export const POST_IDS = Object.keys(POSTS) as Post[];
/** Empty seats, the one this person is best at first. */
export const freeSeats = (s: State, r: Realm, c: Char) => POST_IDS.filter(p => !seated(s, r, p)).sort((a, b) => c.skills[POSTS[b].skill] - c.skills[POSTS[a].skill]);
/** Put someone in a council seat (id 0 empties it). Whoever is moved out remembers it. */
export function seat(s: State, r: Realm, p: Post, id: number): void {
  const boss = ruler(s, r), old = seated(s, r, p), c = s.chars[id], mine = r.id === s.player;
  if (old && old.id === id) return;
  const from = c ? seatOf(r, id) : '';
  if (from) r.council[from] = 0;
  r.council[p] = c ? id : 0;
  if (old) { remember(s, old, boss, -22, `Took the ${POSTS[p].name}'s seat from me`, 10); if (c) remember(s, old, c, -16, 'Sits in my old seat', 10); }
  if (c && !from) remember(s, c, boss, 8, 'Gave me a voice', 8);
  if (mine) log(s, 'realm', c ? `${fullName(s, c)} is your ${POSTS[p].name}${old ? `, in place of ${old.name}` : ''}.` : `${old ? fullName(s, old) : 'Nobody'} is no longer your ${POSTS[p].name}.`, true);
}
export function command(s: State, f: Fleet, id: number): void {
  for (const o of s.fleets) if (o.cmd === id) o.cmd = 0;
  f.cmd = id;
}
/** Move wings into a new fleet in the same place. Crews go with their ships. */
export function split(s: State, f: Fleet, take: number[]): Fleet | null {
  const total = f.wings.reduce((a, b) => a + b, 0), n = take.reduce((a, b) => a + b, 0);
  if (n < 1 || n >= total || f.rout || f.levy) return null;
  const g = makeFleet(s, f.realm, f.sys, new Array(10).fill(0), { path: f.path.slice(), t: f.t });
  const store = f.supply;
  take.forEach((k, c) => {
    if (!k) return;
    const ships = f.ships[c] * (k / f.wings[c]);
    f.wings[c] -= k; f.ships[c] -= ships; g.wings[c] += k; g.ships[c] += ships;
    if (f.realm === s.player) for (const p of s.station.people.filter(q => q.fleet === f.id && q.cls === c).slice(0, k)) p.fleet = g.id;
  });
  g.supply = store * (n / total); f.supply = store - g.supply;
  g.worn = f.worn;
  g.cmd = bestCommander(s, s.realms[f.realm])?.id ?? 0;
  return g;
}
/** Half of everything goes to a new fleet. */
export function halve(s: State, f: Fleet): Fleet | null {
  let flip = 0;
  const take = f.wings.map(w => (w % 2 ? (w + (flip++ % 2 ? 1 : -1)) / 2 : w / 2));
  if (!take.some(Boolean)) take[f.wings.findIndex(w => w > 0)] = 1;
  return split(s, f, take);
}
