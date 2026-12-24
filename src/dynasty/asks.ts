// What a realm wants from its ruler: a short list of requests from governors, vassals and towns,
// each with a reward and a day it runs out, and the ranks a growing realm climbs. Nothing here
// stops the clock. Ignore a request and somebody is a little disappointed.

import {
  YEAR, alive, chance, clamp, held, jumps, log, pick, queueEvent, ruler, under,
  type Ask, type Build, type Char, type Realm, type State, type Sys, type Ware,
} from './core.ts';
import { fronts } from './fronts.ts';
import { remember } from './people.ts';
import { weight } from './politics.ts';
import { BUILD, buildBlock, levelOf, maxOf, nameOf } from './worlds.ts';

/** How many can wait at once: one more for every seven worlds. */
export const askMax = (n: number) => clamp(1 + Math.floor(n / 7), 1, 4);
const face = (s: State, y: Sys): Char | undefined => (alive(s.chars[y.lord]) ? s.chars[y.lord] : y.owner !== s.player && s.realms[y.owner]?.alive ? ruler(s, s.realms[y.owner]) : undefined);
/** Days a fleet has to stand by. */
export const STAND = 40;

const WANT: Partial<Record<Sys['kind'], Build[]>> = { food: ['farm', 'commons', 'port'], ore: ['foundry', 'commons', 'port'], fuel: ['port', 'commons', 'yard'], trade: ['exchange', 'port', 'commons'] };
function think(s: State, r: Realm): Ask | null {
  const lands = held(s, r.id).filter(y => !y.occ && !y.siege), kin = under(s, r.id).flatMap(v => held(s, v.id)).filter(y => !y.occ);
  const busy = new Set((s.asks ?? []).map(a => a.sys)), list: Ask[] = [];
  const add = (kind: Ask['kind'], y: Sys, what: string, n: number, days: number, pay: number) => { if (!busy.has(y.id)) list.push({ id: 0, kind, sys: y.id, who: face(s, y)?.id ?? 0, what, n, since: s.day, until: s.day + days, got: 0, pay }); };
  // Towns want what suits them, and what they can see their neighbours have.
  const towns = lands.filter(y => y.id !== r.seat && !y.job && !y.queue);
  if (towns.length) {
    const y = pick(s, towns), k = [...(WANT[y.kind] ?? []), 'works' as Build, 'watch' as Build].find(b => levelOf(y, b) < (b === 'works' ? 2 : 1) && levelOf(y, b) < maxOf(y, b) && !buildBlock(s, r, y, b, true));
    if (k) add('build', y, k, levelOf(y, k) + 1, 300, 45);
  }
  const poor = [...kin, ...lands.filter(y => y.lord)];
  if (poor.length) { const y = pick(s, poor), g = pick(s, ['food', 'fuel', 'alloy'] as const); add('goods', y, g, g === 'alloy' ? 40 : 50 + 10 * Math.min(5, Math.floor(lands.length / 6)), 110, 0); }
  const open = fronts(s, r.id).find(f => (f.state === 'open' || f.state === 'thin') && f.sys.some(id => s.systems[id].lord));
  if (open) { const y = s.systems[open.sys.find(id => s.systems[id].lord)!]; add('fleet', y, '', STAND, 220, 50); }
  const h = s.havens?.find(q => !s.asks?.some(a => a.kind === 'clear' && a.n === q.fleet));
  if (h) { const y = [...lands, ...kin].filter(q => face(s, q)).sort((a, b) => jumps(s, a.id, h.sys) - jumps(s, b.id, h.sys))[0]; if (y) add('clear', y, String(h.sys), h.fleet, 260, 60); }
  return list.length ? pick(s, list) : null;
}
export function askText(s: State, a: Ask): { title: string; text: string; from: string } {
  const y = s.systems[a.sys], c = s.chars[a.who], from = c ? c.name : `The people of ${y.name}`, v = y.owner !== s.player ? s.realms[y.owner] : undefined;
  const who = c ? (v ? `of ${v.name}` : `governor of ${y.name}`) : '';
  if (a.kind === 'build') return { title: `${nameOf(y, a.what as Build, a.n)} at ${y.name}`, text: `${from}${c ? `, ${who},` : ''} would like one. ${BUILD[a.what as Build].text}`, from };
  if (a.kind === 'goods') return { title: `${a.n} ${a.what} for ${y.name}`, text: `${from}, ${who}, is running short and asks you before anyone else.`, from };
  if (a.kind === 'fleet') return { title: `A fleet near ${y.name}`, text: `${from}, ${who}, wants to see your ships within a jump for ${STAND} days.`, from };
  return { title: `Pirates at ${s.systems[Number(a.what)].name}`, text: `${from}, ${who}, is losing haulers to them and wants them gone.`, from };
}
function done(s: State, r: Realm, a: Ask): void {
  const y = s.systems[a.sys], c = s.chars[a.who], t = askText(s, a), v = s.realms[y.owner];
  s.asks = s.asks!.filter(x => x !== a);
  r.credits += a.pay; r.renown += 3;
  if (y.unrest) y.unrest = Math.max(0, y.unrest - 20);
  if (alive(c)) { remember(s, c, ruler(s, r), 16, `Listened: ${t.title}`, 8); const l = r.lords[c.id]; if (l) l.plot = Math.max(0, l.plot - 15); if (v?.oath && v.ruler === c.id) v.oath.plot = Math.max(0, v.oath.plot - 12); }
  log(s, 'realm', `${t.title}: done. ${t.from} ${c ? 'will remember it' : 'cheer you'}${a.pay ? `, and ${a.pay} credits come in` : ''}.`, true);
}
/** Say no, or let it run out. */
export function refuse(s: State, id: number, late = false): void {
  const a = s.asks?.find(x => x.id === id), c = a && s.chars[a.who];
  if (!a) return;
  s.asks = s.asks!.filter(x => x !== a);
  const y = s.systems[a.sys];
  if (alive(c)) remember(s, c, ruler(s, s.realms[s.player]), late ? -8 : -4, late ? 'Never answered me' : 'Told me no', 5);
  else if (y.unrest) y.unrest = Math.min(100, y.unrest + 6);
  if (late) log(s, 'realm', `${askText(s, a).title}: ${askText(s, a).from} stopped waiting.`, true);
}
export function giveBlock(s: State, a: Ask): string { const r = s.realms[s.player]; return a.kind !== 'goods' ? '' : r[a.what as Ware] < a.n ? `Needs ${a.n} ${a.what}` : ''; }
export function giveGoods(s: State, id: number): string {
  const a = s.asks?.find(x => x.id === id), r = s.realms[s.player];
  if (!a || a.kind !== 'goods') return 'Nobody is asking';
  const no = giveBlock(s, a);
  if (no) return no;
  r[a.what as Ware] -= a.n;
  const v = s.realms[s.systems[a.sys].owner];
  if (v && v !== r) v[a.what as Ware] += a.n;
  done(s, r, a);
  return '';
}

// ---- Ranks -----------------------------------------------------------------------------------------

/** What a realm of this size is, with vassals counted at three quarters. Every rank lets you rule one more world and watch one more governor. */
export const RANKS = [
  { at: 0, name: 'House' }, { at: 12, name: 'Great house' }, { at: 22, name: 'Principality' }, { at: 36, name: 'Kingdom' }, { at: 55, name: 'High kingdom' },
  { at: 80, name: 'Empire' }, { at: 110, name: 'Hegemony' }, { at: 150, name: 'Galactic throne' }, { at: 210, name: 'Throne of a hundred suns' }, { at: 290, name: 'Throne without end' },
];
export const rankOf = (s: State) => { const w = weight(s, s.player); let n = 0; while (RANKS[n + 1] && w >= RANKS[n + 1].at) n++; return n; };

export function askTick(s: State): void {
  const r = s.realms[s.player], day = Math.floor(s.day);
  if (s.autopilot || !r?.alive) return;
  for (const a of (s.asks ?? []).slice()) {
    const y = s.systems[a.sys], mine = y.owner === r.id || under(s, r.id).some(v => v.id === y.owner);
    if (!mine || (a.who && (!alive(s.chars[a.who]) || face(s, y)?.id !== a.who))) { s.asks = s.asks!.filter(x => x !== a); continue; }
    if (a.kind === 'build' && levelOf(y, a.what as Build) >= a.n) { done(s, r, a); continue; }
    if (a.kind === 'fleet') { if (s.fleets.some(f => f.realm === r.id && !f.levy && !f.path.length && jumps(s, f.sys, y.id) <= 1)) a.got++; if (a.got >= a.n) { done(s, r, a); continue; } }
    if (a.kind === 'clear' && !s.fleets.some(f => f.id === a.n)) { done(s, r, a); continue; }
    if (s.day > a.until) refuse(s, a.id, true);
  }
  if (day % 10 === 2) {
    const n = rankOf(s), was = r.rank ?? 0;
    if (n > was) { r.rank = n; queueEvent(s, 'rank', { n }); }
  }
  if (day % 10 !== 8 || s.day < 75.6 * YEAR || (s.told.ask ?? 0) > s.day || (s.asks?.length ?? 0) >= askMax(held(s, r.id).length) || !chance(s, 0.5)) return;
  const a = think(s, r);
  if (!a) return;
  a.id = s.next++;
  (s.asks ??= []).push(a);
  s.told.ask = s.day + 45 + 20 * (s.asks.length - 1);
  log(s, 'realm', `A request: ${askText(s, a).title}.`, true);
}
