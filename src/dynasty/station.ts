// The people you know by name. They live on your worlds, crew your ships, and look after
// themselves; what you build and how you rule decides how they feel, and that is how hard they work.

import { YEAR, chance, clamp, direct, int, log, pick, queueEvent, rnd, type Resident, type State } from './core.ts';
import { firstName } from './people.ts';
import { count } from './worlds.ts';

/** What people do for a living, and what to call them for it. */
export const TRADES: Record<string, string> = {
  growing: 'Grower', smelting: 'Smelter', engineering: 'Engineer', hauling: 'Docker', hosting: 'Innkeeper', healing: 'Medic', watching: 'Guard',
};
export const KNACKS = Object.keys(TRADES);
/** People one Commons has room for. */
export const COMPANY = 24;

export const aboard = (s: State) => s.station.people.filter(p => !p.fleet);
/** Homes on your worlds: a few everywhere, more in every city. */
export function beds(s: State): number {
  let n = 8;
  for (const y of s.systems) if (y.owner === s.player && !y.occ) n += (y.lord ? 0 : 1) + 6 * (y.city ?? 0);
  return Math.min(60, n);
}
/** Haulers you can berth. */
export const berths = (s: State) => 6 + 3 * s.systems.filter(y => y.port && y.owner === s.player && !y.occ).length;

/** What somebody feels right now, itemised. */
export function thoughts(s: State, p: Resident): { v: number; text: string }[] {
  const st = s.station, out: { v: number; text: string }[] = [], r = s.realms[s.player], pop = aboard(s).length, y = s.systems[p.at];
  const who = (id: number) => st.people.find(o => o.id === id)?.name ?? 'someone';
  if (r.food <= 1) out.push({ v: -35, text: 'Hungry' });
  else if (r.food > 40) out.push({ v: 6, text: 'Full stores' });
  if (pop > beds(s)) out.push({ v: -16, text: 'Not enough homes' }); else out.push({ v: 6, text: 'A home of my own' });
  const room = count(s, r.id, 'commons') * COMPANY;
  if (room >= pop && room) out.push({ v: 12, text: 'Good company in the Commons' });
  else out.push({ v: room ? -4 : -12, text: room ? 'The Commons is packed' : 'Nowhere to unwind' });
  if (count(s, r.id, 'clinic')) out.push({ v: 5, text: 'A doctor when I need one' });
  if (count(s, r.id, 'watch')) out.push({ v: 3, text: 'Safe streets' });
  if (y?.city) out.push({ v: 4, text: `City life at ${y.name}` });
  if ((y?.unrest ?? 0) > 40) out.push({ v: -8, text: `Trouble in the streets of ${y.name}` });
  if (r.weary > 40) out.push({ v: -Math.round(r.weary / 8), text: 'This war goes on and on' });
  if (p.love) out.push({ v: 10, text: `In love with ${who(p.love)}` });
  if (p.friend) out.push({ v: 5, text: `${who(p.friend)} is a good friend` });
  if (p.rival) out.push({ v: -6, text: `Cannot stand ${who(p.rival)}` });
  for (const t of p.thoughts) if (t.until > s.day) out.push({ v: t.v, text: t.text });
  return out;
}
export const moodTarget = (s: State, p: Resident) => clamp(42 + thoughts(s, p).reduce((a, t) => a + t.v, 0), 0, 100);
export function mood(s: State): number {
  const a = aboard(s);
  return a.length ? a.reduce((n, p) => n + p.mood, 0) / a.length : 50;
}
/** How hard your workshops and yards work: 0.8 for the miserable, 1.2 for the happy, almost nothing in a strike. */
export const morale = (s: State) => (s.station.strike > s.day ? 0.2 : 0.8 + 0.4 * (mood(s) / 100));
export function stationThought(s: State, v: number, text: string, days: number): void {
  for (const p of s.station.people) p.thoughts.push({ v, text, until: s.day + days });
}

/** One of the worlds you run yourself, most likely home. */
const somewhere = (s: State): number => { const l = direct(s, s.player).filter(y => !y.occ); return !l.length || chance(s, 0.4) ? s.realms[s.player].seat : pick(s, l).id; };
export function newResident(s: State, years = int(s, 19, 45)): Resident {
  const fem = chance(s, 0.5);
  let name = firstName(s, fem);
  for (let i = 0; i < 12 && s.station.people.some(q => q.name === name); i++) name = firstName(s, fem);
  const p: Resident = {
    id: s.next++, name, fem, born: s.day - years * YEAR, genes: Array.from({ length: 12 }, () => rnd(s)),
    knack: pick(s, KNACKS), at: somewhere(s), mood: 60, fleet: 0, cls: 0, friend: 0, rival: 0, love: 0, thoughts: [], since: s.day,
  };
  s.station.people.push(p);
  return p;
}

export function startStation(s: State): void {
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
  const st = s.station, day = Math.floor(s.day), home = s.realms[s.player].seat;
  for (const p of st.people) {
    if (p.thoughts.length) p.thoughts = p.thoughts.filter(t => t.until > s.day);
    if (p.fleet) { p.mood += (60 - p.mood) * 0.01; continue; }
    // Whoever loses their world comes home to you, and does not forget it.
    const y = s.systems[p.at];
    if (y?.owner !== s.player) { p.thoughts.push({ v: -14, text: y ? `Lost my home on ${y.name}` : 'Far from home', until: s.day + 200 }); p.at = home; }
    p.mood = clamp(p.mood + (moodTarget(s, p) - p.mood) * 0.04, 0, 100);
  }
  const avg = mood(s), here = aboard(s);
  if (s.day >= st.nextArrival) {
    const free = beds(s) - here.length;
    st.nextArrival = s.day + (free > 0 ? clamp(20 - avg / 8 - free * 0.6, 5, 24) : 12);
    if (free > 0 && avg > 38) {
      const p = newResident(s);
      if (chance(s, 0.12)) log(s, 'station', `${p.name}, ${TRADES[p.knack].toLowerCase()}, settles at ${s.systems[p.at].name}.`, true);
    }
  }
  // Friendships, feuds and love start among neighbours.
  if (day % 9 === 0 && here.length > 3) {
    const a = pick(s, here), mates = here.filter(b => b !== a && b.at === a.at);
    const b = a.friend && chance(s, 0.4) ? here.find(o => o.id === a.friend) ?? a : mates.length ? pick(s, mates) : pick(s, here);
    if (a !== b) {
      if (!a.love && !b.love && a.friend === b.id && chance(s, 0.35)) {
        a.love = b.id; b.love = a.id; b.at = a.at;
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
