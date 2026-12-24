// Things that must always be true of a state. Used by the tests and long runs.
import { JUMP, adult, crown, near, rank, seatOf, shipCount, type State } from './core.ts';
import { DEEPEST } from './vassals.ts';
import { garrCap, used } from './worlds.ts';

export function problems(s: State): string[] {
  const out: string[] = [];
  const bad = (t: string) => { if (out.length < 12) out.push(t); };
  const num = (v: number, t: string) => { if (!Number.isFinite(v)) bad(`${t} is ${v}`); };
  for (const y of s.systems) {
    const r = s.realms[y.owner];
    if (y.owner && !r?.alive) bad(`${y.name} owned by a dead realm`);
    if (y.lord && !r?.lords[y.lord]) bad(`${y.name} has a lord the realm does not know`);
    if (y.occ && (!s.realms[y.occ]?.alive || y.occ === y.owner)) bad(`${y.name} has a bad occupier`);
    num(y.pile, `${y.name} pile`); num(y.garr, `${y.name} garrison`);
    if (y.garr > garrCap(y) + 1) bad(`${y.name} has more garrison than walls`);
    if (y.occ && y.garr) bad(`${y.name} is occupied but still has a garrison`);
    if (y.owner > 0 && (used(y) > 8 || used(y, 'orbit') > 4)) bad(`${y.name} is overbuilt`);
    num(y.unrest ?? 0, `${y.name} unrest`); num(y.conv ?? 0, `${y.name} conversion`);
    if (!y.cult) bad(`${y.name} has no people`);
    if (y.land) {
      if (y.occ || !y.owner) bad(`${y.name} holds out but is lost`);
      num(y.land.stock, `${y.name} stock`);
      for (const u of y.land.regs) { num(u.n, `${y.name} regiment`); if (u.n < 0 || u.at >= 19 || (!u.side && u.at < 0)) bad(`${y.name} has a lost regiment`); }
      for (let i = 0; i < 19; i++) for (const k of [0, 1]) if (y.land.regs.filter(u => u.at === i && u.side === k).length > 3) bad(`${y.name} has a crowded field`);
    }
    if (y.queue && (!y.queue.length || y.owner !== s.player)) bad(`${y.name} has a stray queue`);
  }
  for (const r of Object.values(s.realms)) {
    if (!r.alive || r.reaver) continue;
    const c = s.chars[r.ruler];
    if (!c || c.died) bad(`${r.name} has no living ruler`);
    else if (c.realm !== r.id) bad(`${r.name}'s ruler lives in another realm`);
    if (s.systems[r.seat]?.owner !== r.id) bad(`${r.name} does not own its seat`);
    if (s.systems[r.seat]?.lord) bad(`${r.name}'s seat is held by a lord`);
    for (const id in r.lords) {
      const l = s.chars[id];
      if (!l || l.died) bad(`${r.name} has a dead lord ${id}`);
      else if (l.realm !== r.id) bad(`${r.name} has a lord from elsewhere (${l.name})`);
      if (!s.systems.some(y => y.lord === Number(id))) bad(`${r.name} has a landless lord ${l?.name}`);
      num(r.lords[id].guard, 'guard'); num(r.lords[id].plot, 'plot');
    }
    for (const id of Object.values(r.council)) if (id && (!s.chars[id] || s.chars[id].died || s.chars[id].realm !== r.id || seatOf(r, id) === '')) bad(`${r.name} has a bad councillor (${s.chars[id]?.name}, ${s.chars[id]?.died ? 'dead' : s.chars[id]?.realm === r.id ? 'here' : 'elsewhere'}${s.chars[id]?.heldBy ? ', held' : ''})`);
    for (const k of ['food', 'ore', 'fuel', 'alloy', 'credits', 'weary', 'haulers'] as const) num(r[k], `${r.name} ${k}`);
  }
  for (const c of Object.values(s.chars)) {
    if (c.died) continue;
    if (!s.realms[c.realm]?.alive) bad(`${c.name} lives in a dead realm`);
    const p = s.chars[c.spouse];
    if (c.spouse && (!p || p.died || p.spouse !== c.id)) bad(`${c.name} has a one-sided marriage`);
    if (c.heldBy && !s.realms[c.heldBy]?.alive) bad(`${c.name} is held by a dead realm`);
  }
  if (!s.battle && s.fleets.some(f => f.fort)) bad('a garrison was left in the field');
  for (const r of Object.values(s.realms)) if (r.alive) {
    if (r.liege && !s.realms[r.liege]?.alive) bad(`${r.name} serves a dead liege`);
    if (rank(s, r.id) > DEEPEST) bad(`${r.name} hangs too deep in the tree`);
    if (!!r.liege !== !!r.oath) bad(`${r.name} has an oath without a liege, or the other way round`);
    if (r.oath) { num(r.oath.plot, 'oath plot'); num(r.oath.merge, 'merge'); num(r.oath.dues, 'dues'); }
    if (r.bloc && (r.liege || r.bloc.members.length < 2 || !r.bloc.members.includes(r.bloc.leader))) bad(`${r.name} has a broken compact`);
    num(s.trade.pay[r.id] ?? 0, 'trade'); num(s.trade.toll[r.id] ?? 0, 'toll');
  }
  for (const w of s.wars) for (const a of w.att) for (const d of w.def) if (crown(s, a) === crown(s, d)) bad(`${s.realms[a].name} and ${s.realms[d].name} share a crown and a war`);
  const ids = new Set<number>();
  for (const f of s.fleets) {
    if (ids.has(f.id)) bad('duplicate fleet'); ids.add(f.id);
    if (!s.realms[f.realm]?.alive) bad(`${f.name} serves a dead realm`);
    if (f.path.length && !(f.t >= 0 && f.t < JUMP)) bad(`${f.name} is ${f.t} days into a lane of ${JUMP}`);
    if (f.path.length && !near(s, f.sys).includes(f.path[0])) bad(`${f.name} is on a lane that does not exist`);
    num(shipCount(f), f.name); num(f.supply, `${f.name} supply`); num(f.worn, `${f.name} worn`);
    const c = s.chars[f.cmd];
    if (f.cmd && (!c || c.died || c.realm !== f.realm || c.heldBy || !adult(s, c))) bad(`${f.name} of ${s.realms[f.realm]?.name} has a bad commander ${c?.name}`);
  }
  for (const p of s.station.people) if (p.fleet && !ids.has(p.fleet)) bad(`${p.name} crews a missing fleet`);
  for (const w of s.wars) for (const r of w.att.concat(w.def)) if (!s.realms[r]?.alive) bad('dead realm at war');
  return out;
}
