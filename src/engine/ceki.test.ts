import { describe, expect, it } from 'vitest';
import { isJokerCard, parseCard, type CardId } from './cards.js';
import { canCekiByDiscard } from './ceki.js';

function cards(...texts: string[]): CardId[] {
  return texts.map((text) => {
    if (isJokerCard(text as CardId)) return text as CardId;
    const result = parseCard(text);
    if (!result.ok) throw new Error(`Invalid test card: ${text}`);
    return result.card;
  });
}

describe('canCekiByDiscard (Ceki mengikuti urutan Hand)', () => {
  it('berurutan: sisa Hand setelah satu kartu dibuang habis menjadi combo', () => {
    expect(canCekiByDiscard(cards('2h', '3h', '4h', '5h', '6d', '7d', '8d'), [])).toBe(true);
  });

  it('kartu combo yang berselang-seling dengan kartu lain tidak Ceki, walau secara urutan bebas bisa dibagi', () => {
    expect(canCekiByDiscard(cards('2h', '6d', '3h', '7d', '4h', '8d', '5h'), [])).toBe(false);
  });

  it('Hand kosong tidak Ceki', () => {
    expect(canCekiByDiscard([], [])).toBe(false);
  });

  it('joker tidak pernah menjadi kartu yang dibuang untuk Ceki', () => {
    expect(canCekiByDiscard(cards('9s', '10s', 'J1'), [])).toBe(false);
    expect(canCekiByDiscard(cards('9s', '10s', 'J1', 'Qs'), [])).toBe(true);
  });

  it('reel memakai seri di meja yang sama untuk Ceki', () => {
    expect(canCekiByDiscard(cards('7h', '7d', '7c', 'Kc'), [])).toBe(false);
    expect(canCekiByDiscard(cards('7h', '7d', '7c', 'Kc'), [cards('2s', '3s', '4s')])).toBe(true);
  });
});
