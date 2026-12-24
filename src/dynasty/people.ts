// Characters: birth, looks, opinions, marriage, ageing, death, succession.

import {
  OPPOSITE, TRAIT_PAIRS, YEAR, adult, age, alive, allied, chance, clamp, fullName, has, held, int, isLord, isRuler, log, near, nearest,
  pick, queueEvent, sameCrown, seated, seatOf, towering, COVER, rnd, type Char, type Motive, type Realm, type Skill, type State, type Trait,
} from './core.ts';

const FEM = 'Ada Ilse Maren Sura Tove Yara Nadia Corin Livia Petra Runa Selka Thea Vesna Wren Zofia Anneke Dagny Edda Farah Hana Imke Jorun Katla Leocadia Mirre Noor Oriel Pavla Quill Renske Signe Tamsin Ursel Vala Ysolde Zinnia Brisa Celine Odile Rhea Sanna Talia Una Verity Junia Marit Hesper Isolde'.split(' ');
const MASC = 'Aldo Bram Cassian Dorian Emeric Falk Garrick Havel Ivo Joren Kasimir Lucan Matthis Nils Osric Piers Quentin Roald Soren Tibor Ulric Viktor Wim Yorick Zoltan Anselm Benedek Corvin Drago Evander Florian Gideon Hadrian Isak Jasper Konrad Leif Marek Nestor Orrin Pavel Rurik Stellan Theron Udo Valen Wolfram Alaric Teodor Ruben'.split(' ');
const DYN = 'Vael Corrow Haldane Istrati Merrow Oszkar Tarn Velloso Ashgrove Brandt Dray Eskelin Farrow Greaves Hollis Kestrel Lindqvist Marchetti Norrgard Okafor Pellar Quist Rasmus Sarkany Thorne Umbra Varga Wray Yarrow Zeller Castellan Orsino Delacroix Vantongeren Baptiste Rook Adeyemi Balthasar Calloway Drummond Ekström Fairbairn Galanis Hawksworth Ilves Jankovic Kovalenko Lacroix Montclair Nakashima Osei Petrosyan Quintero Ravenscar Salazar Tolliver Urquhart Volkov Wexler Yamato Zielinski Abernathy Bellamy Corvalan Demarco Ellery Falkenrath Gallo Hargreave Isembard Jardine Keating Lazarev Mirza Novak Oakhurst Pemberton Rosencrantz Strand Tremaine Vasari Winterbourne Achterberg Blackwood Cardoso Devereux Emsworth Fontaine Grimaldi Harker Ivanov Jurado Kessler Lockhart Moreau Nightingale Ortega Prewitt Ramires Sinclair Trask Valcourt Whitmore Zabini Arkwright Brennan Castile Dunmore Everhart Fenwick Goldmane Holt Iredale Jessup Kincaid Lysander Mercer Norwood Ostrander Penhallow Radcliffe Sorensen Thackeray Vandermeer Wolfe'.split(' ');
export const COLORS = ['#d97757', '#6fa3c7', '#8fbf7a', '#c9a24d', '#a884c9', '#5fb5a4', '#c96f8a', '#9aa2ad', '#c98f5f', '#7f8fd6', '#b5b05a', '#d0b8a0', '#d9746f', '#4f9fb0', '#6fae5f', '#d8b86a', '#8a6fc9', '#3f9f85', '#d98fb0', '#b07a4a', '#5a78c9', '#98a83f', '#b89a8a', '#c25f4a'];

const MOTIVES: Motive[] = ['vengeance', 'wealth', 'glory', 'safety', 'legacy', 'crown'];
export const MOTIVE_TEXT: Record<Motive, string> = {
  vengeance: 'Wants revenge on the people who hurt their family.',
  wealth: 'Wants trade worlds and fat convoys. Will usually take money.',
  glory: 'Wants great battles. Respects anyone who beats them fairly.',
  safety: 'Wants a quiet border. Fears whoever is strongest.',
  legacy: 'Wants good marriages and grandchildren on thrones.',
  crown: 'Wants to be the greatest realm of all.',
};
export const TRAIT_TEXT: Record<Trait, string> = {
  bold: 'Fights better, quick to declare war.', craven: 'Fights worse, folds early.',
  honest: 'Slow to plot, keeps pacts.', sly: 'Plots well, trusts nobody.',
  kind: 'Hates cruelty to captives.', cruel: 'Admires hard choices.',
  proud: 'Takes insults badly.', humble: 'Hard to offend.',
  greedy: 'Money talks.', generous: 'Hates heavy taxes.',
  ambitious: 'Always wants the next step up.', content: 'Happy where they are.',
  wrathful: 'Grudges last longer.', patient: 'Lets things go.',
};

export function newDyn(s: State, color?: string, name?: string): number {
  const used = new Set(Object.values(s.dyns).map(d => d.name));
  const free = DYN.filter(n => !used.has(n));
  const id = s.next++;
  const colors = COLORS.filter(c => !Object.values(s.realms).some(r => r.alive && r.color === c));
  s.dyns[id] = { id, name: name ?? (free.length ? pick(s, free) : `${pick(s, DYN)}-${pick(s, DYN)}`), color: color ?? (colors.length ? pick(s, colors) : pick(s, COLORS)) };
  return id;
}

export const firstName = (s: { rng: number }, fem: boolean) => pick(s, fem ? FEM : MASC);

export function makeChar(s: State, o: Partial<Char> & { dyn: number; realm: number; years?: number }): Char {
  const fem = o.fem ?? chance(s, 0.5);
  const traits: Trait[] = [];
  if (!o.traits) {
    const pairs = TRAIT_PAIRS.slice();
    for (let i = 0; i < 3; i++) traits.push(pick(s, pairs.splice(Math.floor(rnd(s) * pairs.length), 1)[0]));
  }
  const sk = () => clamp(Math.round(2 + rnd(s) * 4 + rnd(s) * 4), 1, 10);
  const c: Char = {
    id: s.next++, name: o.name ?? firstName(s, fem), fem,
    born: o.born ?? Math.round(s.day - (o.years ?? 30) * YEAR - rnd(s) * YEAR), died: 0, cause: '',
    father: 0, mother: 0, spouse: 0,
    skills: { command: sk(), steward: sk(), charm: sk(), guile: sk() },
    traits, motive: pick(s, MOTIVES), genes: Array.from({ length: 12 }, () => rnd(s)),
    scar: false, mem: [], heldBy: 0, ward: false, focus: '', wins: 0, ...o,
  };
  delete (c as Partial<Char> & { years?: number }).years;
  s.chars[c.id] = c;
  return c;
}

export function birth(s: State, mother: Char, father: Char, born = s.day): Char {
  // Children belong to the ruling or lordly line of the two.
  const line = isRuler(s, mother) || (isLord(s, mother) && !isRuler(s, father)) ? mother : father;
  const names = new Set(Object.values(s.chars).filter(c => c.dyn === line.dyn && !c.died).map(c => c.name));
  const fem = chance(s, 0.5);
  let name = firstName(s, fem);
  for (let i = 0; i < 6 && names.has(name); i++) name = firstName(s, fem);
  const mix = (a: number, b: number) => clamp((chance(s, 0.5) ? a : chance(s, 0.5) ? b : (a + b) / 2) + (rnd(s) - 0.5) * 0.12, 0, 1);
  const c = makeChar(s, {
    dyn: line.dyn, realm: line.realm, fem, name, born, father: father.id, mother: mother.id,
    genes: father.genes.map((g, i) => mix(g, mother.genes[i])), traits: [],
  });
  for (const k of ['command', 'steward', 'charm', 'guile'] as Skill[]) {
    c.skills[k] = clamp(Math.round((father.skills[k] + mother.skills[k]) / 2 * 0.5 + 1 + rnd(s) * 4), 1, 10);
  }
  return c;
}

/** Grow into an adult: traits from the parents, and what the family trained. */
export function comeOfAge(s: State, c: Char): void {
  const pool: Trait[] = [];
  for (const p of [s.chars[c.father], s.chars[c.mother], s.chars[c.mentor ?? 0]]) if (p) pool.push(...p.traits);
  while (c.traits.length < 3) {
    const t = pool.length && chance(s, 0.6) ? pick(s, pool) : pick(s, pick(s, TRAIT_PAIRS));
    if (c.traits.includes(t) || c.traits.includes(OPPOSITE[t])) { if (chance(s, 0.3)) pool.length = 0; continue; }
    c.traits.push(t);
  }
  if (c.focus) c.skills[c.focus] = Math.min(10, c.skills[c.focus] + 2);
  else c.skills[pick(s, ['command', 'steward', 'charm', 'guile'] as const)]++;
}

// ---- Opinions ---------------------------------------------------------------

export interface Reason { v: number; text: string }

export function remember(s: State, c: Char, about: Char, v: number, text: string, years = 12, house = false): void {
  if (!alive(c) || c.id === about.id) return;
  if (has(c, 'wrathful') && v < 0) years *= 1.5;
  if (has(c, 'patient') && v < 0) years *= 0.7;
  if (has(c, 'proud') && v < 0) v *= 1.2;
  if (has(c, 'humble') && v < 0) v *= 0.8;
  const old = c.mem.find(m => m.who === about.id && m.text === text);
  if (old) { old.v = clamp(old.v * 0.5 + v, -80, 80); old.day = s.day; return; }
  c.mem.push({ who: about.id, dyn: house ? about.dyn : 0, v: Math.round(v), text, day: s.day, years });
  if (c.mem.length > 24) {
    c.mem.sort((a, b) => Math.abs(memNow(s, b)) - Math.abs(memNow(s, a)));
    c.mem.length = 20;
  }
}
export function memNow(s: State, m: { v: number; day: number; years: number }): number {
  return m.v * Math.max(0, 1 - (s.day - m.day) / (m.years * YEAR));
}

export const kin = (a: Char, b: Char) =>
  a.id === b.father || a.id === b.mother || b.id === a.father || b.id === a.mother
  || (!!a.father && a.father === b.father) || (!!a.mother && a.mother === b.mother);

/** Why `a` feels the way they do about `b`. */
export function reasons(s: State, a: Char, b: Char): Reason[] {
  const out: Reason[] = [];
  if (a.spouse === b.id) out.push({ v: 40, text: 'Married' });
  if (kin(a, b)) out.push({ v: 30, text: 'Close family' });
  else if (a.dyn === b.dyn) out.push({ v: 12, text: 'Same house' });
  else if (inLaw(s, a, b)) out.push({ v: 18, text: 'Tied by marriage' });
  let same = 0, opp = 0;
  for (const t of a.traits) { if (b.traits.includes(t)) same++; if (b.traits.includes(OPPOSITE[t])) opp++; }
  if (same) out.push({ v: same * 7, text: 'Kindred spirit' });
  if (opp) out.push({ v: opp * -7, text: 'Rubs them the wrong way' });
  if (s.dyns[a.dyn]?.cult && s.dyns[a.dyn].cult === s.dyns[b.dyn]?.cult && a.dyn !== b.dyn && a.realm !== b.realm) out.push({ v: 6, text: 'One people' });
  const charm = Math.round((b.skills.charm - 5) * 2);
  if (charm) out.push({ v: charm, text: charm > 0 ? 'Charming' : 'Graceless' });
  const ra = s.realms[a.realm], rb = s.realms[b.realm];
  if (ra && rb && a.realm !== b.realm && isRuler(s, a) && isRuler(s, b)) {
    if (allied(s, a.realm, b.realm)) out.push({ v: 20, text: sameCrown(s, a.realm, b.realm) ? 'Under one crown' : 'Sworn pact' });
    if (s.deals?.some(d => d.kind === 'trade' && ((d.a === a.realm && d.b === b.realm) || (d.a === b.realm && d.b === a.realm)))) out.push({ v: 10, text: 'A trade treaty' });
    if (s.deals?.some(d => d.kind === 'guard' && d.a === b.realm && d.b === a.realm)) out.push({ v: 12, text: 'Stands guard over us' });
    // What the lanes are like through the other one's gates.
    const road = sameCrown(s, a.realm, b.realm) ? 0 : -Math.round(clamp(s.trade.grudge[`${a.realm}:${b.realm}`] ?? 0, -8, 30));
    if (road) out.push({ v: road, text: road > 0 ? 'Keeps the lanes open' : rb.toll === 2 ? 'Shut the lanes on us' : 'Takes a toll on our trade' });
    const envoy = (seated(s, rb, 'envoy')?.skills.charm ?? 0) - 4;
    if (envoy > 0) out.push({ v: envoy * 2, text: 'A good envoy' });
    const share = held(s, b.realm).length / Math.max(1, s.systems.filter(y => y.owner > 0).length);
    const lot = towering(s) - 0.05;
    if (share > lot && !sameCrown(s, a.realm, b.realm)) out.push({ v: -Math.round((share - lot + 0.04) * (a.motive === 'safety' ? 130 : 75)), text: 'Too powerful for comfort' });
  }
  for (const m of a.mem) {
    if (m.who !== b.id && !(m.dyn && m.dyn === b.dyn)) continue;
    const v = Math.round(memNow(s, m) * (m.who === b.id ? 1 : 0.6));
    if (v) out.push({ v, text: m.who === b.id ? m.text : `${m.text} (their house)` });
  }
  return out;
}
export const sum = (r: Reason[]) => r.reduce((a, x) => a + x.v, 0);
export const opinion = (s: State, a: Char, b: Char) => clamp(sum(reasons(s, a, b)), -100, 100);

export function inLaw(s: State, a: Char, b: Char): boolean {
  for (const id in s.chars) {
    const c = s.chars[id];
    if (c.died || !c.spouse) continue;
    const p = s.chars[c.spouse];
    // Someone born to a's house married to someone born to b's.
    if (alive(p) && c.dyn === a.dyn && p.dyn === b.dyn) return true;
  }
  return false;
}

/** What it would take for a lord to be happy, in plain reasons. */
export function loyaltyReasons(s: State, r: Realm, id: number): Reason[] {
  const c = s.chars[id], l = r.lords[id], boss = s.chars[r.ruler];
  const out = reasons(s, c, boss);
  out.push({ v: 15, text: 'Holds their lands from you' });
  if (l.tax === 2) out.push({ v: has(c, 'greedy') || has(c, 'generous') ? -30 : -20, text: 'Heavy tax' });
  if (l.tax === 0) out.push({ v: has(c, 'greedy') ? 22 : 12, text: 'Light tax' });
  if (seatOf(r, id)) out.push({ v: 18, text: 'Sits on your council' });
  if (has(c, 'ambitious')) out.push({ v: -15, text: 'Ambitious' });
  if (has(c, 'content')) out.push({ v: 15, text: 'Content' });
  const n = s.systems.filter(y => y.lord === id).length;
  if (n > 2) out.push({ v: -(n - 2) * 7, text: 'Strong enough to stand alone' });
  // The larger the realm, the more its lords look at each other.
  const lords = Object.keys(r.lords).length;
  if (lords > 6) out.push({ v: -Math.min(30, (lords - 6) * 3), text: 'So many lords, so little voice' });
  // They hold the border for you. They notice whether anyone holds it for them.
  const lands = s.systems.filter(y => y.lord === id && y.owner === r.id).map(y => y.id);
  const guarded = s.fleets.some(f => f.realm === r.id && !f.levy && !f.rout && nearest(s, f.sys, lands) <= COVER);
  if (guarded) out.push({ v: 8, text: 'A fleet watches over their lands' });
  else if (lands.some(y => near(s, y).some(n => { const o = s.systems[n].owner; return o > 0 && o !== r.id && !s.realms[o].reaver && !allied(s, o, r.id); }))) out.push({ v: -12, text: 'No fleet guards their border' });
  if (r.weary > 30) out.push({ v: -Math.round((r.weary - 20) / 3), text: 'Tired of war' });
  if (s.day - r.reign < 5 * YEAR && r.born !== r.reign) out.push({ v: -12, text: 'You are new to the chair' });
  return out;
}
export const TIE = 30;
export const loyalty = (s: State, r: Realm, id: number) => clamp(sum(loyaltyReasons(s, r, id)), -100, 100);

// ---- Family -----------------------------------------------------------------

export const family = (s: State, dyn: number) => Object.values(s.chars).filter(c => !c.died && c.dyn === dyn);
export const court = (s: State, realm: number) => Object.values(s.chars).filter(c => !c.died && c.realm === realm);
export const children = (s: State, c: Char) => Object.values(s.chars).filter(k => k.father === c.id || k.mother === c.id);
export const single = (s: State, c: Char) => !c.died && !c.heldBy && adult(s, c) && !c.spouse && age(s, c) < 55;

/** The succession, best claim first. */
export function heirs(s: State, r: Realm): Char[] {
  const boss = s.chars[r.ruler];
  if (!boss) return [];
  const ok = (c: Char) => !c.died && c.id !== boss.id && c.dyn === boss.dyn && !(isRuler(s, c));
  const kids = children(s, boss).filter(ok).sort((a, b) => a.born - b.born);
  const grand = kids.flatMap(k => children(s, k)).filter(ok);
  const sibs = Object.values(s.chars).filter(c => ok(c) && !kids.includes(c) && kin(c, boss)).sort((a, b) => a.born - b.born);
  const rest = family(s, boss.dyn).filter(c => ok(c) && c.realm === r.id).sort((a, b) => a.born - b.born);
  const list = [...new Set([...kids, ...grand, ...sibs, ...rest])];
  const grown = list.filter(c => adult(s, c)), young = list.filter(c => !adult(s, c));
  const out = [...grown, ...young];
  const named = out.find(c => c.id === r.heir);
  return named ? [named, ...out.filter(c => c !== named)] : out;
}

export function marry(s: State, a: Char, b: Char, moveTo?: number): void {
  a.spouse = b.id; b.spouse = a.id;
  if (moveTo !== undefined) {
    // Rulers and lords stay put; the partner moves in.
    for (const c of [a, b]) if (!isRuler(s, c) && !isLord(s, c)) leaveJob(s, c, moveTo);
  }
}
function leaveJob(s: State, c: Char, realm: number): void {
  if (c.realm === realm) return;
  for (const f of s.fleets) if (f.cmd === c.id) f.cmd = 0;
  c.realm = realm;
}

/** People close enough to grieve. */
export function mourners(s: State, c: Char): Char[] {
  return Object.values(s.chars).filter(o => !o.died && o.id !== c.id && (kin(o, c) || o.spouse === c.id));
}

export type DeathHook = (s: State, c: Char) => void;
let onRulerDeath: DeathHook = () => {};
let onLordDeath: DeathHook = () => {};
export function setDeathHooks(r: DeathHook, l: DeathHook): void { onRulerDeath = r; onLordDeath = l; }

export function kill(s: State, c: Char, cause: string, by = 0): void {
  if (c.died) return;
  const wasRuler = isRuler(s, c), wasLord = isLord(s, c);
  c.died = Math.max(1, s.day);
  c.cause = cause;
  c.heldBy = 0;
  const sp = s.chars[c.spouse];
  if (sp && sp.spouse === c.id) sp.spouse = 0;
  for (const f of s.fleets) if (f.cmd === c.id) f.cmd = 0;
  const mine = c.realm === s.player || c.dyn === me0(s);
  const r = s.realms[c.realm];
  if (wasRuler || wasLord || mine) {
    log(s, 'family', `${fullName(s, c)}${wasRuler && r ? `, head of ${r.name},` : ''} ${cause} at ${age(s, c)}.`, mine);
  }
  const killer = s.chars[by];
  if (killer) for (const m of mourners(s, c)) remember(s, m, killer, -45, `Killed ${c.name}`, 25, true);
  if (wasRuler) onRulerDeath(s, c);
  else if (wasLord) onLordDeath(s, c);
}
const me0 = (s: State) => s.realms[s.player]?.dyn ?? 0;

/** Heirs take on the family's memories at half strength. */
export function inherit(s: State, from: Char, to: Char): void {
  for (const m of from.mem) {
    const v = memNow(s, m) * 0.5;
    if (Math.abs(v) < 4 || m.who === to.id) continue;
    const about = s.chars[m.who];
    if (!about) continue;
    const text = m.text.startsWith('Family: ') ? m.text : `Family: ${m.text.charAt(0).toLowerCase()}${m.text.slice(1)}`;
    if (!to.mem.some(x => x.text === text && x.who === m.who)) to.mem.push({ ...m, v: Math.round(v), text, day: s.day, years: Math.max(8, m.years * 0.7) });
  }
}

// ---- Yearly life (called monthly per character) -------------------------------

export function lifeTick(s: State): void {
  const days = 10;
  for (const id in s.chars) {
    const c = s.chars[id];
    if (c.died) {
      // Forget people nobody living can remember.
      if (s.day - c.died > 60 * YEAR && c.dyn !== me0(s)) delete s.chars[id];
      continue;
    }
    const a = age(s, c);
    const wasChild = s.day - days - c.born < 16 * YEAR;
    if (wasChild && adult(s, c)) {
      comeOfAge(s, c);
      if (c.realm === s.player) log(s, 'family', `${fullName(s, c)} comes of age.`, true);
    }
    // Ageing: gentle until the sixties.
    const p = a < 50 ? 0.0006 : a < 60 ? 0.008 : a < 70 ? 0.03 : a < 80 ? 0.085 : 0.25;
    const clinic = c.realm === s.player && s.systems.some(y => y.owner === c.realm && !y.occ && !!y.extra?.includes('clinic')) ? 0.65 : 1;
    if (chance(s, p * clinic * (days / YEAR))) { kill(s, c, a < 50 ? pick(s, ['died in a docking accident', 'died of a sudden fever', 'was lost on a survey flight']) : 'died of old age'); continue; }
    // Children.
    if (c.fem && c.spouse && a < 44 && !c.heldBy) {
      const h = s.chars[c.spouse];
      if (alive(h) && h.realm === c.realm && !h.heldBy) {
        const n = children(s, c).filter(k => !k.died).length;
        const big = isRuler(s, c) || isRuler(s, h) || isLord(s, c) || isLord(s, h) || c.realm === s.player;
        if (n < (big ? 4 : 1) && chance(s, (big ? 0.24 : 0.05) / (1 + n * 0.6) * (days / YEAR))) {
          const k = birth(s, c, h);
          const my = k.dyn === me0(s) || k.realm === s.player;
          if (my) {
            log(s, 'family', `${fullName(s, k)} is born to ${c.name} and ${h.name}.`, true);
            if (!s.autopilot && (isRuler(s, c) || isRuler(s, h))) queueEvent(s, 'birth', { who: k.id });
          }
        }
      }
    }
  }
}

/** Keep every court staffed, and marry off the AI's singles. */
export function courtTick(s: State, r: Realm): void {
  const people = court(s, r.id).filter(c => adult(s, c) && !c.heldBy);
  if (people.length < 4) {
    const c = makeChar(s, { dyn: newMinorDyn(s), realm: r.id, years: int(s, 20, 34) });
    if (r.id === s.player) log(s, 'family', `${fullName(s, c)}, a captain of no great family, takes service with you.`, true);
  }
  if (r.id === s.player && !s.autopilot) return;
  const boss = s.chars[r.ruler];
  // The match the player is told about on day one waits a while to be asked.
  const kept = (c: Char) => c.id === s.told.bride && s.day < s.told.brideHold;
  for (const c of people) {
    if (kept(c) || !single(s, c) || !(c.dyn === r.dyn || isLord(s, c)) || !chance(s, c === boss ? 0.25 : 0.08)) continue;
    // Look abroad first: that is where alliances come from.
    let best: Char | null = null, bv = -Infinity;
    for (const id in s.chars) {
      const o = s.chars[id];
      if (kept(o) || o.fem === c.fem || !single(s, o) || kin(o, c) || o.dyn === c.dyn || Math.abs(o.born - c.born) > 14 * YEAR) continue;
      if (isRuler(s, o) && isRuler(s, c)) continue;
      if (o.realm === s.player && !s.autopilot) continue;
      const or = s.realms[o.realm];
      if (!or?.alive || s.wars.some(w => (w.att.includes(r.id) && w.def.includes(or.id)) || (w.def.includes(r.id) && w.att.includes(or.id)))) continue;
      let v = rnd(s) * 30 + (o.realm !== r.id && s.dyns[o.dyn]?.id === or.dyn ? 20 : 0);
      if (o.realm !== r.id) v += opinion(s, s.chars[or.ruler], boss) * 0.4 + (boss.motive === 'legacy' ? 20 : 0) - 5;
      if (v > bv) { bv = v; best = o; }
    }
    if (best && bv > 12) {
      const home = isRuler(s, best) || isLord(s, best) ? best.realm : r.id;
      const foreign = best.realm !== r.id && s.realms[best.realm].dyn === best.dyn;
      const other = best.realm;
      marry(s, c, best, home);
      if (foreign && c.dyn === r.dyn) log(s, 'world', `${fullName(s, c)} marries ${fullName(s, best)}, joining ${r.name} and ${s.realms[other].name}.`);
    } else if (c === boss || isLord(s, c)) {
      const o = makeChar(s, { dyn: newMinorDyn(s), realm: r.id, fem: !c.fem, years: clamp(age(s, c) + int(s, -6, 3), 18, 40) });
      marry(s, c, o);
    }
  }
}

/** Commoner families share one nameless pool of surnames. */
export function newMinorDyn(s: State): number {
  const minor = Object.values(s.dyns).filter(d => d.color === '' && !Object.values(s.chars).some(c => c.dyn === d.id && !c.died));
  if (minor.length > 6) return pick(s, minor).id;
  const id = newDyn(s);
  s.dyns[id].color = '';
  return id;
}
