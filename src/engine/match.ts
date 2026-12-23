import { DEFAULT_RULES, type PlayerCount, type Rules } from '../shared/constants.js';
import type {
  EngineError,
  EngineResult,
  GameEvent,
  GameState,
  MatchState,
} from '../shared/types.js';
import { isCardId, isJokerCard, type CardId } from './cards.js';
import { canCekiAnyOrder } from './ceki.js';
import { isSeriActive, classifyCombo } from './combos.js';
import { canPartitionInOrder, partitionInOrder } from './grouping.js';
import { findJagoPairs, validateDiscardTarget } from './jago.js';
import { finishMatch, recalculateActiveCeki, recalculateCeki, recalculateOrderedCeki, startMatch, updateSeat } from './game.js';

export type PlayerAction =
  | { type: 'draw_deck' }
  | { type: 'draw_discard'; target: CardId }
  | { type: 'table_set'; groups: CardId[][] }
  | { type: 'discard'; card: CardId }
  | { type: 'close'; finisher: CardId }
  // Urutan Hand adalah pengaturan pemain sendiri: boleh kapan saja selama match berjalan, tidak harus giliran sendiri.
  | { type: 'reorder_hand'; order: CardId[] };

function currentMatch(state: GameState): MatchState | null {
  return state.currentMatch;
}

function playerCountFor(state: GameState): PlayerCount {
  return state.seats.length as PlayerCount;
}

function groupSetError(match: MatchState, seat: number, groups: readonly (readonly CardId[])[]): EngineError | null {
  const available = new Set<CardId>([
    ...(match.hands[seat] ?? []),
    ...(match.pending?.seat === seat ? match.pending.groups.flat() : []),
  ]);
  const used = new Set<CardId>();

  for (const group of groups) {
    for (const card of group) {
      if (!isCardId(card)) return 'invalid_card';
      if (!available.has(card) || used.has(card)) return 'card_not_available';
      used.add(card);
    }
    if (classifyCombo(group) === null) return 'invalid_combo';
  }

  const workingTable = [...(match.table[seat] ?? []), ...groups];
  const seriActive = isSeriActive(workingTable);
  for (const group of groups) {
    const combo = classifyCombo(group);
    if (combo?.kind === 'reel' && combo.fourAce !== true && !seriActive) return 'reel_needs_seri';
  }
  return null;
}

// Urutan baru harus berisi kartu yang sama persis dengan Hand sekarang, hanya posisinya yang berubah.
function reorderError(match: MatchState, seat: number, order: readonly CardId[]): EngineError | null {
  if (match.status !== 'running') return 'game_not_active';
  const hand = match.hands[seat];
  if (hand === undefined) return 'invalid_event';
  if (order.some((card) => !isCardId(card))) return 'invalid_card';
  if (order.length !== hand.length) return 'card_not_in_hand';
  const counts = new Map<CardId, number>();
  for (const card of hand) counts.set(card, (counts.get(card) ?? 0) + 1);
  for (const card of order) {
    const left = counts.get(card) ?? 0;
    if (left === 0) return 'card_not_in_hand';
    counts.set(card, left - 1);
  }
  return null;
}

function validatePlayerAction(state: GameState, seat: number, action: PlayerAction): EngineError | null {
  const match = currentMatch(state);
  if (state.status !== 'active' || match === null || match.status !== 'running') return 'game_not_active';
  if (seat !== match.turn.seat) return 'not_your_turn';

  // Seri boleh diturunkan sebelum Draw. Buang hanya setelah Draw.
  if (action.type === 'table_set') {
    if (match.turn.phase !== 'draw' && match.turn.phase !== 'arrange') return 'wrong_phase';
    return groupSetError(match, seat, action.groups);
  }

  // Tutup: semua kartu kecuali satu sudah diturunkan. Kartu sisa menjadi Finisher dan tidak masuk Buangan.
  if (action.type === 'close') {
    if (match.turn.phase !== 'arrange') return 'wrong_phase';
    // Tutup selalu memakai Finisher: satu kartu di Hand. Sisanya harus bisa dibagi menjadi combo.
    const hand = match.hands[seat] ?? [];
    if (!hand.includes(action.finisher)) return 'card_not_in_hand';
    const rest = hand.filter((card) => card !== action.finisher);
    if (partitionInOrder(rest, isSeriActive(workingTable(match, seat))) === null) return 'hand_not_grouped';
    return lockError(match, seat);
  }

  if (action.type === 'draw_deck' || action.type === 'draw_discard') {
    if (match.turn.phase !== 'draw') return 'wrong_phase';
    if (action.type === 'draw_deck') return match.deck.length === 0 ? 'deck_empty' : null;
    if (!isCardId(action.target)) return 'invalid_card';
    const result = validateDiscardTarget({
      initialHand: turnStartHand(match, seat),
      finalTable: workingTable(match, seat),
      discard: match.discard,
      target: action.target,
      turnNumber: match.turn.number,
      playerCount: state.seats.length,
      pickupLimit: match.pickupLimit,
      firstPickup: match.pickedFromDiscard[seat] !== true,
    });
    return result.ok ? null : result.code;
  }

  if (action.type !== 'discard') return 'invalid_event';
  if (match.turn.phase !== 'arrange') return 'wrong_phase';

  if (!isCardId(action.card)) return 'invalid_card';
  const hand = match.hands[seat] ?? [];
  if (hand.length === 0) return 'no_card_to_discard';
  if (!hand.includes(action.card)) return 'card_not_in_hand';
  return lockError(match, seat);
}

function lockError(match: MatchState, seat: number): EngineError | null {
  if (match.turn.take === null) return null;
  const locked = match.pending?.seat === seat && match.pending.groups.some((group) =>
    group.includes(match.turn.take!.target) && match.turn.take!.pairs.some(([first, second]) =>
      group.includes(first) && group.includes(second)));
  return locked ? null : 'lock_violated';
}


export function createPlayerEvent(
  state: GameState,
  seat: number,
  action: PlayerAction,
  at: string,
): EngineResult<GameEvent> {
  if (action.type === 'reorder_hand') {
    const match = currentMatch(state);
    if (state.status !== 'active' || match === null) return { ok: false, error: 'game_not_active' };
    const error = reorderError(match, seat, action.order);
    if (error !== null) return { ok: false, error };
    return { ok: true, value: { type: 'hand_reordered', seat, order: [...action.order], at } };
  }
  const error = validatePlayerAction(state, seat, action);
  if (error !== null) return { ok: false, error };

  switch (action.type) {
    case 'draw_deck':
      return { ok: true, value: { type: 'drew_from_deck', seat, at } };
    case 'draw_discard':
      return { ok: true, value: { type: 'drew_from_discard', seat, target: action.target, at } };
    case 'table_set':
      return { ok: true, value: { type: 'table_set', seat, groups: action.groups, at } };
    case 'discard':
      return { ok: true, value: { type: 'discarded', seat, card: action.card, at } };
    case 'close':
      return { ok: true, value: { type: 'closed', seat, finisher: action.finisher, at } };
  }
}

function drawFromDeck(match: MatchState, seat: number): MatchState {
  const card = match.deck[0]!;
  const pendingTrap = match.pendingTrap?.cekiSeat === seat ? null : match.pendingTrap;
  return {
    ...match,
    deck: match.deck.slice(1),
    hands: { ...match.hands, [seat]: [...(match.hands[seat] ?? []), card] },
    turn: { ...match.turn, phase: 'arrange', take: null },
    pendingTrap,
  };
}

function drawFromDiscard(match: MatchState, seat: number, target: CardId): MatchState {
  const index = match.discard.indexOf(target);
  const takenCards = match.discard.slice(index);
  const hand = [...(match.hands[seat] ?? []), ...takenCards];
  const completions = findJagoPairs(turnStartHand(match, seat), target, match.pickedFromDiscard[seat] !== true);
  const take = { target, pairs: completions.map(({ pair }) => pair) };
  const triggeredTrap = match.pendingTrap?.cekiSeat === seat && takenCards.includes(match.pendingTrap.card)
    ? { makerSeat: match.pendingTrap.makerSeat, card: match.pendingTrap.card }
    : null;
  return {
    ...match,
    discard: match.discard.slice(0, index),
    hands: { ...match.hands, [seat]: hand },
    turn: { ...match.turn, phase: 'arrange', take },
    traps: triggeredTrap === null ? match.traps : [...match.traps, triggeredTrap],
    pendingTrap: match.pendingTrap?.cekiSeat === seat ? null : match.pendingTrap,
    pickedFromDiscard: { ...match.pickedFromDiscard, [seat]: true },
  };
}

// Hand awal turn: Hand sekarang ditambah kartu pending turn ini (yang mungkin sudah diturunkan sebelum Draw).
function turnStartHand(match: MatchState, seat: number): CardId[] {
  const pending = match.pending?.seat === seat ? match.pending.groups.flat() : [];
  return [...(match.hands[seat] ?? []), ...pending];
}

// Table kerja: Table final ditambah pending turn ini. Dipakai untuk syarat Seri pada Reel.
function workingTable(match: MatchState, seat: number): CardId[][] {
  const pending = match.pending?.seat === seat ? match.pending.groups : [];
  return [...(match.table[seat] ?? []), ...pending];
}

function setTable(match: MatchState, seat: number, groups: CardId[][]): MatchState {
  const previousPending = match.pending?.seat === seat ? match.pending.groups.flat() : [];
  const available = [...(match.hands[seat] ?? []), ...previousPending];
  const used = new Set(groups.flat());
  const nextHand = available.filter((card) => !used.has(card));
  return {
    ...match,
    hands: { ...match.hands, [seat]: nextHand },
    pending: groups.length === 0 ? null : { seat, groups: groups.map((group) => [...group]) },
  };
}

function getHandLimit(state: GameState, rules: Readonly<Rules>): number {
  return rules.handLimit[playerCountFor(state)];
}

function nextTurn(state: GameState, match: MatchState): GameState {
  const nextSeat = (match.turn.seat + 1) % state.seats.length;
  const nextMatch: MatchState = {
    ...match,
    turn: { number: match.turn.number + 1, seat: nextSeat, phase: 'draw', take: null },
  };
  return { ...state, currentMatch: nextMatch };
}

function discardCard(state: GameState, event: Extract<GameEvent, { type: 'discarded' }>, rules: Readonly<Rules>): GameState {
  const match = state.currentMatch!;
  const seat = event.seat;
  const pendingGroups = match.pending?.seat === seat ? match.pending.groups : [];
  const newTable = [...(match.table[seat] ?? []), ...pendingGroups];
  const hands = {
    ...match.hands,
    [seat]: (match.hands[seat] ?? []).filter((card) => card !== event.card),
  };
  const tables = { ...match.table, [seat]: newTable };
  // Joker yang dibuang menjadi 8 biasa di Buangan dan kena penalti. Membuang joker tidak pernah menang Ceki.
  const discarded: CardId = isJokerCard(event.card) ? match.jokerLiterals[event.card] : event.card;
  const joker = discarded !== event.card;
  const base: MatchState = {
    ...match,
    discard: [...match.discard, discarded],
    hands,
    table: tables,
    pending: null,
    pendingTrap: null,
    jokerDiscards: joker
      ? { ...match.jokerDiscards, [seat]: (match.jokerDiscards[seat] ?? 0) + 1 }
      : match.jokerDiscards,
  };
  if (hands[seat]!.length > getHandLimit(state, rules)) {
    const ended: MatchState = {
      ...base,
      status: 'ended',
      endReason: 'explosion',
      endSeat: seat,
      finisher: null,
    };
    return finishMatch({ ...state, currentMatch: ended }, ended, rules);
  }

  const updated = recalculateCeki(base, state.seats);
  const seriActive = isSeriActive(newTable);
  // Ceki menurut urutan Hand sekarang: sisa Hand setelah Buang harus habis dibagi menjadi combo yang berdampingan.
  if (!joker && canPartitionInOrder(hands[seat]!, seriActive)) {
    const ended: MatchState = {
      ...updated,
      status: 'ended',
      endReason: 'ceki',
      endSeat: seat,
      finisher: event.card,
    };
    return finishMatch({ ...state, currentMatch: ended }, ended, rules);
  }

  // Deck habis: match berakhir setelah pemain yang mengambil kartu Deck terakhir membuang kartu.
  if (updated.deck.length === 0) {
    const ended: MatchState = {
      ...updated,
      status: 'ended',
      endReason: 'deck_empty',
      endSeat: seat,
      finisher: null,
      pendingTrap: null,
    };
    return finishMatch({ ...state, currentMatch: ended }, ended, rules);
  }

  const nextSeat = (seat + 1) % state.seats.length;
  const nextHand = updated.hands[nextSeat] ?? [];
  const nextTable = updated.table[nextSeat] ?? [];
  // Jebakan: kartu ini membuat Hand pemain berikutnya bisa Ceki (dengan mengatur ulang urutannya), padahal sebelumnya belum bisa.
  const pendingTrap = !canCekiAnyOrder(nextHand, nextTable) && canCekiAnyOrder([...nextHand, discarded], nextTable)
    ? { makerSeat: seat, card: discarded, cekiSeat: nextSeat }
    : null;
  const withTrap: MatchState = { ...updated, pendingTrap };
  return nextTurn(state, withTrap);
}

type PlayerGameEvent = Extract<GameEvent, { type: 'drew_from_deck' | 'drew_from_discard' | 'table_set' | 'discarded' | 'closed' }>;

// Tutup: sisa Hand (selain Finisher) dibagi menjadi combo dan diturunkan. Finisher ditaruh sebagai penutup, bukan di Buangan.
function closeByFinisher(
  state: GameState,
  match: MatchState,
  seat: number,
  finisher: CardId,
  rules: Readonly<Rules>,
): GameState {
  const hand = match.hands[seat] ?? [];
  const rest = hand.filter((card) => card !== finisher);
  const laid = partitionInOrder(rest, isSeriActive(workingTable(match, seat))) ?? [];
  const pendingGroups = match.pending?.seat === seat ? match.pending.groups : [];
  const base: MatchState = {
    ...match,
    table: { ...match.table, [seat]: [...(match.table[seat] ?? []), ...pendingGroups, ...laid] },
    hands: { ...match.hands, [seat]: [] },
    pending: null,
    pendingTrap: null,
  };
  const updated = recalculateCeki(base, state.seats);
  const ended: MatchState = {
    ...updated,
    status: 'ended',
    endReason: 'ceki',
    endSeat: seat,
    finisher,
  };
  return finishMatch({ ...state, currentMatch: ended }, ended, rules);
}

// Membagi kartu menjadi combo yang sah secara tepat (tanpa sisa). Null jika tidak bisa.
// Seri yang ikut dalam pembagian mengaktifkan Reel di pembagian yang sama, seperti saat Turunkan.
// Kartu yang bisa dipilih sebagai Finisher Tutup (pemain yang sedang Arrange): sisa Hand harus bisa dibagi menjadi combo.
export function closeOptions(match: MatchState, seat: number): CardId[] {
  if (match.status !== 'running' || match.turn.seat !== seat || match.turn.phase !== 'arrange') return [];
  if (lockError(match, seat) !== null) return [];
  const hand = match.hands[seat] ?? [];
  const seriActive = isSeriActive(workingTable(match, seat));
  return hand.filter((card) => partitionInOrder(hand.filter((other) => other !== card), seriActive) !== null);
}

function applyPlayerEvent(
  state: GameState,
  event: PlayerGameEvent,
  action: PlayerAction,
  rules: Readonly<Rules>,
): EngineResult<GameState> {
  const error = validatePlayerAction(state, event.seat, action);
  if (error !== null) return { ok: false, error };
  const match = state.currentMatch!;

  switch (event.type) {
    // Status Ceki dihitung ulang setelah Draw dan Turunkan, supaya sesuai Hand dan Table yang terlihat.
    case 'drew_from_deck':
      return { ok: true, value: { ...state, currentMatch: recalculateActiveCeki(drawFromDeck(match, event.seat), state.seats, rules) } };
    case 'drew_from_discard':
      return { ok: true, value: { ...state, currentMatch: recalculateActiveCeki(drawFromDiscard(match, event.seat, event.target), state.seats, rules) } };
    case 'table_set':
      return { ok: true, value: { ...state, currentMatch: recalculateActiveCeki(setTable(match, event.seat, event.groups), state.seats, rules) } };
    case 'discarded':
      return { ok: true, value: discardCard(state, event, rules) };
    case 'closed':
      return { ok: true, value: closeByFinisher(state, match, event.seat, event.finisher, rules) };
    default:
      return { ok: false, error: 'invalid_event' };
  }
}

function advanceSkippedTurn(state: GameState): EngineResult<GameState> {
  const match = state.currentMatch!;
  const skipped: MatchState = { ...match, pendingTrap: null };
  return { ok: true, value: nextTurn(state, skipped) };
}

export function applyGameEvent(
  state: GameState,
  event: GameEvent,
  rules: Readonly<Rules> = DEFAULT_RULES,
): EngineResult<GameState> {
  if (event.type === 'match_started') return startMatch(state, event, rules);
  if (event.type === 'hand_reordered') {
    const match = state.currentMatch;
    if (state.status !== 'active' || match === null) return { ok: false, error: 'game_not_active' };
    const error = reorderError(match, event.seat, event.order);
    if (error !== null) return { ok: false, error };
    const reordered: MatchState = { ...match, hands: { ...match.hands, [event.seat]: [...event.order] } };
    return { ok: true, value: { ...state, currentMatch: recalculateOrderedCeki(reordered, state.seats, event.seat, rules) } };
  }
  if (event.type === 'game_cancelled') {
    if (state.status !== 'active') return { ok: false, error: 'game_not_active' };
    return { ok: true, value: { ...state, status: 'cancelled' } };
  }
  if (event.type === 'seat_released') {
    if (state.status !== 'active') return { ok: false, error: 'game_not_active' };
    const player = state.seats.find(({ seat }) => seat === event.seat);
    if (!player || player.released) return { ok: false, error: 'invalid_event' };
    return updateSeat(state, event.seat, { released: true });
  }
  if (event.type === 'seat_claimed') {
    if (state.status !== 'active') return { ok: false, error: 'game_not_active' };
    const player = state.seats.find(({ seat }) => seat === event.seat);
    if (!player?.released) return { ok: false, error: 'seat_not_released' };
    if (state.seats.some((candidate) => candidate.seat !== event.seat &&
      (candidate.sessionId === event.sessionId || candidate.playerId === event.playerId))) {
      return { ok: false, error: 'already_seated' };
    }
    return updateSeat(state, event.seat, {
      sessionId: event.sessionId,
      playerId: event.playerId,
      released: false,
    });
  }
  if (event.type === 'turn_skipped') {
    const match = state.currentMatch;
    if (state.status !== 'active' || match === null || match.status !== 'running') {
      return { ok: false, error: 'game_not_active' };
    }
    if (match.turn.phase !== 'draw') return { ok: false, error: 'skip_wrong_phase' };
    if (event.seat !== match.turn.seat) return { ok: false, error: 'not_your_turn' };
    return advanceSkippedTurn(state);
  }

  switch (event.type) {
    case 'drew_from_deck':
      return applyPlayerEvent(state, event, { type: 'draw_deck' }, rules);
    case 'drew_from_discard':
      return applyPlayerEvent(state, event, { type: 'draw_discard', target: event.target }, rules);
    case 'table_set':
      return applyPlayerEvent(state, event, { type: 'table_set', groups: event.groups }, rules);
    case 'discarded':
      return applyPlayerEvent(state, event, { type: 'discard', card: event.card }, rules);
    case 'closed':
      return applyPlayerEvent(state, event, { type: 'close', finisher: event.finisher }, rules);
    default:
      return { ok: false, error: 'invalid_event' };
  }
}

export function canDiscardTarget(
  state: GameState,
  seat: number,
  target: CardId,
): EngineResult<CardId[]> {
  const match = state.currentMatch;
  if (!match) return { ok: false, error: 'game_not_active' };
  const result = validateDiscardTarget({
    initialHand: match.hands[seat] ?? [],
    finalTable: match.table[seat] ?? [],
    discard: match.discard,
    target,
    turnNumber: match.turn.number,
    playerCount: state.seats.length,
    pickupLimit: match.pickupLimit,
    firstPickup: match.pickedFromDiscard[seat] !== true,
  });
  return result.ok ? { ok: true, value: result.cards } : { ok: false, error: result.code };
}
