import { describe, expect, it } from 'vitest';
import { buildDeck } from './cards.js';
import { closeOptions, createPlayerEvent } from './match.js';
import { parseCards, play, startTestGame } from './test-helpers.js';

const seat0 = ['2s', '3s', '4s', 'Ah', 'Ad', 'Ac', 'Kh', 'Kd', '7c'];
const seat1 = ['5d', '6d', '8d', '9d', 'Jd', 'Qd', '2d', '3d', '4d'];
const seat2 = ['5h', '6h', '8h', '9h', 'Jh', 'Qh', '2h', '3h', '4h'];
const top = ['9c', '6c', 'Kc'];
const TIME = '2026-11-30T00:00:00.000Z';

function setup() {
  const hands = [...seat0, ...seat1, ...seat2];
  const rest = buildDeck().filter((card) => !hands.includes(card) && !top.includes(card));
  let state = startTestGame(3, parseCards([...hands, ...top, ...rest]));
  state = play(state, 0, { type: 'draw_deck' });
  state = play(state, 0, { type: 'discard', card: parseCards(['9c'])[0]! });
  state = play(state, 1, { type: 'draw_deck' });
  state = play(state, 1, { type: 'discard', card: parseCards(['6c'])[0]! });
  state = play(state, 2, { type: 'draw_deck' });
  state = play(state, 2, { type: 'discard', card: parseCards(['Kc'])[0]! });
  return state;
}

describe('Tutup: selalu memakai Finisher, sisa Hand harus bisa dibagi combo', () => {
  it('ambil King dari buangan, turunkan semua kecuali satu, lalu Tutup dengan kartu sisa', () => {
    let state = setup();
    state = play(state, 0, { type: 'table_set', groups: [parseCards(['2s', '3s', '4s'])] });
    state = play(state, 0, { type: 'draw_discard', target: parseCards(['Kc'])[0]! });
    state = play(state, 0, {
      type: 'table_set',
      groups: [parseCards(['2s', '3s', '4s']), parseCards(['Ah', 'Ad', 'Ac']), parseCards(['Kc', 'Kh', 'Kd'])],
    });
    state = play(state, 0, { type: 'close', finisher: parseCards(['7c'])[0]! });

    const match = state.currentMatch!;
    expect(match).toMatchObject({ status: 'ended', endReason: 'ceki', endSeat: 0, finisher: parseCards(['7c'])[0] });
    expect(match.discard).not.toContain(parseCards(['7c'])[0]);
    expect(state.matches[0]?.scores[0]).toMatchObject({ finisher: 5 });
  });

  it('Tutup dengan sisa Hand yang belum diturunkan: sisanya dibagi combo otomatis', () => {
    let state = setup();
    state = play(state, 0, { type: 'table_set', groups: [parseCards(['2s', '3s', '4s'])] });
    state = play(state, 0, { type: 'draw_discard', target: parseCards(['Kc'])[0]! });
    state = play(state, 0, {
      type: 'table_set',
      groups: [parseCards(['2s', '3s', '4s']), parseCards(['Kc', 'Kh', 'Kd'])],
    });
    state = play(state, 0, { type: 'close', finisher: parseCards(['7c'])[0]! });

    expect(state.currentMatch!.table[0]!.flat()).toEqual(expect.arrayContaining(parseCards(['Ah', 'Ad', 'Ac'])));
    expect(state.currentMatch).toMatchObject({ status: 'ended', endReason: 'ceki', finisher: parseCards(['7c'])[0] });
  });

  it('ditolak jika sisa Hand tidak bisa dibagi combo', () => {
    let state = setup();
    state = play(state, 0, { type: 'draw_deck' });
    const event = createPlayerEvent(state, 0, { type: 'close', finisher: parseCards(['2s'])[0]! }, TIME);
    expect(event).toEqual({ ok: false, error: 'hand_not_grouped' });
  });

  it('ditolak jika Finisher bukan kartu di tangan', () => {
    const state = play(setup(), 0, { type: 'draw_deck' });
    const event = createPlayerEvent(state, 0, { type: 'close', finisher: parseCards(['Qs'])[0]! }, TIME);
    expect(event).toEqual({ ok: false, error: 'card_not_in_hand' });
  });

  it('pilihan Finisher hanya kartu yang sisanya tetap combo', () => {
    let state = setup();
    state = play(state, 0, { type: 'table_set', groups: [parseCards(['2s', '3s', '4s'])] });
    state = play(state, 0, { type: 'draw_discard', target: parseCards(['Kc'])[0]! });
    state = play(state, 0, {
      type: 'table_set',
      groups: [parseCards(['2s', '3s', '4s']), parseCards(['Kc', 'Kh', 'Kd'])],
    });
    expect(closeOptions(state.currentMatch!, 0)).toEqual(parseCards(['7c']));
  });

  it('seluruh Hand sudah combo tetap perlu Finisher: setelah Draw, kartu yang cocok dipilih', () => {
    const hand = ['2s', '3s', '4s', 'Ah', 'Ad', 'Ac', '7h', '7d', '7c'];
    const rest = buildDeck().filter((card) => !hand.includes(card) && card !== 'As');
    let state = startTestGame(3, parseCards([...hand, ...rest.slice(0, 18), 'As', ...rest.slice(18)]));

    // Sebelum Draw, Tutup belum tersedia.
    expect(createPlayerEvent(state, 0, { type: 'close', finisher: parseCards(['2s'])[0]! }, TIME))
      .toEqual({ ok: false, error: 'wrong_phase' });

    state = play(state, 0, { type: 'draw_deck' });
    expect(closeOptions(state.currentMatch!, 0)).toEqual(expect.arrayContaining(parseCards(['As'])));
    state = play(state, 0, { type: 'close', finisher: parseCards(['As'])[0]! });
    expect(state.currentMatch).toMatchObject({ status: 'ended', endReason: 'ceki', finisher: parseCards(['As'])[0] });
  });
});
