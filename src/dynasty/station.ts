// The home station: rooms on a grid, residents who live in them.
// Residents run themselves. The player's levers are what to build, where, and
// (optionally) who works where.

import { YEAR, chance, clamp, int, log, pick, queueEvent, rnd, type Module, type Resident, type State } from './core.ts';
import { firstName } from './people.ts';

export const GRID_W = 16, GRID_H = 9;

export interface ModDef {
  name: string; w: number; h: number; alloy: number; credits: number; days: number;
  jobs: number; power: number; color: string; blurb: string; knack: string;
}
export const MODS: Record<string, ModDef> = {
  hall: { name: 'Great Hall', w: 3, h: 2, alloy: 0, credits: 0, days: 0, jobs: 0, power: 0, color: '#6b4a3a', blurb: 'Where your family lives and rules.', knack: '' },
  quarters: { name: 'Quarters', w: 2, h: 1, alloy: 25, credits: 15, days: 15, jobs: 0, power: 1, color: '#4c5a6b', blurb: 'Beds for 6. New people come when there are free beds and good mood.', knack: '' },
  farm: { name: 'Hydroponics', w: 2, h: 1, alloy: 25, credits: 15, days: 15, jobs: 2, power: 2, color: '#4f6b4a', blurb: 'Grows food. Nice to live next to.', knack: 'growing' },
  smelter: { name: 'Smelter', w: 2, h: 2, alloy: 40, credits: 25, days: 25, jobs: 3, power: 3, color: '#7a5236', blurb: 'Turns ore into alloy. Faster beside a dock. Loud to live by.', knack: 'smelting' },
  reactor: { name: 'Reactor', w: 1, h: 2, alloy: 45, credits: 30, days: 25, jobs: 1, power: -14, color: '#6b6236', blurb: 'Makes 14 power from a little fuel. Nobody wants to sleep by it.', knack: 'engineering' },
  dock: { name: 'Dock', w: 3, h: 1, alloy: 40, credits: 25, days: 20, jobs: 2, power: 1, color: '#46606b', blurb: 'Berths for 4 more haulers.', knack: 'hauling' },
  yard: { name: 'Shipyard', w: 3, h: 2, alloy: 70, credits: 50, days: 35, jobs: 3, power: 3, color: '#54507a', blurb: 'Builds wings. A second yard builds faster.', knack: 'engineering' },
  commons: { name: 'Commons', w: 2, h: 2, alloy: 30, credits: 25, days: 18, jobs: 1, power: 1, color: '#7a4a5c', blurb: 'Food, drink and company for 14. Better beside quarters.', knack: 'hosting' },
  garden: { name: 'Garden', w: 1, h: 2, alloy: 20, credits: 25, days: 15, jobs: 0, power: 1, color: '#3f7a5a', blurb: 'Quiet. Grief passes faster. Good beside quarters.', knack: '' },
  clinic: { name: 'Clinic', w: 2, h: 1, alloy: 30, credits: 35, days: 20, jobs: 1, power: 1, color: '#4a7a7a', blurb: 'Your family lives longer.', knack: 'healing' },
  guard: { name: 'Guard Post', w: 1, h: 1, alloy: 15, credits: 15, days: 10, jobs: 1, power: 1, color: '#6b4040', blurb: 'Fewer fights. Slows plots against you.', knack: 'watching' },
  vault: { name: 'Vault', w: 1, h: 1, alloy: 20, credits: 10, days: 10, jobs: 0, power: 0, color: '#5a554c', blurb: 'Stores 120 more of everything.', knack: '' },
  office: { name: 'Chancery', w: 2, h: 1, alloy: 45, credits: 60, days: 25, jobs: 1, power: 1, color: '#6b5a7a', blurb: 'You can rule one more system directly.', knack: 'hosting' },
};
export const KNACKS = ['growing', 'smelting', 'engineering', 'hauling', 'hosting', 'healing', 'watching'];

export const doneMods = (s: State, kind: string) => s.station.mods.filter(m => m.kind === kind && m.done <= s.day).length;
export const ready = (s: State, m: Module) => m.done <= s.day;
export const aboard = (s: State) => s.station.people.filter(p => !p.fleet);
export const beds = (s: State) => doneMods(s, 'quarters') * 6;
export const berths = (s: State) => 2 + doneMods(s, 'dock') * 4 + 3 * s.systems.filter(y => y.port && y.owner === s.player && !y.occ).length;

export function touching(a: Module, b: Module): boolean {
  const da = MODS[a.kind], db = MODS[b.kind];
  const ox = Math.min(a.x + da.w, b.x + db.w) - Math.max(a.x, b.x);
  const oy = Math.min(a.y + da.h, b.y + db.h) - Math.max(a.y, b.y);
  return (ox === 0 && oy > 0) || (oy === 0 && ox > 0);
}
export const beside = (s: State, m: Module, kind: string) => s.station.mods.some(o => o !== m && o.kind === kind && ready(s, o) && touching(m, o));

export function canPlace(s: State, kind: string, x: number, y: number): string {
  const d = MODS[kind];
  if (x < 0 || y < 0 || x + d.w > GRID_W || y + d.h > GRID_H) return 'Outside the frame';
  const probe: Module = { id: -1, kind, x, y, done: 0, on: true };
  let joined = false;
  for (const m of s.station.mods) {
    const e = MODS[m.kind];
    if (x < m.x + e.w && x + d.w > m.x && y < m.y + e.h && y + d.h > m.y) return 'Something is already there';
    if (touching(probe, m)) joined = true;
  }
  return joined ? '' : 'Must touch another room';
}

export const workers = (s: State, id: number) => s.station.people.reduce((n, p) => n + (p.job === id && !p.fleet ? 1 : 0), 0);
export function power(s: State): { made: number; used: number } {
  let made = 6, used = 0;
  for (const m of s.station.mods) {
    if (!ready(s, m) || !m.on) continue;
    const p = MODS[m.kind].power;
    if (p < 0) made += workers(s, m.id) > 0 ? -p : -p * 0.6; else used += p;
  }
  return { made, used };
}

function effort(s: State, kind: string, each: (m: Module) => number = () => 1): number {
  let n = 0;
  for (const m of s.station.mods) {
    if (m.kind !== kind || !ready(s, m) || !m.on) continue;
    for (const p of s.station.people) {
      if (p.job !== m.id || p.fleet) continue;
      n += (0.45 + p.mood / 110) * (p.knack === MODS[kind].knack ? 1.5 : 1) * each(m);
    }
  }
  return n;
}

export interface Output { food: number; eat: number; burn: number; melt: number; yard: number; credits: number; dim: number }
export function output(s: State): Output {
  const p = power(s);
  const dim = p.used > p.made ? clamp(p.made / p.used, 0.3, 1) : 1;
  const k = dim * (s.station.strike > s.day ? 0.2 : 1);
  return {
    food: effort(s, 'farm') * 0.5 * k,
    eat: aboard(s).length * 0.05,
    burn: 0.12 + doneMods(s, 'reactor') * 0.14,
    melt: effort(s, 'smelter', m => (beside(s, m, 'dock') ? 1.25 : 1)) * 0.62 * k,
    yard: doneMods(s, 'yard') ? (0.3 + effort(s, 'yard') * 0.42) * k : 0,
    credits: effort(s, 'commons') * 0.18 * k,
    dim,
  };
}

/** What a resident feels right now, itemised. */
export function thoughts(s: State, p: Resident): { v: number; text: string }[] {
  const st = s.station, out: { v: number; text: string }[] = [];
  const r = s.realms[s.player];
  const pop = aboard(s).length;
  const who = (id: number) => st.people.find(o => o.id === id)?.name ?? 'someone';
  if (r.food <= 1) out.push({ v: -35, text: 'Hungry' });
  else if (r.food > 40) out.push({ v: 6, text: 'Full stores' });
  if (pop > beds(s)) out.push({ v: -16, text: 'Not enough beds' }); else out.push({ v: 6, text: 'A bed of my own' });
  const room = doneMods(s, 'commons') * 14;
  if (room >= pop && room) out.push({ v: 12, text: 'Good company in the Commons' });
  else out.push({ v: room ? -4 : -12, text: room ? 'The Commons is packed' : 'Nowhere to unwind' });
  // Everyone shares the feel of the living quarters.
  let q = 0, n = 0;
  for (const m of st.mods) if (m.kind === 'quarters' && ready(s, m)) {
    n++;
    if (beside(s, m, 'smelter') || beside(s, m, 'reactor')) q -= 1;
    if (beside(s, m, 'farm') || beside(s, m, 'garden')) q += 1;
    if (beside(s, m, 'commons')) q += 0.5;
  }
  if (n && Math.abs(q / n) > 0.2) out.push({ v: Math.round(clamp(q / n, -1, 1.5) * 9), text: q > 0 ? 'Pleasant quarters' : 'Noise through the bulkheads' });
  if (doneMods(s, 'garden')) out.push({ v: 5, text: 'A garden to walk in' });
  const pw = power(s);
  if (pw.used > pw.made) out.push({ v: -12, text: 'Lights keep dimming' });
  const m = st.mods.find(x => x.id === p.job);
  if (m && MODS[m.kind].knack === p.knack) out.push({ v: 9, text: 'Doing what I am good at' });
  if (!m) out.push({ v: -3, text: 'Nothing to do' });
  if (r.weary > 40) out.push({ v: -Math.round(r.weary / 8), text: 'This war goes on and on' });
  if (p.love) out.push({ v: 10, text: `In love with ${who(p.love)}` });
  if (p.friend) out.push({ v: 5, text: `${who(p.friend)} is a good friend` });
  if (p.rival) out.push({ v: -6, text: `Cannot stand ${who(p.rival)}` });
  for (const t of p.thoughts) if (t.until > s.day) out.push({ v: t.v, text: t.text });
  return out;
}
export const moodTarget = (s: State, p: Resident) => clamp(45 + thoughts(s, p).reduce((a, t) => a + t.v, 0), 0, 100);
export function mood(s: State): number {
  const a = aboard(s);
  return a.length ? a.reduce((n, p) => n + p.mood, 0) / a.length : 50;
}
export function stationThought(s: State, v: number, text: string, days: number): void {
  for (const p of s.station.people) p.thoughts.push({ v, text, until: s.day + days });
}

/** Fill jobs: food first if short, then power, then the rest, matching knacks. */
export function assign(s: State): void {
  const st = s.station;
  const r = s.realms[s.player];
  const pri: Record<string, number> = {
    farm: r.food < 50 ? 0 : 3, reactor: 1, smelter: r.ore > 5 ? 2 : 6, dock: 4, yard: r.queue.length ? 2.5 : 7,
    commons: 4.5, clinic: 5, guard: 5, office: 5.5,
  };
  for (const p of st.people) {
    const m = st.mods.find(x => x.id === p.job);
    if (p.fleet || !m || !ready(s, m) || !m.on) { p.job = 0; if (!m) p.pinned = false; } else if (!p.pinned) p.job = 0;
  }
  const free = st.people.filter(p => !p.fleet && !p.job);
  // One worker per room by priority, then fill up.
  const slots: { m: Module; p: number }[] = [];
  for (const m of st.mods) {
    if (!ready(s, m) || !m.on) continue;
    for (let k = workers(s, m.id); k < MODS[m.kind].jobs; k++) slots.push({ m, p: (pri[m.kind] ?? 9) + k * 2.2 });
  }
  slots.sort((a, b) => a.p - b.p);
  for (const { m } of slots) {
    if (!free.length) break;
    let i = free.findIndex(p => p.knack === MODS[m.kind].knack);
    if (i < 0) i = free.findIndex(p => !st.mods.some(o => ready(s, o) && MODS[o.kind].knack === p.knack && workers(s, o.id) < MODS[o.kind].jobs));
    if (i < 0) i = 0;
    free.splice(i, 1)[0].job = m.id;
  }
}

export function newResident(s: State, years = int(s, 19, 45)): Resident {
  const fem = chance(s, 0.5);
  let name = firstName(s, fem);
  for (let i = 0; i < 12 && s.station.people.some(q => q.name === name); i++) name = firstName(s, fem);
  const p: Resident = {
    id: s.next++, name, fem, born: s.day - years * YEAR, genes: Array.from({ length: 12 }, () => rnd(s)),
    knack: pick(s, KNACKS), job: 0, pinned: false, mood: 60, fleet: 0, cls: 0, friend: 0, rival: 0, love: 0, thoughts: [], since: s.day,
  };
  s.station.people.push(p);
  return p;
}

export function startStation(s: State): void {
  const put = (kind: string, x: number, y: number) => s.station.mods.push({ id: s.next++, kind, x, y, done: 0, on: true });
  put('hall', 6, 3); put('quarters', 6, 5); put('quarters', 8, 5); put('commons', 6, 6); put('farm', 4, 5);
  put('reactor', 9, 3); put('smelter', 10, 3); put('dock', 10, 2); put('yard', 3, 3);
  for (let i = 0; i < 23; i++) newResident(s);
  const a = s.station.people;
  a[0].friend = a[10].id; a[10].friend = a[0].id;
  a[2].love = a[14].id; a[14].love = a[2].id;
  a[12].rival = a[13].id; a[13].rival = a[12].id;
  s.station.nextArrival = s.day + 10;
}

function forget(s: State, id: number): void {
  s.station.people = s.station.people.filter(q => q.id !== id);
  for (const o of s.station.people) { if (o.friend === id) o.friend = 0; if (o.love === id) o.love = 0; if (o.rival === id) o.rival = 0; }
}

export function stationTick(s: State): void {
  const st = s.station;
  const day = Math.floor(s.day);
  const garden = doneMods(s, 'garden') > 0;
  for (const p of st.people) {
    if (p.thoughts.length) {
      if (garden) for (const t of p.thoughts) if (t.v < 0) t.until -= 0.5;
      p.thoughts = p.thoughts.filter(t => t.until > s.day);
    }
    if (p.fleet) { p.mood += (60 - p.mood) * 0.01; continue; }
    p.mood = clamp(p.mood + (moodTarget(s, p) - p.mood) * 0.04, 0, 100);
  }
  if (day % 5 === 0) assign(s);

  const avg = mood(s), here = aboard(s);
  if (s.day >= st.nextArrival) {
    const free = beds(s) - here.length;
    st.nextArrival = s.day + (free > 0 ? clamp(20 - avg / 8 - free * 0.6, 5, 24) : 12);
    if (free > 0 && avg > 38) {
      const p = newResident(s);
      if (chance(s, 0.25)) log(s, 'station', `${p.name} arrives looking for work, with a knack for ${p.knack}.`, true);
    }
  }
  // Friendships, feuds and love start in shared rooms.
  if (day % 9 === 0 && here.length > 3) {
    const a = pick(s, here);
    const mates = here.filter(b => b !== a && b.job && b.job === a.job);
    const b = a.friend && chance(s, 0.4) ? here.find(o => o.id === a.friend) ?? a : mates.length ? pick(s, mates) : pick(s, here);
    if (a !== b) {
      if (!a.love && !b.love && a.friend === b.id && chance(s, 0.35)) {
        a.love = b.id; b.love = a.id;
        log(s, 'station', `${a.name} and ${b.name} are seen everywhere together.`, true);
      } else if (!a.friend && !b.friend && a.rival !== b.id && chance(s, 0.6)) { a.friend = b.id; b.friend = a.id; }
      else if (!a.rival && !b.rival && a.friend !== b.id && a.love !== b.id && chance(s, 0.12)) { a.rival = b.id; b.rival = a.id; }
    }
  }
  // Someone thoroughly miserable packs a bag.
  if (day % 15 === 0 && here.length > 8) {
    const sad = here.filter(p => p.mood < 18);
    if (sad.length && chance(s, 0.5)) {
      const p = pick(s, sad);
      forget(s, p.id);
      log(s, 'station', `${p.name} has had enough and leaves on the next hauler.`, true);
    }
  }
  if (avg < 27 && st.strike < s.day && (s.told.strike ?? 0) < s.day && here.length > 5 && !s.autopilot) {
    s.told.strike = s.day + 150;
    queueEvent(s, 'strike');
  }
}
