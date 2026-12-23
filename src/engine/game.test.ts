import { describe, expect, it } from 'vitest';
import overtakenFixture from '../../fixtures/matches/06-overtaken.json' with { type: 'json' };
import winnerFixture from '../../fixtures/matches/07-simultaneous-winner.json' with { type: 'json' };
import { DEFAULT_RULES } from '../shared/constants.js';
import type { GameState, MatchScore, MatchState } from '../shared/types.js';
import { applyMatchScores, createInitialGameState, nextStarterSeat, rankedSeats } from './game.js';
import { scoreMatch } from './scoring.js';
import { parseCards, testPlayers } from './test-helpers.js';

type RankingCase = {
  name: string;
  matchIndex: number;
  totals: number[];
  reachedAt: number[];
  totalsPrev: number[];
  deltas: number[];
  expectedTotals: number[];
  expectedOvertaken: number[];
};

function stateFromCase(state: GameState, entry: {
  totals: number[];
  reachedAt: number[];
  totalsPrev: number[];
}): GameState {
  return {
    ...state,
    totals: Object.fromEntries(entry.totals.map((value, seat) => [seat, value])),
    reachedAt: Object.fromEntries(entry.reachedAt.map((value, seat) => [seat, value])),
    totalsPrev: Object.fromEntries(entry.totalsPrev.map((value, seat) => [seat, value])),
  };
}

function deltaScores(deltas: readonly number[]): MatchScore[] {
  return deltas.map((total, seat) => ({
    seat,
    combo: total,
    finisher: 0,
    unmatched: 0,
    joker: 0,
    trap: 0,
    explosion: 0,
    total,
    groupedHand: [],
    unmatchedHand: [],
    trapCards: [],
  }));
}

function endedMatch(endReason: MatchState['endReason'], endSeat: number, hand: CardIdMap): MatchState {
  return {
    matchIndex: 1,
    deck: [],
    discard: [],
    hands: hand,
    table: { 0: [], 1: [], 2: [], 3: [] },
    pending: null,
    turn: { number: 1, seat: endSeat, phase: 'draw', take: null },
    status: 'ended',
    endReason,
    endSeat,
    finisher: endReason === 'ceki' ? parseCards(['9c'])[0]! : null,
    traps: [],
    ceki: { 0: false, 1: false, 2: false, 3: false },
    pendingTrap: null,
    pickupLimit: null,
    jokerDiscards: {},
    jokerLiterals: { J1: '8s', J2: '8h', J3: '8d', J4: '8c' },
    pickedFromDiscard: {},
  };
}

type CardIdMap = Record<number, ReturnType<typeof parseCards>>;

function scoreState(): GameState {
  const result = createInitialGameState(testPlayers(4));
  if (!result.ok) throw new Error(`Could not build test state: ${result.error}`);
  return result.value;
}

describe('scoreMatch', () => {
  it('matches the 6.9 Ceki score breakdown exactly', () => {
    const match = endedMatch('ceki', 1, {
      0: parseCards(['9s', '10h']),
      1: [],
      2: parseCards(['3h', '5d', 'Kc', '2d']),
      3: parseCards(['4c', '5c', '6c', 'Ad']),
    });
    match.table[0] = [parseCards(['Js', 'Qs', 'Ks'])];
    match.table[1] = [parseCards(['2s', '3s', '4s']), parseCards(['7s', '7h', '7d'])];
    match.table[3] = [parseCards(['8h', '9h', '10h'])];
    match.traps.push({ makerSeat: 0, card: parseCards(['7s'])[0]! });

    expect(scoreMatch(match, testPlayers(4))).toMatchObject([
      { seat: 0, combo: 6, finisher: 0, unmatched: -2, trap: -5, total: -1 },
      { seat: 1, combo: 6, finisher: 5, unmatched: 0, trap: 0, total: 11 },
      { seat: 2, combo: 0, finisher: 0, unmatched: -5, trap: 0, total: -5 },
      { seat: 3, combo: 6, finisher: 0, unmatched: -3, trap: 0, total: 3 },
    ]);
  });

  it('gives exactly the explosion penalty to the exploding player', () => {
    const match = endedMatch('explosion', 2, {
      0: [],
      1: [],
      2: parseCards(['2s', '3s', '4s', '5s']),
      3: [],
    });
    match.table[0] = [parseCards(['Js', 'Qs', 'Ks'])];
    match.traps.push({ makerSeat: 1, card: parseCards(['Ac'])[0]! });

    expect(scoreMatch(match, testPlayers(4)).map(({ total }) => total)).toEqual([0, 0, -25, 0]);
  });

  it('uses injected scoring rules', () => {
    const match = endedMatch('ceki', 0, { 0: [], 1: [], 2: [], 3: [] });
    match.finisher = parseCards(['9c'])[0]!;
    const scores = scoreMatch(match, testPlayers(4), {
      ...DEFAULT_RULES,
      finisherPoints: { number: 2, face: 4, ace: 6 },
    });
    expect(scores[0]?.finisher).toBe(2);
  });
});

describe('game ranking', () => {
  it.each(overtakenFixture.cases as RankingCase[])('$name', (entry) => {
    const state = stateFromCase(scoreState(), entry);
    const result = applyMatchScores(state, entry.matchIndex, deltaScores(entry.deltas));

    expect(Object.values(result.totals)).toEqual(entry.expectedTotals);
    expect(result.overtaken).toEqual(entry.expectedOvertaken);
  });

  it('resets overtaken seats simultaneously and picks the winner after reset', () => {
    const entry = winnerFixture;
    const state = stateFromCase(scoreState(), entry);
    const result = applyMatchScores(state, entry.matchIndex, deltaScores(entry.deltas));

    expect(Object.values(result.totals)).toEqual(entry.expectedTotals);
    expect(result.overtaken).toEqual(entry.expectedOvertaken);
    expect(result.winnerSeat).toBe(entry.expectedWinnerSeat);
    expect(result.status).toBe('finished');
  });

  it('uses reachedAt, previous total, then seat for ranking and next starter', () => {
    const initial = scoreState();
    const state = {
      ...initial,
      totals: { 0: 40, 1: 40, 2: 40, 3: 40 },
      reachedAt: { 0: 2, 1: 4, 2: 4, 3: 4 },
      totalsPrev: { 0: 10, 1: 30, 2: 40, 3: 40 },
    };

    expect(rankedSeats(state)).toEqual([0, 2, 3, 1]);
    expect(nextStarterSeat(state)).toBe(0);
  });

  it('resets several overtaken players from the same pre-reset ranking snapshot', () => {
    const state = {
      ...scoreState(),
      totals: { 0: 100, 1: 90, 2: 80, 3: 0 },
      reachedAt: { 0: 1, 1: 2, 2: 3, 3: 0 },
      totalsPrev: { 0: 0, 1: 0, 2: 0, 3: 0 },
    };
    const result = applyMatchScores(state, 4, deltaScores([-5, 15, 30, 0]));

    expect(result.overtaken).toEqual([0, 1]);
    expect(Object.values(result.totals)).toEqual([0, 0, 110, 0]);
    expect(result.winnerSeat).toBe(2);
  });

  it('resets three players overtaken simultaneously by one positive scorer', () => {
    const state = {
      ...scoreState(),
      totals: { 0: 100, 1: 90, 2: 80, 3: 70 },
      reachedAt: { 0: 1, 1: 2, 2: 3, 3: 4 },
      totalsPrev: { 0: 0, 1: 0, 2: 0, 3: 0 },
    };
    const result = applyMatchScores(state, 5, deltaScores([-1, 0, 0, 70]));

    expect(result.overtaken).toEqual([0, 1, 2]);
    expect(Object.values(result.totals)).toEqual([0, 0, 0, 140]);
    expect(result.winnerSeat).toBe(3);
  });

  it('honors an injected target score', () => {
    const result = applyMatchScores(scoreState(), 1, deltaScores([12, 11, 0, 0]), {
      ...DEFAULT_RULES,
      targetScore: 10,
    });
    expect(result.status).toBe('finished');
    expect(result.winnerSeat).toBe(0);
  });
});
