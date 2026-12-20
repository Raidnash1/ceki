import { describe, expect, it } from 'vitest';
import type { GameView, ServerView } from '../../shared/types.js';
import { soundCues } from './cues.js';

function gameView(overrides: {
  viewerSeat?: number | null;
  matchIndex?: number;
  turnSeat?: number;
  turnNumber?: number;
  matchStatus?: 'running' | 'ended';
  cekiSeats?: number[];
} = {}): GameView {
  const cekiSeats = overrides.cekiSeats ?? [];
  const players = [0, 1, 2].map((seat) => ({
    seat,
    playerId: `0000000${seat}`,
    name: `Pemain ${seat}`,
    released: false,
    connected: true,
    handCount: 7,
    table: [],
    pending: [],
    ceki: cekiSeats.includes(seat),
  }));
  return {
    phase: 'in_game',
    viewer: { seat: overrides.viewerSeat === undefined ? 0 : overrides.viewerSeat, playerId: null, isHost: false },
    status: 'active',
    players,
    match: {
      matchIndex: overrides.matchIndex ?? 1,
      status: overrides.matchStatus ?? 'running',
      endReason: null,
      endSeat: null,
      finisher: null,
      deckCount: 20,
      discard: [],
      turn: { number: overrides.turnNumber ?? 1, seat: overrides.turnSeat ?? 1, phase: 'draw' },
      scores: null,
    },
    totals: { 0: 0, 1: 0, 2: 0 },
    reachedAt: {},
    totalsPrev: {},
    overtaken: [],
    winnerSeat: null,
  } as GameView;
}

describe('soundCues', () => {
  it('plays nothing for the first view of a page, even when it is this player’s turn', () => {
    expect(soundCues(null, gameView({ turnSeat: 0 }))).toEqual([]);
  });

  it('plays your_turn when the turn moves to this player', () => {
    const before = gameView({ turnSeat: 1, turnNumber: 1 });
    const after = gameView({ turnSeat: 0, turnNumber: 2 });
    expect(soundCues(before, after)).toEqual(['your_turn']);
  });

  it('does not repeat your_turn for updates within the same turn', () => {
    const before = gameView({ turnSeat: 0, turnNumber: 2 });
    const after = gameView({ turnSeat: 0, turnNumber: 2, cekiSeats: [] });
    expect(soundCues(before, after)).toEqual([]);
  });

  it('does not play your_turn when the turn belongs to someone else', () => {
    expect(soundCues(gameView({ turnSeat: 0, turnNumber: 1 }), gameView({ turnSeat: 2, turnNumber: 2 }))).toEqual([]);
  });

  it('plays your_turn when a new match starts on this player’s seat', () => {
    const before = gameView({ matchIndex: 1, turnSeat: 1, turnNumber: 9, matchStatus: 'ended' });
    const after = gameView({ matchIndex: 2, turnSeat: 0, turnNumber: 1 });
    expect(soundCues(before, after)).toEqual(['your_turn']);
  });

  it('plays ceki once when a player newly announces Ceki in the same match', () => {
    const before = gameView({ turnSeat: 1, turnNumber: 3 });
    const after = gameView({ turnSeat: 1, turnNumber: 4, cekiSeats: [2] });
    expect(soundCues(before, after)).toEqual(['ceki']);
  });

  it('does not replay ceki when the announcement was already known', () => {
    const before = gameView({ turnSeat: 1, turnNumber: 3, cekiSeats: [2] });
    const after = gameView({ turnSeat: 1, turnNumber: 4, cekiSeats: [2] });
    expect(soundCues(before, after)).toEqual([]);
  });

  it('does not play ceki for a new match whose Ceki flags were reset', () => {
    const before = gameView({ matchIndex: 1, turnSeat: 1, turnNumber: 9, cekiSeats: [2], matchStatus: 'ended' });
    const after = gameView({ matchIndex: 2, turnSeat: 1, turnNumber: 1 });
    expect(soundCues(before, after)).toEqual([]);
  });

  it('plays both cues in the same update when they happen together', () => {
    const before = gameView({ turnSeat: 2, turnNumber: 3 });
    const after = gameView({ turnSeat: 0, turnNumber: 4, cekiSeats: [2] });
    expect(soundCues(before, after)).toEqual(['your_turn', 'ceki']);
  });

  it('ignores lobby views', () => {
    const lobby: ServerView = { phase: 'lobby', viewer: { isHost: false, playerId: null }, players: [] } as unknown as ServerView;
    expect(soundCues(lobby, gameView({ turnSeat: 0 }))).toEqual([]);
  });
});
