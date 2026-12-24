// What a person's skills do, who teaches whom, who has a claim on which chair, and the smaller
// deals between houses. Pieces of cards, used by the Court and Diplomacy screens.

import {
  adult, age, alive, crown, fullName, hostile, isLord, isRuler, me, neighbours, ruler, seatOf, serves, vassals, type Char, type Realm, type Skill, type State,
} from '../dynasty/core.ts';
import { SHELTER, claimants, hosted, shelter, shelterOffer } from '../dynasty/claims.ts';
import { STIR, TREATIES, buyLand, buyOffer, caught, dealsOf, dropDeals, guardOffer, hasDeal, landPrice, signGuard, signTrade, stir, stirBlock, stirs, tradeOffer, urge, urgeOffer } from '../dynasty/deals.ts';
import { SKILLS, SKILL_NAME, UNTIL, findTeachers, inChair, learns, limit, skillUse, subject, teacher, teachers, young } from '../dynasty/school.ts';
import { heirs, remember } from '../dynasty/people.ts';
import { turnVassals } from '../dynasty/compact.ts';
import { TREATY } from '../dynasty/trade.ts';
import { G, acts, ask, btn, close, esc, link, many, n0, open, realmDot, signed, tip, toast, tone } from './ctx.ts';
import { charFace } from './portrait.ts';

// ---- Skills ------------------------------------------------------------------------------------------

const useTip = (k: Skill, n: number) => `<b>${SKILL_NAME[k]} ${n}</b>${skillUse(k, n).map(([job, what]) => `<br>${job}: ${what}`).join('')}`;
export const skillBox = (c: Char) => `<div class="skills">${SKILLS.map(k => `<div${tip(useTip(k, c.skills[k]))}><b>${c.skills[k]}</b><small>${SKILL_NAME[k]}</small></div>`).join('')}</div>`;
/** What this person's skills do right now, in the jobs they hold. */
export function jobBox(s: State, c: Char): string {
  if (!adult(s, c)) return '';
  const r = s.realms[c.realm], post = seatOf(r, c.id), jobs: string[] = [];
  if (isRuler(s, c)) jobs.push('As ruler');
  if (isLord(s, c)) jobs.push('As governor');
  if (post) jobs.push({ marshal: 'As marshal', steward: 'As steward', envoy: 'As envoy', spy: 'As spymaster' }[post]);
  if (s.fleets.some(f => f.cmd === c.id)) jobs.push('Leading a fleet');
  const rows = SKILLS.flatMap(k => skillUse(k, c.skills[k]).filter(([job]) => jobs.includes(job)).map(([job, what]) => ({ job, what, k })));
  if (rows.length) return `<h3>What it is worth now</h3>${rows.map((x, i) => `<div class="kv wrap"><span style="white-space:nowrap">${rows[i - 1]?.job === x.job ? '' : x.job}</span><span style="text-align:right">${x.what}</span></div>`).join('')}`;
  if (c.realm !== s.player || c.heldBy) return '';
  const top = SKILLS.slice().sort((a, b) => c.skills[b] - c.skills[a])[0];
  return `<h3>Best used</h3>${skillUse(top, c.skills[top]).filter(([job]) => job !== 'As ruler').map(([job, what]) => `<div class="kv wrap"><span>${job}</span><span style="text-align:right">${what}</span></div>`).join('')}`;
}

// ---- Teaching --------------------------------------------------------------------------------------------

export function pupilBox(s: State, c: Char): string {
  if (c.realm !== s.player || !young(s, c) || c.heldBy) return '';
  const m = teacher(s, c), p = learns(s, c), k = subject(c);
  return `<h3${tip(`From 6 to ${UNTIL} a person can learn one skill from one teacher, up to what the teacher knows. A good teacher works faster, and some of their character rubs off on children. An academy on any world of yours speeds it up by half.`)}>Training</h3>
  <div class="kv"><span>Learns</span><b>${SKILL_NAME[k]}${m ? ` from ${link(s, m, m.name)}` : ''}</b></div><small>${m && p ? `${n0(p * 100)}% chance of another point each year, up to ${limit(s, c, m)}.` : m ? `${esc(m.name)} has nothing left to teach here.` : 'Nobody teaches them.'}</small>
  <div class="row wrap">${btn(m ? 'Change the lessons' : 'Find a teacher', 'teach', c.id)}</div>`;
}
/** The next generation at a glance: who would take over and what that would change, and who is learning what. */
export function nextGen(s: State): string {
  const r = me(s), boss = ruler(s, r), now = inChair(s, r, boss), list = heirs(s, r).slice(0, 4), kids = Object.values(s.chars).filter(c => c.realm === r.id && c.dyn === r.dyn && c.id !== r.ruler && young(s, c) && !c.heldBy).sort((a, b) => a.born - b.born);
  const cell = (v: number, was: number, sign = false) => `<b class="num ${v > was ? 'ok' : v < was ? 'bad' : ''}">${sign ? signed(v) : v}</b>`;
  const row = (c: Char, first: boolean) => {
    const q = inChair(s, r, c);
    return `<div class="heir ${first ? 'on' : ''}">${charFace(s, c, 34)}<span>${link(s, c, c.name)}<small>${age(s, c)}${c.id === r.ruler ? ', you' : first ? ', heir' : ''}</small></span>${cell(q.grip, now.grip)}${cell(q.reach, now.reach)}${cell(q.vassals, now.vassals)}${cell(q.liked, now.liked, true)}${c.id === r.ruler || first ? '<i></i>' : btn('Name', 'heir', c.id, { cls: 'mini', tip: 'Make them your heir. The one passed over will remember it.' })}</div>`;
  };
  return `<h2 style="font-size:16px">The next generation</h2>
  <div class="heir top"><i></i><span></span>${[['Rules', 'Worlds they can run themselves'], ['Governs', 'Governed worlds they can keep an eye on'], ['Vassals', 'Oaths they can keep'], ['Liked', 'What everybody thinks of them before anything has happened']].map(([a, b]) => `<small${tip(b)}>${a}</small>`).join('')}<i></i></div>
  ${row(boss, false)}${list.map((c, i) => row(c, i === 0)).join('') || '<small>No heir. Marry somebody, or the house ends with you.</small>'}
  ${kids.length ? `<h3>In training</h3>${kids.slice(0, 8).map(c => { const m = teacher(s, c), p = learns(s, c); return `<div class="kv"><span>${link(s, c, c.name)}, ${age(s, c)}</span><span>${SKILL_NAME[subject(c)]} ${c.skills[subject(c)]}${m ? ` with ${esc(m.name)}, ${n0(p * 100)}%/year` : ''} ${btn(m && p ? 'change' : 'find teacher', 'teach', c.id, { cls: 'mini' })}</span></div>`; }).join('')}` : ''}
  <div class="check top ${r.autoBuild?.school !== false ? 'on' : ''}" data-act="autoTeach"><i></i><div class="grow">Find teachers for them by itself<small>Once a year, for everyone of the family who is learning nothing.</small></div></div>`;
}

// ---- Claims -----------------------------------------------------------------------------------------------

const strongText = 'A strong claim: when you go to war for it, unhappy vassals of theirs change sides and their governors start to plot. The chair is cheap to ask for at the peace table.';
const weakText = 'A weak claim: enough for a war, and the chair costs less at the peace table. Nobody changes sides for it.';
/** The claims one person has. */
export function claimBox(s: State, c: Char): string {
  const list = (c.claims ?? []).filter(x => s.realms[x.realm]?.alive);
  if (!list.length || isRuler(s, c)) return '';
  return `<h3>Claims</h3>${list.map(x => {
    const r = s.realms[x.realm], own = r.id === s.player, mine = c.realm === s.player || c.heldBy === s.player;
    return `<div class="alert ${own ? 'bad' : 'info'}" style="cursor:default"><b>${realmDot(r, own ? 'Your own chair' : `The chair of ${r.name}`)}</b> <span class="tag"${tip(x.strong ? strongText : weakText)}>${x.strong ? 'strong' : 'weak'}</span><br><small>${esc(x.why)}</small>
    ${own ? '' : mine ? (hostile(s, s.player, r.id) ? '<small>You are at war with them now.</small>' : adult(s, c) && !isLord(s, c) ? `<div class="row wrap">${btn(`Go to war for ${esc(c.name)}`, 'claimWar', r.id, { b: c.id, cls: 'primary' })}</div>` : '<small>Only somebody of age without lands can press it.</small>')
      : ask(`Offer shelter (${SHELTER} cr)`, 'shelter', c.id, shelterOffer(s, c, r.id), r.id) + (shelterOffer(s, c, r.id).block ? `<small>${esc(shelterOffer(s, c, r.id).block)}</small>` : '')}</div>`;
  }).join('')}`;
}
/** Everyone who could take this house's chair, and where they live. */
export function claimList(s: State, r: Realm): string {
  const list = claimants(s, r.id).slice(0, 5);
  if (!list.length) return '';
  return `<h3${tip('People born to this chair while somebody else sits in it. Take one in and you have a reason for war, and a friend to put on that throne.')}>Who else wants this chair</h3>${list.map(c => { const x = c.claims!.find(q => q.realm === r.id)!, h = s.realms[c.realm]; return `<div class="item" data-act="who" data-a="${c.id}">${charFace(s, c, 38)}<div class="grow"><b>${esc(fullName(s, c))}, ${age(s, c)}</b><small${tip(esc(x.why))}>${esc(x.why)}</small></div><small style="text-align:right">${x.strong ? '<span class="warn">strong</span>' : 'weak'}<br>${c.heldBy ? 'in a cell' : c.realm === r.id ? 'at home' : c.realm === s.player ? '<span class="ok">with you</span>' : esc(h?.name.replace(/^House /, '') ?? '')}</small></div>`; }).join('')}`;
}
/** On the Court screen: claims you could press, and who wants your own chair. */
export function claimsHere(s: State): string {
  const mine = hosted(s, s.player), against = claimants(s, s.player).filter(c => adult(s, c)).slice(0, 4);
  if (!mine.length && !against.length) return '';
  const row = (c: Char, text: string, note: string) => `<div class="item" data-act="who" data-a="${c.id}">${charFace(s, c, 38)}<div class="grow"><b>${esc(fullName(s, c))}</b><small>${text}</small></div><small>${note}</small></div>`;
  return `${mine.length ? `<h3${tip('You can go to war to put them on that throne. They swear to you for it.')}>Claims you could press</h3>${mine.slice(0, 6).map(x => row(x.c, `${realmDot(x.realm)} · ${esc(x.why)}`, x.strong ? '<span class="ok">strong</span>' : 'weak')).join('')}` : ''}
  ${against.length ? `<h3${tip('As long as they live at your court and like you, nothing happens. Unhappy ones run to a neighbour.')}>Who wants your chair</h3>${against.map(c => row(c, esc(c.claims!.find(x => x.realm === s.player)!.why), c.realm === s.player ? 'at your court' : `with ${esc(s.realms[c.realm]?.name ?? 'nobody')}`)).join('')}` : ''}`;
}
/** How many vassals of theirs would change sides for a strong claim. */
export const wouldTurn = (s: State, r: Realm) => turnVassals(s, r).length;

// ---- Deals ----------------------------------------------------------------------------------------------------

/** On the card of another ruler: what you can sign, and what you can do behind their back. */
export function dealBox(s: State, r: Realm): string {
  if (r.reaver || serves(s, r.id, s.player)) return '';
  const trade = hasDeal(s, 'trade', s.player, r.id), guard = hasDeal(s, 'guard', s.player, r.id), done: string[] = [];
  if (trade) done.push(`<div class="kv"><span${tip(`Roads between your worlds pay ${n0((TREATY - 1) * 100)}% more and nobody pays tolls.`)}>Trade treaty</span>${btn('End it', 'dealEnd', r.id, { b: 'trade', cls: 'mini' })}</div>`);
  if (guard) done.push(`<div class="kv"><span${tip('If anybody attacks them you are called to war. Refuse, and it is over and they hate you for it.')}>You guard them</span>${btn('End it', 'dealEnd', r.id, { b: 'guard', cls: 'mini' })}</div>`);
  return `<h3${tip(`A treaty makes the roads between your worlds pay ${n0((TREATY - 1) * 100)}% more, to both, and lifts tolls (${TREATIES} at most each). A guarantee makes a realm like you, scares off its enemies, and makes it readier to swear to you one day.`)}>Deals</h3>${done.join('')}${trade ? '' : ask('Trade treaty', 'dealTrade', r.id, tradeOffer(s, r))}${guard ? '' : ask('Guarantee them', 'dealGuard', r.id, guardOffer(s, r))}
  <div class="row wrap">${btn(`Stir up trouble (${STIR} cr)`, 'stir', r.id, { off: stirBlock(s, r), tip: `Every governor and vassal of theirs moves ${stirs(s)} closer to leaving. ${n0(caught(s, r) * 100)}% chance that it comes out, and then ${esc(ruler(s, r).name)} hates you for it. Guile, yours or your spymaster's, helps with both.` })}</div>`;
}
/** Sending a vassal after a neighbour. They keep what they win, as far as their rank allows. */
export function urgeBox(s: State, v: Realm): string {
  const list = neighbours(s, v.id).map(id => s.realms[id]).filter(t => t?.alive && !t.reaver && crown(s, t.id) !== crown(s, v.id)).map(t => ({ t, o: urgeOffer(s, v, t) })).sort((a, b) => Number(b.o.ok) - Number(a.o.ok)).slice(0, 4);
  return list.length ? `<h3${tip('They fight with their own ships, and what they win is theirs: worlds, or a vassal of their own under your crown. You are not in the war unless you join it.')}>Send them against</h3>${list.map(({ t, o }) => ask(esc(t.name), 'urge', v.id, o, t.id)).join('')}` : '';
}
export function buyRow(s: State, id: number): string {
  const o = buyOffer(s, id);
  return o.block === 'Does not touch your land' || o.block === 'Nobody to buy from' ? '' : ask(`Buy this world (${landPrice(s.systems[id])} cr)`, 'buyLand', id, o);
}

const rm = (a: string) => G.s.realms[Number(a)], ch = (a: string) => G.s.chars[Number(a)];
Object.assign(acts, {
  dealTrade: (a: string) => { if (tradeOffer(G.s, rm(a)).ok) { signTrade(G.s, rm(a)); G.s.goals.deal = true; toast(`You and ${rm(a).name} sign a trade treaty.`); } },
  dealGuard: (a: string) => { if (guardOffer(G.s, rm(a)).ok) { signGuard(G.s, rm(a)); toast(`Whoever attacks ${rm(a).name} now has you to deal with.`); } },
  dealEnd: (a: string, b: string) => {
    const s = G.s, r = rm(a), keep = dealsOf(s, r.id).filter(d => (d.a === s.player || d.b === s.player) && d.kind !== b);
    dropDeals(s, s.player, r.id); (s.deals ??= []).push(...keep);
    remember(s, ruler(s, r), ruler(s, me(s)), -10, b === 'trade' ? 'Tore up our trade treaty' : 'Took back a promise', 6);
  },
  stir: (a: string) => { const no = stir(G.s, rm(a)); toast(no || G.s.log[G.s.log.length - 1].text, no ? 'no' : ''); },
  urge: (a: string, b: string) => { const v = rm(a), t = rm(b); if (v && t && serves(G.s, v.id, G.s.player) && urgeOffer(G.s, v, t).ok && urge(G.s, v, t)) toast(`${v.name} marches on ${t.name}.`, 'war'); },
  buyLand: (a: string) => { if (buyOffer(G.s, Number(a)).ok) { buyLand(G.s, Number(a)); toast(`${G.s.systems[Number(a)].name} is yours.`); } },
  shelter: (a: string, b: string) => { const c = ch(a); if (c && shelterOffer(G.s, c, Number(b)).ok) { shelter(G.s, c); toast(`${c.name} lives at your court now.`); } },
  autoTeach: () => { const r = me(G.s), on = r.autoBuild?.school !== false; r.autoBuild = { worlds: false, ships: false, rooms: false, ...r.autoBuild, school: !on }; if (!on) findTeachers(G.s, r); },
  teach: (a: string) => open(() => {
    const s = G.s, c = ch(a);
    if (!alive(c)) return '';
    const k = subject(c), now = teacher(s, c), list = teachers(s, c).slice(0, 10);
    return `<h2>What should ${esc(c.name)} learn?</h2><div class="seg wrap">${SKILLS.map(q => btn(`${SKILL_NAME[q]} ${c.skills[q]}`, 'teachWhat', c.id, { b: q, cls: q === k ? 'on' : '', tip: useTip(q, c.skills[q]) })).join('')}</div>
    <h3>From whom?</h3><div class="list">${list.map(m => { const was = c.mentor; c.mentor = m.id; const p = learns(s, c); c.mentor = was; return `<div class="item ${now === m ? 'on' : ''}" data-act="teachBy" data-a="${c.id}" data-b="${m.id}">${charFace(s, m, 42)}<div class="grow"><b>${esc(fullName(s, m))}</b><small>${m.traits.join(', ')}</small></div><small style="text-align:right">${SKILL_NAME[k]} ${m.skills[k]}<br>${n0(p * 100)}% a year, up to ${limit(s, c, m)}</small></div>`; }).join('') || `<small>Nobody at your court knows more about it than ${esc(c.name)}. Invite somebody who does, or marry into a house that does.</small>`}</div>
    <p>A teacher keeps ${many(3, 'pupil')} at most. Children take on some of their teacher's character as well.</p><div class="row end">${btn('Done', 'close', '', { cls: 'primary' })}</div>`;
  }),
  teachWhat: (a: string, b: string) => { const c = ch(a); c.focus = b as Skill; if (!learns(G.s, c)) c.mentor = teachers(G.s, c)[0]?.id ?? 0; },
  teachBy: (a: string, b: string) => { ch(a).mentor = Number(b); close(); },
});
export { tone, vassals };
