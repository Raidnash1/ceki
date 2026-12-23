import { describe, expect, it } from 'vitest';
import type { CardId } from './cards.js';
import { applyGameEvent, createPlayerEvent } from './match.js';
import { completeDeck, startTestGame } from './test-helpers.js';

const AT = '2026-12-23T00:00:00.000Z';
const DECK = ['Kc', 'As', '2s', '10h', '3d', '5c', 'Ah', '2c', '10s'];

describe('urutan Hand (hand_reordered)', () => {
  it('pemain yang tidak sedang giliran tetap bisa mengatur ulang Hand-nya', () => {
    const state = startTestGame(3, completeDeck(DECK));
    const seat = 1;
    const order: CardId[] = [...state.currentMatch!.hands[seat]!].reverse();

    const event = createPlayerEvent(state, seat, { type: 'reorder_hand', order }, AT);
    expect(event.ok).toBe(true);
    if (!event.ok) return;
    expect(event.value).toMatchObject({ type: 'hand_reordered', seat, order });

    const applied = applyGameEvent(state, event.value);
    expect(applied.ok && applied.value.currentMatch!.hands[seat]).toEqual(order);
  });

  it('menolak urutan yang kartunya tidak sama persis dengan Hand', () => {
    const state = startTestGame(3, completeDeck(DECK));
    const hand = state.currentMatch!.hands[1]!;

    const result = createPlayerEvent(state, 1, { type: 'reorder_hand', order: hand.slice(1) }, AT);
    expect(result).toEqual({ ok: false, error: 'card_not_in_hand' });
  });
});
