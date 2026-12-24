// Can one realm befriend everybody around it and then take them one at a time? A bot sends gifts and
// asks every neighbour for a pact, every month. Every few years it attacks the weakest neighbour left.
//   node --experimental-strip-types scripts/friends.ts [galaxies] [years]
import { YEAR, crown, held, neighbours, pact, realmList, realmPower, serves, type State } from '../src/dynasty/core.ts';
import { gift, pactOffer, swearPact } from '../src/dynasty/actions.ts';
import { newState } from '../src/dynasty/gen.ts';
import { startWar } from '../src/dynasty/war.ts';
import { tick } from '../src/dynasty/sim.ts';

const n = Number(process.argv[2] ?? 4), years = Number(process.argv[3] ?? 24);
const free = (s: State) => neighbours(s, s.player).map(id => s.realms[id]).filter(r => r.alive && !r.reaver && !r.liege);
const sum = { ties: 0, near: 0, months: 0, wars: 0, foes: 0, against: 0, friends: 0, vassalWars: 0, aiPacts: 0, own: 0, tree: 0 };
for (let g = 0; g < n; g++) {
  const s = newState({ seed: 77 + g * 13, size: 'large', autopilot: true }), t0 = s.day, seen = new Set<number>();
  for (let i = 0; i < years * YEAR && s.realms[s.player].alive; i++) {
    const p = s.realms[s.player];
    if (i % 30 === 0 && !p.liege) {
      const list = free(s);
      p.credits += 60;
      for (const r of list) { if (p.credits > 90 && !pact(s, r.id, p.id)) gift(s, r); if (pactOffer(s, r).ok) swearPact(s, r); }
      sum.near += list.length; sum.ties += list.filter(r => pact(s, r.id, p.id)).length; sum.months++;
      sum.aiPacts += s.pacts.filter(x => !x.includes(p.id)).length;
      if (i % (4 * YEAR) === 3 * YEAR && !s.wars.some(w => w.att.concat(w.def).includes(p.id))) {
        const t = list.filter(r => !pact(s, r.id, p.id)).sort((a, b) => realmPower(s, a.id) - realmPower(s, b.id))[0];
        const w = t && startWar(s, p.id, t.id, { kind: 'claim', sys: held(s, t.id)[0].id });
        if (w) { sum.wars++; sum.foes += w.def.filter(d => crown(s, d) !== crown(s, t.id)).length; sum.against += w.def.reduce((k, d) => k + realmPower(s, d), 0) / Math.max(1, realmPower(s, t.id)); sum.friends += w.att.length - 1; }
      }
    }
    tick(s); s.events = [];
    for (const w of s.wars) if (!seen.has(w.id)) { seen.add(w.id); const a = crown(s, w.att[0]), b = crown(s, w.def[0]); if (s.realms[w.att[0]]?.liege && pact(s, a, b)) sum.vassalWars++; }
  }
  sum.own += held(s, s.player).length; sum.tree += realmList(s).filter(r => serves(s, r.id, s.player)).length; void t0;
}
const f = (a: number, b: number) => (a / Math.max(1, b)).toFixed(2);
console.log(`${n} galaxies, ${years} years. Neighbours sworn to the bot: ${f(sum.ties, sum.months)} of ${f(sum.near, sum.months)}. Pacts among the others: ${f(sum.aiPacts, sum.months)}.`);
console.log(`${sum.wars} attacks on the weakest: ${f(sum.foes, sum.wars)} others came to its defence, defenders together ${f(sum.against, sum.wars)} times the victim. Worlds at the end ${f(sum.own, n)}, vassals ${f(sum.tree, n)}.`);
console.log(`Vassals attacking a friend of their crown: ${sum.vassalWars}.`);
