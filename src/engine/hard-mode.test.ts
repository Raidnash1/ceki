import { describe, expect, it } from 'vitest';
import { DEFAULT_RULES, HARD_RULES } from '../shared/constants.js';
import type { MatchState } from '../shared/types.js';
import { buildDeck, type CardId } from './cards.js';
import { classifyCombo, jokerResolutions } from './combos.js';
import { canCekiByDiscard } from './ceki.js';
import { groupHand } from './grouping.js';
import { findJagoPairs, validateDiscardTarget } from './jago.js';
import { scoreMatch } from './scoring.js';
import { play, startTestGame } from './test-helpers.js';

const cards = (...texts: string[]): CardId[] => texts as CardId[];

// Deck mode sulit: kartu di prefix dibagikan/diletakkan lebih dulu, sisanya mengikuti buildDeck(true).
function hardDeck(prefix: CardId[]): CardId[] {
  const used = new Set(prefix);
  return [...prefix, ...buildDeck(true).filter((card) => !used.has(card))];
}

const HAND_ZERO = cards('2s', '3s', '4s', '5h', '6h', '7h', 'Jh', 'Qh', 'Kh');
const HAND_ONE = cards('Ac', '2c', '3c', '4c', '5c', '6c', '7c', '9c', '10c');
const HAND_TWO = cards('Ad', '2d', '3d', '4d', '5d', '6d', '7d', 'Qd', 'Kd');

describe('joker sebagai pengganti kartu', () => {
  it('menjadi kartu apa pun yang melengkapi seri', () => {
    expect(classifyCombo(cards('J1', '7s', '9s'))).toEqual({ kind: 'seri' });
    expect(classifyCombo(cards('J1', 'Ks', 'Js'))).toEqual({ kind: 'seri' });
    expect(classifyCombo(cards('J1', '5h', '5d'))).toEqual({ kind: 'reel' });
  });

  it('tidak membentuk combo dari kartu yang tidak bisa dilengkapi', () => {
    expect(classifyCombo(cards('J1', '2h', 'Ac'))).toBeNull();
    expect(jokerResolutions(cards('J1', '2h', 'Ac'))).toEqual([]);
  });

  it('menghitung poin combo dari kartu pengganti (Qs untuk K dan J)', () => {
    const grouping = groupHand(cards('J1', 'Ks', 'Js'), true, HARD_RULES);
    expect(grouping.comboPoints).toBe(6);
    expect(grouping.groups[0]?.points).toBe(6);
  });

  it('joker yang tidak dipakai kena penalti, bukan poin kartu', () => {
    const grouping = groupHand(cards('J1', '2h', 'Ac'), false, HARD_RULES);
    expect(grouping.unmatchedJokers).toBe(1);
    expect(grouping.unmatchedPoints).toBe(-4);
  });

  it('Jago bisa memakai joker sebagai bagian pasangan', () => {
    const result = validateDiscardTarget({
      initialHand: cards('J1', '9s'),
      finalTable: [],
      discard: cards('2c', '10s'),
      target: '10s' as CardId,
      turnNumber: 5,
      playerCount: 3,
    });
    expect(result).toEqual({ ok: true, cards: cards('10s') });
    expect(findJagoPairs(cards('J1', '9s'), '10s' as CardId)).toEqual([{ pair: cards('J1', '9s'), kind: 'seri' }]);
  });

  it('Ceki dengan joker di Hand: joker ikut dihitung di sisa Hand setelah satu kartu dibuang', () => {
    expect(canCekiByDiscard(cards('9s', '10s', 'J1', 'Qs'), [])).toBe(true);
  });
});

describe('joker hanya hidup bersama kartu biasa', () => {
  it('grup yang isinya hanya joker tidak sah', () => {
    expect(classifyCombo(cards('J1', 'J2', 'J3'))).toBeNull();
    const grouping = groupHand(cards('J1', 'J2', 'J3'), true, HARD_RULES);
    expect(grouping.groups).toEqual([]);
    expect(grouping.unmatchedJokers).toBe(3);
  });

  it('dua joker dengan satu kartu biasa tetap sah', () => {
    expect(classifyCombo(cards('J1', 'J2', '5h'))).not.toBeNull();
  });
});

describe('batas pengambilan dari Buangan (mode sulit)', () => {
  it('dihitung dari kartu paling atas: 7 kartu teratas diterima, kartu ke-8 ditolak (4 pemain)', () => {
    // Buangan: kartu terakhir di daftar adalah yang paling atas (Kc paling bawah dari 9 kartu).
    const discard = cards('Kc', 'Qc', 'Jc', '10c', '9c', '7c', '6c', '5c', '4c');
    const base = { initialHand: cards('J1', '9s'), finalTable: [], discard, turnNumber: 5, playerCount: 4 as const, pickupLimit: 7 };
    // Jc berada di urutan ke-7 dari atas: masih dalam batas.
    expect(validateDiscardTarget({ ...base, target: 'Jc' as CardId })).not.toEqual({ ok: false, code: 'too_deep' });
    // Qc berada di urutan ke-8 dari atas: ditolak.
    expect(validateDiscardTarget({ ...base, target: 'Qc' as CardId })).toEqual({ ok: false, code: 'too_deep' });
  });
});

describe('batas pengambilan dari Buangan (mode sulit) - lanjutan', () => {
  it('menolak Target yang lebih dalam dari batas kartu teratas', () => {
    const discard = cards('2c', '3c', '4c', '5c', '6c', '7c', '9c', '10c', 'Kc', 'Qc');
    const result = validateDiscardTarget({
      initialHand: cards('J1', '9s'),
      finalTable: [],
      discard,
      target: '2c' as CardId,
      turnNumber: 5,
      playerCount: 3,
      pickupLimit: HARD_RULES.discardPickupLimit![3],
    });
    expect(result).toEqual({ ok: false, code: 'too_deep' });
  });
});

function hardMatch(hand: CardId[], deck: CardId[]): { state: ReturnType<typeof startTestGame>; match: MatchState } {
  const state = startTestGame(3, hardDeck([...hand, ...HAND_ONE, ...HAND_TWO, ...deck]), HARD_RULES);
  return { state, match: state.currentMatch! };
}

describe('joker di meja dihitung dari kartu penggantinya', () => {
  it('J1 Kh Qh di meja bernilai 6 (joker sebagai J), bukan 5', () => {
    const state = startTestGame(3, buildDeck(true), HARD_RULES);
    const match: MatchState = {
      ...state.currentMatch!,
      status: 'ended',
      endReason: 'ceki',
      endSeat: 0,
      finisher: '9c' as CardId,
      turn: { ...state.currentMatch!.turn, take: null },
      table: { 0: [cards('J1', 'Kh', 'Qh')], 1: [], 2: [] },
      hands: { 0: [], 1: [], 2: [] },
      traps: [],
    };
    const [score] = scoreMatch(match, state.seats, HARD_RULES);
    expect(score!.combo).toBe(6);
  });
});

describe('joker dibuang dan finisher udara', () => {
  it('membuang joker kena penalti, masuk Buangan sebagai 8, dan permainan lanjut', () => {
    const hand = cards('J1', '2s', '3s', '4s', '5h', '6h', '7h', 'Jh', 'Qh');
    const { state } = hardMatch(hand, []);
    const drawn = play(state, 0, { type: 'draw_deck' }, HARD_RULES);
    const next = play(drawn, 0, { type: 'discard', card: 'J1' as CardId }, HARD_RULES);
    expect(next.currentMatch!.status).toBe('running');
    expect(next.currentMatch!.discard.at(-1)).toBe('8s');
    expect(next.currentMatch!.jokerDiscards[0]).toBe(1);
  });

  it('finisher udara: hanya Finisher yang mendapat poin, pemain lain 0', () => {
    const { state } = hardMatch(HAND_ZERO, [cards('Ks')[0]!]);
    const drawn = play(state, 0, { type: 'draw_deck' }, HARD_RULES);
    const closed = play(drawn, 0, { type: 'close', finisher: 'Ks' as CardId }, HARD_RULES);
    expect(closed.currentMatch!.endReason).toBe('ceki');

    const scores = scoreMatch(closed.currentMatch!, closed.seats, HARD_RULES);
    // Kombinasi: 2s3s4s (3) + 5h6h7h (3) + JhQhKh (2+2+2) = 12. Finisher Ks = 10.
    expect(scores.find((score) => score.seat === 0)?.total).toBe(22);
    expect(scores.filter((score) => score.seat !== 0).map((score) => score.total)).toEqual([0, 0]);
  });

  it('joker sebagai Finisher bernilai 25', () => {
    const { state } = hardMatch(HAND_ZERO, [cards('J1')[0]!]);
    const drawn = play(state, 0, { type: 'draw_deck' }, HARD_RULES);
    const closed = play(drawn, 0, { type: 'close', finisher: 'J1' as CardId }, HARD_RULES);
    const scores = scoreMatch(closed.currentMatch!, closed.seats, HARD_RULES);
    expect(scores.find((score) => score.seat === 0)?.finisher).toBe(25);
  });
});

describe('Explosion menambah penalti (mode sulit)', () => {
  it('poin lain tetap dihitung dan penalti Explosion ditambahkan', () => {
    const { match, state } = hardMatch(HAND_ZERO, []);
    const exploded: MatchState = {
      ...match,
      status: 'ended',
      endReason: 'explosion',
      endSeat: 0,
      finisher: null,
      hands: { ...match.hands, 0: cards('J1', '2h', 'Ac') },
    };
    const hard = scoreMatch(exploded, state.seats, HARD_RULES).find((entry) => entry.seat === 0)!;
    // Joker -25, unmatched 2h dan Ac -4, Explosion -25.
    expect(hard.explosion).toBe(-25);
    expect(hard.total).toBe(-54);

    // Mode mudah: Explosion tetap menggantikan semua poin.
    const easy = scoreMatch(exploded, state.seats, DEFAULT_RULES).find((entry) => entry.seat === 0)!;
    expect(easy.total).toBe(-25);
  });
});

describe('penalti joker saat match berakhir', () => {
  it('joker yang masih di Hand kena -25 dan joker yang pernah dibuang kena -25 lagi', () => {
    const { match, state } = hardMatch(HAND_ZERO, []);
    const ended: MatchState = {
      ...match,
      status: 'ended',
      endReason: 'deck_empty',
      endSeat: 0,
      finisher: null,
      hands: { ...match.hands, 0: cards('J1', '2h', 'Ac') },
      jokerDiscards: { ...match.jokerDiscards, 0: 1 },
    };
    const score = scoreMatch(ended, state.seats, HARD_RULES).find((entry) => entry.seat === 0)!;
    expect(score.joker).toBe(-50);
    expect(score.unmatched).toBe(-4);
    expect(score.total).toBe(-54);
  });
});
