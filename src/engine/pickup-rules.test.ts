import { describe, expect, it } from 'vitest';
import { HARD_RULES } from '../shared/constants.js';
import { buildDeck, type CardId } from './cards.js';
import { findJagoPairs, validateDiscardTarget } from './jago.js';
import { scoreMatch } from './scoring.js';
import { startTestGame } from './test-helpers.js';

const cards = (...texts: string[]): CardId[] => texts as CardId[];

describe('pengambilan pertama dari Buangan dalam match', () => {
  it('tanpa joker: seri murni boleh, pasangan dengan joker tidak', () => {
    const hand = cards('J1', '2s', '3s');
    expect(findJagoPairs(cards('2s', '3s'), '4s' as CardId, true)).toHaveLength(1);
    expect(findJagoPairs(hand, '4s' as CardId, true).some(({ pair }) => pair.includes('J1' as CardId))).toBe(false);
    expect(findJagoPairs(hand, '4s' as CardId, false).some(({ pair }) => pair.includes('J1' as CardId))).toBe(true);
  });

  it('validateDiscardTarget menolak pengambilan pertama yang hanya bergantung pada joker', () => {
    const result = validateDiscardTarget({
      initialHand: cards('J1', '2s', '9h'),
      finalTable: [],
      discard: cards('4s'),
      target: '4s' as CardId,
      turnNumber: 5,
      playerCount: 3,
      firstPickup: true,
    });
    expect(result).toEqual({ ok: false, code: 'no_jago' });
  });
});

describe('Finisher udara', () => {
  function endedByCeki(pickedFromDiscard: boolean) {
    const state = startTestGame(3, buildDeck(true), HARD_RULES);
    const match = {
      ...state.currentMatch!,
      status: 'ended' as const,
      endReason: 'ceki' as const,
      endSeat: 0,
      finisher: '9c' as CardId,
      turn: { ...state.currentMatch!.turn, take: null },
      table: { 0: [cards('J1', 'Kh', 'Qh')], 1: [cards('5h', '5d', '5c')], 2: [] },
      hands: { 0: [], 1: [], 2: [] },
      traps: [],
      pickedFromDiscard: { 0: pickedFromDiscard, 1: false, 2: false },
    };
    return scoreMatch(match, state.seats, HARD_RULES);
  }

  it('Ceki tanpa pernah mengambil dari Buangan: pemain lain mendapat 0', () => {
    const scores = endedByCeki(false);
    expect(scores[1]!.total).toBe(0);
    expect(scores[2]!.total).toBe(0);
  });

  it('Ceki setelah pernah mengambil dari Buangan: combo pemain lain tetap dihitung', () => {
    const scores = endedByCeki(true);
    expect(scores[1]!.combo).toBeGreaterThan(0);
  });
});
