// The card for one person, shared by the Court (your people) and Diplomacy (everyone else).

import {
  POSTS, adult, age, alive, allied, fullName, hostile, isLord, isRuler, me, ruler, pact, vassals, seatOf,
  serves, type Char, type Post, type Realm, type State,
} from '../dynasty/core.ts';
import {
  MATCHMAKER, POST_IDS, acceptFealty, breakPact, callAlly, doCallAlly, doExecute, doRansom, doRecruit, doRelease, coalitionBlock, fealtyOffer, findMatch, gift, giftCost, matchOffer, matches, pactOffer, ransomPrice, recruitOffer, seat, swearPact, warBlock, wed,
} from '../dynasty/actions.ts';
import { MOTIVE_TEXT, TIE, TRAIT_TEXT, children, heirs, loyalty, loyaltyReasons, memNow, opinion, reasons, remember, single, sum } from '../dynasty/people.ts';
import { callBanners, lordWish, rebels } from '../dynasty/politics.ts';
import { sideOf } from '../dynasty/war.ts';
import { LAPSE, ownWars, pactHolds, pactReasons, toggleSpare } from '../dynasty/pacts.ts';
import { G, acts, ask, btn, close, esc, fig, go, link, meter, n0, open, realmDot, signed, tip, toast, tone, whyList } from './ctx.ts';
import { lordLine } from './panels.ts';
import { freeBlock } from '../dynasty/houses.ts';
import { oathCard, subCard } from './crown.ts';
import { claimBox, dealBox, jobBox, pupilBox, skillBox } from './affairs.ts';
import { charFace } from './portrait.ts';


const deal = () => { G.s.goals.deal = true; };

export function role(s: State, c: Char): string {
  const r = s.realms[c.realm], out: string[] = [], post = seatOf(r, c.id);
  if (isRuler(s, c)) out.push(c.realm === s.player ? 'you' : `head of ${r.name}`);
  if (post) out.push(POSTS[post].name);
  if (isLord(s, c)) out.push(`governor of ${s.systems.filter(y => y.lord === c.id).map(y => y.name).join(', ')}`);
  if (c.realm === s.player && !isRuler(s, c) && heirs(s, r)[0]?.id === c.id) out.push('heir');
  const f = s.fleets.find(x => x.cmd === c.id);
  if (f) out.push(`leads ${f.name}`);
  if (c.heldBy) out.push(`${c.ward ? 'ward' : 'prisoner'} of ${s.realms[c.heldBy]?.name}`);
  return out.join(', ');
}
/** Belongs on the Court screen: sworn to you, or sitting in your cells. */
export const ours = (s: State, c: Char | undefined) => !!c && (c.realm === s.player || (!c.died && c.heldBy === s.player));

/** Friends and enemies inside your own court. Friends rise together. */
function ties(s: State, r: Realm, c: Char): string {
  const list = Object.values(s.chars).filter(o => !o.died && o.realm === r.id && o.id !== c.id && o.id !== r.ruler && (r.lords[o.id] || seatOf(r, o.id)))
    .map(o => ({ o, v: opinion(s, c, o) })).filter(x => Math.abs(x.v) >= 15).sort((a, b) => Math.abs(b.v) - Math.abs(a.v)).slice(0, 5);
  if (!list.length) return '';
  return `<h3>At court</h3>${list.map(({ o, v }) => `<div class="kv"${tip(whyList(reasons(s, c, o)))}><span>${v >= TIE ? 'Close to' : v > 0 ? 'Likes' : v < -30 ? 'Hates' : 'Dislikes'} ${link(s, o, o.name)}</span><b class="${tone(v)}">${signed(v)}</b></div>`).join('')}`;
}
function seats(s: State, r: Realm, c: Char): string {
  const now = seatOf(r, c.id);
  return `<div class="row">${POST_IDS.map(p => {
    const d = POSTS[p], old = s.chars[r.council[p]];
    return btn(`${d.name} ${c.skills[d.skill]}`, 'seat', p, { b: now === p ? 0 : c.id, cls: `mini ${now === p ? 'on' : ''}`, tip: now === p ? 'Click to take the seat away (-22).' : `${d.text}<br><span class="soft">Now: ${old ? `${esc(old.name)}, ${old.skills[d.skill]}` : 'empty'}</span>` });
  }).join('')}</div>`;
}

/** Everything about one person, and everything you can ask of them. */
export function card(s: State, c: Char): string {
  const r = s.realms[c.realm], boss = ruler(s, me(s)), mine = c.realm === s.player, top = isRuler(s, c), foreign = !mine && alive(c);
  let h = `<div class="head">${charFace(s, c, 96)}<div class="grow"><h2>${esc(fullName(s, c))}</h2><small>${c.died ? `${age(s, c)}, ${esc(c.cause)}` : `${age(s, c)}${role(s, c) ? `, ${esc(role(s, c))}` : ''}`}</small>
  <div class="wrap">${c.traits.map(t => `<span class="tag"${tip(TRAIT_TEXT[t])}>${t}</span>`).join('')}</div></div></div>`;
  if (c.died) return h;
  h += skillBox(c);
  const kids = children(s, c).filter(k => !k.died);
  const kin = [c.spouse ? `Married to ${link(s, s.chars[c.spouse], s.chars[c.spouse].name)}` : '', kids.length ? `Children: ${kids.map(k => link(s, k, k.name)).join(', ')}` : ''].filter(Boolean);
  if (adult(s, c) && c.id !== boss.id) h += `<p class="soft">${MOTIVE_TEXT[c.motive]}</p>`;
  if (kin.length) h += `<p class="soft wrap">${kin.join('. ')}.</p>`;
  h += jobBox(s, c) + pupilBox(s, c) + claimBox(s, c);

  if (foreign && top && r.liege === s.player) h += oathCard(s, r);
  else if (foreign && top && serves(s, r.id, s.player)) h += subCard(s, r);
  else if (r?.lords[c.id] && mine) {
    const l = r.lords[c.id], v = loyalty(s, r, c.id), gang = rebels(s, r, c.id).slice(1);
    h += `<h3>Loyalty <b class="${tone(v)}">${signed(v)}</b></h3>${whyList(loyaltyReasons(s, r, c.id))}
    <div class="kv wrap"${tip('At 100 they act on it.')}><span>Plotting</span><b class="${l.plot > 45 ? 'bad' : ''}">${n0(l.plot)}</b></div>${meter(l.plot, 100, l.plot > 45 ? 'low' : 'neutral')}
    <div class="kv"${tip('Their own ships. They fight for you when called, or against you.')}><span>Guard</span><b>${lordLine(s, c.id)}</b></div>
    <div class="kv"${tip('Lords who are unhappy themselves, or close to this one and not firmly yours.')}><span>Would follow them out</span><span>${gang.map(x => link(s, s.chars[x], s.chars[x].name)).join(', ') || 'nobody'}</span></div>
    <h3>Tax</h3><div class="seg">${['Light', 'Fair', 'Heavy'].map((n, i) => btn(n, 'tax', c.id, { b: i, cls: l.tax === i ? 'on' : '' })).join('')}</div><p class="soft wrap">What would help most: ${{ tax: 'lower tax', council: 'a council seat', land: 'more land', gift: 'a gift' }[lordWish(s, r, c.id)]}.</p>`;
  } else if (c.id !== boss.id && adult(s, c)) {
    const w = reasons(s, c, boss), v = sum(w);
    h += `<h3>What ${esc(c.name)} thinks of you <b class="${tone(v)}">${signed(Math.max(-100, Math.min(100, v)))}</b></h3>${whyList(w) || '<small>Nothing much, yet.</small>'}`;
  } else if (c.id === boss.id) {
    const m = c.mem.filter(x => Math.abs(memNow(s, x)) >= 3).sort((a, b) => Math.abs(memNow(s, b)) - Math.abs(memNow(s, a))).slice(0, 6);
    if (m.length) h += `<h3>You remember</h3>${m.map(x => `<div class="why"><span>${esc(s.chars[x.who]?.name ?? '')}: ${esc(x.text)}</span><b class="${tone(x.v)}">${signed(Math.round(memNow(s, x)))}</b></div>`).join('')}`;
  }
  if (mine && adult(s, c) && c.id !== boss.id) h += ties(s, r, c);
  if (mine && c.id !== boss.id && adult(s, c) && !c.heldBy) h += `<h3>Council seat</h3>${seats(s, r, c)}`;

  h += '<h3>Do</h3>';
  const b: string[] = [];
  if (mine && r.lords[c.id]) b.push(btn('Raise to vassal', 'freeHouse', c.id, { off: freeBlock(s, c.id), tip: 'A realm of their own under your crown: their fleet, their decisions, and an oath to you.' }));
  if (c.heldBy === s.player && !c.ward && !mine) {
    h += ask('Offer them a place', 'recruit', c.id, recruitOffer(s, c));
    b.push(btn(`Ransom for ${ransomPrice(s, c)}`, 'ransom', c.id), btn('Send home', 'free', c.id), btn('Execute', 'kill', c.id, { cls: 'danger' }));
  }
  if (foreign && top && r.alive) {
    const w = s.wars.find(x => sideOf(x, s.player) && sideOf(x, r.id) === -sideOf(x, s.player));
    if (r.liege === s.player) h += ask('Call them to war', 'call', r.id, callAlly(s, r));
    else if (allied(s, r.id, s.player)) {
      h += ask('Call them to war', 'call', r.id, callAlly(s, r));
      if (!r.liege) { const v = pactHolds(s, r); h += `<div class="kv"${tip(`${whyList(pactReasons(s, r))}<span class="soft">Below ${LAPSE} they look for a way out. Your vassals leave them alone while it lasts.</span>`)}><span>What holds the pact</span><b class="${v < LAPSE ? 'bad' : v < 10 ? 'warn' : 'ok'}">${signed(v)}</b></div>`; }
      b.push(btn('End the pact', 'unpact', r.id, { cls: 'danger' }));
    }
    else h += ask('Swear a pact', 'pact', r.id, pactOffer(s, r));
    if (!serves(s, r.id, s.player)) h += ask('Ask them to become your vassal', 'fealty', r.id, fealtyOffer(s, r)) + dealBox(s, r);
    b.push(btn(`Send a gift (${giftCost} cr)`, 'gift', r.id, { off: me(s).credits < giftCost ? `Needs ${giftCost} credits` : hostile(s, r.id, s.player) ? 'You are at war' : '' }));
    if (!r.liege && !allied(s, r.id, s.player)) b.push(btn('Call a coalition', 'coalition', r.id, { tip: coalitionBlock(s, r) || 'See who would march with you, and why.' }));
    if (vassals(s, s.player).length && !serves(s, r.id, s.player) && !pact(s, r.id, s.player)) { const on = !!me(s).spare?.includes(r.id); h += `<div class="check ${on ? 'on' : ''}" data-act="spare" data-a="${r.id}"${tip('Your vassals start no wars against them, whatever their oath allows.')}><i></i><div class="grow">Off limits to my vassals</div></div>`; }
    b.push(w ? btn('Peace table', 'peace', w.id, { cls: 'primary' }) : btn('Declare war', 'war', r.id, { cls: 'danger', off: warBlock(s, r) }));
  }
  if (single(s, c) && (mine || foreign) && (mine ? c.dyn === me(s).dyn : true)) b.push(btn('Arrange a marriage', 'match', c.id));
  if (mine && c.id !== boss.id && c.dyn === me(s).dyn) { const first = heirs(s, me(s))[0]?.id === c.id; b.push(btn(first ? 'Your heir' : 'Name as heir', 'heir', c.id, { cls: first ? 'on' : '', off: first ? 'Next in line' : '', tip: 'The one passed over will remember it.' })); }
  h += b.length ? `<div class="row wrap">${b.join('')}</div>` : h.endsWith('<h3>Do</h3>') ? '<small>Nothing for now.</small>' : '';
  return h;
}

const realm = (a: string): Realm => G.s.realms[Number(a)], chr = (a: string): Char => G.s.chars[Number(a)];
const agreed = (o: { ok: boolean }, f: () => void) => { if (o.ok) { f(); deal(); } };
Object.assign(acts, {
  who: (a: string) => {
    const s = G.s, c = chr(a);
    if (!c || ours(s, c)) { G.who = Number(a); go('court'); } else { G.them = c.id; G.realm = c.realm; go('world'); }
    close();
  },
  realm: (a: string) => {
    const r = realm(a);
    if (r.id === G.s.player) { G.who = r.ruler; go('court'); } else { G.realm = r.id; G.them = r.ruler; go('world'); }
    close();
  },
  tax: (a: string, b: string) => { const l = me(G.s).lords[Number(a)]; if (l) l.tax = Number(b); },
  seat: (a: string, b: string) => { seat(G.s, me(G.s), a as Post, Number(b)); close(); },
  heir: (a: string) => {
    const s = G.s, r = me(s), old = heirs(s, r)[0], c = chr(a);
    r.heir = c.id;
    if (old && old !== c && adult(s, old)) remember(s, old, ruler(s, r), -28, `Passed me over for ${c.name}`, 20);
    toast(`${c.name} is your heir now.${old && old !== c ? ` ${old.name} takes it badly.` : ''}`);
  },
  gift: (a: string) => { const no = gift(G.s, realm(a)); if (no) toast(no, 'no'); else deal(); },
  pact: (a: string) => agreed(pactOffer(G.s, realm(a)), () => swearPact(G.s, realm(a))),
  spare: (a: string) => { const r = realm(a); if (!r?.alive) return; const on = toggleSpare(G.s, r.id), busy = on && vassals(G.s, G.s.player).filter(v => ownWars(G.s, v).some(w => w.def.includes(r.id))); toast(on ? `Your vassals will leave ${r.name} alone.${busy && busy.length ? ` ${busy.map(v => v.name).join(', ')} is at war with them already: call them off on their page.` : ''}` : `Your vassals may do as they like about ${r.name}.`); },
  unpact: (a: string) => breakPact(G.s, realm(a)),
  fealty: (a: string) => agreed(fealtyOffer(G.s, realm(a)), () => { const c = ruler(G.s, realm(a)); acceptFealty(G.s, realm(a)); toast(`${c.name} kneels. ${realm(a).name} is your vassal now.`); }),
  call: (a: string) => agreed(callAlly(G.s, realm(a)), () => doCallAlly(G.s, realm(a))),
  recruit: (a: string) => agreed(recruitOffer(G.s, chr(a)), () => doRecruit(G.s, chr(a))),
  ransom: (a: string) => doRansom(G.s, chr(a)),
  free: (a: string) => doRelease(G.s, chr(a)),
  kill: (a: string) => { const c = chr(a); open(() => `<h2>Execute ${esc(c.name)}?</h2><div class="faces wrap">${fig(G.s, c)}</div><p>Their family will remember it for a generation. Kind rulers everywhere will think less of you.</p><div class="row end">${btn('No', 'close')}${btn('Execute', 'killYes', a, { cls: 'danger' })}</div>`, 'small'); },
  killYes: (a: string) => { doExecute(G.s, chr(a)); close(); },
  banners: () => { const n = callBanners(G.s, me(G.s)); toast(n ? `${n} governor${n > 1 ? 's' : ''} answer${n > 1 ? '' : 's'} the call.` : 'Nobody answers. Either their guard is too small or they do not like you enough.', n ? '' : 'no'); },
  match: (a: string) => {
    const c = chr(a), abroad = c.realm !== G.s.player;
    open(() => {
      const s = G.s;
      const list = abroad ? Object.values(s.chars).filter(x => !x.died && x.realm === s.player && x.dyn === me(s).dyn && single(s, x) && x.fem !== c.fem) : matches(s, c);
      const rows = list.map(x => ({ x, o: abroad ? matchOffer(s, x, c) : matchOffer(s, c, x) })).sort((p, q) => Number(q.o.ok) - Number(p.o.ok) || sum(q.o.reasons) - sum(p.o.reasons)).slice(0, 14);
      return `<h2>A match for ${esc(fullName(s, c))}</h2><p>A marriage joins two houses for a generation, and children inherit from both sides.</p><div class="list">${rows.map(({ x, o }) =>
        `<div class="item">${charFace(s, x, 46)}<div class="grow"><b>${esc(fullName(s, x))}, ${age(s, x)}</b><small>${x.traits.join(', ')} · ${realmDot(s.realms[x.realm])}</small></div><div style="width:200px">${ask('Propose', 'wed', abroad ? x.id : c.id, o, abroad ? c.id : x.id)}</div></div>`).join('') || `<small>${abroad ? 'Nobody in your family is free to marry them.' : 'Nobody suitable is free just now.'}</small>`}</div>${abroad ? '' : `<div class="row end wrap">${btn(`Ask a matchmaker (${MATCHMAKER} cr)`, 'matchmaker', c.id, { off: me(s).credits < MATCHMAKER ? `Needs ${MATCHMAKER} credits` : '', tip: 'Finds somebody of no great family. No alliance, but the line goes on.' })}</div>`}`;
    }, 'wide');
  },
  matchmaker: (a: string) => { const no = findMatch(G.s, chr(a)); close(); if (no) toast(no, 'no'); },
  wed: (a: string, b: string) => agreed(matchOffer(G.s, chr(a), chr(b)), () => { wed(G.s, chr(a), chr(b)); close(); toast(`${chr(a).name} and ${chr(b).name} are married.`); }),
});
