import { describe, expect, it } from 'vitest';
import { HARD_RULES } from '../shared/constants.js';
import { buildDeck, DEFAULT_JOKER_LITERALS, isValidJokerLiterals, randomJokerLiterals, type CardId, type JokerLiterals } from './cards.js';
import { play, startTestGame } from './test-helpers.js';

// Deck mode sulit dengan J1 di urutan pertama, sehingga J1 masuk Hand seat 0.
function jokerFirstDeck(): CardId[] {
  return ['J1' as CardId, ...buildDeck(true).filter((card) => card !== 'J1')];
}

describe('kartu yang diwakili joker per match', () => {
  it('joker yang dibuang menjadi kartu yang diwakilinya di match ini, bukan selalu 8', () => {
    const literals: JokerLiterals = { J1: 'Qh', J2: '2c', J3: '9d', J4: 'Ka' };
    const drawn = play(startTestGame(3, jokerFirstDeck(), HARD_RULES, literals), 0, { type: 'draw_deck' }, HARD_RULES);
    const next = play(drawn, 0, { type: 'discard', card: 'J1' as CardId }, HARD_RULES);
    expect(next.currentMatch!.discard.at(-1)).toBe('Qh');
    expect(next.currentMatch!.jokerLiterals).toEqual(literals);
  });

  it('match tanpa pemetaan acak tetap memakai 8 yang digantikan (riwayat lama)', () => {
    const drawn = play(startTestGame(3, jokerFirstDeck(), HARD_RULES), 0, { type: 'draw_deck' }, HARD_RULES);
    const next = play(drawn, 0, { type: 'discard', card: 'J1' as CardId }, HARD_RULES);
    expect(next.currentMatch!.discard.at(-1)).toBe('8s');
    expect(next.currentMatch!.jokerLiterals).toEqual(DEFAULT_JOKER_LITERALS);
  });

  it('randomJokerLiterals menghasilkan 4 kartu biasa yang berbeda', () => {
    const literals = randomJokerLiterals((size) => size - 1);
    expect(isValidJokerLiterals(literals)).toBe(true);
    expect(new Set(Object.values(literals)).size).toBe(4);
  });

  it('isValidJokerLiterals menolak joker, duplikat, dan kartu tidak dikenal', () => {
    expect(isValidJokerLiterals({ J1: 'Qh', J2: 'Qh', J3: '9d', J4: 'Ka' })).toBe(false);
    expect(isValidJokerLiterals({ J1: 'J2', J2: '2c', J3: '9d', J4: 'Ka' })).toBe(false);
    expect(isValidJokerLiterals({ J1: 'Zz', J2: '2c', J3: '9d', J4: 'Ka' })).toBe(false);
    expect(isValidJokerLiterals({ J1: 'Qh', J2: '2c', J3: '9d' })).toBe(false);
  });
});
