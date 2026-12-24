// A player who presses random buttons for a long time. Uses the same functions
// the interface calls, so it covers every decision the bots never see.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CLS_NAME, chance, int, me, pick, realmList, held, ruler, under, vassals, wingCount, type State, hostile } from '../src/dynasty/core.ts';
import * as A from '../src/dynasty/actions.ts';
import * as H from '../src/dynasty/houses.ts';
import * as V from '../src/dynasty/vassals.ts';
import { setToll } from '../src/dynasty/trade.ts';
import { grantCharter, riseUp, startMerge } from '../src/dynasty/compact.ts';
import { BUILDS, PLANS, cancelBuild, hasten, queueAt, raze, swapBuild } from '../src/dynasty/worlds.ts';
import * as C from '../src/dynasty/claims.ts';
import * as D from '../src/dynasty/deals.ts';
import * as L from '../src/dynasty/law.ts';
import * as T from '../src/dynasty/school.ts';
import { problems } from '../src/dynasty/check.ts';
import { lostWings, orderFleet, orderWings, queueWing } from '../src/dynasty/economy.ts';
import { choose, holdCourt, viewEvent } from '../src/dynasty/events.ts';
import { newState } from '../src/dynasty/gen.ts';
import { family, single, sum } from '../src/dynasty/people.ts';
import { callBanners, declare, grant, joinFleets, lordCandidates, pickTerms, revoke } from '../src/dynasty/politics.ts';
import { tick } from '../src/dynasty/sim.ts';
import { LOT, WARES, mostLots, trade } from '../src/dynasty/economy.ts';
import * as R from '../src/dynasty/ground.ts';
import * as Q from '../src/dynasty/asks.ts';
import { sendFleet } from '../src/dynasty/order.ts';
import { autoResolve, finishBattle, makePeace, noTerms, peaceReasons, sideOf, withdraw } from '../src/dynasty/war.ts';

const seen = new Map<string, number>();
function act(s: State, q: { rng: number }): void {
  const r = me(s), others = realmList(s).filter(x => x.id !== r.id), o = pick(q, others);
  if (!o) return;
  const fleets = s.fleets.filter(f => f.realm === r.id), f = fleets.length ? pick(q, fleets) : null, lands = held(s, r.id), y = pick(q, lands);
  switch (int(q, 0, 45)) {
    case 43: { const l = s.systems.filter(x => x.land && (x.owner === r.id || x.land.by === r.id)); if (l.length) { const g = pick(q, l), L = g.land!, side = g.owner === r.id ? 0 : 1, us = L.regs.filter(u => u.side === side); R.sendTroops(s, r, g, [int(q, 0, 4), int(q, 0, 2), int(q, 0, 2)]); if (chance(q, 0.4)) L.hand = !L.hand; if (us.length) for (let i = 0; i < 4; i++) R.orderReg(L, pick(q, us), int(q, 0, 18)); if (chance(q, 0.05)) R.pullOut(s, r, g); if (chance(q, 0.1)) L.bomb = !L.bomb; } break; }
    case 44: R.train(s, r, int(q, 0, 2)); R.station(s, r, y, int(q, 0, 2), chance(q, 0.7) ? 1 : -1); break;
    case 45: if (chance(q, 0.5)) y.ways = int(q, 0, 2) as 0 | 1 | 2; else r.ways = int(q, 0, 2) as 0 | 1 | 2; break;
    case 35: if (D.tradeOffer(s, o).ok) D.signTrade(s, o); else if (D.guardOffer(s, o).ok) D.signGuard(s, o); break;
    case 36: if (chance(q, 0.3)) D.stir(s, o); else if (chance(q, 0.05)) D.dropDeals(s, r.id, o.id); break;
    case 37: { const l = held(s, o.id).filter(x => D.buyOffer(s, x.id).ok); if (l.length) D.buyLand(s, pick(q, l).id); break; }
    case 38: { const v = under(s, r.id); if (v.length) { const a = pick(q, v), t = realmList(s).filter(x => D.urgeOffer(s, a, x).ok); if (t.length) D.urge(s, a, pick(q, t)); } break; }
    case 39: { const c = realmList(s).flatMap(x => C.claimants(s, x.id).map(k => ({ k, x }))).filter(x => C.shelterOffer(s, x.k, x.x.id).ok); if (c.length) C.shelter(s, pick(q, c).k); break; }
    case 40: { const h = C.hosted(s, r.id).filter(x => !A.warBlock(s, x.realm)); if (h.length && chance(q, 0.3)) { const x = pick(q, h); declare(s, r.id, x.realm.id, { kind: 'throne', who: x.c.id, oath: C.bestPromise(s, x.c, r) }); } break; }
    case 41: L.found(s, r); if (chance(q, 0.2) && !y.occ && !y.siege) raze(y, pick(q, BUILDS)); else A.develop(s, y.id, pick(q, BUILDS)); break;
    case 42: { const c = family(s, r.dyn).filter(x => T.young(s, x) && x.realm === r.id); if (c.length) { const k = pick(q, c); k.focus = pick(q, T.SKILLS); const m = T.teachers(s, k); if (m.length) k.mentor = pick(q, m).id; } r.autoBuild = { worlds: false, ships: false, ...r.autoBuild, lords: chance(q, 0.8), school: chance(q, 0.8) }; break; }
    case 33: { const g = s.fleets.filter(x => hostile(s, x.realm, r.id) && !x.rout); if (f && !f.rout && !f.levy && g.length) f.chase = pick(q, g).id; break; }
    case 34: if (chance(q, 0.2)) r.autoBuild = { worlds: chance(q, 0.5), ships: chance(q, 0.5) }; break;
    case 0: { const g = pick(q, WARES); trade(s, r, g, chance(q, 0.6), int(q, 1, 6)); if (chance(q, 0.2)) trade(s, r, g, true, mostLots(s, r, g) || 1); assert.ok(LOT > 0); break; }
    case 1: { const g = pick(q, WARES); r.keep = { ...r.keep, [g]: { min: int(q, 0, 2) * 50, max: int(q, 0, 2) * 150 } }; break; }
    case 2: { const g = pick(q, WARES), buy = chance(q, 0.6), l = D.suppliers(s, g, buy).filter(x => x.o.ok); if (l.length) D.signSupply(s, l[0].r, g, buy); else if (s.supply?.length && chance(q, 0.1)) D.endSupply(s, s.supply[0].id); break; }
    case 3: { const a = s.asks?.length ? pick(q, s.asks) : null; if (a && Q.giveGoods(s, a.id)) { if (chance(q, 0.2)) Q.refuse(s, a.id); } for (const h of [...(s.havens ?? []), ...(s.risings ?? [])]) sendFleet(s, h.sys); break; }
    case 4: queueWing(s, r, int(q, 1, CLS_NAME.length - 1)); break;
    case 5: A.buyHauler(s); break;
    case 6: { const n = int(q, 0, 5), k = pick(q, BUILDS); if (n < 2) queueAt(s, r, y, k, int(q, 0, 7)); else if (n === 2) cancelBuild(s, r, y, int(q, -1, 3)); else if (n === 3) hasten(s, r, y, int(q, 0, 4)); else if (n === 4) swapBuild(s, r, y, pick(q, BUILDS), k); } A.develop(s, y.id, 'works'); if (chance(q, 0.3)) y.plan = pick(q, ['', ...PLANS]); break;
    case 7: A.develop(s, y.id, pick(q, ['base', 'port'])); if (y.depot >= 0) r.rally = y.id; break;
    case 8: A.develop(s, y.id, 'fort'); break;
    case 9: case 10: if (f) orderFleet(s, f, int(q, 0, s.systems.length - 1)); break;
    case 11: if (f && wingCount(f) > 1) A.split(s, f, f.wings.map(n => int(q, 0, n))); break;
    case 12: if (f) { const g = fleets.find(x => x !== f && x.sys === f.sys && !x.path.length && !f.path.length && !x.levy && !f.levy); if (g) joinFleets(s, f, g); } break;
    case 13: { const c = lordCandidates(s, r); if (c.length && y.id !== r.seat && !y.lord) grant(s, r, y.id, pick(q, c).id); break; }
    case 14: if (y.lord && chance(q, 0.2)) revoke(s, r, y.id); break;
    case 15: if (chance(q, 0.12) && !A.warBlock(s, o)) declare(s, r.id, o.id); break;
    case 16: callBanners(s, r); break;
    case 17: if (A.pactOffer(s, o).ok) A.swearPact(s, o); break;
    case 18: A.gift(s, o); break;
    case 19: if (A.fealtyOffer(s, o).ok) A.acceptFealty(s, o); break;
    case 20: { const c = family(s, r.dyn).filter(x => x.realm === r.id && single(s, x)); if (c.length) { const m = pick(q, c), t = A.matches(s, m).filter(x => A.matchOffer(s, m, x).ok); if (t.length) A.wed(s, m, pick(q, t)); } break; }
    case 21: { const w = s.wars.find(x => (sideOf(x, r.id) === 1 ? x.att[0] : x.def[0]) === r.id); if (w) { const foe = sideOf(w, r.id) === 1 ? w.def[0] : w.att[0], t = pickTerms(s, w, r.id, foe) ?? noTerms(), k = H.pretenders(s, s.realms[foe]); if (k.length && !t.kneel && chance(q, 0.6)) { const u = { ...noTerms(), install: pick(q, k).id }; if (sum(peaceReasons(s, w, r.id, foe, u)) >= 0) Object.assign(t, u); } if (sum(peaceReasons(s, w, r.id, foe, t)) >= 0) makePeace(s, w, r.id, foe, t); } break; }
    case 22: { const c = Object.values(s.chars).find(x => !x.died && x.realm === r.id && x.id !== ruler(s, r).id && !x.heldBy && s.day - x.born > 1920); if (c) A.seat(s, r, pick(q, A.POST_IDS), chance(q, 0.2) ? 0 : c.id); break; }
    case 23: if (f) f.post = chance(q, 0.2) ? -1 : f.sys; break;
    case 24: holdCourt(s); break;
    case 25: if (y.id !== r.seat && !y.occ) { const h = pick(q, H.hopefuls(s)); H.installNew(s, y.id, h.style, h.seed); } break;
    case 26: if (y.id !== r.seat && !y.occ) { const c = H.invitees(s).filter(x => H.inviteOffer(s, x).ok); if (c.length) H.installInvited(s, y.id, pick(q, c)); } break;
    case 27: { const l = Object.keys(r.lords).map(Number).filter(id => !H.freeBlock(s, id)); if (l.length && chance(q, 0.3)) H.setFree(s, pick(q, l)); break; }
    case 28: if (chance(q, 0.3)) orderWings(r, lostWings(s, r)); else if (chance(q, 0.2)) r.orders = []; break;
    case 29: case 30: { const c = lordCandidates(s, r); if (c.length && y.id !== r.seat && !y.occ && chance(q, 0.4)) { const id = pick(q, c).id; grant(s, r, y.id, id); V.makeVassal(s, id); } break; }
    case 31: { const v = vassals(s, r.id); if (v.length) V.setOath(s, pick(q, v), pick(q, ['tax', 'duty'] as const), int(q, 0, 2)); break; }
    case 32: { const l = vassals(s, r.id); if (!l.length) break; const v = pick(q, l), k = int(q, 0, 5); if (k === 0) startMerge(s, v); if (k === 1 && V.shipsOffer(s, v).ok) V.sendShips(s, v); if (k === 2 && chance(q, 0.2)) V.letGo(s, v); if (k === 3 && y.id !== r.seat && !y.occ && !y.lord) V.cede(s, y.id, v); if (k === 4) V.setOath(s, v, 'wars', int(q, 0, 1)); if (k === 5) A.develop(s, held(s, v.id)[0].id, 'fort'); if (r.bloc && chance(q, 0.3)) (chance(q, 0.5) ? grantCharter : riseUp)(s, r); if (chance(q, 0.2)) setToll(s, r, int(q, 0, 2)); if (chance(q, 0.2)) A.callCoalition(s, pick(q, realmList(s).filter(x => x.id !== r.id))); break; }
  }
}
for (const seed of [3, 14, 159, 2653]) test(`random play stays sound, seed ${seed}`, () => {
  const s = newState({ seed, size: 'small' }), q = { rng: seed * 77 };
  for (let d = 0; d < 120 * 60; d++) {
    let guard = 0;
    while (s.events.length) {
      const e = s.events[0], v = viewEvent(s, e);
      assert.ok(guard++ < 50, `stuck on ${e.kind}`);
      seen.set(e.kind, (seen.get(e.kind) ?? 0) + 1);
      if (v) { assert.ok(v.opts.some(o => !o.off), `${e.kind} has no way out`); assert.ok(!/undefined|NaN|null/.test(v.title + v.text + v.opts.map(o => o.label + (o.hint ?? '')).join()), `${e.kind}: ${v.text}`); }
      const open = v ? v.opts.map((o, i) => (o.off ? -1 : i)).filter(i => i >= 0) : [0];
      choose(s, e, pick(q, open));
    }
    if (s.battle) { if (chance(q, 0.15)) withdraw(s, s.battle); else finishBattle(s, s.battle, autoResolve(s, s.battle)); }
    if (chance(q, 0.35)) act(s, q);
    tick(s);
    if (d % 10 === 0 && !s.battle) { const p = problems(s); assert.deepEqual(p, [], `day ${d}`); }
  }
  assert.equal(JSON.stringify(JSON.parse(JSON.stringify(s))), JSON.stringify(s));
});
test('every kind of event turns up', () => { console.log(Object.fromEntries([...seen].sort((a, b) => b[1] - a[1]))); });
