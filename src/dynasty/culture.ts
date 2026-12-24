// Who the people of a world think they are. Every world belongs to a people, every house comes from
// one, and each people looks up to the strongest house of its own. Rule your own and they are glad of it.
// Rule strangers and they never quite settle, until your ways have become theirs.

import { YEAR, alive, chance, clamp, crown, has, hostile, log, near, realmList, ruler, type Char, type Realm, type State, type Sys } from './core.ts';

export interface People { name: string; /** Peoples of one family understand each other. */ kin: string; color: string; text: string; /** How hard they fight for their own soil. */ grit: number; /** How fast they take to new ways. */ open: number }
/** In order round the galaxy, so kin live next to kin. */
export const PEOPLES: Record<string, People> = {
  aurean: { name: 'Aurean', kin: 'Hearth', color: '#d9a441', text: 'Old families, long tables, longer memories.', grit: 1, open: 1 },
  vesper: { name: 'Vesperine', kin: 'Hearth', color: '#c9705c', text: 'Singers and lawyers. They argue first and rebel later.', grit: 0.9, open: 1.2 },
  halyard: { name: 'Halyard', kin: 'Drift', color: '#4f9fb8', text: 'Traders without a harbour. New ways suit them, as long as they pay.', grit: 0.8, open: 1.5 },
  corsa: { name: 'Corsan', kin: 'Drift', color: '#5b7fd0', text: 'Descended from smugglers and proud of it. No ruler lasts long in their songs.', grit: 1.1, open: 0.9 },
  karsk: { name: 'Karsk', kin: 'Stone', color: '#8f8778', text: 'Miners who live under their mountains. Nobody digs in like they do.', grit: 1.35, open: 0.7 },
  ummen: { name: 'Ummen', kin: 'Stone', color: '#7f9f5c', text: 'Patient farmers of poor soil. They outlast things.', grit: 1.2, open: 0.8 },
  ithic: { name: 'Ithic', kin: 'Veil', color: '#a77fc9', text: 'They keep the old rites and do not explain them.', grit: 1.05, open: 0.6 },
  noctar: { name: 'Noctari', kin: 'Veil', color: '#c97fae', text: 'Night people of the dim suns. Curious about everybody.', grit: 0.9, open: 1.3 },
};
const IDS = Object.keys(PEOPLES);

/** The people a house comes from. */
export const houseCult = (s: State, dyn: number, realm = 0): string => s.dyns[dyn]?.cult ?? (realm ? realmCult(s, s.realms[realm]) : IDS[0]);
export const realmCult = (s: State, r: Realm | undefined): string => (r && (s.dyns[r.dyn]?.cult ?? s.systems[r.seat]?.cult)) || IDS[0];
export const charCult = (s: State, c: Char): string => houseCult(s, c.dyn, c.realm);
export const cultOf = (y: Sys): string => y.cult ?? IDS[0];
/** 2 the same people, 1 cousins, 0 strangers. */
export const closeness = (a: string, b: string): 0 | 1 | 2 => (a === b ? 2 : PEOPLES[a]?.kin === PEOPLES[b]?.kin ? 1 : 0);
/** How the people of a world see the house that rules it. */
export const bond = (s: State, y: Sys, r = s.realms[y.owner]) => closeness(cultOf(y), realmCult(s, r));

// ---- The galaxy on day one -----------------------------------------------------------------

/** Give every world without a people one, in patches, with kin next to kin. Uses no game dice, so old seeds stay the same galaxy. */
export function seedPeoples(s: State): void {
  const list = s.systems.filter(y => !y.cult);
  if (!list.length) return;
  const known = s.systems.filter(y => y.cult);
  // A new arm of the galaxy takes after whoever lives closest, one step away.
  if (known.length) {
    const c = known.slice().sort((a, b) => Math.hypot(a.x - list[0].x, a.y - list[0].y) - Math.hypot(b.x - list[0].x, b.y - list[0].y))[0], id = IDS[(IDS.indexOf(cultOf(c)) + 3) % IDS.length];
    for (const y of list) y.cult = id;
  } else {
    const n = clamp(Math.round(list.length / 24), 4, IDS.length), spots = [list[0]];
    const gap = (y: Sys) => Math.min(...spots.map(q => Math.hypot(q.x - y.x, q.y - y.y)));
    while (spots.length < n) spots.push(list.slice().sort((a, b) => gap(b) - gap(a) || a.id - b.id)[0]);
    const cx = list.reduce((a, y) => a + y.x, 0) / list.length, cy = list.reduce((a, y) => a + y.y, 0) / list.length;
    spots.sort((a, b) => Math.atan2(a.y - cy, a.x - cx) - Math.atan2(b.y - cy, b.x - cx));
    const turn = Math.abs(Math.floor(list[0].x + list[0].y)) % IDS.length;
    for (const y of list) { const i = spots.reduce((b, q, k) => (Math.hypot(q.x - y.x, q.y - y.y) < Math.hypot(spots[b].x - y.x, spots[b].y - y.y) ? k : b), 0); y.cult = IDS[(turn + i) % IDS.length]; }
  }
}
/** Houses take the people of their seat, and what they have held since before anyone remembers feels the same way. */
export function rootHouses(s: State, settled = true): void {
  for (const r of Object.values(s.realms)) {
    if (r.reaver || !s.systems[r.seat]) continue;
    const d = s.dyns[r.dyn];
    if (d && !d.cult) d.cult = cultOf(s.systems[r.seat]);
    if (settled) for (const y of s.systems) if (y.owner === r.id) y.cult = realmCult(s, r);
  }
  for (const c of Object.values(s.chars)) { const d = s.dyns[c.dyn]; if (d && !d.cult && s.realms[c.realm]) d.cult = realmCult(s, s.realms[c.realm]); }
  headTick(s, true);
}

// ---- Heads of a people --------------------------------------------------------------------

/** Does this people see that house as its head? */
export const isHead = (s: State, r: Realm | undefined): boolean => !!r && s.heads?.[realmCult(s, r)] === r.id;
/** Worlds of its own people a house rules, its vassals' included. */
export function following(s: State, r: Realm): number {
  const c = realmCult(s, r);
  return s.systems.reduce((n, y) => n + (y.owner > 0 && cultOf(y) === c && crown(s, y.owner) === r.id ? 1 : 0), 0);
}
export const HEAD_MIN = 4;
export function headTick(s: State, quiet = false): void {
  const heads: Record<string, number> = {}, mine = s.player && s.realms[s.player] ? realmCult(s, s.realms[s.player]) : '';
  for (const id of IDS) {
    const list = realmList(s).filter(r => !r.liege && realmCult(s, r) === id).map(r => ({ r, n: following(s, r) * (s.heads?.[id] === r.id ? 1.2 : 1) })).sort((a, b) => b.n - a.n || a.r.id - b.r.id);
    if (list[0]?.n >= HEAD_MIN) heads[id] = list[0].r.id;
    const was = s.heads?.[id] ?? 0, now = heads[id] ?? 0;
    if (!quiet && was !== now && now) log(s, 'world', `The ${PEOPLES[id].name} people look to ${s.realms[now].name} as their head${was && s.realms[was]?.alive ? `, and no longer to ${s.realms[was].name}` : ''}.`, id === mine);
  }
  s.heads = heads;
}

// ---- Living under strangers ------------------------------------------------------------------

/** 0 leave them be, 1 live among them, 2 press them. */
export const WAYS = [
  { name: 'Leave them be', text: 'Their laws, their feasts, their judges. They mind you less, and hardly change.', years: 60, cost: 0 },
  { name: 'Live among them', text: 'Schools, settlers and marriages. A generation, and nobody has to be forced.', years: 15, cost: 0.1 },
  { name: 'Press them', text: 'Your tongue in every court. Three times as fast, and they hate it. So do houses of their people.', years: 5.5, cost: 0.3 },
] as const;
export const waysOf = (s: State, y: Sys): 0 | 1 | 2 => y.ways ?? s.realms[y.owner]?.ways ?? 1;
/** Unrest that does not go away by itself, and why: strangers stay strangers. */
export function strangers(s: State, y: Sys): { v: number; text: string }[] {
  const r = s.realms[y.owner];
  if (!r || r.reaver) return [];
  const b = bond(s, y, r);
  if (b === 2) return [];
  const p = PEOPLES[cultOf(y)], gov = s.chars[y.lord], w = waysOf(s, y), out = [{ v: b ? 16 : 34, text: b ? `${p.name}, cousins of your people` : `${p.name}, strangers to your house` }];
  if (y.conv) out.push({ v: -out[0].v * (y.conv / 100) * 0.7, text: 'Your ways are taking hold' });
  if (w === 0) out.push({ v: -11, text: 'Left to live as they like' });
  if (w === 2) out.push({ v: 13, text: 'Pressed to change' });
  if (alive(gov) && charCult(s, gov) === cultOf(y)) out.push({ v: -12, text: `${gov.name} is one of their own` });
  const head = s.realms[s.heads?.[cultOf(y)] ?? 0];
  if (head?.alive && head.id !== crown(s, r.id) && near(s, y.id).some(n => crown(s, s.systems[n].owner) === head.id)) out.push({ v: 6, text: `${head.name}, the head of their people, is next door` });
  return out;
}
export const floorOf = (s: State, y: Sys) => clamp(strangers(s, y).reduce((n, x) => n + x.v, 0), 0, 70);
/** How strongly a change of hands is felt. Your own people have been waiting for you. */
export function welcome(s: State, y: Sys, r: Realm | undefined): number {
  if (!r) return 1;
  const b = bond(s, y, r);
  return b === 2 ? (isHead(s, r) ? 0.35 : 0.55) : b === 1 ? 0.85 : 1.15;
}

/** Percent a year their ways turn into yours, and why. */
export function turning(s: State, y: Sys): { v: number; text: string }[] {
  const r = s.realms[y.owner];
  if (!r || r.reaver || y.occ || bond(s, y, r) === 2) return [];
  const w = WAYS[waysOf(s, y)], base = 100 / w.years, out: { v: number; text: string }[] = [{ v: base, text: w.name }], add = (k: number, text: string) => out.push({ v: base * k, text });
  const p = PEOPLES[cultOf(y)], gov = s.chars[y.lord];
  if (bond(s, y, r) === 1) add(0.8, 'Cousins of your people');
  if (p.open !== 1) add(p.open - 1, p.open > 1 ? `The ${p.name} like new things` : `The ${p.name} hold on to what they have`);
  if (y.extra?.includes('academy')) add(0.3, 'Academy');
  if (y.extra?.includes('commons')) add(0.2, 'Commons');
  if (alive(gov)) { const c = closeness(charCult(s, gov), realmCult(s, r)); if (c === 2) add(0.2, `${gov.name} brings your ways`); else if (charCult(s, gov) === cultOf(y)) add(-0.4, `${gov.name} is one of their own`); }
  if (near(s, y.id).filter(n => cultOf(s.systems[n]) === realmCult(s, r) && s.systems[n].owner === r.id).length > 1) add(0.2, 'Your people live all around');
  if ((y.unrest ?? 0) > 50) add(-0.5, 'Nobody listens during a riot');
  return out;
}
export const turnRate = (s: State, y: Sys) => Math.max(0, turning(s, y).reduce((n, x) => n + x.v, 0));
export const turnYears = (s: State, y: Sys) => { const v = turnRate(s, y); return v ? (100 - (y.conv ?? 0)) / v : 0; };
/** What the policy costs this realm a day. */
export const waysCost = (s: State, r: Realm) => s.systems.reduce((n, y) => n + (y.owner === r.id && !y.occ && bond(s, y, r) < 2 ? WAYS[waysOf(s, y)].cost : 0), 0);
/** A ruler does what they are. */
const taste = (c: Char): 0 | 1 | 2 => (has(c, 'cruel') || has(c, 'proud') ? 2 : has(c, 'kind') || has(c, 'humble') ? 0 : 1);

export function cultureTick(s: State): void {
  const day = Math.floor(s.day);
  if (day % 10 === 4) {
    for (const y of s.systems) {
      const r = s.realms[y.owner];
      if (!r?.alive || r.reaver) continue;
      if (bond(s, y, r) === 2) { delete y.conv; continue; }
      const v = (turnRate(s, y) * 10) / YEAR;
      if (v) y.conv = (y.conv ?? 0) + v;
      if ((y.conv ?? 0) < 100) continue;
      const old = PEOPLES[cultOf(y)].name;
      y.cult = realmCult(s, r); delete y.conv; delete y.ways;
      if (r.id === s.player) log(s, 'realm', `${y.name} speaks your tongue now. A generation ago they were ${old}, today they are ${PEOPLES[y.cult].name}.`, true);
    }
  }
  if (day % 30 !== 9) return;
  headTick(s);
  for (const c of Object.values(s.chars)) { const d = s.dyns[c.dyn]; if (d && !d.cult && s.realms[c.realm]) d.cult = realmCult(s, s.realms[c.realm]); }
  for (const r of realmList(s)) if (r.id !== s.player || s.autopilot) r.ways = taste(ruler(s, r));
  // The head of a people hears how they are treated elsewhere, and so does everybody else of theirs.
  const p = s.realms[s.player];
  if (p?.alive && !s.autopilot && day % 360 === 9) for (const r of realmList(s)) {
    if (r.id === p.id || crown(s, r.id) === p.id || hostile(s, r.id, p.id)) continue;
    const n = s.systems.filter(y => y.owner === p.id && cultOf(y) === realmCult(s, r) && bond(s, y, p) < 2 && waysOf(s, y) === 2).length;
    if (!n || !chance(s, isHead(s, r) ? 1 : 0.5)) continue;
    const boss = ruler(s, r);
    boss.mem.push({ who: ruler(s, p).id, dyn: p.dyn, v: -Math.min(18, 5 + 3 * n), text: `Forces our people to forget who they are`, day: s.day, years: 4 });
    if (isHead(s, r)) log(s, 'world', `${r.name} speaks for the ${PEOPLES[realmCult(s, r)].name} people and protests: you force them to forget who they are.`, true);
  }
}
