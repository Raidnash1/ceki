import { DEFAULT_RULES, type PlayerCount, type Rules } from '../shared/constants.js';
import type {
  EngineError,
  EngineResult,
  GameEvent,
  GameState,
  MatchState,
} from '../shared/types.js';
import { isCardId, type CardId } from './cards.js';
import { canPartitionHand } from './grouping.js';
import { findCekiCards } from './ceki.js';
import { isSeriActive, classifyCombo } from './combos.js';
import { findJagoPairs, validateDiscardTarget } from './jago.js';
import { finishMatch, recalculateCeki, startMatch, updateSeat } from './game.js';

export type PlayerAction =
  | { type: 'draw_deck' }
  | { type: 'draw_discard'; target: CardId }
  | { type: 'table_set'; groups: CardId[][] }
  | { type: 'discard'; card: CardId };

function currentMatch(state: GameState): MatchState | null {
  return state.currentMatch;
}

function playerCountFor(state: GameState): PlayerCount {
  return state.seats.length as PlayerCount;
}

function tableCards(match: MatchState): CardId[] {
  return Object.values(match.table).flat(2);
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

function validatePlayerAction(state: GameState, seat: number, action: PlayerAction): EngineError | null {
  const match = currentMatch(state);
  if (state.status !== 'active' || match === null || match.status !== 'running') return 'game_not_active';
  if (seat !== match.turn.seat) return 'not_your_turn';

  // Seri boleh diturunkan sebelum Draw. Buang hanya setelah Draw.
  if (action.type === 'table_set') {
    if (match.turn.phase !== 'draw' && match.turn.phase !== 'arrange') return 'wrong_phase';
    return groupSetError(match, seat, action.groups);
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
    });
    return result.ok ? null : result.code;
  }

  if (match.turn.phase !== 'arrange') return 'wrong_phase';

  if (!isCardId(action.card)) return 'invalid_card';
  const hand = match.hands[seat] ?? [];
  if (hand.length === 0) return 'no_card_to_discard';
  if (!hand.includes(action.card)) return 'card_not_in_hand';
  if (match.turn.take !== null) {
    const locked = match.pending?.seat === seat && match.pending.groups.some((group) =>
      group.includes(match.turn.take!.target) && match.turn.take!.pairs.some(([first, second]) =>
        group.includes(first) && group.includes(second)));
    if (!locked) return 'lock_violated';
  }
  return null;
}


export function createPlayerEvent(
  state: GameState,
  seat: number,
  action: PlayerAction,
  at: string,
): EngineResult<GameEvent> {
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
  const completions = findJagoPairs(turnStartHand(match, seat), target);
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

function hasDiscardTarget(match: MatchState, seat: number, state: GameState): boolean {
  const hand = match.hands[seat] ?? [];
  return match.discard.some((target) => validateDiscardTarget({
    initialHand: hand,
    finalTable: match.table[seat] ?? [],
    discard: match.discard,
    target,
    turnNumber: match.turn.number,
    playerCount: state.seats.length,
  }).ok);
}

function endDeckEmpty(state: GameState, match: MatchState, rules: Readonly<Rules>): GameState {
  const ended: MatchState = {
    ...match,
    status: 'ended',
    endReason: 'deck_empty',
    endSeat: match.turn.seat,
    finisher: null,
    pendingTrap: null,
  };
  return finishMatch({ ...state, currentMatch: ended }, ended, rules);
}

function nextTurn(state: GameState, match: MatchState, rules: Readonly<Rules>): GameState {
  const nextSeat = (match.turn.seat + 1) % state.seats.length;
  const nextMatch: MatchState = {
    ...match,
    turn: { number: match.turn.number + 1, seat: nextSeat, phase: 'draw', take: null },
  };
  if (nextMatch.deck.length === 0 && !hasDiscardTarget(nextMatch, nextSeat, state)) {
    return endDeckEmpty(state, nextMatch, rules);
  }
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
  const base: MatchState = {
    ...match,
    discard: [...match.discard, event.card],
    hands,
    table: tables,
    pending: null,
    pendingTrap: null,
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
  if (canPartitionHand(hands[seat]!, seriActive)) {
    const ended: MatchState = {
      ...updated,
      status: 'ended',
      endReason: 'ceki',
      endSeat: seat,
      finisher: event.card,
    };
    return finishMatch({ ...state, currentMatch: ended }, ended, rules);
  }

  const nextSeat = (seat + 1) % state.seats.length;
  const allTable = tableCards(updated);
  const nextHand = updated.hands[nextSeat] ?? [];
  const nextCekiCards = findCekiCards(nextHand, updated.table[nextSeat] ?? [], allTable);
  const pendingTrap = nextCekiCards.includes(event.card)
    ? { makerSeat: seat, card: event.card, cekiSeat: nextSeat }
    : null;
  const withTrap: MatchState = { ...updated, pendingTrap };
  return nextTurn(state, withTrap, rules);
}

type PlayerGameEvent = Extract<GameEvent, { type: 'drew_from_deck' | 'drew_from_discard' | 'table_set' | 'discarded' }>;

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
    case 'drew_from_deck':
      return { ok: true, value: { ...state, currentMatch: drawFromDeck(match, event.seat) } };
    case 'drew_from_discard':
      return { ok: true, value: { ...state, currentMatch: drawFromDiscard(match, event.seat, event.target) } };
    case 'table_set':
      return { ok: true, value: { ...state, currentMatch: setTable(match, event.seat, event.groups) } };
    case 'discarded':
      return { ok: true, value: discardCard(state, event, rules) };
    default:
      return { ok: false, error: 'invalid_event' };
  }
}

function advanceSkippedTurn(state: GameState, rules: Readonly<Rules>): EngineResult<GameState> {
  const match = state.currentMatch!;
  const skipped: MatchState = { ...match, pendingTrap: null };
  return { ok: true, value: nextTurn(state, skipped, rules) };
}

export function applyGameEvent(
  state: GameState,
  event: GameEvent,
  rules: Readonly<Rules> = DEFAULT_RULES,
): EngineResult<GameState> {
  if (event.type === 'match_started') return startMatch(state, event, rules);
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
    return advanceSkippedTurn(state, rules);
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
  });
  return result.ok ? { ok: true, value: result.cards } : { ok: false, error: result.code };
}
