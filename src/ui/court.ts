// Your own court: the council, the lords sworn to you, your family and your captains.
// Nobody from another realm appears here, unless they are in your cells.

import {
  POSTS, adult, age, direct, fullName, governed, grasp, grip, reachOf, me, ruler, seatOf, seated, yearText, type Char, type Post, type State,
} from '../dynasty/core.ts';
import { POST_IDS, seat } from '../dynasty/actions.ts';
import { COURT_COST, courtBlock, holdCourt } from '../dynasty/events.ts';
import { children, court, heirs, loyalty } from '../dynasty/people.ts';
import { appoint, rebels } from '../dynasty/politics.ts';
import { findTeachers } from '../dynasty/school.ts';
import { G, acts, btn, esc, meter, open, signed, tip, toast, tone, the } from './ctx.ts';
import { lordLine } from './panels.ts';
import { card, ours } from './people.ts';
import { crownState, vassalList } from './crown.ts';
import { claimsHere, nextGen } from './affairs.ts';
import { charFace } from './portrait.ts';

const person = (s: State, c: Char, note = '') => `<div class="person ${G.who === c.id ? 'on' : ''}" data-act="who" data-a="${c.id}">${charFace(s, c, 56)}<b>${esc(c.name)}</b><small class="dim">${c.died ? yearText(c.died).slice(0, 5) : age(s, c)}${note ? `, ${note}` : ''}</small></div>`;
const noteOf = (s: State, c: Char) => {
  const r = me(s), p = seatOf(r, c.id);
  return c.id === r.ruler ? 'you' : c.heldBy ? 'held' : c.id === heirs(s, r)[0]?.id ? 'heir' : p ? POSTS[p].name : r.lords[c.id] ? 'governor' : '';
};

/** The three jobs nobody should have to do by hand, and a button that does each one now. */
const HELP = [
  ['council', 'Fill empty council seats', 'The best person at court takes a seat that falls empty. Nobody is pushed out.'],
  ['lords', 'Send governors where you rule too much', 'The farthest world goes to a content governor next door, or to the best person free.'],
  ['school', 'Find teachers for the young', 'Once a year, for everyone of the family who is learning nothing.'],
] as const;
/** Somebody clearly better than who sits there now, or anybody for an empty seat. */
function better(s: State, p: Post): Char | undefined {
  const r = me(s), k = POSTS[p].skill, now = seated(s, r, p);
  const c = court(s, r.id).filter(x => adult(s, x) && !x.heldBy && x.id !== r.ruler && !seatOf(r, x.id)).sort((a, b) => b.skills[k] - a.skills[k])[0];
  return c && (!now || c.skills[k] >= now.skills[k] + 3) ? c : undefined;
}
function helpers(s: State): string {
  const r = me(s), n = POST_IDS.filter(p => better(s, p)).length, over = direct(s, r.id).length - grip(s, r);
  return `<h3>Done for you</h3>${HELP.map(([k, name, why]) => `<div class="check ${r.autoBuild?.[k] !== false ? 'on' : ''}" data-act="autoCourt" data-a="${k}"${tip(why)}><i></i><div class="grow">${name}</div></div>`).join('')}
  <div class="row wrap" style="margin-bottom:14px">${btn('Best people in every seat', 'bestSeats', '', { off: n ? '' : 'Nobody at court is clearly better than who sits there now', tip: `${n} seat${n === 1 ? '' : 's'} would change. Whoever is replaced will resent it (-22).` })}${btn('Appoint governors now', 'sendLords', '', { off: over > 0 ? '' : 'You can rule everything you hold', tip: `${over} world${over === 1 ? '' : 's'} more than you can run.` })}</div>`;
}
function council(s: State): string {
  const r = me(s), no = courtBlock(s);
  return `<div class="row between"><h3>Your council</h3>${btn(`Hold court (${COURT_COST} cr)`, 'holdCourt', '', { off: no, cls: 'mini', tip: 'Once a year. Your governors and council feel heard (+9), and somebody brings you a matter to settle.' })}</div>
  <div class="seats">${POST_IDS.map(p => {
    const c = seated(s, r, p), d = POSTS[p];
    return `<div class="seat ${c ? '' : 'empty'}" data-act="pickSeat" data-a="${p}"${tip(d.text)}><small>${d.name}</small>${c ? `${charFace(s, c, 64)}<b>${esc(c.name)}</b><small>${d.skill} ${c.skills[d.skill]}</small>` : '<div class="gapface">?</div><b>Empty</b><small>click to fill</small>'}</div>`;
  }).join('')}</div>`;
}
function lords(s: State): string {
  const r = me(s), d = direct(s, r.id).length, g = grip(s, r), free = direct(s, r.id).filter(y => y.id !== r.seat);
  const n = governed(s, r.id), reach = reachOf(s, r);
  const list = Object.keys(r.lords).map(Number).map(id => ({ id, c: s.chars[id], v: loyalty(s, r, id), l: r.lords[id] }));
  type Row = typeof list[number];
  const row = ({ id, c, v, l }: Row) => {
    const gang = rebels(s, r, id).length - 1;
    return `<div class="item ${G.who === id ? 'on' : ''}" data-act="who" data-a="${id}">${charFace(s, c, 40)}<div class="grow"><b>${esc(fullName(s, c))}</b><small>${s.systems.filter(y => y.lord === id).map(y => y.name).join(', ')} · guard ${lordLine(s, id)}${gang ? ` · ${gang} would follow` : ''}</small>${l.plot > 5 ? meter(l.plot, 100, l.plot > 45 ? 'low' : 'mid') : ''}</div><b class="${tone(v)}">${signed(v)}</b></div>`;
  };
  const group = (name: string, why: string, f: (x: Row) => boolean) => { const a = list.filter(f).sort((x, y) => x.v - y.v); return a.length ? `<h3${tip(why)}>${name}</h3>${a.map(row).join('')}` : ''; };
  const plot = (x: Row) => x.l.plot > 45 || x.v < 0;
  return `<div class="row between"><h2 style="font-size:16px">Vassals of ${the(r.name)}</h2>${btn('Rename', 'rename', '', { cls: 'mini' })}</div>${crownState(s)}${vassalList(s) || '<small>None yet. Install a house on a world, or raise a governor, and they rule it under your crown.</small>'}
  <div class="row between wrap"><h2 style="font-size:16px">Governors</h2><small${tip('Systems you run yourself, out of what you can manage. The rest need a governor.')}>You rule <b class="${d > g ? 'bad' : ''}">${d} of ${g}</b> yourself</small></div>
  <div class="kv"${tip('Governed worlds somebody at your court can keep an eye on. Every one past that costs 6% of what all governors pay. Stewardship, a Chancery and institutions raise it. Land beyond it is better off with a vassal: vassals do not count.')}><span>Governed worlds</span><b class="${n > reach ? 'bad' : ''}">${n} of ${reach}${n > reach ? `, only ${Math.round(100 * grasp(s, r))}% of their tax arrives` : ''}</b></div>
  ${group('Plotting', 'Unhappy enough to leave. The bar fills until they act.', plot)}${group('Wavering', 'They serve, but a friend could talk them round.', x => !plot(x) && x.v < 35)}${group('Loyal', 'Happy to stay, whoever asks.', x => !plot(x) && x.v >= 35)}
  ${list.length ? '' : '<small>Nobody yet.</small>'}${claimsHere(s)}
  ${free.length ? `<div class="row wrap"><small>Install a house on:</small>${free.map(y => btn(y.name, 'grantTo', y.id, { cls: 'mini' })).join('')}</div>` : ''}`;
}
function tree(s: State): string {
  const r = me(s), boss = ruler(s, r);
  const couple = (c: Char) => { const m = s.chars[c.spouse]; return `<div class="couple">${person(s, c, noteOf(s, c))}${m && !m.died ? person(s, m, noteOf(s, m)) : ''}</div>`; };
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
  const rest = court(s, r.id).filter(c => !seen.has(c.id));
  const kin = rest.filter(c => c.dyn === r.dyn), staff = rest.filter(c => c.dyn !== r.dyn && !r.lords[c.id]);
  const lordly = (c: Char) => Object.keys(r.lords).some(id => s.chars[Number(id)].dyn === c.dyn || s.chars[Number(id)].spouse === c.id);
  const guests = Object.values(s.chars).filter(c => !c.died && c.heldBy === s.player && c.realm !== s.player);
  const block = (name: string, list: Char[], note = (c: Char) => noteOf(s, c)) => (list.length ? `<h3>${name}</h3><div class="gen">${list.map(c => person(s, c, note(c))).join('')}</div>` : '');
  return `<h3>House ${esc(s.dyns[r.dyn].name)}</h3>${up.length ? `<div class="gen">${up.map(c => person(s, c)).join('')}</div>` : ''}${rows.map(g => `<div class="gen">${g.map(couple).join('')}</div>`).join('')}
  ${block('Other kin', kin)}${block('Officers and courtiers', staff.filter(c => !lordly(c)))}${block('Your lords\' families', staff.filter(lordly))}${block('In your keeping', guests, c => (c.ward ? 'ward' : 'prisoner'))}`;
}

export function courtPage(s: State): string {
  const c = ours(s, s.chars[G.who]) ? s.chars[G.who] : ruler(s, me(s));
  return `<div class="court"><section>${helpers(s)}${council(s)}${lords(s)}</section><section>${nextGen(s)}${tree(s)}</section><section>${card(s, c)}</section></div>`;
}
export function logPage(s: State): string {
  const list = s.log.filter(l => !G.mine || l.mine).slice().reverse();
  return `<div class="log"><div class="row" style="display:flex;border:0">${btn('Your story', 'mine', 1, { cls: G.mine ? 'on' : '' })}${btn('The whole galaxy', 'mine', '', { cls: G.mine ? '' : 'on' })}</div>${list.map(l => `<div class="${l.kind} ${l.mine ? 'mine' : ''}"><time>${yearText(l.day)}</time><span>${esc(l.text)}</span></div>`).join('')}</div>`;
}

Object.assign(acts, {
  mine: (a: string) => { G.mine = !!a; },
  autoCourt: (a: string) => {
    const s = G.s, r = me(s), k = a as 'council' | 'lords' | 'school', on = r.autoBuild?.[k] === false;
    r.autoBuild = { worlds: false, ships: false, ...r.autoBuild, [k]: on };
    if (on && k === 'school') findTeachers(s, r);
  },
  bestSeats: () => { const s = G.s, n = POST_IDS.filter(p => { const c = better(s, p); if (c) seat(s, me(s), p, c.id); return !!c; }).length; toast(`${n} seat${n === 1 ? '' : 's'} filled.`); },
  sendLords: () => { const s = G.s, out: string[] = []; for (let i = 0; i < 30; i++) { const a = appoint(s, me(s)); if (!a) break; out.push(`${s.chars[a.who].name} to ${s.systems[a.sys].name}`); } toast(out.length ? `Sent: ${out.join(', ')}.` : 'You can rule everything you hold.'); },
  holdCourt: () => { const no = holdCourt(G.s); if (no) toast(no, 'no'); else if (!G.s.events.length) toast('You open the hall. For once, nobody has a complaint.'); },
  pickSeat: (a: string) => open(() => {
    const s = G.s, r = me(s), p = a as Post, d = POSTS[p], now = seated(s, r, p);
    const list = court(s, r.id).filter(c => adult(s, c) && !c.heldBy && c.id !== r.ruler).sort((x, y) => y.skills[d.skill] - x.skills[d.skill]).slice(0, 12);
    return `<h2>Who should be ${d.name}?</h2><p>${d.text}${now ? ` ${esc(now.name)} would resent being replaced (-22).` : ''}</p><div class="list">${list.map(c => {
      const at = seatOf(r, c.id);
      return `<div class="item ${now === c ? 'on' : ''}" data-act="seat" data-a="${p}" data-b="${c.id}">${charFace(s, c, 44)}<div class="grow"><b>${esc(fullName(s, c))}</b><small>${c.traits.join(', ')}${at ? ` · now ${POSTS[at].name}` : ''}${r.lords[c.id] ? ` · governor, loyalty ${signed(loyalty(s, r, c.id))}` : ''}</small></div><b>${c.skills[d.skill]}</b></div>`;
    }).join('')}</div><p>A seat is worth +18 with a governor for as long as they hold it, so the best person and the angriest one are not always the same.</p>${now ? `<div class="row end">${btn('Leave it empty', 'seat', p, { b: 0, cls: 'danger' })}</div>` : ''}`;
  }),
});
