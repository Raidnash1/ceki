import { describe, expect, it } from 'vitest';
import { HARD_RULES } from '../shared/constants.js';
import { buildDeck, DEFAULT_JOKER_LITERALS, isValidJokerLiterals, randomJokerLiterals, type CardId, type CardRank, type JokerLiterals } from './cards.js';
import { play, startTestGame } from './test-helpers.js';

// Deck mode sulit dengan J1 di urutan pertama, sehingga J1 masuk Hand seat 0.
function jokerFirstDeck(rank: CardRank = '8'): CardId[] {
  return ['J1' as CardId, ...buildDeck(true, rank).filter((card) => card !== 'J1')];
}

describe('kartu yang diwakili joker per match', () => {
  it('joker yang dibuang menjadi kartu yang diwakilinya di match ini, bukan selalu 8', () => {
    const literals: JokerLiterals = { J1: 'Qs', J2: 'Qh', J3: 'Qd', J4: 'Qc' };
    const drawn = play(startTestGame(3, jokerFirstDeck('Q'), HARD_RULES, literals), 0, { type: 'draw_deck' }, HARD_RULES);
    const next = play(drawn, 0, { type: 'discard', card: 'J1' as CardId }, HARD_RULES);
    expect(next.currentMatch!.discard.at(-1)).toBe('Qs');
    expect(next.currentMatch!.jokerLiterals).toEqual(literals);
  });

  it('match tanpa pemetaan acak tetap memakai 8 yang digantikan (riwayat lama)', () => {
    const drawn = play(startTestGame(3, jokerFirstDeck(), HARD_RULES), 0, { type: 'draw_deck' }, HARD_RULES);
    const next = play(drawn, 0, { type: 'discard', card: 'J1' as CardId }, HARD_RULES);
    expect(next.currentMatch!.discard.at(-1)).toBe('8s');
    expect(next.currentMatch!.jokerLiterals).toEqual(DEFAULT_JOKER_LITERALS);
  });

  it('deck mode sulit tidak punya kartu asli angka yang dipilih: semuanya diganti joker', () => {
    const deck = buildDeck(true, 'Q');
    expect(deck.filter((card) => card.startsWith('Q'))).toEqual([]);
    expect(deck.filter((card) => card === 'J1' || card === 'J2' || card === 'J3' || card === 'J4')).toHaveLength(4);
    expect(deck).toHaveLength(52);
  });

  it('randomJokerLiterals memilih satu angka: empat joker adalah empat lambang angka itu', () => {
    expect(randomJokerLiterals(() => 0)).toEqual({ J1: 'As', J2: 'Ah', J3: 'Ad', J4: 'Ac' });
    expect(randomJokerLiterals((size) => size - 1)).toEqual({ J1: 'Ks', J2: 'Kh', J3: 'Kd', J4: 'Kc' });
    const literals = randomJokerLiterals(() => 6);
    expect(isValidJokerLiterals(literals)).toBe(true);
    expect(new Set(Object.values(literals).map((card) => card.slice(0, -1))).size).toBe(1);
  });

  it('isValidJokerLiterals menolak joker, duplikat, dan kartu tidak dikenal', () => {
    expect(isValidJokerLiterals({ J1: 'Qh', J2: 'Qh', J3: '9d', J4: 'Ka' })).toBe(false);
    expect(isValidJokerLiterals({ J1: 'J2', J2: '2c', J3: '9d', J4: 'Ka' })).toBe(false);
    expect(isValidJokerLiterals({ J1: 'Zz', J2: '2c', J3: '9d', J4: 'Ka' })).toBe(false);
    expect(isValidJokerLiterals({ J1: 'Qh', J2: '2c', J3: '9d' })).toBe(false);
  });
});
