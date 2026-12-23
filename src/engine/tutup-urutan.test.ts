import { describe, expect, it } from 'vitest';
import { parseCard, type CardId } from './cards.js';
import { closeOptions } from './match.js';
import { partitionInOrder } from './grouping.js';
import { completeDeck, startTestGame } from './test-helpers.js';

function cards(...texts: string[]): CardId[] {
  return texts.map((text) => {
    const result = parseCard(text);
    if (!result.ok) throw new Error(`Invalid test card: ${text}`);
    return result.card;
  });
}

// Pemain 0 sedang Arrange dengan Hand yang diberikan.
function arrangeWith(hand: CardId[]) {
  const state = startTestGame(3, completeDeck(['2h', '3h']));
  const match = state.currentMatch!;
  return {
    ...match,
    turn: { ...match.turn, seat: 0, phase: 'arrange' as const, take: null },
    hands: { ...match.hands, 0: hand },
  };
}

describe('Tutup mengikuti urutan Hand', () => {
  it('kartu penutup hanya bisa dipilih jika sisa Hand berurutan membentuk combo', () => {
    expect(closeOptions(arrangeWith(cards('2h', '6d', '3h', '7d', '4h', '8d', '5h')), 0)).toEqual([]);
  });

  it('dengan urutan yang berdampingan, kartu yang tidak combo bisa dipilih sebagai penutup', () => {
    const options = closeOptions(arrangeWith(cards('2h', '3h', '4h', '5h', '6d', '7d', '8d')), 0);
    expect(options).toContain(cards('5h')[0]);
  });
});

describe('partitionInOrder', () => {
  it('mengembalikan combo sesuai urutan tangan, atau null jika ada kartu yang terpisah', () => {
    expect(partitionInOrder(cards('2h', '3h', '4h', '7d', '8d', '9d'), false))
      .toEqual([cards('2h', '3h', '4h'), cards('7d', '8d', '9d')]);
    expect(partitionInOrder(cards('2h', '7d', '3h', '8d', '4h', '9d'), false)).toBeNull();
    expect(partitionInOrder([], false)).toEqual([]);
  });
});
