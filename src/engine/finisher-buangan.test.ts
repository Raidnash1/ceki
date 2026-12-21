import { describe, expect, it } from 'vitest';
import { buildDeck } from './cards.js';
import { parseCards, play, startTestGame } from './test-helpers.js';

describe('Finisher lewat Buang setelah Draw', () => {
  it('ambil King dari buangan, turunkan semua kecuali satu kartu, lalu buang sisanya sebagai Finisher', () => {
    const seat0 = ['2s', '3s', '4s', 'Ah', 'Ad', 'Ac', 'Kh', 'Kd', '7c'];
    const seat1 = ['5d', '6d', '8d', '9d', 'Jd', 'Qd', '2d', '3d', '4d'];
    const seat2 = ['5h', '6h', '8h', '9h', 'Jh', 'Qh', '2h', '3h', '4h'];
    // Deck teratas: kartu yang dibuang seat 0, seat 1, lalu King yang dibuang seat 2 (jodoh seat 0).
    const deck = buildDeck();
    const top = ['9c', '6c', 'Kc'];
    const hands = [...seat0, ...seat1, ...seat2];
    const ordered = [...hands, ...top, ...deck.filter((card) => !hands.includes(card) && !top.includes(card))];
    let state = startTestGame(3, parseCards(ordered));

    state = play(state, 0, { type: 'draw_deck' });
    state = play(state, 0, { type: 'discard', card: parseCards(['9c'])[0]! });
    state = play(state, 1, { type: 'draw_deck' });
    state = play(state, 1, { type: 'discard', card: parseCards(['6c'])[0]! });
    state = play(state, 2, { type: 'draw_deck' });
    state = play(state, 2, { type: 'discard', card: parseCards(['Kc'])[0]! });

    // Seri diturunkan dulu sebelum Draw, supaya Reel King bisa diambil dari buangan.
    state = play(state, 0, { type: 'table_set', groups: [parseCards(['2s', '3s', '4s'])] });
    state = play(state, 0, { type: 'draw_discard', target: parseCards(['Kc'])[0]! });
    state = play(state, 0, {
      type: 'table_set',
      groups: [parseCards(['2s', '3s', '4s']), parseCards(['Ah', 'Ad', 'Ac']), parseCards(['Kc', 'Kh', 'Kd'])],
    });
    state = play(state, 0, { type: 'discard', card: parseCards(['7c'])[0]! });

    expect(state.currentMatch).toMatchObject({ status: 'ended', endReason: 'ceki', endSeat: 0, finisher: parseCards(['7c'])[0] });
    expect(state.matches[0]?.scores[0]).toMatchObject({ finisher: 5 });
  });
});
