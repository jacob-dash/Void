// Decisions put to the player. Each kind builds its text and choices from the
// live state, so an event is only ever about something that is true right now.
// `view` returns null when the moment has passed (the person died, peace came).

import {
  POSTS, YEAR, adult, age, alive, allied, chance, clamp, enemiesOf, fullName, has, held, hostile, isLord, log, me, neighbours, pick, realmPower, ruler, serves, seatOf, seated, vassals,
  type Char, type Ev, type Post, type Realm, type Skill, type State,
} from './core.ts';
import {
  POST_IDS, acceptFealty, freeSeats, seat, doExecute, doRansom, doRecruit, doRelease, matchOffer, matches, ransomPrice, pactOffer, recruitOffer, swearPact, wed,
} from './actions.ts';
import { FORT, FORT_MAX, buildBlock, buildCost, startBuild } from './worlds.ts';
import { fronts } from './fronts.ts';
import { kill, loyaltyReasons, marry, memNow, newMinorDyn, makeChar, opinion, remember, single } from './people.ts';
import { TRADES, aboard, mood, newResident, stationThought } from './station.ts';
import { RANKS } from './asks.ts';
import { hostage, joinWar, makePeace, release, secede, startWar, termCost, type Terms } from './war.ts';
import { callBanners, defect, rebels, satisfy } from './politics.ts';
import { CHARTER_YEARS, blocName, blocRatio, grantCharter, riseUp, splitBloc, splitCost } from './compact.ts';
import { TREATY, setToll } from './trade.ts';
import { pactBlock } from './pacts.ts';
import { moveTo } from './claims.ts';
import { dropDeals, signTrade, tradeOffer } from './deals.ts';
import { WISH, breakAway, easeOath, letGo, oathReasons, unbind, type Wish } from './vassals.ts';

export interface Opt { label: string; hint?: string; off?: string; /** Where the choice leads. */ screen?: string; go: () => void }
export interface View { title: string; text: string; faces: number[]; /** Residents to show beside them. */ folk?: number[]; opts: Opt[]; tone?: 'war' | 'family' | 'station' | 'court'; screen?: string }
type Maker = (s: State, d: Ev['d']) => View | null;

const N = (s: State, c: Char) => fullName(s, c);
const boss = (s: State) => ruler(s, me(s));
const they = (c: Char) => (c.fem ? 'she' : 'he');
const them = (c: Char) => (c.fem ? 'her' : 'him');
/** "A, B and C", or "A, B and 4 others". */
const crowd = (a: string[]) => (a.length > 4 ? `${a.slice(0, 3).join(', ')} and ${a.length - 3} others` : a.length > 1 ? `${a.slice(0, -1).join(', ')} and ${a[a.length - 1]}` : a[0] ?? '');
const against = (q: number) => (q >= 1.5 ? `${q >= 5 ? 'many' : Math.round(q)} times` : `${Math.round(q * 100)}% of`);
const their = (c: Char) => (c.fem ? 'her' : 'his');
const cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
const id = (d: Ev['d'], k: string) => Number(d[k]);
const link = (s: State, c: Char, o: Char): string => {
  if (c.spouse === o.id) return o.fem ? 'wife' : 'husband';
  if (o.id === c.father) return 'father';
  if (o.id === c.mother) return 'mother';
  if (c.id === o.father || c.id === o.mother) return o.fem ? 'daughter' : 'son';
  if ((c.father && c.father === o.father) || (c.mother && c.mother === o.mother)) return o.fem ? 'sister' : 'brother';
  return isLord(s, o) ? 'lord' : 'captain';
};

export const EVENTS: Record<string, Maker> = {
  // ---- Vassals ----------------------------------------------------------------------
  oath(s, d) {
    const v = s.realms[id(d, 'realm')];
    if (!v?.alive || v.liege !== s.player || !v.oath) return null;
    const c = ruler(s, v), r = me(s), wish = String(d.wish) as Wish;
    const worst = oathReasons(s, v).filter(x => x.v < 0).sort((a, b) => a.v - b.v)[0], n = held(s, v.id).length;
    return {
      title: `${v.name} questions its oath`, tone: 'court', faces: [c.id, boss(s).id],
      text: `${N(s, c)}, who rules ${n} system${n > 1 ? 's' : ''} under your crown with a fleet of ${Math.round(realmPower(s, v.id))}, has stopped bowing.${worst ? ` The complaint: "${worst.text}."` : ''} ${cap(they(c))} wants ${WISH[wish]}.`,
      opts: [
        { label: 'Grant it', hint: `${c.name} stays, on easier terms.`, off: wish === 'gift' && r.credits < 80 ? 'You cannot afford it' : '', go: () => { easeOath(s, v, wish); log(s, 'realm', `You ease the oath of ${v.name}.`, true); } },
        { label: 'Talk it through', hint: boss(s).skills.charm >= 6 ? `Your charm (${boss(s).skills.charm}) buys you some time.` : `Your charm (${boss(s).skills.charm}) is below 6. It will not help much.`, go: () => { const ok = boss(s).skills.charm >= 6; v.oath!.plot = ok ? 25 : 80; remember(s, c, boss(s), ok ? 10 : -4, ok ? 'Heard me out' : 'Fobbed me off', 5); } },
        { label: 'Let them go in peace', hint: 'They become a free realm and remember it kindly.', go: () => letGo(s, v) },
        { label: 'Remind them who wears the crown', hint: 'They break away, and that is a war.', go: () => breakAway(s, v, true) },
      ],
    };
  },
  blocNew(s, d) {
    const b = me(s).bloc, l = s.realms[id(d, 'leader')];
    if (!b || !l?.alive || l.liege !== s.player) return null;
    const all = b.members.map(x => s.realms[x]);
    return {
      title: 'Your vassals are talking', tone: 'court', faces: all.slice(0, 3).map(r => r.ruler),
      text: `${crowd(all.map(r => N(s, ruler(s, r))))} met at ${s.systems[l.seat].name}, and nobody invited you. They call it the ${blocName(s, me(s))}. Together they have ${against(blocRatio(s, me(s)))} the strength you could count on. Once they feel strong enough they will come to you with one demand for all of them.`,
      opts: [
        { label: 'Let them talk', hint: 'Keep a fleet close, ease an oath, or win one of them over. The Court screen shows how far they are.', go: () => {} },
        { label: `Buy ${ruler(s, l).name} off`, hint: `${splitCost(s, me(s))} credits. The others will never trust ${them(ruler(s, l))} again.`, off: me(s).credits < splitCost(s, me(s)) ? 'You cannot afford it' : '', go: () => splitBloc(s, me(s)) },
      ],
    };
  },
  blocAsk(s) {
    const r = me(s), b = r.bloc;
    if (!b || !s.realms[b.leader]?.alive) return null;
    const l = ruler(s, s.realms[b.leader]), all = b.members.map(x => s.realms[x]), cost = splitCost(s, r);
    return {
      title: `The ${blocName(s, r)} makes its demand`, tone: 'court', faces: [l.id, ...all.filter(x => x.ruler !== l.id).slice(0, 2).map(x => x.ruler)],
      text: `${N(s, l)} speaks for ${crowd(all.map(x => x.name))}. They want a charter: light tribute, no wars but those where you are attacked, the right to wage their own, and your word that no vassal is drawn into your realm for ${CHARTER_YEARS} years. Together they have ${against(blocRatio(s, r))} the strength you could count on.`,
      opts: [
        { label: 'Sign the charter', hint: `They get all of it, and will not band together again for ${CHARTER_YEARS} years.`, go: () => grantCharter(s, r) },
        { label: `Buy ${l.name} off`, hint: `${cost} credits, and the rest lose their voice.`, off: r.credits < cost ? 'You cannot afford it' : '', go: () => splitBloc(s, r) },
        { label: 'Refuse', hint: 'They all break away together, and that is a war.', go: () => riseUp(s, r) },
      ],
    };
  },
  lanesAsk(s, d) {
    const l = s.realms[id(d, 'leader')], r = me(s);
    if (!l?.alive || !s.league || s.league.target !== s.player || r.toll !== 2) return null;
    const all = s.league.members.map(x => s.realms[x]);
    return {
      title: 'Open the lanes', tone: 'war', faces: all.slice(0, 3).map(x => x.ruler),
      text: `Your gates are shut and the trade of ${crowd(all.map(x => x.name))} is rotting on the docks. ${N(s, ruler(s, l))} speaks for all of them: open, or they will open the gates themselves.`,
      opts: [
        { label: 'Open the gates to all', hint: 'The coalition goes home, and thanks you.', go: () => { setToll(s, r, 0); s.league = null; s.told.league = s.day + 3 * YEAR; for (const x of all) remember(s, ruler(s, x), boss(s), 12, 'Opened the lanes when we asked', 8); } },
        { label: 'Open them, for a toll', hint: 'The coalition goes home, grumbling.', go: () => { setToll(s, r, 1); s.league = null; s.told.league = s.day + 3 * YEAR; } },
        { label: 'They stay shut', hint: `Then come and try. Together they have ${Math.round(all.reduce((n, x) => n + realmPower(s, x.id), 0))} strength.`, go: () => {} },
      ],
    };
  },
  /** A war of yours that you did not start alone: who, why, how strong, and what now. */
  warNews(s, d) {
    const w = s.wars.find(x => x.id === id(d, 'war')), side = w && (w.att.includes(s.player) ? 1 : w.def.includes(s.player) ? -1 : 0);
    if (!w || !side) return null;
    const [us, foes] = side === 1 ? [w.att, w.def] : [w.def, w.att], came = s.realms[id(d, 'who')], lead = came?.alive && foes.includes(came.id) ? came : s.realms[foes[0]];
    const power = (l: number[]) => Math.round(l.reduce((n, x) => n + realmPower(s, x), 0)), a = power(us), b = power(foes), g = w.goal, r = me(s), names = (l: number[]) => crowd(l.map(x => s.realms[x].name));
    const why = side === 1 ? '' : g.kind === 'claim' ? `They want ${s.systems[g.sys].name}.` : g.kind === 'fealty' ? 'They want you on your knees.' : g.kind === 'throne' ? `They want ${s.chars[g.who]?.name ?? 'somebody else'} in your chair.` : g.kind === 'freedom' ? 'They want to be free of you.' : g.kind === 'league' ? 'They came together to cut you down to size.' : `They want blood for ${s.chars[g.who]?.name ?? 'their dead'}.`;
    const own = us.filter(x => x !== s.player), guard = Object.keys(r.lords).reduce((n, k) => n + r.lords[Number(k)].guard, 0), out = s.fleets.some(f => f.realm === r.id && f.levy), at = g.kind === 'claim' && s.systems[g.sys].owner === s.player ? g.sys : fronts(s, r.id).find(f => foes.includes(f.foe))?.key ?? r.seat;
    return {
      title: came ? `${came.name} enters the war` : side === -1 ? `${lead.name} declares war` : 'They are not alone', tone: 'war', faces: [lead.ruler, ...foes.filter(x => x !== lead.id).slice(0, 2).map(x => s.realms[x].ruler)],
      text: `${came ? `${came.name} joins against you.` : side === -1 ? `${N(s, ruler(s, lead))} is at war with ${us[0] === s.player ? 'you' : `${s.realms[us[0]].name}, and so with you`}.` : `${names(foes.slice(1))} stand${foes.length === 2 ? 's' : ''} by ${s.realms[foes[0]].name}.`} ${why} Against you: ${names(foes)}, ${b} strength together. On your side: ${own.length ? `you and ${names(own)}` : 'you alone'}, ${a}.`,
      opts: [
        { label: 'To the front', hint: `Shows ${s.systems[at].name} on the map.`, screen: `map:${at}`, go: () => {} },
        { label: 'Call the banners', hint: out ? 'They are in the field already.' : `Your governors bring up to ${Math.round(guard)} strength, if they like you enough.`, off: out ? 'Already called' : guard < 110 ? 'Your governors have no guard to speak of' : '', screen: `map:${at}`, go: () => { callBanners(s, r); } },
        { label: 'Carry on', hint: 'Your fleets on guard answer attacks near their posts by themselves.', go: () => {} },
      ],
    };
  },
  warOver(s, d) {
    const a = s.realms[id(d, 'a')], b = s.realms[id(d, 'b')];
    if (!a || !b) return null;
    return { title: 'The war is over', tone: 'court', faces: [a.ruler, b.ruler].filter(x => s.chars[x]), text: `${a.name} and ${b.name} have signed a peace, and it ends the war for you too. ${d.got ? `${a.name} gains ${d.got}.` : 'Nothing has changed hands.'}`, opts: [{ label: 'Bring the fleets home', go: () => {} }] };
  },
  /** The governor who stood behind a rising that failed. */
  backer(s, d) {
    const c = s.chars[id(d, 'who')], r = me(s), y = s.systems[id(d, 'sys')];
    if (!alive(c) || !r.lords[c.id]) return null;
    const strip = () => { for (const q of s.systems) if (q.lord === c.id) q.lord = 0; delete r.lords[c.id]; };
    return {
      title: `${c.name} stood behind it`, tone: 'court', faces: [c.id, boss(s).id],
      text: `The rebels at ${y.name} flew nobody's colours, but their orders came from ${N(s, c)}, your own governor. The guard is gone, and ${they(c)} waits for your word.`,
      opts: [
        { label: 'Forgive', hint: `${c.name} keeps ${their(c)} lands and owes you ${their(c)} life. Others take note of that too.`, go: () => { remember(s, c, boss(s), 35, 'Forgave me when I rose against them', 15); for (const k in r.lords) if (Number(k) !== c.id) remember(s, s.chars[k], boss(s), 5, 'Shows mercy', 5); } },
        { label: `Take ${their(c)} lands`, hint: 'You rule them yourself again. The other governors understand.', go: () => { strip(); remember(s, c, boss(s), -30, 'Took my lands', 15); } },
        { label: `Lock ${them(c)} up`, hint: `No lands, no ships, no ${c.name}. The others are frightened: plots against you drop.`, go: () => { strip(); c.heldBy = s.player; for (const k in r.lords) { r.lords[k].plot = Math.max(0, r.lords[k].plot - 20); remember(s, s.chars[k], boss(s), -6, `Jailed ${c.name}`, 6); } } },
      ],
    };
  },
  rank(s, d) {
    const n = id(d, 'n'), r = me(s), q = RANKS[n], next = RANKS[n + 1], lords = Object.keys(r.lords).map(Number);
    if (!q) return null;
    return {
      title: `${r.name} is a ${q.name.toLowerCase()} now`, tone: 'court', faces: [boss(s).id],
      text: `Envoys who used to send letters come in person. You can rule one more world yourself and keep an eye on one more governor.${next ? ` The next step, ${next.name.toLowerCase()}, is at ${next.at} worlds, with your vassals' worlds counting three quarters.` : ''} How do you mark the day?`,
      opts: [
        { label: 'Games on every world', hint: '-25 unrest everywhere, and your people love it.', go: () => { for (const y of s.systems) if (y.owner === r.id && y.unrest) y.unrest = Math.max(0, y.unrest - 25); stationThought(s, 14, 'The games were something', 200); } },
        { label: 'Honours for your governors and vassals', hint: 'Everyone sworn to you thinks 14 better of you, and plots slow down.', go: () => { for (const k of lords) { remember(s, s.chars[k], boss(s), 14, 'Honoured me before everyone', 10); r.lords[k].plot = Math.max(0, r.lords[k].plot - 20); } for (const v of vassals(s, r.id)) { remember(s, ruler(s, v), boss(s), 14, 'Honoured me before everyone', 10); v.oath!.plot = Math.max(0, v.oath!.plot - 20); } } },
        { label: 'Fill the yards', hint: `+${120 + 40 * n} alloy and +${100 + 30 * n} credits.`, go: () => { r.alloy += 120 + 40 * n; r.credits += 100 + 30 * n; } },
      ],
    };
  },
  // ---- After battles ---------------------------------------------------------------
  captive(s, d) {
    const c = s.chars[id(d, 'who')];
    if (!alive(c) || c.heldBy !== s.player) return null;
    const home = s.realms[c.realm], hb = home?.alive ? ruler(s, home) : undefined;
    const rel = hb && hb.id !== c.id ? `, ${link(s, hb, c)} of ${N(s, hb)}` : hb ? `, head of ${home.name}` : '';
    const price = ransomPrice(s, c), rec = recruitOffer(s, c);
    return {
      title: 'A prisoner', tone: 'war', faces: [c.id, boss(s).id],
      text: `Your boarding party took ${N(s, c)}${rel}, alive. ${cap(they(c))} stands in your hall with ${their(c)} hands bound and asks what happens now.`,
      opts: [
        { label: `Ransom ${them(c)}`, hint: `+${price} credits. They will remember a fair price, and nothing else.`, go: () => doRansom(s, c) },
        { label: `Send ${them(c)} home`, hint: `No price. ${c.name}${hb && hb.id !== c.id ? ` and ${hb.name}` : ''} will not forget it.`, go: () => doRelease(s, c) },
        { label: `Keep ${them(c)}`, hint: 'Worth 12 points at the peace table. Returned when peace is made.', go: () => { log(s, 'family', `${N(s, c)} stays in your cells.`, true); } },
        { label: `Offer ${them(c)} a place`, hint: rec.ok ? `${c.name} is willing to change sides.` : `${c.name} would refuse.`, off: rec.block || (rec.ok ? '' : 'Too loyal to turn'), go: () => doRecruit(s, c) },
        { label: 'Execute', hint: `Ends a threat. Starts a feud${hb ? ` with ${home.name}` : ''}, and kind rulers will hear of it.`, go: () => doExecute(s, c) },
      ],
    };
  },
  ransom(s, d) {
    const c = s.chars[id(d, 'who')], by = s.realms[id(d, 'by')];
    if (!alive(c) || !by?.alive || c.heldBy !== by.id) return null;
    const b = ruler(s, by), price = c.id === me(s).ruler ? 140 : 80;
    const grim = has(b, 'cruel') || (b.motive === 'vengeance' && s.told.nemesis === by.id);
    return {
      title: `${c.name} is taken`, tone: 'war', faces: [c.id, b.id],
      text: `${N(s, b)} holds your ${link(s, boss(s), c)} ${c.name}. The message is short: ${price} credits, and ${they(c)} comes home.${grim ? ` ${b.name} has a grudge to feed. You are not sure how long ${c.name} has.` : ''}`,
      opts: [
        { label: 'Pay', hint: `-${price} credits. ${c.name} comes home.`, off: me(s).credits < price ? 'You cannot afford it' : '', go: () => {
          me(s).credits -= price; by.credits += price; release(s, c); remember(s, c, boss(s), 25, 'Paid to bring me home', 15);
          log(s, 'family', `${c.name} is ransomed home.`, true);
        } },
        { label: 'Refuse, and wait for peace', hint: grim ? 'They may not wait that long.' : 'Captives are exchanged when peace is made.', go: () => {
          remember(s, c, boss(s), -30, 'Left me in a cell', 15);
          if (grim && chance(s, 0.45)) { log(s, 'war', `${by.name} answers your refusal by executing ${c.name}.`, true); kill(s, c, `was executed by ${by.name}`, b.id); }
        } },
      ],
    };
  },

  // ---- Peace ------------------------------------------------------------------------
  peace(s, d) {
    const w = s.wars.find(x => x.id === id(d, 'war')), r = s.realms[id(d, 'realm')];
    if (!w || !r?.alive) return null;
    return {
      title: `${r.name} asks for terms`, tone: 'court', faces: [r.ruler, boss(s).id],
      text: `${N(s, ruler(s, r))} sends an envoy under a white light. They know how this war is going and want to hear your price.`,
      screen: `peace:${w.id}`,
      opts: [
        { label: 'Open the peace table', hint: 'Choose exactly what to ask for.', go: () => {} },
        { label: 'Send the envoy back', hint: 'Keep fighting. They will ask again.', go: () => {} },
      ],
    };
  },
  terms(s, d) {
    const w = s.wars.find(x => x.id === id(d, 'war')), r = s.realms[id(d, 'realm')];
    if (!w || !r?.alive) return null;
    const t = JSON.parse(String(d.terms)) as Terms;
    t.systems = t.systems.filter(y => s.systems[y].owner === s.player || serves(s, s.systems[y].owner, s.player));
    const list = [...t.systems.map(y => s.systems[y].name), t.gold ? 'credits from your vaults' : '', t.tribute ? 'five years of tribute' : '', t.ward ? 'one of your children as a ward' : ''].filter(Boolean);
    const even = !termCost(s, w, t);
    return {
      title: even ? 'An end to it' : `Terms from ${r.name}`, tone: 'court', faces: [r.ruler, boss(s).id],
      text: even ? `${N(s, ruler(s, r))} proposes that everyone simply goes home. Neither of you has won, and both of you are paying for it.`
        : `${N(s, ruler(s, r))} thinks this war is won and offers to stop. The price: ${list.join(', ')}. Your home world is not on the list.`,
      opts: [
        { label: even ? 'Agree' : 'Accept the terms', hint: even ? 'The war ends with nothing changed.' : 'The war ends today.', go: () => makePeace(s, w, r.id, s.player, t) },
        { label: 'Fight on', hint: 'You can still turn this around.', go: () => {} },
      ],
    };
  },
  exile(s, d) {
    const c = s.chars[id(d, 'who')], r = s.realms[id(d, 'realm')], x = c?.claims?.find(q => q.realm === r?.id);
    if (!alive(c) || !r?.alive || !x || c.realm !== r.id || c.heldBy) return null;
    return {
      title: 'Somebody at the airlock', tone: 'court', faces: [c.id, r.ruler],
      text: `${N(s, c)} came aboard under a false name with one bag. ${cap(they(c))} has a claim on the chair of ${r.name}: ${x.why.charAt(0).toLowerCase()}${x.why.slice(1)}. ${ruler(s, r).name} will want ${them(c)} back.`,
      opts: [
        { label: `Take ${them(c)} in`, hint: `${c.name} lives at your court. You can go to war to put ${them(c)} on that throne, sworn to you. ${ruler(s, r).name} will not like it.`, go: () => moveTo(s, c, me(s)) },
        { label: `Send ${them(c)} back`, hint: `${ruler(s, r).name} is grateful. ${c.name} never forgets it.`, go: () => { remember(s, ruler(s, r), boss(s), 20, `Sent ${c.name} back to me`, 12); remember(s, c, boss(s), -45, 'Handed me over', 25); log(s, 'world', `You send ${c.name} back to ${r.name}.`, true); } },
        { label: 'You saw nobody', hint: 'They travel on.', go: () => { const h = neighbours(s, r.id).map(q => s.realms[q]).find(q => q?.alive && q.id !== s.player && q.liege !== r.id && r.liege !== q.id); if (h) moveTo(s, c, h); } },
      ],
    };
  },
  treaty(s, d) {
    const r = s.realms[id(d, 'realm')];
    if (!r?.alive || tradeOffer(s, r).block) return null;
    return {
      title: `${r.name} wants to trade`, tone: 'court', faces: [r.ruler, boss(s).id],
      text: `${N(s, ruler(s, r))} proposes a trade treaty: open gates for each other's haulers and no tolls. Every road between your worlds pays ${Math.round((TREATY - 1) * 100)}% more, to both of you.`,
      opts: [
        { label: 'Sign it', hint: 'Ends if you go to war with each other.', go: () => signTrade(s, r) },
        { label: 'No', hint: `${ruler(s, r).name} shrugs.`, go: () => {} },
      ],
    };
  },
  callToArms(s, d) {
    const w = s.wars.find(x => x.id === id(d, 'war')), a = s.realms[id(d, 'ally')], f = s.realms[id(d, 'foe')];
    if (!w || !a?.alive || !f?.alive || w.att.concat(w.def).includes(s.player)) return null;
    const side = w.att.includes(a.id) ? 1 : -1, sworn = serves(s, a.id, s.player), word = !!s.deals?.some(x => x.kind === 'guard' && x.a === s.player && x.b === a.id);
    const held2 = hostage(s, s.player, f.id);
    return {
      title: `${a.name} calls`, tone: 'war', faces: [a.ruler, f.ruler],
      text: `${side === -1 ? `${f.name} has attacked ${a.name}` : `${a.name} is marching on ${f.name}`}, and ${ruler(s, a).name} ${sworn ? 'is your vassal. Protecting them is what the oath is for' : word ? 'holds you to your guarantee' : 'reminds you of your pact'}.`,
      opts: [
        { label: sworn ? 'Go to their defence' : 'Honour the pact', hint: `You are at war with ${f.name}. ${ruler(s, a).name} will remember it.`, off: held2 ? `They hold ${held2.name}` : '', go: () => { joinWar(s, w, s.player, side as 1 | -1); remember(s, ruler(s, a), boss(s), 28, 'Came when I called', 15); } },
        { label: 'Stay out of it', hint: sworn ? 'They fight alone, and your crown means nothing to them after this.' : 'The pact ends, badly.', go: () => {
          if (sworn) unbind(a);
          s.pacts = s.pacts.filter(p => !(p.includes(a.id) && p.includes(s.player)));
          dropDeals(s, a.id, s.player);
          remember(s, ruler(s, a), boss(s), -32, 'Left me to fight alone', 15);
          log(s, 'world', `You leave ${a.name} to fight alone.`, true);
        } },
      ],
    };
  },

  // ---- Lords --------------------------------------------------------------------------
  demand(s, d) {
    const r = me(s), c = s.chars[id(d, 'who')], l = r.lords[c?.id];
    if (!alive(c) || !l) return null;
    const wish = String(d.wish);
    const gang = rebels(s, r, c.id);
    const worst = loyaltyReasons(s, r, c.id).filter(x => x.v < 0).sort((a, b) => a.v - b.v)[0];
    const lands = s.systems.filter(y => y.lord === c.id).map(y => y.name);
    const ask = wish === 'tax' ? 'lower taxes on their lands' : wish === 'council' ? 'a seat on your council' : '80 credits to put things right';
    const others = gang.slice(1).map(g => s.chars[g].name);
    return {
      title: `${c.name} wants a word`, tone: 'court', faces: [c.id, boss(s).id],
      text: `${N(s, c)}, who holds ${lands.join(' and ')}, comes to your hall with ${Math.round(l.guard)} strength of guard ships parked outside.${worst ? ` The complaint is plain: "${worst.text}."` : ''} ${cap(they(c))} wants ${ask}.${others.length ? ` ${others.join(' and ')} would follow if it came to a break.` : ''}`,
      opts: [
        { label: wish === 'gift' ? 'Pay' : 'Grant it', hint: wish === 'tax' ? 'Less income, a calmer lord.' : wish === 'council' ? 'A voice at your table. They will be pleased.' : '-80 credits.', off: wish === 'gift' && r.credits < 80 ? 'You cannot afford it' : wish === 'council' && !freeSeats(s, r, c).length ? 'All four seats are taken' : '', go: () => { satisfy(s, r, c.id, wish); log(s, 'realm', `You give ${c.name} what they asked for.`, true); } },
        { label: 'Talk it through', hint: boss(s).skills.charm >= 6 ? `Your charm (${boss(s).skills.charm}) is enough to calm this for now.` : `Your charm (${boss(s).skills.charm}) is below 6. It will not help much.`, go: () => {
          const ok = boss(s).skills.charm >= 6;
          l.plot = ok ? 25 : 80; remember(s, c, boss(s), ok ? 10 : -4, ok ? 'Heard me out' : 'Fobbed me off', 5);
          log(s, 'realm', ok ? `${c.name} leaves calmer than they came.` : `${c.name} leaves unconvinced.`, true);
        } },
        { label: 'Refuse', hint: `${c.name} will break away${others.length ? ' and take others along' : ''}. That is a war.`, go: () => { secede(s, r, gang); } },
        { label: `Arrest ${them(c)}`, hint: `Take ${their(c)} lands now. Every other lord will hate it.`, go: () => {
          for (const y of s.systems) if (y.lord === c.id) y.lord = 0;
          delete r.lords[c.id];
          c.heldBy = s.player;
          for (const k in r.lords) { remember(s, s.chars[k], boss(s), -24, `Arrested ${c.name} at a parley`, 12); r.lords[k].plot += 15; }
          remember(s, c, boss(s), -60, 'Arrested me at a parley', 30, true);
          log(s, 'realm', `${N(s, c)} is arrested in your own hall. The guests leave early.`, true);
        } },
      ],
    };
  },
  traitor(s, d) {
    const c = s.chars[id(d, 'who')];
    if (!alive(c)) return null;
    return {
      title: 'The rebel kneels', tone: 'court', faces: [c.id, boss(s).id],
      text: `${N(s, c)}, who broke your realm in two, is on ${their(c)} knees in the hall ${they(c)} used to feast in. Your lords are watching to learn what kind of ruler you are.`,
      opts: [
        { label: 'Pardon', hint: `${c.name} lives at court, landless. Your lords relax.`, go: () => { release(s, c); remember(s, c, boss(s), 40, 'Spared me when I had earned death', 20); for (const k in me(s).lords) remember(s, s.chars[k], boss(s), 10, 'Showed a rebel mercy', 8); } },
        { label: 'Lock the door', hint: 'Harmless, and still useful.', go: () => { c.heldBy = s.player; } },
        { label: 'Execute', hint: 'No one will try it again soon. Their children will remember.', go: () => { doExecute(s, c); for (const k in me(s).lords) me(s).lords[k].plot = Math.max(0, me(s).lords[k].plot - 25); } },
      ],
    };
  },
  fealty(s, d) {
    const r = s.realms[id(d, 'realm')];
    if (!r?.alive) return null;
    const b = ruler(s, r), n = held(s, r.id).length;
    return {
      title: `${r.name} asks to kneel`, tone: 'court', faces: [b.id, boss(s).id],
      text: `${N(s, b)} has ${n} system${n > 1 ? 's' : ''} left and no friends. ${cap(they(b))} offers you fealty in return for your protection, and would go on ruling ${n > 1 ? 'those lands' : 'that land'} as your vassal.`,
      opts: [
        { label: 'Accept', hint: `${r.name} rules on under your crown, pays tribute and fights in your wars.`, go: () => acceptFealty(s, r) },
        { label: 'Offer friendship instead', hint: 'They stay free and grateful.', go: () => { remember(s, b, boss(s), 40, 'Could have swallowed us and did not', 20, true); if (!pactBlock(s, r)) swearPact(s, r); } },
        { label: 'Decline', go: () => { remember(s, b, boss(s), -8, 'Turned us away', 5); } },
      ],
    };
  },

  turncoat(s, d) {
    const y = s.systems[id(d, 'sys')], r = s.realms[y.owner];
    if (!r?.alive || r.id === s.player || y.occ) return null;
    const c = s.chars[y.lord];
    return {
      title: c ? `${c.name} is tired of their liege` : `Word from ${y.name}`, tone: 'court', faces: c ? [c.id, r.ruler] : [r.ruler],
      text: c ? `${N(s, c)} holds ${y.name} for ${r.name} and has stopped enjoying it. ${cap(they(c))} remembers when your house meant something, and would rather serve someone who will remember who came first.`
        : `${y.name} has not seen its ruler in years, only the tax collector. The dockmasters ask, quietly, whether you would like a second system.`,
      opts: [
        { label: 'Welcome them', hint: `${y.name} is yours. ${r.name} will be furious.`, go: () => defect(s, y.id) },
        { label: `Tell ${ruler(s, r).name}`, hint: 'A favour they will remember.', go: () => remember(s, ruler(s, r), boss(s), 34, 'Warned me about a traitor', 20, true) },
      ],
    };
  },

  // ---- The League and the gates ----------------------------------------------------------
  leagueAgainst(s, d) {
    const l = s.realms[id(d, 'leader')];
    if (!s.league || s.league.target !== s.player || !l) return null;
    const m = s.league.members.map(x => s.realms[x].name);
    return {
      title: 'A League against you', tone: 'war', faces: [l.ruler, ...s.league.members.filter(x => x !== l.id).slice(0, 2).map(x => s.realms[x].ruler)],
      text: `You have grown until your neighbours can't sleep. ${N(s, ruler(s, l))} has brought them together: ${m.join(', ')}. They will come for you together. Marry one, swear a pact with one, or buy one, and that one leaves. Or beat them.`,
      opts: [
        { label: 'Let them come', hint: 'Man the walls and stock the naval bases.', go: () => {} },
        { label: `Strike at ${l.name} first`, hint: 'War with the whole League, now, on your terms.', go: () => { const w = startWar(s, s.player, l.id, { kind: 'league' }); if (w && s.league) for (const x of s.league.members) joinWar(s, w, x, -1); } },
      ],
    };
  },
  leagueInvite(s, d) {
    const l = s.realms[id(d, 'leader')], t = s.realms[id(d, 'target')];
    if (!s.league || !l?.alive || !t?.alive || s.league.target !== t.id) return null;
    return {
      title: 'An invitation', tone: 'court', faces: [l.ruler, t.ruler],
      text: s.league.why === 'lanes' ? `${t.name} has shut its gates, and your trade is stuck behind them too. ${N(s, ruler(s, l))} is gathering a coalition to open the lanes, and wants your name on it.` : `${t.name} holds ${held(s, t.id).length} systems and shows no sign of stopping. ${N(s, ruler(s, l))} is gathering a League to break it, and wants your name on it.`,
      opts: [
        { label: 'Join', hint: `When the League marches on ${t.name}, so do you.`, off: allied(s, t.id, s.player) ? 'You have a pact with them' : '', go: () => { s.league?.members.push(s.player); remember(s, ruler(s, l), boss(s), 20, 'Joined the League', 10); remember(s, ruler(s, t), boss(s), -25, 'Joined the League against me', 12); } },
        { label: `Warn ${ruler(s, t).name}`, hint: `${t.name} will be grateful. The League will not.`, go: () => { remember(s, ruler(s, t), boss(s), 32, 'Warned me about the League', 15); for (const m of s.league?.members ?? []) remember(s, ruler(s, s.realms[m]), boss(s), -12, 'Sold us out to the enemy', 8); } },
        { label: 'Stay out', go: () => {} },
      ],
    };
  },
  farGate(s, d) {
    const r = s.realms[id(d, 'realm')];
    if (!r?.alive) return null;
    return {
      title: 'A far gate wakes', tone: 'war', faces: [r.ruler],
      text: `A gate that has been dead since before the maps lights up at the edge of known space. On the other side: fourteen systems, ${r.name}, and ${N(s, ruler(s, r))}, who rules a realm as strong as anything here and has never heard of you.`,
      opts: [
        { label: 'Send an envoy with gifts', hint: '-60 credits. A good first impression.', off: me(s).credits < 60 ? 'You cannot afford it' : '', go: () => { me(s).credits -= 60; r.credits += 60; remember(s, ruler(s, r), boss(s), 24, 'Greeted us as friends', 15); } },
        { label: 'Watch the gate', go: () => {} },
      ],
    };
  },
  newRival(s, d) {
    const r = s.realms[id(d, 'realm')], c = s.chars[id(d, 'next')];
    if (!r?.alive || !alive(c)) return null;
    const bad = c.mem.find(m => m.dyn === me(s).dyn && m.v < 0);
    return {
      title: `${c.name} takes the chair`, tone: 'court', faces: [c.id, boss(s).id],
      text: `The old head of ${r.name} is dead. ${N(s, c)}, ${age(s, c)}, inherits the chair, the fleet${bad ? `, and the family story about you: "${bad.text.replace('Family: ', '')}."` : '.'} This may be the moment to change how that story ends.`,
      opts: [
        { label: 'Go to the funeral', hint: `${c.name} will remember that you came.`, go: () => { remember(s, c, boss(s), 30, 'Stood beside me at the funeral', 20, true); } },
        { label: 'Send wine and condolences', hint: '-20 credits. Polite.', off: me(s).credits < 20 ? 'You cannot afford it' : '', go: () => { me(s).credits -= 20; remember(s, c, boss(s), 12, 'Sent condolences', 8); } },
        { label: 'Drink to it', hint: 'Your people enjoy the evening. Word gets out.', go: () => { stationThought(s, 8, 'Drank to a dead enemy', 60); remember(s, c, boss(s), -18, 'Celebrated the funeral', 15, true); } },
      ],
    };
  },

  // ---- Family ------------------------------------------------------------------------------
  birth(s, d) {
    const c = s.chars[id(d, 'who')];
    if (!alive(c)) return null;
    const m = s.chars[c.mother], f = s.chars[c.father];
    return {
      title: `A ${c.fem ? 'daughter' : 'son'}`, tone: 'family', faces: [c.id, m.id, f.id],
      text: `${m.name} and ${f.name} have a ${c.fem ? 'girl' : 'boy'}. ${cap(they(c))} is named ${c.name}, and the whole house finds a reason to walk past the Great Hall.`,
      opts: [
        { label: 'Hold a feast', hint: '-30 credits. Everybody remembers a good night.', off: me(s).credits < 30 ? 'You cannot afford it' : '', go: () => { me(s).credits -= 30; stationThought(s, 12, `The feast for ${c.name}`, 100); } },
        { label: 'Keep it in the family', go: () => { for (const p of [m, f]) if (p.id !== boss(s).id) remember(s, p, boss(s), 6, `The quiet days after ${c.name} was born`, 10); } },
      ],
    };
  },
  school(s, d) {
    const c = s.chars[id(d, 'who')];
    if (!alive(c) || adult(s, c)) return null;
    const o = (k: Skill, label: string, hint: string): Opt => ({ label, hint, go: () => { c.focus = k; log(s, 'family', `${c.name} begins to study: ${label.toLowerCase()}.`, true); } });
    return {
      title: `${c.name} is ${age(s, c)}`, tone: 'family', faces: [c.id],
      text: `Old enough to be underfoot everywhere. ${cap(they(c))} should be learning something, and what ${they(c)} learns now will stay.`,
      opts: [
        o('command', 'With the fleet', '+3 Command when grown'), o('steward', 'With the quartermasters', '+3 Stewardship when grown'),
        o('charm', 'With the envoys', '+3 Charm when grown'), o('guile', 'With people you would rather not name', '+3 Guile when grown'),
      ],
    };
  },
  suitor(s, d) {
    const a = s.chars[id(d, 'mine')], b = s.chars[id(d, 'theirs')];
    if (!alive(a) || !alive(b) || !single(s, a) || !single(s, b) || matchOffer(s, a, b).block) return null;
    const r = s.realms[b.realm], rb = ruler(s, r);
    return {
      title: 'A match is proposed', tone: 'family', faces: [b.id, a.id],
      text: `${N(s, rb)} writes that ${rb.id === b.id ? 'marriage is on their mind' : `${their(rb)} ${link(s, rb, b)} ${b.name}, ${age(s, b)}, is unmarried`}, and that your ${link(s, boss(s), a) === 'captain' ? 'own' : link(s, boss(s), a)} ${a.name} is spoken well of.${b.traits.length ? ` People call ${b.name} ${b.traits.join(', ')}.` : ''}`,
      opts: [
        { label: 'Accept the match', hint: `Ties your house to ${r.name}. Pacts come easier.`, go: () => wed(s, a, b) },
        { label: 'Ask what else they offer', hint: has(rb, 'greedy') ? `${rb.name} is greedy. This will offend.` : '+60 credits if they are keen, a small insult if not.', go: () => {
          if (!has(rb, 'greedy') && opinion(s, rb, boss(s)) + (rb.motive === 'legacy' ? 25 : 0) > 10) { r.credits -= 60; me(s).credits += 60; log(s, 'family', `${rb.name} adds a dowry of 60 credits.`, true); wed(s, a, b); }
          else { remember(s, rb, boss(s), -10, 'Haggled over a marriage', 8); log(s, 'family', `${rb.name} does not haggle over family. The match is off.`, true); }
        } },
        { label: 'Decline kindly', go: () => { remember(s, rb, boss(s), -5, 'Declined a match', 4); } },
      ],
    };
  },
  passedOver(s, d) {
    const c = s.chars[id(d, 'who')], r = me(s);
    if (!alive(c) || c.realm !== s.player || r.lords[c.id]) return null;
    const free = s.systems.filter(y => y.owner === s.player && !y.lord && y.id !== r.seat).sort((a, b) => a.rich - b.rich)[0];
    return {
      title: `${c.name} is restless`, tone: 'family', faces: [c.id, boss(s).id],
      text: `Your ${link(s, boss(s), c)} ${c.name} corners you after dinner. ${cap(they(c))} is ${age(s, c)}, ${c.traits.join(', ')}, and tired of being introduced as somebody's relative. ${cap(they(c))} wants something of ${their(c)} own.`,
      opts: [
        { label: free ? `Give ${them(c)} ${free.name}` : `Give ${them(c)} land`, hint: 'A lord of your own blood. Frees haulers. Family rebels less, but it happens.', off: free ? '' : 'You have none to spare', go: () => {
          free!.lord = c.id; r.lords[c.id] = { guard: 60, tax: 1, plot: 0, asked: 0 }; remember(s, c, boss(s), 26, `Gave me ${free!.name}`, 15);
          log(s, 'realm', `${N(s, c)} becomes lord of ${free!.name}.`, true);
        } },
        { label: freeSeats(s, r, c).length ? `Make them ${POSTS[freeSeats(s, r, c)[0]].name}` : 'Name them to the council', hint: '+18 to how they see you, while they hold it.', off: freeSeats(s, r, c).length ? '' : 'All four seats are taken', go: () => seat(s, r, freeSeats(s, r, c)[0], c.id) },
        { label: 'Tell them to wait', hint: `${c.name} has heard that before.`, go: () => { remember(s, c, boss(s), -16, 'Told me to wait', 8); } },
      ],
    };
  },
  affair(s, d) {
    const c = s.chars[id(d, 'who')], p = s.station.people.find(x => x.id === id(d, 'res'));
    if (!alive(c) || !p || c.spouse || c.realm !== s.player) return null;
    return {
      title: 'Below decks', tone: 'family', faces: [c.id], folk: [p.id],
      text: `Your ${link(s, boss(s), c)} ${c.name} has been seen three nights running in the Commons with ${p.name}, ${TRADES[p.knack]?.toLowerCase() ?? 'dockhand'} at ${s.systems[p.at]?.name ?? 'the docks'}. ${cap(they(c))} says it is serious.`,
      opts: [
        { label: 'Bless it', hint: `They marry. No alliance, but ${c.name} is happy and your people love it.`, go: () => {
          const n = makeChar(s, { dyn: newMinorDyn(s), realm: s.player, name: p.name, fem: !c.fem, born: p.born, genes: p.genes.slice() });
          s.station.people = s.station.people.filter(x => x !== p);
          for (const o of s.station.people) { if (o.love === p.id) o.love = 0; if (o.friend === p.id) o.friend = 0; if (o.rival === p.id) o.rival = 0; }
          c.spouse = n.id; n.spouse = c.id;
          remember(s, c, boss(s), 35, 'Let me marry for love', 25); stationThought(s, 14, 'One of ours married into the family', 160);
          log(s, 'family', `${N(s, c)} marries ${p.name} of the lower decks.`, true);
        } },
        { label: 'End it', hint: 'Keeps the match free for an alliance.', go: () => { remember(s, c, boss(s), -28, 'Ended it with someone I loved', 15); p.thoughts.push({ v: -25, text: 'Sent away from someone', until: s.day + YEAR }); stationThought(s, -5, 'Not good enough for them, are we', 80); } },
        { label: 'Notice nothing', go: () => { remember(s, c, boss(s), 6, 'Looked the other way', 5); } },
      ],
    };
  },
  succession(s, d) {
    const dead = s.chars[id(d, 'dead')], c = s.chars[id(d, 'next')];
    if (!dead || !alive(c)) return null;
    const lords = Object.keys(me(s).lords).length;
    return {
      title: `${dead.name} is dead`, tone: 'family', faces: [c.id, dead.id],
      text: `${N(s, dead)} ${dead.cause}, aged ${age(s, dead)}. You are ${N(s, c)} now, ${age(s, c)} years old. The old memories came with the chair, at half their weight.${lords ? ` ${lords} lord${lords > 1 ? 's are' : ' is'} deciding what to make of you.` : ''}`,
      opts: [
        { label: 'Swear to finish what they began', hint: '+10 renown. Your people take heart.', go: () => { me(s).renown += 10; stationThought(s, 8, 'A new hand on the chair', 100); } },
        { label: 'Make your own peace with everyone', hint: 'Every ruler and lord thinks a little better of you.', go: () => {
          for (const r of Object.values(s.realms)) if (r.alive && !r.reaver && r.id !== s.player) remember(s, ruler(s, r), c, 12, 'Began with open hands', 6);
          for (const k in me(s).lords) { remember(s, s.chars[k], c, 14, 'Began with open hands', 8); me(s).lords[k].plot *= 0.6; }
        } },
      ],
    };
  },

  // ---- Your own court --------------------------------------------------------------------------
  feud(s, d) {
    const r = me(s), a = s.chars[id(d, 'a')], b = s.chars[id(d, 'b')];
    if (!alive(a) || !alive(b) || !r.lords[a.id] || !r.lords[b.id]) return null;
    const land = s.systems.find(y => y.lord === b.id)?.name ?? 'the border', envoy = seated(s, r, 'envoy');
    const calm = Math.max(boss(s).skills.charm, envoy?.skills.charm ?? 0), old = a.mem.find(m => m.who === b.id && m.v < 0);
    const rule = (w: Char, l: Char): Opt => ({ label: `Rule for ${w.name}`, hint: `${w.name} +18, ${l.name} -20. They will like each other even less.`, go: () => {
      remember(s, w, boss(s), 18, `Ruled for me against ${l.name}`, 10); remember(s, l, boss(s), -20, `Ruled for ${w.name} over me`, 10);
      remember(s, l, w, -18, 'Won against me in open court', 12); remember(s, w, l, -8, 'Dragged me into court', 8);
      log(s, 'realm', `You rule for ${N(s, w)} against ${N(s, l)}.`, true);
    } });
    return {
      title: 'Two lords, one quarrel', tone: 'court', faces: [a.id, b.id],
      text: `${N(s, a)} accuses ${N(s, b)} of keeping back dock fees at ${land}. ${cap(they(b))} says the fees were never ${a.name}'s to count.${old ? ` Everyone in the hall knows what this is about: "${old.text}."` : ''} Both have brought ledgers. Both have brought friends.`,
      opts: [
        rule(a, b), rule(b, a),
        { label: envoy && envoy.skills.charm >= boss(s).skills.charm ? `Let ${envoy.name} settle it` : 'Sit them down together', hint: calm >= 6 ? `Charm ${calm} is enough. Both leave a little happier, and closer to each other.` : `Charm ${calm} is below 6. Both leave annoyed with you.`, go: () => {
          for (const [x, y] of [[a, b], [b, a]]) { remember(s, x, boss(s), calm >= 6 ? 7 : -9, calm >= 6 ? 'Settled a quarrel fairly' : 'Wasted my time in court', 6); if (calm >= 6) remember(s, x, y, 22, 'Made it up over a long dinner', 12); }
          log(s, 'realm', calm >= 6 ? `${a.name} and ${b.name} leave the hall talking.` : `${a.name} and ${b.name} leave by different doors.`, true);
        } },
        { label: 'Let them settle it themselves', hint: 'Guard ships meet somewhere quiet. Both lose some, the weaker loses more.', go: () => {
          const [w, l] = r.lords[a.id].guard >= r.lords[b.id].guard ? [a, b] : [b, a];
          r.lords[w.id].guard *= 0.85; r.lords[l.id].guard *= 0.55;
          remember(s, l, w, -30, 'Fired on my ships', 15); remember(s, l, boss(s), -10, 'Looked away while we fought', 8);
          log(s, 'realm', `${N(s, w)} and ${N(s, l)} settle it with guns. Both are weaker for it.`, true);
        } },
      ],
    };
  },
  claimSeat(s, d) {
    const r = me(s), c = s.chars[id(d, 'who')], p = String(d.post) as Post, old = seated(s, r, p);
    if (!alive(c) || c.realm !== r.id || c.heldBy || !old || old.id === c.id || seatOf(r, c.id)) return null;
    const k = POSTS[p].skill;
    return {
      title: `${c.name} wants a seat`, tone: 'court', faces: [c.id, old.id],
      text: `${N(s, c)} has been telling anyone who listens that ${old.name} is the wrong ${POSTS[p].name}. ${cap(they(c))} may have a point: ${c.skills[k]} against ${old.skills[k]}. Now ${they(c)} says it to your face, with ${old.name} standing right there.`,
      opts: [
        { label: `Give ${c.name} the seat`, hint: `A better ${POSTS[p].name}. ${old.name} -22, and will not forgive ${c.name}.`, go: () => seat(s, r, p, c.id) },
        { label: `Stand by ${old.name}`, hint: `${old.name} +14. ${c.name} -14.`, go: () => { remember(s, old, boss(s), 14, 'Stood by me in front of the court', 10); remember(s, c, boss(s), -14, 'Passed me over for less', 8); remember(s, old, c, -14, 'Wanted my seat', 8); } },
        { label: 'Laugh it off', hint: has(c, 'proud') ? `${c.name} is proud. This will sting.` : 'Nobody wins, nobody loses much.', go: () => { remember(s, c, boss(s), has(c, 'proud') ? -18 : -5, 'Laughed at me in court', 6); } },
      ],
    };
  },
  skim(s, d) {
    const r = me(s), c = s.chars[id(d, 'who')], p = seatOf(r, c?.id ?? -1), spy = seated(s, r, 'spy');
    if (!alive(c) || (!p && !r.lords[c.id])) return null;
    const honest = Object.values(s.chars).filter(x => !x.died && x.realm === r.id && x.id !== c.id && has(x, 'honest') && (r.lords[x.id] || seatOf(r, x.id)));
    return {
      title: 'The numbers do not add up', tone: 'court', faces: [c.id, ...(spy && spy.id !== c.id ? [spy.id] : [])],
      text: `${spy && spy.id !== c.id ? `${spy.name} puts two ledgers on your desk` : 'Somebody leaves two ledgers on your desk'}. One is what ${N(s, c)}${p ? `, your ${POSTS[p].name},` : ''} reported. The other is what arrived. The difference is about seventy credits.`,
      opts: [
        { label: 'Make them pay it back', hint: `+70 credits. ${c.name} -18.`, go: () => { r.credits += 70; remember(s, c, boss(s), -18, 'Shamed me over money', 10); } },
        ...(p ? [{ label: 'Throw them off the council', hint: `${c.name} -22. The rest of the court sees you mean it (+6).`, go: () => { seat(s, r, p, 0); for (const k in r.lords) if (Number(k) !== c.id) remember(s, s.chars[k], boss(s), 6, 'Keeps an honest table', 6); } }] : []),
        { label: 'Say you know, and say no more', hint: `${c.name} owes you one (+16).${honest.length ? ` ${honest.map(x => x.name).join(' and ')} will hear of it (-10).` : ''}`, go: () => { remember(s, c, boss(s), 16, 'Kept my secret', 10); for (const x of honest) remember(s, x, boss(s), -10, 'Lets thieves sit at the table', 8); } },
      ],
    };
  },
  courtMatch(s, d) {
    const r = me(s), a = s.chars[id(d, 'a')], b = s.chars[id(d, 'b')], la = s.chars[id(d, 'la')], lb = s.chars[id(d, 'lb')];
    if (![a, b, la, lb].every(alive) || !single(s, a) || !single(s, b) || !r.lords[la.id] || !r.lords[lb.id] || a.realm !== r.id || b.realm !== r.id) return null;
    const own = Object.values(s.chars).find(x => !x.died && x.realm === r.id && x.dyn === r.dyn && x.id !== r.ruler && x.fem !== a.fem && single(s, x));
    const who = (x: Char, l: Char) => (x.id === l.id ? N(s, l) : `${l.name}'s ${link(s, l, x)} ${x.name}`);
    return {
      title: 'Two houses at your table', tone: 'family', faces: [a.id, b.id],
      text: `${cap(who(a, la))} and ${who(b, lb)} ask your leave to marry. It is a good match. It would also mean that ${N(s, la)} and ${N(s, lb)}, who both hold land from you, become one family.`,
      opts: [
        { label: 'Give your blessing', hint: 'Both lords +15. From now on, if one rises the other probably follows.', go: () => { marry(s, a, b, r.id); for (const [x, y] of [[la, lb], [lb, la]]) { remember(s, x, boss(s), 15, 'Blessed the match', 12); remember(s, x, y, 38, 'Our families are one', 25); } log(s, 'family', `${N(s, a)} marries ${N(s, b)}. Two of your lords are now one family.`, true); } },
        ...(own ? [{ label: `Offer ${own.name} to ${a.name} instead`, hint: `Ties ${la.name} to you, not to ${lb.name}. ${lb.name} -12.`, go: () => { marry(s, own, a, r.id); remember(s, la, boss(s), 30, 'Married into your family', 25); remember(s, lb, boss(s), -12, 'Broke up a match for your own ends', 10); log(s, 'family', `${N(s, own)} marries ${N(s, a)}.`, true); } }] : []),
        { label: 'Refuse', hint: 'Both lords -14. They stay strangers.', go: () => { for (const x of [la, lb]) remember(s, x, boss(s), -14, 'Forbade a good match', 10); } },
      ],
    };
  },
  borderPlea(s, d) {
    const r = me(s), c = s.chars[id(d, 'who')], foe = s.realms[id(d, 'foe')];
    const y = s.systems.find(q => q.lord === c?.id && q.owner === r.id);
    if (!alive(c) || !r.lords[c.id] || !foe?.alive || !y) return null;
    return {
      title: `${c.name} counts ships`, tone: 'court', faces: [c.id, foe.ruler],
      text: `${N(s, c)} puts a chart on your table. ${foe.name} is next door to ${y.name} with ${Math.round(realmPower(s, foe.id))} strength of warships. "And ours," ${they(c)} says, "are where, exactly?"`,
      opts: [
        { label: 'Promise a fleet', hint: 'Have one within 3 jumps in 90 days: +20. Break your word: -26.', go: () => { s.told[`promise${c.id}`] = s.day + 90; log(s, 'realm', `You promise ${c.name} a fleet near ${y.name} within 90 days.`, true); } },
        { label: `Pay for better walls at ${y.name}`, hint: `${FORT[Math.min(FORT_MAX, y.bastion + 1)].name}, ${buildCost(y, 'fort').days} days: -${buildCost(y, 'fort').alloy} alloy, -${buildCost(y, 'fort').credits} credits. ${c.name} +14.`, off: buildBlock(s, r, y, 'fort'), go: () => { startBuild(s, r, y, 'fort'); remember(s, c, boss(s), 14, `Fortified ${y.name}`, 10); } },
        { label: 'Tell them to hold the line', hint: `${c.name} -12.`, go: () => remember(s, c, boss(s), -12, 'Left my border open', 8) },
      ],
    };
  },

  // ---- Neighbours -----------------------------------------------------------------------------
  pactOffer(s, d) {
    const r = s.realms[id(d, 'realm')];
    if (!r?.alive || pactBlock(s, r)) return null;
    const foes = enemiesOf(s, r.id).map(x => s.realms[x].name);
    return {
      title: `${r.name} offers a pact`, tone: 'court', faces: [r.ruler, boss(s).id],
      text: `${N(s, ruler(s, r))} proposes a simple thing: attack one of you, fight both.${foes.length ? ` ${cap(they(ruler(s, r)))} is at war with ${foes.join(' and ')}.` : ''}`,
      opts: [
        { label: 'Swear it', go: () => swearPact(s, r) },
        { label: 'Not now', go: () => { remember(s, ruler(s, r), boss(s), -4, 'Would not swear a pact', 3); } },
      ],
    };
  },
  famine(s, d) {
    const r = s.realms[id(d, 'realm')], b = r?.alive ? ruler(s, r) : undefined;
    if (!b || r.id === s.player) return null;
    const foe = hostile(s, r.id, s.player) || opinion(s, b, boss(s)) < -20;
    return {
      title: `Hunger at ${s.systems[r.seat].name}`, tone: 'court', faces: [b.id],
      text: `A blight has gone through the farms of ${r.name}. ${N(s, b)} is asking everyone for food${foe ? ', even you, which must have cost something' : ''}.`,
      opts: [
        { label: 'Send food', hint: '-40 food. The kind of thing people remember for a generation.', off: me(s).food < 45 ? 'You have none to spare' : '', go: () => { me(s).food -= 40; r.food += 40; remember(s, b, boss(s), 34, 'Fed us when we starved', 25, true); log(s, 'world', `You feed ${r.name} through the blight.`, true); } },
        { label: 'Sell it to them', hint: '-40 food, +110 credits.', off: me(s).food < 45 ? 'You have none to spare' : '', go: () => { me(s).food -= 40; me(s).credits += 110; r.credits -= 110; remember(s, b, boss(s), -8, 'Made money from our hunger', 10); } },
        { label: 'Say you have none', go: () => { r.food = Math.max(0, r.food - 40); remember(s, b, boss(s), -12, 'Let us starve', 10); } },
      ],
    };
  },
  sabotage(s, d) {
    const r = s.realms[id(d, 'realm')], b = r?.alive ? ruler(s, r) : undefined;
    if (!b) return null;
    const why = b.mem.filter(m => m.who === boss(s).id || m.dyn === boss(s).dyn).sort((x, y) => memNow(s, x) - memNow(s, y))[0];
    return {
      title: 'A knife in the reactor room', tone: 'station', faces: [b.id],
      text: `Your people caught someone with a cutting torch where no torch should be. Under questioning they give a name: ${N(s, b)}.${why && why.v < 0 ? ` It fits. "${why.text.replace('Family: ', '')}."` : ''}`,
      opts: [
        { label: 'Make it public', hint: `Every other ruler thinks less of ${b.name}.`, go: () => { for (const o of Object.values(s.realms)) if (o.alive && !o.reaver && o !== r && o.id !== s.player) { remember(s, ruler(s, o), b, -14, 'Sends saboteurs', 8); remember(s, ruler(s, o), boss(s), 4, 'Was wronged', 4); } remember(s, b, boss(s), -10, 'Shamed me in front of everyone', 8); } },
        { label: 'Send them back with a message', hint: `Your guile (${boss(s).skills.guile}) ${boss(s).skills.guile >= 6 ? 'turns this one into yours. +70 credits of secrets sold.' : 'is not enough to turn them. They simply leave.'}`, go: () => { if (boss(s).skills.guile >= 6) { me(s).credits += 70; log(s, 'world', `The saboteur works for you now.`, true); } } },
        { label: 'Use it as a reason for war', hint: `War with ${r.name}.`, off: hostile(s, s.player, r.id) ? 'Already at war' : hostage(s, s.player, r.id) ? 'They hold one of yours' : '', go: () => { startWar(s, s.player, r.id, { kind: 'avenge', who: boss(s).id }); } },
      ],
    };
  },
  runaway(s, d) {
    const r = s.realms[id(d, 'realm')], c = s.chars[id(d, 'who')];
    if (!r?.alive || !alive(c) || c.realm !== r.id || c.heldBy) return null;
    const b = ruler(s, r);
    return {
      title: 'Someone at the airlock', tone: 'court', faces: [c.id, b.id],
      text: `${N(s, c)}, ${link(s, b, c)} of ${N(s, b)}, has crossed the dark in a stolen skiff and is asking for shelter. ${cap(they(c))} would rather not explain in the corridor.`,
      opts: [
        { label: 'Take them in', hint: `${c.name} joins your court (Command ${c.skills.command}, Guile ${c.skills.guile}). ${b.name} will be furious.`, go: () => {
          const sp = s.chars[c.spouse]; if (sp) sp.spouse = 0; c.spouse = 0;
          for (const f of s.fleets) if (f.cmd === c.id) f.cmd = 0;
          c.realm = s.player; remember(s, c, boss(s), 36, 'Opened the door to me', 25); remember(s, b, boss(s), -26, `Sheltered ${c.name}`, 12);
          log(s, 'family', `${N(s, c)} joins your court.`, true);
        } },
        { label: 'Send them home', hint: `${b.name} will be grateful.`, go: () => { remember(s, b, boss(s), 20, `Sent ${c.name} back to me`, 12); remember(s, c, boss(s), -35, 'Sent me back', 20); } },
      ],
    };
  },

  // ---- The station ------------------------------------------------------------------------------
  strike(s) {
    const a = aboard(s);
    if (a.length < 4 || mood(s) > 38) return null;
    const lead = a.slice().sort((x, y) => x.mood - y.mood)[0];
    return {
      title: 'Tools down', tone: 'station', faces: [], folk: aboard(s).slice().sort((x, y) => x.mood - y.mood).slice(0, 3).map(p => p.id),
      text: `Nobody turned up for first shift. ${lead.name} is standing on a crate in the Commons, reading from a list. It is a fair list.`,
      opts: [
        { label: 'Give them what they ask', hint: '-60 credits. Mood jumps.', off: me(s).credits < 60 ? 'You cannot afford it' : '', go: () => { me(s).credits -= 60; stationThought(s, 24, 'They listened to us', 150); } },
        { label: 'Go down and talk', hint: boss(s).skills.charm >= 6 ? 'You are good at this.' : 'You are not good at this.', go: () => { if (boss(s).skills.charm >= 6) stationThought(s, 15, 'The boss came down in person', 120); else { stationThought(s, 4, 'At least they came down', 60); s.station.strike = s.day + 12; } } },
        { label: 'Wait it out', hint: 'Twenty-five days of almost no work.', go: () => { s.station.strike = s.day + 25; } },
      ],
    };
  },
  refugees(s, d) {
    const n = id(d, 'n');
    return {
      title: 'Lights in the dark', tone: 'station', faces: [],
      text: `A hauler with no transponder is drifting toward the dock. ${n} people aboard, running from ${d.from}. They have nothing with them and nowhere else to go.`,
      opts: [
        { label: 'Open the dock', hint: `+${n} residents, whether or not there are homes for them.`, go: () => { for (let i = 0; i < n; i++) newResident(s).thoughts.push({ v: 15, text: 'Somebody let us in', until: s.day + 200 }); log(s, 'station', `${n} refugees come aboard.`, true); } },
        { label: 'Feed them and point the way', hint: '-15 food.', go: () => { me(s).food = Math.max(0, me(s).food - 15); } },
        { label: 'Turn them away', hint: 'Your people watched the lights go.', go: () => stationThought(s, -9, 'We turned people away', 100) },
      ],
    };
  },
  brawl(s, d) {
    const a = s.station.people.find(p => p.id === id(d, 'a')), b = s.station.people.find(p => p.id === id(d, 'b'));
    if (!a || !b || a.fleet || b.fleet) return null;
    return {
      title: 'Blood in the Commons', tone: 'station', faces: [], folk: [a.id, b.id],
      text: `${a.name} and ${b.name} have hated each other for months, and tonight there was a wrench involved. Both will live. Half the town has picked a side.`,
      opts: [
        { label: `Back ${a.name}`, hint: `${a.name} is grateful for a year. ${b.name} sulks for one.`, go: () => { b.thoughts.push({ v: -22, text: 'Blamed for the fight', until: s.day + YEAR }); a.thoughts.push({ v: 12, text: 'They took my side', until: s.day + YEAR }); } },
        { label: `Back ${b.name}`, hint: `${b.name} is grateful for a year. ${a.name} sulks for one.`, go: () => { a.thoughts.push({ v: -22, text: 'Blamed for the fight', until: s.day + YEAR }); b.thoughts.push({ v: 12, text: 'They took my side', until: s.day + YEAR }); } },
        { label: 'Make them share a shift', hint: 'Could go either way.', go: () => { if (chance(s, 0.6)) { a.rival = 0; b.rival = 0; a.friend = b.id; b.friend = a.id; log(s, 'station', `Against all odds, ${a.name} and ${b.name} are friends now.`, true); } else { for (const p of [a, b]) p.thoughts.push({ v: -14, text: `Stuck on shift with ${p === a ? b.name : a.name}`, until: s.day + 200 }); log(s, 'station', `${a.name} and ${b.name} are not speaking, loudly.`, true); } } },
      ],
    };
  },
};

export const viewEvent = (s: State, e: Ev): View | null => EVENTS[e.kind]?.(s, e.d) ?? null;

/** Take one choice and drop the event. */
export function choose(s: State, e: Ev, i: number): void {
  const v = viewEvent(s, e);
  s.events = s.events.filter(x => x.id !== e.id);
  const o = v?.opts[i];
  if (o && !o.off) o.go();
}

// ---- Stories -----------------------------------------------------------------------------------

interface Story { k: string; w: number; d: Ev['d']; gap: number }
/** What your own court could bring to you today. */
export function petitions(s: State): Story[] {
  const p = me(s), out: Story[] = [];
  const lords = Object.keys(p.lords).map(Number).filter(x => alive(s.chars[x]) && !s.chars[x].heldBy);
  const people = Object.values(s.chars).filter(c => !c.died && c.realm === p.id && !c.heldBy && c.id !== p.ruler && adult(s, c));
  let worst = 0, pair: number[] = [];
  for (const a of lords) for (const b of lords) if (a !== b) { const v = opinion(s, s.chars[a], s.chars[b]); if (v < worst) { worst = v; pair = [a, b]; } }
  if (pair.length && worst < -8) out.push({ k: 'feud', w: 3, d: { a: pair[0], b: pair[1] }, gap: 3 * YEAR });
  for (const post of POST_IDS) {
    const old = seated(s, p, post), k = POSTS[post].skill;
    if (!old) continue;
    const c = people.filter(x => !seatOf(p, x.id) && x.skills[k] >= old.skills[k] + 2 && (has(x, 'ambitious') || has(x, 'proud') || has(x, 'bold') || !!p.lords[x.id])).sort((a, b) => b.skills[k] - a.skills[k])[0];
    if (c) out.push({ k: 'claimSeat', w: 2, d: { who: c.id, post }, gap: 3 * YEAR });
  }
  const thief = people.find(c => (seatOf(p, c.id) || p.lords[c.id]) && (has(c, 'greedy') || (has(c, 'sly') && !has(c, 'content'))));
  if (thief) out.push({ k: 'skim', w: 2, d: { who: thief.id }, gap: 5 * YEAR });
  // A match between two lords' households, which makes them allies.
  const house = (l: number) => people.filter(c => c.dyn === s.chars[l].dyn && single(s, c) && age(s, c) < 45);
  for (const la of lords) for (const lb of lords) {
    if (la >= lb || s.chars[la].dyn === s.chars[lb].dyn || opinion(s, s.chars[la], s.chars[lb]) < -15) continue;
    for (const a of house(la)) { const b = house(lb).find(x => x.fem !== a.fem && Math.abs(x.born - a.born) < 14 * YEAR); if (b) { out.push({ k: 'courtMatch', w: 2, d: { a: a.id, b: b.id, la, lb }, gap: 5 * YEAR }); break; } }
  }
  for (const f of fronts(s, p.id)) {
    if (f.state !== 'open' && f.state !== 'thin') continue;
    const l = lords.find(x => !s.told[`promise${x}`] && f.sys.some(y => s.systems[y].lord === x));
    if (l) { out.push({ k: 'borderPlea', w: 2, d: { who: l, foe: f.foe }, gap: 3 * YEAR }); break; }
  }
  return out;
}
export const COURT_COST = 40;
export const courtBlock = (s: State) => ((s.told.held ?? 0) > s.day ? `Again in ${Math.ceil(s.told.held - s.day)} days` : me(s).credits < COURT_COST ? `Needs ${COURT_COST} credits` : '');
/** Open the hall: everyone sworn to you feels heard, and somebody brings a petition. Once a year. */
export function holdCourt(s: State): string {
  const no = courtBlock(s);
  if (no) return no;
  const p = me(s);
  p.credits -= COURT_COST; s.told.held = s.day + YEAR;
  for (const c of Object.values(s.chars)) if (!c.died && c.realm === p.id && (p.lords[c.id] || seatOf(p, c.id))) remember(s, c, boss(s), 9, 'Kept an open hall', 3);
  const list = petitions(s).filter(x => x.k !== 'borderPlea' || !(s.told.borderPlea > s.day)), got = list.length ? pick(s, list) : null;
  if (got) { s.told[got.k] = s.day + got.gap; s.lastStory = s.day; s.events.push({ id: s.next++, kind: got.k, day: s.day, d: got.d }); }
  log(s, 'realm', got ? 'You open the hall, and somebody is already waiting.' : 'You open the hall. For once, nobody has a complaint.', true);
  return '';
}

/** Pick something worth telling from what is going on. At most one every month or so. */
export function storyTick(s: State): void {
  if (s.autopilot || s.events.length || s.day - s.lastStory < 38) return;
  const p = me(s), b = boss(s);
  const told = (k: string) => (s.told[k] ?? 0) > s.day;
  const list: Story[] = [];
  const add = (k: string, w: number, d: Ev['d'], gap: number) => { if (!told(k)) list.push({ k, w, d, gap }); };

  for (const x of petitions(s)) add(x.k, x.w, x.d, x.gap);
  const mine = Object.values(s.chars).filter(c => !c.died && c.realm === p.id && c.dyn === p.dyn && !c.heldBy);
  for (const c of mine) {
    if (!adult(s, c) && age(s, c) >= 7 && !c.focus) add('school', 8, { who: c.id }, 1);
    if (single(s, c) && !told('suitor')) {
      const opts = matches(s, c).filter(o => o.realm !== s.player && s.dyns[o.dyn]?.color && matchOffer(s, c, o).ok);
      if (opts.length) add('suitor', 3, { mine: c.id, theirs: pick(s, opts).id }, 3 * YEAR);
    }
    if (adult(s, c) && c.id !== p.ruler && !p.lords[c.id] && !seatOf(p, c.id) && (has(c, 'ambitious') || has(c, 'proud')) && !told(`rest${c.id}`)) {
      add('passedOver', 3, { who: c.id }, 4 * YEAR);
    }
    if (single(s, c) && c.id !== p.ruler && age(s, c) < 34) {
      const r = aboard(s).filter(q => q.fem !== c.fem && !q.love && s.day - q.born < 36 * YEAR);
      if (r.length) add('affair', 1.2, { who: c.id, res: pick(s, r).id }, 9 * YEAR);
    }
  }
  const close = neighbours(s, p.id).map(x => s.realms[x]).filter((r): r is Realm => !!r?.alive);
  for (const r of close) {
    const o = opinion(s, ruler(s, r), b);
    add('famine', 0.5, { realm: r.id }, 11 * YEAR);
    if (o < -25 && !allied(s, r.id, p.id)) add('sabotage', 1.2, { realm: r.id }, 9 * YEAR);
    const run = Object.values(s.chars).find(c => !c.died && c.realm === r.id && c.id !== r.ruler && !c.heldBy && !isLord(s, c) && adult(s, c) && age(s, c) < 50 && opinion(s, c, ruler(s, r)) < -8);
    if (run) add('runaway', 1.2, { realm: r.id, who: run.id }, 7 * YEAR);
    if (o > 15 && pactOffer(s, r).ok) add('pactOffer', 1, { realm: r.id }, 4 * YEAR);
  }
  if (s.wars.length) {
    const w = pick(s, s.wars), y = s.systems.find(q => q.occ && !w.att.concat(w.def).includes(p.id));
    if (y) add('refugees', 2, { n: 2 + Math.floor(clamp(realmPower(s, p.id) / 800, 0, 3)), from: y.name }, 8 * YEAR);
  }
  const feud = aboard(s).find(q => q.rival && aboard(s).some(o => o.id === q.rival));
  if (feud && !s.systems.some(y => y.owner === p.id && y.extra?.includes('watch'))) add('brawl', 1, { a: feud.id, b: feud.rival }, 9 * YEAR);

  if (!list.length) return;
  let t = list.reduce((n, x) => n + x.w, 0) * Math.abs(Math.sin(s.day * 12.9898 + s.rng * 1e-6));
  const got = list.find(x => (t -= x.w) <= 0) ?? list[0];
  s.told[got.k] = s.day + got.gap;
  if (got.k === 'passedOver') s.told[`rest${got.d.who}`] = s.day + 9 * YEAR;
  s.lastStory = s.day;
  s.events.push({ id: s.next++, kind: got.k, day: s.day, d: got.d });
}
