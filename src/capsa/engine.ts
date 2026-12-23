import type { EngineResult, GamePlayer } from '../shared/types.js';
import { CARD_RANKS, CARD_SUITS, getCardDetails, isCardId, type CardId } from '../engine/cards.js';
import {
  beatsNormally,
  bantingPlay,
  classifyCapsa,
  isTwoTable,
  type CapsaPlay,
} from './combos.js';
import type { CapsaAction, CapsaEvent, CapsaLogEntry, CapsaMatch, CapsaMatchResult, CapsaState, CapsaTable } from './types.js';

export const CAPSA_MIN_PLAYERS = 3;
export const CAPSA_MAX_PLAYERS = 8;
const HAND_SIZE = 13;
const BOMB_POINTS = 4;

export type CapsaPackCount = 1 | 2;

// 3–4 pemain memakai satu pack (52 kartu). 5–8 pemain memakai dua pack (104 kartu) agar tiap pemain tetap dapat 13 kartu.
export function capsaPackCount(playerCount: number): CapsaPackCount {
  return playerCount <= 4 ? 1 : 2;
}

// Deck lengkap untuk jumlah pack tertentu. Pack kedua memakai ID dengan akhiran ~2.
export function buildCapsaDeck(packs: CapsaPackCount): CardId[] {
  const deck: CardId[] = [];
  for (let pack = 1; pack <= packs; pack += 1) {
    for (const suit of CARD_SUITS) {
      for (const rank of CARD_RANKS) {
        deck.push(pack === 1 ? `${rank}${suit}` : `${rank}${suit}~2`);
      }
    }
  }
  return deck;
}

function isValidDeck(deck: readonly CardId[], packs: CapsaPackCount): boolean {
  const expected = new Set(buildCapsaDeck(packs));
  return deck.length === expected.size && new Set(deck).size === deck.length && deck.every((card) => expected.has(card));
}

export function createCapsaState(players: readonly GamePlayer[]): EngineResult<CapsaState> {
  if (players.length < CAPSA_MIN_PLAYERS || players.length > CAPSA_MAX_PLAYERS) return { ok: false, error: 'bad_player_count' };
  const totals: Record<number, number> = {};
  for (const player of players) totals[player.seat] = 0;
  return {
    ok: true,
    value: {
      status: 'active',
      seats: players.map((player) => ({ ...player })),
      match: null,
      matches: [],
      totals,
      nextStarter: null,
    },
  };
}

function seatList(state: CapsaState): number[] {
  return state.seats.map((seat) => seat.seat).sort((a, b) => a - b);
}

// Pemain berikutnya searah jarum jam dari `from` yang belum habis kartunya.
function nextActive(match: CapsaMatch, seats: readonly number[], from: number): number {
  const order = [...seats].sort((a, b) => a - b);
  const start = order.indexOf(from);
  for (let step = 1; step <= order.length; step += 1) {
    const candidate = order[(start + step + order.length) % order.length]!;
    if (!match.finished.includes(candidate)) return candidate;
  }
  return from;
}

function activeSeats(match: CapsaMatch, seats: readonly number[]): number[] {
  return seats.filter((seat) => !match.finished.includes(seat));
}

function othersPassed(match: CapsaMatch, seats: readonly number[]): boolean {
  if (match.table === null) return false;
  const table = match.table.seat;
  return activeSeats(match, seats).filter((seat) => seat !== table).every((seat) => match.passed.includes(seat));
}

// Mencari giliran berikutnya dari `from`. Melewati pemain yang sedang di-skip dan mengatur reset meja bila semua sudah pass.
function settleTurn(match: CapsaMatch, seats: readonly number[], from: number): CapsaMatch {
  let current = match;
  let candidate = nextActive(current, seats, from);
  for (let guard = 0; guard < 16; guard += 1) {
    if (current.table !== null && othersPassed(current, seats)) {
      let leader = current.table.seat;
      if (current.finished.includes(leader)) leader = nextActive(current, seats, leader);
      const log: CapsaLogEntry[] = [...current.log, { type: 'reset', seat: leader }];
      current = { ...current, table: null, passed: [], counter: null, log };
      candidate = leader;
    }
    if (current.skip.includes(candidate)) {
      const skipLog: CapsaLogEntry[] = [...current.log, { type: 'skip', seat: candidate }];
      const passed = current.table !== null && !current.passed.includes(candidate)
        ? [...current.passed, candidate]
        : current.passed;
      current = { ...current, skip: current.skip.filter((seat) => seat !== candidate), passed, log: skipLog };
      candidate = nextActive(current, seats, candidate);
      continue;
    }
    return { ...current, turn: candidate };
  }
  return { ...current, turn: candidate };
}

function pointsFor(endReason: CapsaMatch['endReason'], order: readonly number[], bomb: CapsaMatch['bomb'], seats: readonly number[]): Record<number, number> {
  const points: Record<number, number> = {};
  for (const seat of seats) points[seat] = 0;
  if (endReason === 'bomb' && bomb !== null) {
    points[bomb.bomber] = BOMB_POINTS;
    points[bomb.victim] = -BOMB_POINTS;
    return points;
  }
  // Urutan habis: pemain pertama mendapat jumlah pemain, lalu turun satu per urutan (3 pemain: 3/2/1; 4 pemain: 4/3/2/1).
  order.forEach((seat, index) => {
    points[seat] = seats.length - index;
  });
  return points;
}

// Pemain yang memegang kartu 3 terbanyak memulai Match 1. Seri berikutnya dimulai oleh pemenang Match sebelumnya.
function starterForMatch(state: CapsaState, hands: Record<number, CardId[]>): number {
  if (state.nextStarter !== null) return state.nextStarter;
  const seats = seatList(state);
  let best = seats[0]!;
  let bestCount = -1;
  for (const seat of seats) {
    const threes = (hands[seat] ?? []).filter((card) => getCardDetails(card)?.rank === '3').length;
    if (threes > bestCount) {
      best = seat;
      bestCount = threes;
    }
  }
  return best;
}

function checkPlay(match: CapsaMatch, seat: number, cards: readonly CardId[]): EngineResult<{ play: CapsaPlay; banting: boolean; bomb: boolean }> {
  if (match.status !== 'running') return { ok: false, error: 'game_not_active' };
  if (seat !== match.turn) return { ok: false, error: 'not_your_turn' };
  if (cards.length === 0 || cards.some((card) => !isCardId(card))) return { ok: false, error: 'invalid_card' };
  if (new Set(cards).size !== cards.length) return { ok: false, error: 'invalid_combo' };
  const hand = match.hands[seat] ?? [];
  if (cards.some((card) => !hand.includes(card))) return { ok: false, error: 'card_not_in_hand' };
  // Kartu 2 tidak boleh menjadi kartu terakhir yang menghabiskan tangan.
  if (cards.length === hand.length && cards.some((card) => getCardDetails(card)?.rank === '2')) {
    return { ok: false, error: 'two_cannot_finish' };
  }

  const table = match.table;
  if (table === null) {
    const play = classifyCapsa(cards);
    if (play === null || play.kind === 'quad') return { ok: false, error: 'invalid_combo' };
    return { ok: true, value: { play, banting: false, bomb: false } };
  }

  // Melawan kartu 2: bom (4 sama atau Seri 4+) langsung mengakhiri match; atau banting dengan Full House sejumlah kartu 2.
  if (isTwoTable(table.play)) {
    const groups = table.play.size;
    const plain = classifyCapsa(cards);
    if (plain !== null && plain.bomb) return { ok: true, value: { play: plain, banting: false, bomb: true } };
    const banting = bantingPlay(cards, groups);
    if (banting !== null) return { ok: true, value: { play: banting, banting: true, bomb: false } };
    return { ok: false, error: 'invalid_combo' };
  }

  const play = classifyCapsa(cards);
  if (play === null || !beatsNormally(table.play, play)) return { ok: false, error: 'invalid_combo' };
  return { ok: true, value: { play, banting: false, bomb: false } };
}

function finishMatch(state: CapsaState, match: CapsaMatch, endReason: CapsaMatch['endReason'], order: readonly number[], bomb: CapsaMatch['bomb']): CapsaState {
  const seats = seatList(state);
  const points = pointsFor(endReason, order, bomb, seats);
  const totals = { ...state.totals };
  for (const seat of seats) totals[seat] = (totals[seat] ?? 0) + (points[seat] ?? 0);
  const result: CapsaMatchResult = { index: match.index, endReason: endReason ?? 'finished', order: [...order], points };
  const nextStarter = endReason === 'bomb' && bomb !== null ? bomb.bomber : order[0] ?? null;
  const ended: CapsaMatch = { ...match, status: 'ended', endReason, bomb, turn: match.turn, table: match.table };
  return { ...state, match: ended, matches: [...state.matches, result], totals, nextStarter };
}

function startMatch(state: CapsaState, event: Extract<CapsaEvent, { type: 'match_started' }>): EngineResult<CapsaState> {
  if (state.status !== 'active') return { ok: false, error: 'game_not_active' };
  if (state.match !== null && state.match.status !== 'ended') return { ok: false, error: 'game_not_active' };
  if (event.matchIndex !== state.matches.length + 1) return { ok: false, error: 'bad_match_index' };
  const seats = seatList(state);
  if (!isValidDeck(event.deck, capsaPackCount(seats.length))) return { ok: false, error: 'invalid_deck' };
  const dealt: Record<number, CardId[]> = {};
  seats.forEach((seat, index) => {
    dealt[seat] = event.deck.slice(index * HAND_SIZE, (index + 1) * HAND_SIZE);
  });
  const starter = starterForMatch(state, dealt);
  // Match 1: semua kartu 3 disingkirkan sebelum bermain. Match berikutnya kartu 3 kembali masuk.
  const hands: Record<number, CardId[]> = {};
  for (const seat of seats) {
    hands[seat] = event.matchIndex === 1
      ? dealt[seat]!.filter((card) => getCardDetails(card)?.rank !== '3')
      : dealt[seat]!;
  }
  const match: CapsaMatch = {
    index: event.matchIndex,
    starter,
    hands,
    turn: starter,
    table: null,
    passed: [],
    skip: [],
    counter: null,
    finished: [],
    status: 'running',
    endReason: null,
    bomb: null,
    log: [{ type: 'start', seat: starter }],
  };
  return { ok: true, value: { ...state, match, nextStarter: null } };
}

function applyPlay(state: CapsaState, seat: number, cards: CardId[]): EngineResult<CapsaState> {
  const match = state.match!;
  const seats = seatList(state);
  const checked = checkPlay(match, seat, cards);
  if (!checked.ok) return checked;
  const { play, banting, bomb } = checked.value;
  const previous = match.table;
  const hand = (match.hands[seat] ?? []).filter((card) => !cards.includes(card));
  const hands = { ...match.hands, [seat]: hand };
  const victim = previous !== null && isTwoTable(previous.play) ? previous.seat : null;
  const log: CapsaLogEntry[] = [...match.log];

  if (bomb && victim !== null) {
    log.push({ type: 'bomb', seat, target: victim, cards: [...cards] });
    const bombMatch: CapsaMatch = { ...match, hands, table: null, log, bomb: { bomber: seat, victim } };
    const ended = finishMatch(state, bombMatch, 'bomb', [seat], { bomber: seat, victim });
    return { ok: true, value: ended };
  }

  if (banting && victim !== null) {
    log.push({ type: 'banting', seat, target: victim, cards: [...cards] });
  } else if (previous !== null && previous.banting && previous.seat !== seat && match.counter?.victim === seat) {
    log.push({ type: 'counter', seat, cards: [...cards] });
  } else {
    log.push({ type: 'play', seat, cards: [...cards] });
  }

  const finished = hand.length === 0 ? [...match.finished, seat] : match.finished;
  if (hand.length === 0) log.push({ type: 'finish', seat });
  const table: CapsaTable = { seat, play, banting: banting };
  const afterPlay: CapsaMatch = { ...match, hands, table, passed: [], counter: null, finished, log };

  const remaining = seats.filter((candidate) => !finished.includes(candidate));
  if (remaining.length <= 1) {
    const order = [...finished, ...remaining];
    return { ok: true, value: finishMatch(state, { ...afterPlay, turn: seat }, 'finished', order, null) };
  }

  // Banting: pemain yang dibanting boleh langsung membalas. Jika tidak, ia dilewati satu putaran.
  if (banting && victim !== null && !finished.includes(victim)) {
    const counterMatch: CapsaMatch = { ...afterPlay, counter: { victim, bomber: seat }, turn: victim };
    return { ok: true, value: { ...state, match: counterMatch } };
  }

  // Balasan dari pemain yang dibanting: pembanting berikutnya dilewati satu putaran.
  const wasCounter = match.counter !== null && match.counter.victim === seat;
  const skip = wasCounter ? [...match.skip, match.counter!.bomber] : match.skip;
  const settled = settleTurn({ ...afterPlay, skip }, seats, seat);
  return { ok: true, value: { ...state, match: settled } };
}

function applyPass(state: CapsaState, seat: number, auto = false): EngineResult<CapsaState> {
  const match = state.match!;
  const seats = seatList(state);
  if (match.status !== 'running') return { ok: false, error: 'game_not_active' };
  if (seat !== match.turn) return { ok: false, error: 'not_your_turn' };
  if (match.table === null) return { ok: false, error: 'invalid_combo' };
  const log: CapsaLogEntry[] = [...match.log, auto ? { type: 'pass', seat, auto: true } : { type: 'pass', seat }];

  // Pemain yang dibanting menolak membalas: ia dilewati giliran berikutnya, lalu giliran lanjut dari pembanting.
  if (match.counter !== null && match.counter.victim === seat) {
    const withSkip: CapsaMatch = {
      ...match,
      counter: null,
      skip: [...match.skip.filter((other) => other !== seat), seat],
      passed: [...match.passed, seat],
      log,
    };
    return { ok: true, value: { ...state, match: settleTurn(withSkip, seats, match.counter.bomber) } };
  }

  const passed = match.passed.includes(seat) ? match.passed : [...match.passed, seat];
  return { ok: true, value: { ...state, match: settleTurn({ ...match, passed, log }, seats, seat) } };
}

// Apakah pemain di giliran punya langkah sah: kombinasi apa pun dari tangannya yang lolos aturan meja.
function hasLegalPlay(state: CapsaState, seat: number): boolean {
  const match = state.match!;
  const hand = match.hands[seat] ?? [];
  for (let mask = 1; mask < 1 << hand.length; mask += 1) {
    const subset = hand.filter((_, index) => (mask & (1 << index)) !== 0);
    if (checkPlay(match, seat, subset).ok) return true;
  }
  return false;
}

// Setelah setiap langkah: giliran pemain yang tidak punya langkah sah di-pass otomatis, berulang sampai ada yang bisa bermain.
// Dihitung dari state, jadi replay menghasilkan urutan yang sama.
function settleAutoPasses(result: EngineResult<CapsaState>): EngineResult<CapsaState> {
  if (!result.ok) return result;
  let state = result.value;
  const seats = seatList(state);
  for (let guard = 0; guard < 64; guard += 1) {
    const match = state.match;
    if (match === null || match.status !== 'running') break;
    const seat = match.turn;
    if (hasLegalPlay(state, seat)) break;
    if (match.table === null) {
      // Memimpin meja tetapi hanya punya kartu 2 yang tidak boleh diturunkan terakhir: ia keluar dari urutan.
      const finished = [...match.finished, seat];
      const log: CapsaLogEntry[] = [...match.log, { type: 'stuck', seat }];
      const remaining = seats.filter((candidate) => !finished.includes(candidate));
      const stuckMatch: CapsaMatch = { ...match, finished, log };
      if (remaining.length <= 1) {
        state = finishMatch(state, { ...stuckMatch, turn: seat }, 'finished', [...finished, ...remaining], null);
        break;
      }
      state = { ...state, match: settleTurn(stuckMatch, seats, seat) };
      continue;
    }
    const passed = applyPass(state, seat, true);
    if (!passed.ok) break;
    state = passed.value;
  }
  return { ok: true, value: state };
}

export function applyCapsaEvent(state: CapsaState, event: CapsaEvent): EngineResult<CapsaState> {
  if (event.type === 'match_started') return startMatch(state, event);
  if (event.type === 'game_cancelled') {
    if (state.status !== 'active') return { ok: false, error: 'game_not_active' };
    return { ok: true, value: { ...state, status: 'cancelled' } };
  }
  if (state.status !== 'active' || state.match === null) return { ok: false, error: 'game_not_active' };
  if (event.type === 'played') return settleAutoPasses(applyPlay(state, event.seat, event.cards));
  if (event.type === 'passed') return settleAutoPasses(applyPass(state, event.seat));
  return { ok: false, error: 'invalid_event' };
}

// Aksi pemain diubah menjadi event setelah diperiksa dengan aturan yang sama dengan reducer.
export function createCapsaEvent(state: CapsaState, seat: number, action: CapsaAction, at: string): EngineResult<CapsaEvent> {
  if (state.status !== 'active' || state.match === null) return { ok: false, error: 'game_not_active' };
  if (action.type === 'pass') {
    const applied = applyPass(state, seat);
    return applied.ok ? { ok: true, value: { type: 'passed', seat, at } } : applied;
  }
  const checked = checkPlay(state.match, seat, action.cards);
  if (!checked.ok) return checked;
  return { ok: true, value: { type: 'played', seat, cards: [...action.cards], at } };
}

