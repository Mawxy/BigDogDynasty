/**
 * Locks `src/lib/playoffPicture.ts`: who is mathematically out of the
 * playoffs, and the draft order that follows from the standings and the
 * bracket. Same runner as betaWeek.test.ts: Node's built-in test runner with
 * native type stripping, no framework. Fixtures are synthetic and small.
 *
 * NOT TYPECHECKED, like the other test files (see tsconfig.test.json).
 */
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test from "node:test";

registerHooks({
  resolve(spec, ctx, next) {
    return next(/^\.\.?\//.test(spec) && !/\.\w+$/.test(spec) ? `${spec}.ts` : spec, ctx);
  },
});
const { basisLabel, draftOrder, eliminatedFromPlayoffs, pickHolders } =
  await import("../src/lib/playoffPicture.ts");

/** a team: roster id, W-L, points for, max PF */
const tm = (rid: number, wins: number, losses: number, fpts = 1000 + rid, ppts = 2000 + rid) =>
  ({ roster_id: rid, team: `T${rid}`, manager: `m${rid}`, wins, losses, ties: 0, fpts, ppts,
    players: [], starters: [], taxi: [], reserve: [] });
const mw = (schedule: Record<string, [number, number][]>, ps = 15) =>
  ({ playoff_start: ps, teams: {}, schedule }) as any;
const ids = (s: Set<number>) => [...s].sort((a, b) => a - b);

/** eight teams, four make it, one week left: 1v2, 3v4, 5v6, 7v8 */
const eight = (recs: [number, number][]) => recs.map(([w, l], i) => tm(i + 1, w, l));
const LAST = { "14": [[1, 2], [3, 4], [5, 6], [7, 8]] as [number, number][] };

test("a team that cannot reach the last team in on wins is out", () => {
  const teams = eight([[10, 3], [10, 3], [9, 4], [9, 4], [8, 5], [8, 5], [6, 7], [3, 10]]);
  // 7 can get to 7 wins; four teams already have 9 or more
  assert.deepEqual(ids(eliminatedFromPlayoffs(teams, mw(LAST), 4)), [7, 8]);
});

test("level on wins is alive: points for can still turn it", () => {
  const teams = eight([[10, 3], [10, 3], [9, 4], [9, 4], [8, 5], [8, 5], [8, 5], [3, 10]]);
  // 5, 6 and 7 can each reach 9 and tie the last team in
  assert.deepEqual(ids(eliminatedFromPlayoffs(teams, mw(LAST), 4)), [8]);
});

test("the schedule is read, not just the win totals", () => {
  // two in, four teams for the last spot question. 5 can reach 9 wins and
  // only two teams have more than 9 today, so the plain bound keeps it alive.
  // But 3 plays 4 and one of them must get to 10: with 1 and 2 that is three
  // teams above 9 wins in every outcome, and three make it.
  const teams = eight([[11, 2], [11, 2], [9, 4], [9, 4], [8, 5], [2, 11], [2, 11], [2, 11]]);
  const out = eliminatedFromPlayoffs(teams, mw(LAST), 3);
  assert.ok(out.has(5));
  assert.ok(!out.has(3) && !out.has(4));
});

test("nobody is out with the whole season to play", () => {
  const teams = eight(Array.from({ length: 8 }, () => [0, 0] as [number, number]));
  const sched = Object.fromEntries(Array.from({ length: 14 }, (_, i) => [String(i + 1), LAST["14"]]));
  assert.equal(eliminatedFromPlayoffs(teams, mw(sched), 4).size, 0);
});

test("a finished regular season puts everyone outside the field out, on the tiebreak too", () => {
  const teams = eight([[10, 4], [10, 4], [9, 5], [8, 6], [8, 6], [6, 8], [3, 11], [2, 12]]);
  teams[3].fpts = 1500; teams[4].fpts = 1400;        // 4 takes the last spot from 5 on points
  assert.deepEqual(ids(eliminatedFromPlayoffs(teams, mw({}), 4)), [5, 6, 7, 8]);
});

test("a week under way counts as unplayed: the record is the clock", () => {
  const teams = eight([[10, 3], [10, 3], [9, 4], [9, 4], [8, 5], [8, 5], [8, 5], [3, 10]]);
  // week 14 has left the schedule and sits in the rows with live scores
  const live = mw({});
  for (const [a, b] of LAST["14"]) {
    live.teams[a] = [[14, 80, b, 20, []]];
    live.teams[b] = [[14, 20, a, 80, []]];
  }
  assert.deepEqual(ids(eliminatedFromPlayoffs(teams, live, 4)), [8]);
  assert.equal(draftOrder(teams, live, null, 4).phase, "season");
});

test("a record that runs ahead of the weeks is left alone", () => {
  // a median game doubles the count: 28 results by week 14 is not one a week
  const teams = eight(Array.from({ length: 8 }, (_, i) => [20 - i, 8 + i] as [number, number]));
  assert.equal(eliminatedFromPlayoffs(teams, mw(LAST), 4).size, 0);
});

/* ---- draft order -------------------------------------------------------- */

/** twelve teams, finished regular season: rid r has 13 - r wins */
const twelve = () => Array.from({ length: 12 }, (_, i) => tm(i + 1, 12 - i, i + 2));
const game = (r: number, w: number, l: number, p: number | null = null) =>
  ({ r, week: 14 + r, p, t1: w, t2: l, w, l, t1_pts: 1, t2_pts: 0 });
const bracket = (winners: any[]) => ({ playoff_start: 15, seeds: {}, names: {}, winners, losers: [] }) as any;
const slotsOf = (o: any) => o.slots.map((s: any) => s.rid);

test("the teams that missed pick first, lowest max PF first, whatever their record", () => {
  const teams = twelve();
  teams[11].ppts = 2500;                 // the worst record, the best roster of the six
  teams[6].ppts = 1500;                  // seventh in the table, the weakest roster
  const o = draftOrder(teams, mw({}), null);
  assert.deepEqual(slotsOf(o).slice(0, 6), [7, 8, 9, 10, 11, 12]);
  assert.equal(o.phase, "playoffs");
  assert.ok(o.slots.slice(0, 6).every((s: any) => s.basis.kind === "out"));
});

test("before the bracket plays, the playoff teams hold in reverse seed order", () => {
  const o = draftOrder(twelve(), mw({}), null);
  assert.deepEqual(slotsOf(o).slice(6), [6, 5, 4, 3, 2, 1]);
  assert.equal(basisLabel(o.slots[6].basis), "Seed 6");
});

test("two teams out in the same round are split by max PF, not by a placement game", () => {
  const teams = twelve();
  teams[2].ppts = 1900;                             // 3 has the weaker roster of the two
  // round one puts out 3 and 5; the placement game then has 3 beating 5 for fifth
  const o = draftOrder(teams, mw({}), bracket([
    game(1, 6, 3), game(1, 4, 5), game(2, 3, 5, 5),
  ]));
  // 3 (1900) picks before 5 (2005) even though 3 won the fifth-place game
  assert.deepEqual(slotsOf(o).slice(6, 8), [3, 5]);
  assert.equal(basisLabel(o.slots[6].basis), "Lost rd 1");
  // the four still standing wait behind them, worst seed first
  assert.deepEqual(slotsOf(o).slice(8), [6, 4, 2, 1]);
});

test("a finished bracket orders the six by round lost, champion last", () => {
  const teams = twelve();
  teams[0].ppts = 1800;                              // 1 lost a semi with the weakest roster
  const o = draftOrder(teams, mw({}), bracket([
    game(1, 6, 3), game(1, 4, 5),
    game(2, 6, 1), game(2, 2, 4),
    game(2, 3, 5, 5), game(3, 1, 4, 3),
    game(3, 2, 6, 1),
  ]));
  assert.equal(o.phase, "final");
  assert.deepEqual(slotsOf(o).slice(6), [3, 5, 1, 4, 6, 2]);
  assert.deepEqual(o.slots.slice(8).map((s: any) => basisLabel(s.basis)),
    ["Lost rd 2", "Lost rd 2", "2nd", "Champ"]);
});

test("mid-season the field is today's top six", () => {
  const teams = twelve().map(t => ({ ...t, losses: t.losses - 1 }));   // thirteen played
  const o = draftOrder(teams, mw({ "14": [[1, 2], [3, 4], [5, 6], [7, 8], [9, 10], [11, 12]] }), null);
  assert.equal(o.phase, "season");
  assert.equal(o.slots.length, 12);
  assert.deepEqual(o.slots.map((s: any) => s.slot), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
});

test("pick holders are filed by round and original owner", () => {
  const owned = { meta: { seasons: [2027], as_of: "2026" }, owned: {
    "5": [{ season: 2027, round: 1, orig: 1 }, { season: 2027, round: 1, orig: 5 }, { season: 2028, round: 1, orig: 9 }],
    "1": [{ season: 2027, round: 2, orig: 1 }],
  } };
  const h = pickHolders(owned as any, 2027);
  assert.equal(h.get(1)!.get(1), 5);
  assert.equal(h.get(1)!.get(5), 5);
  assert.equal(h.get(2)!.get(1), 1);
  assert.equal(h.get(1)!.has(9), false);
});
