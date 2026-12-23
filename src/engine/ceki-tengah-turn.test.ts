import { describe, expect, it } from 'vitest';
import { buildDeck } from './cards.js';
import { parseCards, play, startTestGame } from './test-helpers.js';

describe('Status Ceki mengikuti Hand dan Table saat ini', () => {
  it('menjadi Ceki setelah Turunkan seri di tengah turn, tanpa menunggu Buang', () => {
    const seat0 = ['2h', '2c', '3d', '4d', '5d', 'Qd', 'As', 'Ah', 'Ac'];
    const topCard = '2d';
    const used = new Set([...seat0, topCard]);
    const rest = buildDeck().filter((card) => !used.has(card));
    // Seat 1 dan 2 mendapat 9 kartu masing-masing dari sisa; kartu berikutnya adalah deck teratas.
    const deck = [...seat0, ...rest.slice(0, 18), topCard, ...rest.slice(18)];
    const state0 = startTestGame(3, parseCards(deck));
    let state = play(state0, 0, { type: 'draw_deck' });
    expect(state.currentMatch!.hands[0]).toHaveLength(10);
    state = play(state, 0, { type: 'table_set', groups: [parseCards(['3d', '4d', '5d'])] });
    expect(state.currentMatch!.ceki[0]).toBe(false);

    // Kartu 2d yang baru didraw ada di ujung Hand. Mengatur ulang urutan menempatkannya di samping 2h dan 2c.
    state = play(state, 0, {
      type: 'reorder_hand',
      order: parseCards(['2h', '2c', '2d', 'As', 'Ah', 'Ac', 'Qd']),
    });
    expect(state.currentMatch!.ceki[0]).toBe(true);
  });
});
