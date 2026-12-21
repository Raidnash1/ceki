import { describe, expect, it } from 'vitest';
import { createPlayerEvent } from './match.js';
import type { CardId } from './cards.js';
import { completeDeck, play, startTestGame, TEST_TIME } from './test-helpers.js';
import type { GameState } from '../shared/types.js';

const c = (card: string) => card as CardId;

// Seat 0: 5h 6h 7h As Ad Kc Kd 2c 3c. Seat 1 membuang Kh. Discard teratas: Kh.
const deck = completeDeck(['5h', '6h', '7h', 'As', 'Ad', 'Kc', 'Kd', '2c', '3c', 'Kh', '4d', '8s', '9c', '10h', 'Jc', 'Qd', '2d', '3h', '4c', '6c', '7d', '8h', '9s', '10d', 'Js', 'Qh']);

// Giliran 1 seat 0 membuang 3c (tanpa menurunkan apa pun), lalu sampai giliran seat 0 lagi.
function turnTwoOfSeatZero(): GameState {
  let s = startTestGame(3, deck);
  s = play(s, 0, { type: 'draw_deck' });
  s = play(s, 0, { type: 'discard', card: c('3c') });
  s = play(s, 1, { type: 'draw_deck' });
  s = play(s, 1, { type: 'discard', card: c('Kh') });
  s = play(s, 2, { type: 'draw_deck' });
  s = play(s, 2, { type: 'discard', card: s.currentMatch!.hands[2]![0]! });
  return s;
}

describe('Seri sebelum Draw', () => {
  it('menerima table_set saat fase draw dan tetap di fase draw', () => {
    const s = startTestGame(3, deck);
    const next = play(s, 0, { type: 'table_set', groups: [[c('5h'), c('6h'), c('7h')]] });
    expect(next.currentMatch!.turn.phase).toBe('draw');
    expect(next.currentMatch!.pending).toEqual({ seat: 0, groups: [[c('5h'), c('6h'), c('7h')]] });
    expect(next.currentMatch!.hands[0]).not.toContain(c('5h'));
  });

  it('membuang tetap ditolak sebelum Draw', () => {
    const s = startTestGame(3, deck);
    const event = createPlayerEvent(s, 0, { type: 'discard', card: c('3c') }, TEST_TIME);
    expect(event).toEqual({ ok: false, error: 'wrong_phase' });
  });

  it('skenario pengguna: seri diturunkan dulu, lalu Reel K dari Discard, turunkan KKK, buang As', () => {
    let s = turnTwoOfSeatZero();
    expect(s.currentMatch!.turn.seat).toBe(0);
    s = play(s, 0, { type: 'table_set', groups: [[c('5h'), c('6h'), c('7h')]] });
    s = play(s, 0, { type: 'draw_discard', target: c('Kh') });
    s = play(s, 0, { type: 'table_set', groups: [[c('5h'), c('6h'), c('7h')], [c('Kc'), c('Kd'), c('Kh')]] });
    const discard = createPlayerEvent(s, 0, { type: 'discard', card: c('As') }, TEST_TIME);
    expect(discard.ok).toBe(true);
  });

  it('Reel dari Discard tanpa Seri di Table kerja tetap ditolak', () => {
    const s = turnTwoOfSeatZero();
    const event = createPlayerEvent(s, 0, { type: 'draw_discard', target: c('Kh') }, TEST_TIME);
    expect(event).toEqual({ ok: false, error: 'reel_needs_seri' });
  });

  it('penguncian tetap berlaku: target harus masuk grup Turunkan', () => {
    let s = turnTwoOfSeatZero();
    s = play(s, 0, { type: 'table_set', groups: [[c('5h'), c('6h'), c('7h')]] });
    s = play(s, 0, { type: 'draw_discard', target: c('Kh') });
    const discard = createPlayerEvent(s, 0, { type: 'discard', card: c('As') }, TEST_TIME);
    expect(discard).toEqual({ ok: false, error: 'lock_violated' });
  });
});
