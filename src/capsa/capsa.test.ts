import { describe, expect, it } from 'vitest';
import { buildDeck, parseCard, type CardId } from '../engine/cards.js';
import { applyCapsaEvent, buildCapsaDeck, capsaPackCount, createCapsaEvent, createCapsaState } from './engine.js';
import { classifyCapsa, fullHouseRanks } from './combos.js';
import type { CapsaState } from './types.js';

const AT = '2026-12-23T00:00:00.000Z';

function cards(...texts: string[]): CardId[] {
  return texts.map((text) => {
    const result = parseCard(text);
    if (!result.ok) throw new Error(`Invalid test card: ${text}`);
    return result.card;
  });
}

function players() {
  return [0, 1, 2, 3].map((seat) => ({ seat, playerId: `p${seat}`.padEnd(8, '0'), sessionId: String(seat).padStart(32, '0'), name: `P${seat}` }));
}

// State siap main: tangan dan giliran ditentukan langsung, tanpa dealing.
function stateWith(hands: Record<number, string[]>, turn = 0): CapsaState {
  const base = createCapsaState(players());
  if (!base.ok) throw new Error('state');
  const handMap: Record<number, CardId[]> = {};
  for (const [seat, list] of Object.entries(hands)) handMap[Number(seat)] = cards(...list);
  return {
    ...base.value,
    match: {
      index: 1,
      starter: turn,
      hands: handMap,
      turn,
      table: null,
      passed: [],
      skip: [],
      counter: null,
      finished: [],
      status: 'running',
      endReason: null,
      bomb: null,
      log: [],
    },
  };
}

function play(state: CapsaState, seat: number, ...texts: string[]): CapsaState {
  const result = createCapsaEvent(state, seat, { type: 'play', cards: cards(...texts) }, AT);
  if (!result.ok) throw new Error(`play rejected: ${result.error}`);
  const applied = applyCapsaEvent(state, result.value);
  if (!applied.ok) throw new Error(`apply rejected: ${applied.error}`);
  return applied.value;
}

function pass(state: CapsaState, seat: number): CapsaState {
  const result = createCapsaEvent(state, seat, { type: 'pass' }, AT);
  if (!result.ok) throw new Error(`pass rejected: ${result.error}`);
  const applied = applyCapsaEvent(state, result.value);
  if (!applied.ok) throw new Error(`apply rejected: ${applied.error}`);
  return applied.value;
}

// Deck 52 kartu: setiap tangan dimulai dari kartu yang ditentukan, lalu diisi sampai 13 dari sisa deck.
function deckFromHands(hands: string[][]): CardId[] {
  const used = new Set(cards(...hands.flat()));
  const filler = buildDeck().filter((card) => !used.has(card));
  let next = 0;
  const deck: CardId[] = [];
  for (const hand of hands) {
    const own = cards(...hand);
    deck.push(...own);
    for (let count = own.length; count < 13; count += 1) deck.push(filler[next++]!);
  }
  return deck;
}

describe('kombinasi Capsa', () => {
  it('mengenali single, pair, triple, Seri, Full House, dan bom', () => {
    expect(classifyCapsa(cards('9h'))?.kind).toBe('single');
    expect(classifyCapsa(cards('9h', '9s'))?.kind).toBe('pair');
    expect(classifyCapsa(cards('9h', '9s', '9d'))?.kind).toBe('triple');
    expect(classifyCapsa(cards('9h', '9s', '9d', '9c'))).toMatchObject({ kind: 'quad', bomb: true });
    expect(classifyCapsa(cards('2s', '3s', '4s'))).toMatchObject({ kind: 'seri', ranks: [4], bomb: false });
    expect(classifyCapsa(cards('2s', '3s', '4s', '5s'))).toMatchObject({ kind: 'seri', bomb: true });
    // Nilai angka disimpan sebagai urutan kartu: 4 = 1, 9 = 6 (lihat CAPSA_RANK_ORDER).
    expect(classifyCapsa(cards('4c', '4d', '4h', '8s', '8c'))).toMatchObject({ kind: 'fullhouse', ranks: [1] });
  });

  it('menolak Seri yang memakai A, J, Q, K, jenis campur, atau kartu tidak berurutan', () => {
    expect(classifyCapsa(cards('Js', 'Qs', 'Ks'))).toBeNull();
    expect(classifyCapsa(cards('10s', 'Js', 'Qs'))).toBeNull();
    expect(classifyCapsa(cards('2s', '3h', '4s'))).toBeNull();
    expect(classifyCapsa(cards('2s', '4s', '5s'))).toBeNull();
    expect(classifyCapsa(cards('5s', '6s', '8s'))).toBeNull();
  });

  it('Full House banting: n Full House sekaligus untuk n kartu 2', () => {
    expect(fullHouseRanks(cards('4c', '4d', '4h', '8s', '8c', '9s', '9h', '9d', 'Jc', 'Jd'), 2)).toEqual([6, 1]);
    expect(fullHouseRanks(cards('4c', '4d', '4h', '8s', '8c', '9s', '9h', '9d', 'Jc', 'Jd'), 1)).toBeNull();
  });
});

describe('aturan main Capsa', () => {
  it('pemain yang sedang lead boleh menurunkan kombinasi apa saja, tetapi tidak boleh pass', () => {
    const state = stateWith({ 0: ['5s', '6h'], 1: ['7s'], 2: ['8s'], 3: ['9s'] });
    expect(createCapsaEvent(state, 0, { type: 'pass' }, AT)).toEqual({ ok: false, error: 'invalid_combo' });
    expect(play(state, 0, '5s').match!.table).toMatchObject({ seat: 0 });
  });

  it('kombinasi biasa harus sejenis, berjumlah sama, dan lebih tinggi', () => {
    const state = play(stateWith({ 0: ['5s'], 1: ['4h', '7s'], 2: ['8s'], 3: ['9s'] }, 0), 0, '5s');
    expect(createCapsaEvent(state, 1, { type: 'play', cards: cards('4h') }, AT)).toEqual({ ok: false, error: 'invalid_combo' });
    const pairState = stateWith({ 0: ['5s', '5h'], 1: ['6h', '6d', '9c'], 2: [], 3: [] }, 0);
    expect(createCapsaEvent(play(pairState, 0, '5s', '5h'), 1, { type: 'play', cards: cards('6h') }, AT)).toEqual({ ok: false, error: 'invalid_combo' });
  });

  it('kartu 2 tidak bisa ditimpa kombinasi biasa: pemain yang tidak punya langkah sah di-pass otomatis', () => {
    const state = play(stateWith({ 0: ['2s', '3c'], 1: ['As', '9c'], 2: [], 3: [] }, 0), 0, '2s');
    expect(state.match!.log.some((entry) => entry.type === 'pass' && entry.seat === 1 && entry.auto === true)).toBe(true);
    expect(state.match!.table).toBeNull();
  });

  it('reset meja: semua pemain lain tidak bisa membalas, jadi pass otomatis dan meja direset', () => {
    let state = stateWith({ 0: ['Ks', '3s'], 1: ['5h'], 2: ['6h'], 3: ['7h'] }, 0);
    state = play(state, 0, 'Ks');
    expect(state.match!.table).toBeNull();
    expect(state.match!.turn).toBe(0);
    expect(state.match!.log.filter((entry) => entry.type === 'pass' && entry.auto === true)).toHaveLength(3);
  });

  it('reset meja manual: pemain yang bisa membalas tetap harus pass sendiri', () => {
    let state = stateWith({ 0: ['Ks', '3s'], 1: ['As', '4h'], 2: ['5h'], 3: ['6h'] }, 0);
    state = play(state, 0, 'Ks');
    expect(state.match!.turn).toBe(1);
    expect(state.match!.table).not.toBeNull();
    state = pass(state, 1);
    expect(state.match!.table).toBeNull();
    expect(state.match!.turn).toBe(0);
  });

  it('banting: Full House melawan kartu 2 membuat pemain yang dibanting boleh membalas', () => {
    let state = play(stateWith({ 0: ['2s', 'Kh', 'Kd', 'Ks', 'Ac', 'Ad', '3c'], 1: ['5h', '5d', '5c', '9s', '9h', '4c'], 2: ['6c'], 3: ['7c'] }, 0), 0, '2s');
    state = play(state, 1, '5h', '5d', '5c', '9s', '9h');
    expect(state.match!.counter).toEqual({ victim: 0, bomber: 1 });
    expect(state.match!.turn).toBe(0);
    expect(state.match!.log.at(-1)).toMatchObject({ type: 'banting', seat: 1, target: 0 });

    // Balasan dengan Full House lebih tinggi: pembanting (1) dilewati, giliran lanjut ke pemain 2.
    state = play(state, 0, 'Kh', 'Kd', 'Ks', 'Ac', 'Ad');
    expect(state.match!.counter).toBeNull();
    // Pemain 2 dan 3 tidak punya kartu yang bisa menimpa Full House, jadi keduanya pass otomatis dan meja direset ke pemain 0.
    expect(state.match!.table).toBeNull();
    expect(state.match!.turn).toBe(0);
  });

  it('banting: jika dibanting menolak membalas, ia dilewati satu putaran', () => {
    let state = play(stateWith({ 0: ['2s', '3c'], 1: ['5h', '5d', '5c', '9s', '9h', '4c'], 2: ['6c'], 3: ['7c'] }, 0), 0, '2s');
    state = play(state, 1, '5h', '5d', '5c', '9s', '9h');
    // Pemain 0 tidak punya Full House yang bisa membalas, jadi ia pass otomatis dan dilewati satu putaran.
    expect(state.match!.counter).toBeNull();
    expect(state.match!.skip).toEqual([0]);
    expect(state.match!.log.some((entry) => entry.type === 'pass' && entry.seat === 0 && entry.auto === true)).toBe(true);
    expect(state.match!.table).toBeNull();
    expect(state.match!.turn).toBe(1);
  });

  it('bom melawan kartu 2 langsung mengakhiri match: pembom +4, yang dibom -4', () => {
    let state = play(stateWith({ 0: ['2s', '3c'], 1: ['7h', '7d', '7c', '7s', '4c'], 2: ['6c'], 3: ['8c'] }, 0), 0, '2s');
    state = play(state, 1, '7h', '7d', '7c', '7s');
    expect(state.match).toMatchObject({ status: 'ended', endReason: 'bomb', bomb: { bomber: 1, victim: 0 } });
    expect(state.matches[0]!.points).toEqual({ 0: -4, 1: 4, 2: 0, 3: 0 });
    expect(state.totals).toEqual({ 0: -4, 1: 4, 2: 0, 3: 0 });
    expect(state.nextStarter).toBe(1);
  });

  it('urutan habis: poin 4/3/2/1 dan pemenang pertama memulai match berikutnya', () => {
    let state = stateWith({ 0: ['3s'], 1: ['4s'], 2: ['5s'], 3: ['6s'] }, 0);
    state = play(state, 0, '3s');
    state = play(state, 1, '4s');
    state = play(state, 2, '5s');
    expect(state.match).toMatchObject({ status: 'ended', endReason: 'finished' });
    expect(state.matches[0]).toMatchObject({ order: [0, 1, 2, 3], points: { 0: 4, 1: 3, 2: 2, 3: 1 } });
    expect(state.nextStarter).toBe(0);
  });
});

describe('pembagian kartu', () => {
  it('match 1 menyingkirkan kartu 3 dan dimulai pemain dengan kartu 3 terbanyak (seri bila sama)', () => {
    const base = createCapsaState(players());
    if (!base.ok) throw new Error('state');
    const hands = [
      ['3s', '3h', '5c'],
      ['3d', '3c', '7s'],
      ['4s', '8s'],
      ['9s'],
    ];
    const deck = deckFromHands(hands);
    const started = applyCapsaEvent(base.value, { type: 'match_started', matchIndex: 1, deck, at: AT });
    if (!started.ok) throw new Error(started.error);
    const match = started.value.match!;
    expect(match.starter).toBe(0);
    expect(match.turn).toBe(0);
    for (const seat of [0, 1, 2, 3]) {
      expect(match.hands[seat]!.some((card) => card.startsWith('3'))).toBe(false);
    }
  });

  it('match berikutnya mengembalikan kartu 3 dan dimulai pemenang match sebelumnya', () => {
    let state = stateWith({ 0: ['3s'], 1: ['4s'], 2: ['5s'], 3: ['6s'] }, 0);
    state = play(state, 0, '3s');
    state = play(state, 1, '4s');
    state = play(state, 2, '5s');
    const deck = buildDeck();
    const next = applyCapsaEvent(state, { type: 'match_started', matchIndex: 2, deck, at: AT });
    if (!next.ok) throw new Error(next.error);
    expect(next.value.match!.starter).toBe(0);
    expect(next.value.match!.hands[0]!.some((card) => card.startsWith('3'))).toBe(true);
  });
});

function playersOf(count: number) {
  return Array.from({ length: count }, (_, seat) => ({ seat, playerId: `p${seat}`.padEnd(8, '0'), sessionId: String(seat).padStart(32, '0'), name: `P${seat}` }));
}

describe('jumlah pemain dan pack kartu', () => {
  it('3 sampai 8 pemain diterima; 2 dan 9 ditolak', () => {
    expect(createCapsaState(playersOf(2)).ok).toBe(false);
    expect(createCapsaState(playersOf(3)).ok).toBe(true);
    expect(createCapsaState(playersOf(8)).ok).toBe(true);
    expect(createCapsaState(playersOf(9)).ok).toBe(false);
  });

  it('3–4 pemain memakai satu pack, 5–8 pemain memakai dua pack', () => {
    expect(capsaPackCount(3)).toBe(1);
    expect(capsaPackCount(4)).toBe(1);
    expect(capsaPackCount(5)).toBe(2);
    expect(capsaPackCount(8)).toBe(2);
    expect(buildCapsaDeck(1)).toHaveLength(52);
    expect(buildCapsaDeck(2)).toHaveLength(104);
    expect(new Set(buildCapsaDeck(2)).size).toBe(104);
  });

  it('3 pemain: tiap pemain dapat 13 kartu dan kartu 3 disingkirkan di match 1', () => {
    const base = createCapsaState(playersOf(3));
    if (!base.ok) throw new Error('state');
    const deck = buildCapsaDeck(1);
    const applied = applyCapsaEvent(base.value, { type: 'match_started', matchIndex: 1, deck, at: AT });
    if (!applied.ok) throw new Error(applied.error);
    for (let seat = 0; seat < 3; seat += 1) {
      const dealt = deck.slice(seat * 13, seat * 13 + 13);
      const threes = dealt.filter((card) => card.startsWith('3')).length;
      expect(applied.value.match!.hands[seat]).toHaveLength(13 - threes);
    }
  });

  it('8 pemain dengan dua pack diterima; deck satu pack untuk 8 pemain ditolak', () => {
    const base = createCapsaState(playersOf(8));
    if (!base.ok) throw new Error('state');
    const ok = applyCapsaEvent(base.value, { type: 'match_started', matchIndex: 1, deck: buildCapsaDeck(2), at: AT });
    expect(ok.ok).toBe(true);
    const bad = applyCapsaEvent(base.value, { type: 'match_started', matchIndex: 1, deck: buildCapsaDeck(1), at: AT });
    expect(bad).toEqual({ ok: false, error: 'invalid_deck' });
  });

  it('dua kartu identik dari pack berbeda bisa membentuk pair', () => {
    const state = stateWith({ 0: ['9h'], 1: ['4s'], 2: ['5s'], 3: ['6s'] });
    const withPair: CapsaState = {
      ...state,
      match: { ...state.match!, hands: { ...state.match!.hands, 0: ['7h', '7h~2'] as CardId[] } },
    };
    const result = createCapsaEvent(withPair, 0, { type: 'play', cards: ['7h', '7h~2'] as CardId[] }, AT);
    expect(result.ok).toBe(true);
    expect(classifyCapsa(['7h', '7h~2'] as CardId[])?.kind).toBe('pair');
  });
});

describe('aturan tambahan Capsa', () => {
  it('kartu 2 tidak boleh menjadi kartu terakhir yang menghabiskan tangan', () => {
    const state = stateWith({ 0: ['2s'], 1: ['3c'] }, 0);
    expect(createCapsaEvent(state, 0, { type: 'play', cards: cards('2s') }, AT)).toEqual({ ok: false, error: 'two_cannot_finish' });
  });

  it('kartu 2 boleh diturunkan bila tangan masih punya kartu lain', () => {
    const state = stateWith({ 0: ['2s', '3c'], 1: ['4c'] }, 0);
    expect(createCapsaEvent(state, 0, { type: 'play', cards: cards('2s') }, AT).ok).toBe(true);
  });

  it('pemain yang memimpin meja hanya dengan kartu 2 keluar dari urutan', () => {
    let state = stateWith({ 0: ['Ks', '2s'], 1: ['5c'], 2: ['6c'], 3: ['7c'] }, 0);
    state = play(state, 0, 'Ks');
    // Pemain 1–3 tidak bisa membalas K, jadi meja direset ke pemain 0, yang hanya punya 2 dan tidak bisa memimpin dengan itu.
    expect(state.match!.table).toBeNull();
    expect(state.match!.finished).toContain(0);
    expect(state.match!.log.some((entry) => entry.type === 'stuck' && entry.seat === 0)).toBe(true);
    expect(state.match!.turn).toBe(1);
  });

  it('3 pemain: urutan habis 3/2/1', () => {
    const base = createCapsaState(playersOf(3));
    if (!base.ok) throw new Error('state');
    const hands: Record<number, CardId[]> = { 0: cards('Ks'), 1: cards('As', '4h'), 2: cards('5c', '6c') };
    const state: CapsaState = {
      ...base.value,
      match: {
        index: 1,
        starter: 0,
        hands,
        turn: 0,
        table: null,
        passed: [],
        skip: [],
        counter: null,
        finished: [],
        status: 'running',
        endReason: null,
        bomb: null,
        log: [],
      },
    };
    let next = play(state, 0, 'Ks');
    next = play(next, 1, 'As');
    // Pemain 2 tidak bisa membalas As, jadi pass otomatis dan meja direset ke pemain 1.
    expect(next.match!.table).toBeNull();
    expect(next.match!.turn).toBe(1);
    next = play(next, 1, '4h');
    expect(next.match!.status).toBe('ended');
    expect(next.matches[0]!.order).toEqual([0, 1, 2]);
    expect(next.matches[0]!.points).toEqual({ 0: 3, 1: 2, 2: 1 });
  });
});
