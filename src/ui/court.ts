// People: the family tree, the rival houses, and what can be asked of anyone.

import {
  adult, age, alive, allied, direct, enemiesOf, fullName, grip, held, hostile, isLord, isRuler, me, realmList, realmPower, ruler, yearText,
  type Char, type Realm, type Skill, type State,
} from '../dynasty/core.ts';
import {
  COUNCIL, MATCHMAKER, acceptFealty, findMatch, breakPact, callAlly, councillors, doCallAlly, doExecute, doRansom, doRecruit, doRelease, fealtyOffer, gift, giftCost, matchOffer, matches, pactOffer, ransomPrice, recruitOffer, seat, swearPact, warBlock, wed,
} from '../dynasty/actions.ts';
import { MOTIVE_TEXT, TRAIT_TEXT, children, heirs, loyalty, loyaltyReasons, memNow, opinion, reasons, remember, single, sum } from '../dynasty/people.ts';
import { callBanners, lordWish } from '../dynasty/politics.ts';
import { DOCTRINE } from '../dynasty/gen.ts';
import { sideOf } from '../dynasty/war.ts';
import { G, acts, ask, btn, close, esc, fig, go, link, meter, n0, open, realmDot, signed, tip, toast, tone, whyList } from './ctx.ts';
import { lordLine } from './panels.ts';
import { charFace } from './portrait.ts';

const SK: Record<Skill, [string, string]> = {
  command: ['Command', 'Each point above 5 makes a fleet fight 3.5% better.'], steward: ['Steward', 'Every 4 points let a ruler run one more system.'],
  charm: ['Charm', 'Calms lords and envoys.'], guile: ['Guile', 'Plots, and seeing them coming.'],
};
const deal = () => { G.s.goals.deal = true; };

function role(s: State, c: Char): string {
  const r = s.realms[c.realm], out: string[] = [];
  if (isRuler(s, c)) out.push(c.realm === s.player ? 'you' : `head of ${r.name}`);
  else if (isLord(s, c)) out.push(`lord of ${s.systems.filter(y => y.lord === c.id).map(y => y.name).join(', ')}`);
  if (c.realm === s.player && !isRuler(s, c) && heirs(s, r)[0]?.id === c.id) out.push('heir');
  const f = s.fleets.find(x => x.cmd === c.id);
  if (f) out.push(`leads ${f.name}`);
  if (c.council) out.push('council');
  if (c.heldBy) out.push(`${c.ward ? 'ward' : 'prisoner'} of ${s.realms[c.heldBy]?.name}`);
  return out.join(', ');
}
const person = (s: State, c: Char, note = '') => `<div class="person ${G.who === c.id ? 'on' : ''}" data-act="who" data-a="${c.id}">${charFace(s, c, 56)}<b>${esc(c.name)}</b><small class="dim">${c.died ? yearText(c.died).slice(0, 5) : age(s, c)}${note ? `, ${note}` : ''}</small></div>`;

function tree(s: State): string {
  const r = me(s), boss = ruler(s, r), heir = heirs(s, r)[0];
  const note = (c: Char) => (c.id === boss.id ? 'you' : c.id === heir?.id ? 'heir' : r.lords[c.id] ? 'lord' : c.heldBy ? 'held' : '');
  const couple = (c: Char) => { const m = s.chars[c.spouse]; return `<div class="couple">${person(s, c, note(c))}${m && !m.died ? person(s, m, note(m)) : ''}</div>`; };
  const rows: Char[][] = [];
  const up = [s.chars[boss.father], s.chars[boss.mother]].filter(Boolean);
  const sibs = Object.values(s.chars).filter(c => c.id !== boss.id && (c.father && c.father === boss.father || c.mother && c.mother === boss.mother) && (!c.died || children(s, c).length));
  rows.push([boss, ...sibs]);
  for (let i = 0; i < 3; i++) {
    const kids = rows[rows.length - 1].flatMap(c => children(s, c)).filter((c, k, a) => a.indexOf(c) === k);
    if (!kids.length) break;
    rows.push(kids.sort((a, b) => a.born - b.born));
  }
  const seen = new Set<number>([...rows.flat().map(c => c.id), ...rows.flat().map(c => c.spouse), ...up.map(c => c.id)]);
  const rest = Object.values(s.chars).filter(c => !c.died && c.realm === r.id && !seen.has(c.id));
  const kin = rest.filter(c => c.dyn === r.dyn), staff = rest.filter(c => c.dyn !== r.dyn);
  return `${up.length ? `<div class="gen">${up.map(c => person(s, c)).join('')}</div>` : ''}${rows.map(g => `<div class="gen">${g.map(couple).join('')}</div>`).join('')}
  ${kin.length ? `<h3>Other kin</h3><div class="gen">${kin.map(c => person(s, c, note(c))).join('')}</div>` : ''}
  ${staff.length ? `<h3>Lords and captains</h3><div class="gen">${staff.map(c => person(s, c, note(c))).join('')}</div>` : ''}`;
}
function lords(s: State): string {
  const r = me(s), ids = Object.keys(r.lords).map(Number), d = direct(s, r.id).length, g = grip(s, r);
  const free = direct(s, r.id).filter(y => y.id !== r.seat);
  return `<div class="row between"><h3>Your realm</h3><small>Ruling <b class="${d > g ? 'bad' : ''}">${d} of ${g}</b> yourself. Council ${councillors(s).length} of ${COUNCIL}.</small></div>
  ${ids.map(id => { const c = s.chars[id], v = loyalty(s, r, id); return `<div class="item ${G.who === id ? 'on' : ''}" data-act="who" data-a="${id}">${charFace(s, c, 40)}<div class="grow"><b>${esc(fullName(s, c))}</b><small>${s.systems.filter(y => y.lord === id).map(y => y.name).join(', ')} · guard ${lordLine(s, id)}</small></div><b class="${tone(v)}">${signed(v)}</b></div>`; }).join('')}
  ${free.length ? `<div class="row wrap"><small>Grant land:</small>${free.map(y => btn(y.name, 'grantTo', y.id, { cls: 'mini' })).join('')}</div>` : ''}`;
}
function houses(s: State): string {
  const boss = ruler(s, me(s));
  return realmList(s).filter(r => r.id !== s.player).sort((a, b) => held(s, b.id).length - held(s, a.id).length).map(r => {
    const b = ruler(s, r), v = opinion(s, b, boss);
    const tag = hostile(s, r.id, s.player) ? '<span class="tag bad">at war</span>' : allied(s, r.id, s.player) ? '<span class="tag ok">pact</span>' : s.league?.target === s.player && s.league.members.includes(r.id) ? '<span class="tag warn">League</span>' : '';
    return `<div class="house ${G.who === b.id ? 'on' : ''}" data-act="who" data-a="${b.id}">${charFace(s, b, 58)}<div class="grow"><div class="row between"><b>${realmDot(r)}</b><b class="${tone(v)}">${signed(v)}</b></div><small>${esc(b.name)}, ${age(s, b)}. ${MOTIVE_TEXT[b.motive]}</small><div class="row between"><small class="dim">${held(s, r.id).length} systems, fleet ${n0(realmPower(s, r.id))}</small>${tag}</div></div></div>`;
  }).join('');
}

/** Everything about one person, and everything you can ask of them. */
function card(s: State, c: Char): string {
  const r = s.realms[c.realm], boss = ruler(s, me(s)), mine = c.realm === s.player, top = isRuler(s, c), foreign = !mine && alive(c);
  let h = `<div class="head">${charFace(s, c, 96)}<div class="grow"><h2>${esc(fullName(s, c))}</h2><small>${c.died ? `${age(s, c)}, ${esc(c.cause)}` : `${age(s, c)}${role(s, c) ? `, ${esc(role(s, c))}` : ''}`}</small>
  <div class="wrap">${c.traits.map(t => `<span class="tag"${tip(TRAIT_TEXT[t])}>${t}</span>`).join('')}</div></div></div>`;
  if (c.died) return h;
  h += `<div class="skills">${(Object.keys(SK) as Skill[]).map(k => `<div${tip(SK[k][1])}><b>${c.skills[k]}</b><small>${SK[k][0]}</small></div>`).join('')}</div>`;
  const kin = [c.spouse ? `Married to ${link(s, s.chars[c.spouse], s.chars[c.spouse].name)}` : '', children(s, c).filter(k => !k.died).length ? `Children: ${children(s, c).filter(k => !k.died).map(k => link(s, k, k.name)).join(', ')}` : ''].filter(Boolean);
  if (adult(s, c) && c.id !== boss.id) h += `<p class="soft">${MOTIVE_TEXT[c.motive]}</p>`;
  if (kin.length) h += `<p class="soft wrap">${kin.join('. ')}.</p>`;

  if (foreign && r?.alive) {
    h += `<div class="kv wrap"><span>Realm</span><a data-act="realm" data-a="${r.id}" style="cursor:pointer">${realmDot(r)}</a></div>`;
    if (top) h += `<div class="kv"><span>Holds</span><b>${held(s, r.id).length} systems, ${Object.keys(r.lords).length} lords</b></div><div class="kv"><span>Fleet</span><b>${n0(realmPower(s, r.id))} <small>against your ${n0(realmPower(s, s.player))}</small></b></div><div class="kv"><span>Fights as</span><b>${DOCTRINE[r.doctrine]?.name ?? ''}</b></div>
      <div class="kv"><span>Enemies</span><span>${enemiesOf(s, r.id).map(e => realmDot(s.realms[e], s.dyns[s.realms[e].dyn].name)).join(' ') || 'none'}</span></div>`;
  }
  if (r?.lords[c.id] && mine) {
    const l = r.lords[c.id], v = loyalty(s, r, c.id);
    h += `<h3>Loyalty <b class="${tone(v)}">${signed(v)}</b></h3>${whyList(loyaltyReasons(s, r, c.id))}
    <div class="kv wrap"${tip('At 100 they act on it.')}><span>Plotting</span><b class="${l.plot > 45 ? 'bad' : ''}">${n0(l.plot)}</b></div>${meter(l.plot, 100, l.plot > 45 ? 'low' : 'neutral')}
    <div class="kv"${tip('Their own ships. They fight for you when called, or against you.')}><span>Guard</span><b>${lordLine(s, c.id)}</b></div>
    <h3>Tax</h3><div class="seg">${['Light', 'Fair', 'Heavy'].map((n, i) => btn(n, 'tax', c.id, { b: i, cls: l.tax === i ? 'on' : '' })).join('')}</div><p class="soft wrap">What would help most: ${{ tax: 'lower tax', council: 'a council seat', land: 'more land', gift: 'a gift' }[lordWish(s, r, c.id)]}.</p>`;
  } else if (c.id !== boss.id && adult(s, c)) {
    const w = reasons(s, c, boss), v = sum(w);
    h += `<h3>What ${esc(c.name)} thinks of you <b class="${tone(v)}">${signed(Math.max(-100, Math.min(100, v)))}</b></h3>${whyList(w) || '<small>Nothing much, yet.</small>'}`;
  } else if (c.id === boss.id) {
    const m = c.mem.filter(x => Math.abs(memNow(s, x)) >= 3).sort((a, b) => Math.abs(memNow(s, b)) - Math.abs(memNow(s, a))).slice(0, 6);
    if (m.length) h += `<h3>You remember</h3>${m.map(x => `<div class="why"><span>${esc(s.chars[x.who]?.name ?? '')}: ${esc(x.text)}</span><b class="${tone(x.v)}">${signed(Math.round(memNow(s, x)))}</b></div>`).join('')}`;
  }

  h += '<h3>Do</h3>';
  const b: string[] = [];
  if (c.heldBy === s.player && !c.ward && !mine) {
    h += ask('Offer them a place', 'recruit', c.id, recruitOffer(s, c));
    b.push(btn(`Ransom for ${ransomPrice(s, c)}`, 'ransom', c.id), btn('Send home', 'free', c.id), btn('Execute', 'kill', c.id, { cls: 'danger' }));
  }
  if (foreign && top && r.alive) {
    const w = s.wars.find(x => sideOf(x, s.player) && sideOf(x, r.id) === -sideOf(x, s.player));
    if (allied(s, r.id, s.player)) { h += ask('Call them to war', 'call', r.id, callAlly(s, r)); b.push(btn('End the pact', 'unpact', r.id, { cls: 'danger' })); }
    else h += ask('Swear a pact', 'pact', r.id, pactOffer(s, r));
    h += ask('Ask them to kneel', 'fealty', r.id, fealtyOffer(s, r));
    b.push(btn(`Send a gift (${giftCost} cr)`, 'gift', r.id, { off: me(s).credits < giftCost ? `Needs ${giftCost} credits` : hostile(s, r.id, s.player) ? 'You are at war' : '' }));
    b.push(w ? btn('Peace table', 'peace', w.id, { cls: 'primary' }) : btn('Declare war', 'war', r.id, { cls: 'danger', off: warBlock(s, r) }));
  }
  if (single(s, c) && (mine || foreign) && (mine ? c.dyn === me(s).dyn : true)) b.push(btn('Arrange a marriage', 'match', c.id));
  if (mine && c.id !== boss.id && c.dyn === me(s).dyn) { const first = heirs(s, me(s))[0]?.id === c.id; b.push(btn(first ? 'Your heir' : 'Name as heir', 'heir', c.id, { cls: first ? 'on' : '', off: first ? 'Next in line' : '', tip: 'The one passed over will remember it.' })); }
  if (mine && c.id !== boss.id && adult(s, c) && !c.heldBy) b.push(btn(c.council ? 'Remove from council' : 'Give a council seat', 'council', c.id, { off: !c.council && councillors(s).length >= COUNCIL ? 'All three seats are taken' : '', tip: '+18 to how they see you, while they hold it.' }));
  h += b.length ? `<div class="row wrap">${b.join('')}</div>` : h.endsWith('<h3>Do</h3>') ? '<small>Nothing for now.</small>' : '';
  return h;
}

export function courtPage(s: State): string {
  const c = s.chars[G.who] ?? ruler(s, me(s));
  return `<div class="court"><section>${lords(s)}<h3>House ${esc(s.dyns[me(s).dyn].name)}</h3>${tree(s)}</section><section><h3>The other houses</h3>${s.league ? `<div class="alert ${s.league.target === s.player ? 'bad' : 'info'}" data-act="league" style="margin-bottom:8px">The League against ${esc(s.realms[s.league.target].name)}: ${s.league.members.length} houses</div>` : ''}${houses(s)}</section><section>${card(s, c)}</section></div>`;
}
export function logPage(s: State): string {
  const list = s.log.filter(l => !G.mine || l.mine).slice().reverse();
  return `<div class="log"><div class="row" style="display:flex;border:0">${btn('Your story', 'mine', 1, { cls: G.mine ? 'on' : '' })}${btn('The whole galaxy', 'mine', '', { cls: G.mine ? '' : 'on' })}</div>${list.map(l => `<div class="${l.kind} ${l.mine ? 'mine' : ''}"><time>${yearText(l.day)}</time><span>${esc(l.text)}</span></div>`).join('')}</div>`;
}

const realm = (a: string): Realm => G.s.realms[Number(a)], chr = (a: string): Char => G.s.chars[Number(a)];
const agreed = (o: { ok: boolean }, f: () => void) => { if (o.ok) { f(); deal(); } };
Object.assign(acts, {
  who: (a: string) => { G.who = Number(a); go('court'); close(); },
  realm: (a: string) => { G.who = Number(a) === G.s.player ? me(G.s).ruler : realm(a).ruler; go('court'); close(); },
  mine: (a: string) => { G.mine = !!a; },
  tax: (a: string, b: string) => { const l = me(G.s).lords[Number(a)]; if (l) l.tax = Number(b); },
  council: (a: string) => { const c = chr(a); seat(G.s, c, !c.council); },
  heir: (a: string) => {
    const s = G.s, r = me(s), old = heirs(s, r)[0], c = chr(a);
    r.heir = c.id;
    if (old && old !== c && adult(s, old)) remember(s, old, ruler(s, r), -28, `Passed me over for ${c.name}`, 20);
    toast(`${c.name} is your heir now.${old && old !== c ? ` ${old.name} takes it badly.` : ''}`);
  },
  gift: (a: string) => { const no = gift(G.s, realm(a)); if (no) toast(no, 'no'); else deal(); },
  pact: (a: string) => agreed(pactOffer(G.s, realm(a)), () => swearPact(G.s, realm(a))),
  unpact: (a: string) => breakPact(G.s, realm(a)),
  fealty: (a: string) => agreed(fealtyOffer(G.s, realm(a)), () => { const c = ruler(G.s, realm(a)); acceptFealty(G.s, realm(a)); toast(`${c.name} kneels and becomes your lord.`); }),
  call: (a: string) => agreed(callAlly(G.s, realm(a)), () => doCallAlly(G.s, realm(a))),
  recruit: (a: string) => agreed(recruitOffer(G.s, chr(a)), () => doRecruit(G.s, chr(a))),
  ransom: (a: string) => doRansom(G.s, chr(a)),
  free: (a: string) => doRelease(G.s, chr(a)),
  kill: (a: string) => { const c = chr(a); open(() => `<h2>Execute ${esc(c.name)}?</h2><div class="faces wrap">${fig(G.s, c)}</div><p>Their family will remember it for a generation. Kind rulers everywhere will think less of you.</p><div class="row end">${btn('No', 'close')}${btn('Execute', 'killYes', a, { cls: 'danger' })}</div>`, 'small'); },
  killYes: (a: string) => { doExecute(G.s, chr(a)); close(); },
  banners: () => { const n = callBanners(G.s, me(G.s)); toast(n ? `${n} lord${n > 1 ? 's' : ''} answer${n > 1 ? '' : 's'} the call.` : 'Nobody answers. Either their guard is too small or they do not like you enough.', n ? '' : 'no'); },
  league: () => { const s = G.s, l = s.league; if (l) open(() => `<h2>The League against ${esc(s.realms[l.target].name)}</h2><p>${l.target === s.player ? 'You have grown so large that the others fear you more than each other. Befriend, marry or pay its members and they drop out one by one.' : 'One realm towers over the rest, and the others have sworn to cut it down.'}</p><div class="row">${l.members.map(m => fig(s, ruler(s, s.realms[m]), s.realms[m].name, 70)).join('')}</div>`); },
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
