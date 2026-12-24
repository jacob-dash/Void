// Diplomacy short of a pact: trade treaties, guarantees, buying a world, stirring up trouble, and
// sending a vassal to war. Every answer has its reasons, shown before you ask.

import {
  YEAR, allied, chance, clamp, crown, enemiesOf, has, held, hostile, jumps, log, me, near, neighbours, realmPower, ruler, sameCrown, seated, vassals,
  type Realm, type State, type Sys, type Ware,
} from './core.ts';
import { opinion, remember, sum, type Reason } from './people.ts';
import type { Offer } from './actions.ts';
import { declare } from './politics.ts';
import { roomUnder } from './vassals.ts';
import { give, hostage } from './war.ts';
import { ANGER } from './order.ts';
import { BUY, SELL, WARES } from './economy.ts';
import { gate } from './worlds.ts';
import { survey } from './trade.ts';
import { offLimits } from './pacts.ts';

const offer = (reasons: Reason[], block = ''): Offer => ({ ok: !block && sum(reasons) >= 0, reasons, block });
export const hasDeal = (s: State, kind: 'trade' | 'guard', a: number, b: number) => !!s.deals?.some(d => d.kind === kind && ((d.a === a && d.b === b) || (kind === 'trade' && d.a === b && d.b === a)));
export function dropDeals(s: State, a: number, b: number): void { if (s.deals) s.deals = s.deals.filter(d => !((d.a === a && d.b === b) || (d.a === b && d.b === a))); }
export const dealsOf = (s: State, r: number) => (s.deals ?? []).filter(d => d.a === r || d.b === r);

// ---- Trade treaty ------------------------------------------------------------------------------------

export const TREATIES = 4;
const treaties = (s: State, r: number) => dealsOf(s, r).filter(d => d.kind === 'trade').length;
/** Would r sign one with `by`? */
export function tradeOffer(s: State, r: Realm, by = me(s)): Offer {
  const b = ruler(s, r), out: Reason[] = [{ v: Math.round(opinion(s, b, ruler(s, by)) * 0.6), text: 'What they think of you' }, { v: 12, text: 'Both sides earn' }];
  if (b.motive === 'wealth' || has(b, 'greedy')) out.push({ v: 16, text: 'Loves money' });
  if (b.motive === 'crown' || has(b, 'proud')) out.push({ v: -8, text: 'Thinks trade is for smaller people' });
  if (by.toll === 2) out.push({ v: -20, text: 'Your gates are shut' });
  return offer(out, hasDeal(s, 'trade', r.id, by.id) ? 'Already signed' : hostile(s, r.id, by.id) ? 'You are at war' : sameCrown(s, r.id, by.id) ? 'Under one crown already'
    : Math.max(treaties(s, r.id), treaties(s, by.id)) >= TREATIES ? `${TREATIES} treaties at most, on either side` : jumps(s, r.seat, by.seat) > 12 ? 'Too far away' : '');
}
export function signTrade(s: State, r: Realm, by = me(s)): void {
  (s.deals ??= []).push({ kind: 'trade', a: by.id, b: r.id, since: s.day });
  survey(s);
  log(s, 'world', `${by.name} and ${r.name} sign a trade treaty.`, by.id === s.player || r.id === s.player);
}

// ---- Supply contracts ----------------------------------------------------------------------------------

/** Units a day, years one lasts, and how many you can run at once. */
export const CONTRACT = { food: 2, ore: 2, fuel: 2, alloy: 1 } as const, CONTRACT_YEARS = 5, CONTRACTS = 6;
/** Cheaper than the free traders, dearer than nothing. */
export const contractPrice = (g: Ware, buy: boolean) => Math.round((buy ? BUY[g] * 0.8 : SELL[g] * 1.8) * 100) / 100;
export const contractsOf = (s: State, r: number) => (s.supply ?? []).filter(d => d.from === r || d.to === r);
/** Would they send you these goods every day (buy), or take them off your hands? */
export function supplyOffer(s: State, r: Realm, g: Ware, buy: boolean): Offer {
  const p = me(s), b = ruler(s, r), own = held(s, r.id).filter(y => y.kind === (g === 'alloy' ? 'ore' : g)).length, out: Reason[] = [{ v: -6, text: 'A promise for years' }];
  out.push({ v: Math.round(opinion(s, b, ruler(s, p)) * 0.4), text: 'What they think of you' });
  const have = r[g] - (g === 'alloy' ? 150 : 90);
  out.push({ v: Math.round(clamp(((buy ? 1 : -1) * have) / 6, -28, 18)), text: have > 0 ? `Their stores are full of ${g}` : `They are short of ${g} themselves` });
  if (own) out.push({ v: Math.min(12, own * 3) * (buy ? 1 : -1), text: g === 'alloy' ? 'They mine the ore for it' : `${own} of their worlds make it` });
  if (b.motive === 'wealth' || has(b, 'greedy')) out.push({ v: 10, text: 'Loves money' });
  if (hasDeal(s, 'trade', p.id, r.id)) out.push({ v: 12, text: 'You have a treaty' });
  if (r.liege === p.id) out.push({ v: 10, text: 'Sworn to you' });
  return offer(out, contractsOf(s, p.id).some(d => (d.from === r.id || d.to === r.id) && d.good === g) ? 'You have one already' : contractsOf(s, p.id).length >= CONTRACTS ? `${CONTRACTS} contracts at most` : hostile(s, p.id, r.id) ? 'You are at war'
    : contractsOf(s, r.id).filter(d => d.from === r.id).length >= 2 && buy ? 'They have promised enough already' : jumps(s, r.seat, p.seat) > 14 ? 'Too far away' : p.toll === 2 && r.liege !== p.id ? 'Your gates are shut' : !buy && r.credits < 80 ? 'They cannot pay' : '');
}
export function signSupply(s: State, r: Realm, g: Ware, buy: boolean): void {
  (s.supply ??= []).push({ id: s.next++, from: buy ? r.id : s.player, to: buy ? s.player : r.id, good: g, rate: CONTRACT[g], price: contractPrice(g, buy), until: s.day + CONTRACT_YEARS * YEAR, ok: true });
  log(s, 'world', `${r.name} will ${buy ? 'send you' : 'take'} ${CONTRACT[g]} ${g} a day for ${CONTRACT_YEARS} years.`, true);
}
export const endSupply = (s: State, id: number) => { s.supply = s.supply?.filter(d => d.id !== id); };
/** Everybody who would say yes, best first. */
export function suppliers(s: State, g: Ware, buy: boolean): { r: Realm; o: Offer }[] {
  const near2 = Object.values(s.realms).filter(r => r.alive && !r.reaver && r.id !== s.player && jumps(s, r.seat, me(s).seat) <= 14);
  return near2.map(r => ({ r, o: supplyOffer(s, r, g, buy) })).filter(x => !x.o.block).sort((a, b) => sum(b.o.reasons) - sum(a.o.reasons));
}
export const allWares = WARES;

// ---- Guarantee -----------------------------------------------------------------------------------------

export function guardOffer(s: State, r: Realm): Offer {
  const p = me(s), b = ruler(s, r), q = realmPower(s, p.id) / Math.max(200, realmPower(s, r.id));
  const out: Reason[] = [{ v: Math.round(opinion(s, b, ruler(s, p)) * 0.5), text: 'What they think of you' }, { v: Math.round(clamp((q - 1) * 16, -25, 28)), text: q >= 1 ? 'You could protect them' : 'You are weaker than they are' }];
  if (b.motive === 'safety' || has(b, 'craven')) out.push({ v: 14, text: 'Wants to feel safe' });
  if (has(b, 'proud')) out.push({ v: -14, text: 'Needs nobody' });
  if (neighbours(s, r.id).some(n => realmPower(s, n) > realmPower(s, r.id) * 1.6 && crown(s, n) !== p.id)) out.push({ v: 10, text: 'Lives next to somebody stronger' });
  return offer(out, hasDeal(s, 'guard', p.id, r.id) ? 'You guard them already' : hostile(s, p.id, r.id) ? 'You are at war' : r.liege ? 'Has a crown to protect it' : allied(s, p.id, r.id) ? 'Your pact covers that' : '');
}
export function signGuard(s: State, r: Realm): void {
  (s.deals ??= []).push({ kind: 'guard', a: s.player, b: r.id, since: s.day });
  log(s, 'world', `You guarantee ${r.name}: whoever attacks them has you to deal with.`, true);
}
/** Everyone who promised to come if this realm is attacked. */
export const guards = (s: State, r: number) => (s.deals ?? []).filter(d => d.kind === 'guard' && d.b === r).map(d => d.a);

// ---- Buying a world -------------------------------------------------------------------------------------

export const landPrice = (y: Sys) => 140 + 60 * y.rich + 40 * y.works + 40 * (y.city ?? 0) + 50 * y.bastion + 40 * y.port + 30 * (y.extra?.length ?? 0) + (y.hold ? 80 : 0);
export function buyOffer(s: State, id: number): Offer {
  const y = s.systems[id], r = s.realms[y.owner], p = me(s), out: Reason[] = [{ v: -26, text: 'Nobody sells land lightly' }];
  if (!r || r.reaver) return offer(out, 'Nobody to buy from');
  const b = ruler(s, r), n = held(s, r.id).length, price = landPrice(y);
  out.push({ v: Math.round(opinion(s, b, ruler(s, p)) * 0.5), text: 'What they think of you' });
  if (b.motive === 'wealth' || has(b, 'greedy')) out.push({ v: 20, text: 'Everything has a price' });
  if (r.credits < 60) out.push({ v: 18, text: 'Needs the money' });
  if (n > 6) out.push({ v: Math.min(16, (n - 6) * 2), text: 'Has worlds to spare' });
  if (y.lord) out.push({ v: -12, text: 'Somebody governs it' });
  if (has(b, 'proud')) out.push({ v: -12, text: 'Proud' });
  return offer(out, hostile(s, p.id, r.id) ? 'You are at war' : y.id === r.seat ? 'Their home is not for sale' : y.occ ? 'Occupied' : gate(y) ? 'They do not sell a fortress' : n < 3 ? 'They have little enough' : !near(s, id).some(q => s.systems[q].owner === s.player) ? 'Does not touch your land' : p.credits < price ? `Needs ${price} credits` : '');
}
export function buyLand(s: State, id: number): void {
  const y = s.systems[id], r = s.realms[y.owner], price = landPrice(y);
  me(s).credits -= price; r.credits += price;
  give(s, id, s.player, ANGER.bought);
  log(s, 'realm', `${r.name} sells you ${y.name} for ${price} credits.`, true);
}

// ---- Trouble ----------------------------------------------------------------------------------------------

export const STIR = 50;
const wits = (s: State) => Math.max(ruler(s, me(s)).skills.guile, seated(s, me(s), 'spy')?.skills.guile ?? 0);
export const caught = (s: State, r: Realm) => clamp(0.62 - 0.05 * wits(s) + 0.03 * (seated(s, r, 'spy')?.skills.guile ?? 0), 0.08, 0.85);
export const stirs = (s: State) => 8 + 3 * wits(s);
export function stirBlock(s: State, r: Realm): string {
  const wait = (s.told[`stir${r.id}`] ?? 0) - s.day;
  if (!Object.keys(r.lords).length && !vassals(s, r.id).length) return 'No governors or vassals to talk to';
  return wait > 0 ? `Again in ${Math.ceil(wait / 10)} months` : me(s).credits < STIR ? `Needs ${STIR} credits` : '';
}
export function stir(s: State, r: Realm): string {
  const no = stirBlock(s, r);
  if (no) return no;
  me(s).credits -= STIR; s.told[`stir${r.id}`] = s.day + YEAR;
  const n = stirs(s);
  for (const id in r.lords) r.lords[id].plot = clamp(r.lords[id].plot + n, 0, 95);
  for (const v of vassals(s, r.id)) v.oath!.plot = clamp(v.oath!.plot + n, 0, 95);
  const seen = chance(s, caught(s, r));
  if (seen) remember(s, ruler(s, r), ruler(s, me(s)), -26, 'Paid my own people to betray me', 12);
  log(s, 'world', seen ? `Your people stir up trouble in ${r.name}, and one of them is caught.` : `Your people stir up trouble in ${r.name}. Nobody knows who paid.`, true);
  return '';
}

// ---- Sending a vassal to war ---------------------------------------------------------------------------------

export function urgeOffer(s: State, v: Realm, t: Realm): Offer {
  const b = ruler(s, v), q = realmPower(s, v.id) / Math.max(200, realmPower(s, t.id)), out: Reason[] = [];
  out.push({ v: Math.round(opinion(s, b, ruler(s, me(s))) * 0.5), text: 'What they think of you' });
  out.push({ v: Math.round(clamp((q - 1) * 22, -40, 30)), text: q >= 1 ? 'They are the stronger side' : 'They are the weaker side' });
  out.push({ v: -Math.round(opinion(s, b, ruler(s, t)) * 0.4), text: `What they think of ${ruler(s, t).name}` });
  if (has(b, 'bold') || has(b, 'ambitious') || b.motive === 'glory' || b.motive === 'crown') out.push({ v: 14, text: 'Hungry for it' });
  if (has(b, 'craven') || b.motive === 'safety') out.push({ v: -16, text: 'Wants a quiet life' });
  if (roomUnder(s, v)) out.push({ v: 8, text: 'May keep them as a vassal' });
  if (v.weary > 15) out.push({ v: -Math.round(v.weary / 2), text: 'Tired of war' });
  return offer(out, enemiesOf(s, v.id).length ? 'At war already' : sameCrown(s, v.id, t.id) ? 'Under one crown' : allied(s, v.id, t.id) || offLimits(s, v, t) ? 'You gave your word to leave them alone' : hostage(s, v.id, t.id) ? 'A ward of theirs is held there' : !neighbours(s, v.id).includes(t.id) ? 'No border with them' : '');
}
export function urge(s: State, v: Realm, t: Realm): boolean {
  if (!declare(s, v.id, t.id, { kind: 'fealty' })) return false;
  // Everybody knows whose war it is.
  me(s).began = [...(me(s).began ?? []).slice(-5), s.day];
  remember(s, ruler(s, t), ruler(s, me(s)), -18, `Sent ${v.name} against us`, 10);
  log(s, 'war', `At your word ${v.name} marches on ${t.name}. What they win is theirs, under your crown.`, true);
  return true;
}
