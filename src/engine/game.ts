import { DEFAULT_RULES, type PlayerCount, type Rules } from '../shared/constants.js';
import type {
  EngineResult,
  GameEvent,
  GamePlayer,
  GameState,
  MatchScore,
  MatchState,
  MatchResult,
  SeatState,
} from '../shared/types.js';
import { acceptableDecks, DEFAULT_JOKER_LITERALS, isCardId, jokerRankOf, type CardId, type CardRank } from './cards.js';
import { canCekiByDiscard } from './ceki.js';
import { scoreMatch } from './scoring.js';

function emptySeatMap<T>(seats: readonly SeatState[], value: T): Record<number, T> {
  return Object.fromEntries(seats.map(({ seat }) => [seat, value])) as Record<number, T>;
}

export function createInitialGameState(
  players: readonly GamePlayer[],
  rules: Readonly<Rules> = DEFAULT_RULES,
): EngineResult<GameState> {
  if (
    players.length < rules.minPlayers ||
    players.length > rules.maxPlayers ||
    rules.handLimit[players.length as PlayerCount] === undefined
  ) {
    return { ok: false, error: 'bad_player_count' };
  }

  const seats = [...players].sort((left, right) => left.seat - right.seat);
  const ids = new Set<string>();
  const sessions = new Set<string>();
  for (const [index, player] of seats.entries()) {
    if (
      player.seat !== index ||
      !player.playerId ||
      !player.sessionId ||
      ids.has(player.playerId) ||
      sessions.has(player.sessionId)
    ) {
      return { ok: false, error: 'invalid_game' };
    }
    ids.add(player.playerId);
    sessions.add(player.sessionId);
  }

  const stateSeats: SeatState[] = seats.map((player) => ({ ...player, released: false }));
  return {
    ok: true,
    value: {
      status: 'active',
      seats: stateSeats,
      matches: [],
      currentMatch: null,
      totals: emptySeatMap(stateSeats, 0),
      reachedAt: emptySeatMap(stateSeats, 0),
      totalsPrev: emptySeatMap(stateSeats, 0),
      overtaken: [],
      winnerSeat: null,
    },
  };
}

function playerCountFor(state: GameState): PlayerCount {
  return state.seats.length as PlayerCount;
}

function above(state: Pick<GameState, 'totals' | 'reachedAt' | 'totalsPrev'>, first: number, second: number): boolean {
  if (state.totals[first] !== state.totals[second]) {
    return (state.totals[first] ?? 0) > (state.totals[second] ?? 0);
  }
  if (state.reachedAt[first] !== state.reachedAt[second]) {
    return (state.reachedAt[first] ?? 0) < (state.reachedAt[second] ?? 0);
  }
  if (state.totalsPrev[first] !== state.totalsPrev[second]) {
    return (state.totalsPrev[first] ?? 0) > (state.totalsPrev[second] ?? 0);
  }
  return false;
}

export function rankedSeats(state: Pick<GameState, 'totals' | 'reachedAt' | 'totalsPrev'> & {
  seats: readonly Pick<SeatState, 'seat'>[];
}): number[] {
  return state.seats
    .map(({ seat }) => seat)
    .sort((left, right) => {
      if (state.totals[left] !== state.totals[right]) {
        return (state.totals[right] ?? 0) - (state.totals[left] ?? 0);
      }
      if (state.reachedAt[left] !== state.reachedAt[right]) {
        return (state.reachedAt[left] ?? 0) - (state.reachedAt[right] ?? 0);
      }
      if (state.totalsPrev[left] !== state.totalsPrev[right]) {
        return (state.totalsPrev[right] ?? 0) - (state.totalsPrev[left] ?? 0);
      }
      return left - right;
    });
}

export function nextStarterSeat(state: GameState): number {
  return rankedSeats(state)[0] ?? 0;
}

function validFullDeck(deck: readonly string[], jokers: boolean, jokerRank: CardRank): boolean {
  return acceptableDecks(jokers, jokerRank).some((canonical) => deck.length === canonical.length &&
    new Set(deck).size === canonical.length &&
    deck.every(isCardId) &&
    canonical.every((card) => deck.includes(card)));
}

function createMatch(
  state: GameState,
  event: Extract<GameEvent, { type: 'match_started' }>,
  rules: Readonly<Rules>,
): EngineResult<MatchState> {
  if (state.status !== 'active') return { ok: false, error: 'game_not_active' };
  const jokerLiterals = rules.jokers && event.jokerLiterals !== undefined ? event.jokerLiterals : DEFAULT_JOKER_LITERALS;
  if (!validFullDeck(event.deck, rules.jokers, jokerRankOf(jokerLiterals))) return { ok: false, error: 'invalid_deck' };

  const expectedIndex = state.currentMatch === null ? 1 : state.currentMatch.matchIndex + 1;
  const expectedStarter = state.currentMatch === null ? 0 : nextStarterSeat(state);
  if (state.currentMatch !== null && state.currentMatch.status !== 'ended') {
    return { ok: false, error: 'match_not_ended' };
  }
  if (event.matchIndex !== expectedIndex) return { ok: false, error: 'bad_match_index' };
  if (event.starterSeat !== expectedStarter) return { ok: false, error: 'bad_starter' };

  const playerCount = playerCountFor(state);
  const handLimit = rules.handLimit[playerCount];
  const hands: Record<number, CardId[]> = {};
  const table: Record<number, CardId[][]> = {};
  const ceki: Record<number, boolean> = {};
  for (const { seat } of state.seats) {
    hands[seat] = event.deck.slice(seat * handLimit, (seat + 1) * handLimit);
    table[seat] = [];
    ceki[seat] = false;
  }

  const match: MatchState = {
    matchIndex: event.matchIndex,
    deck: event.deck.slice(state.seats.length * handLimit),
    discard: [],
    hands,
    table,
    pending: null,
    turn: { number: 1, seat: event.starterSeat, phase: 'draw', take: null },
    status: 'running',
    endReason: null,
    endSeat: null,
    finisher: null,
    traps: [],
    ceki,
    pendingTrap: null,
    pickupLimit: rules.discardPickupLimit?.[playerCount] ?? null,
    jokerDiscards: Object.fromEntries(state.seats.map(({ seat }) => [seat, 0])),
    jokerLiterals,
    pickedFromDiscard: Object.fromEntries(state.seats.map(({ seat }) => [seat, false])),
  };
  return { ok: true, value: recalculateCeki(match, state.seats) };
}

export function recalculateCeki(
  match: MatchState,
  seats: readonly SeatState[],
): MatchState {
  const ceki: Record<number, boolean> = {};
  for (const { seat } of seats) {
    ceki[seat] = canCekiByDiscard(match.hands[seat] ?? [], match.table[seat] ?? []);
  }
  return { ...match, ceki };
}

// Dipakai saat Draw dan Turunkan: hanya pemain yang sedang giliran yang dihitung ulang (susunan sementara ikut),
// supaya tidak berat. Pemain lain dihitung ulang setelah Buang.
export function recalculateActiveCeki(
  match: MatchState,
  seats: readonly SeatState[],
  rules: Readonly<Rules> = DEFAULT_RULES,
): MatchState {
  const seat = match.turn.seat;
  const hand = match.hands[seat] ?? [];
  // Hand di atas batas + 1 tidak mungkin Ceki menang (pasti Explosion). Lewati perhitungan yang berat.
  if (hand.length > rules.handLimit[seats.length as PlayerCount] + 1) {
    return { ...match, ceki: { ...match.ceki, [seat]: false } };
  }
  const working = [...(match.table[seat] ?? []), ...(match.pending?.seat === seat ? match.pending.groups : [])];
  // Tinggal satu kartu dan sisanya sudah diturunkan: pemain sudah bisa Tutup, jadi berstatus Ceki.
  const readyToClose = hand.length === 1 && match.pending?.seat === seat;
  const isCeki = readyToClose || canCekiByDiscard(hand, working);
  return { ...match, ceki: { ...match.ceki, [seat]: isCeki } };
}

// Urutan Hand berubah (boleh kapan saja): status Ceki pemain itu dihitung ulang dari urutan yang baru.
export function recalculateOrderedCeki(
  match: MatchState,
  seats: readonly SeatState[],
  seat: number,
  rules: Readonly<Rules> = DEFAULT_RULES,
): MatchState {
  if (match.turn.seat === seat) return recalculateActiveCeki(match, seats, rules);
  const isCeki = canCekiByDiscard(match.hands[seat] ?? [], match.table[seat] ?? []);
  return { ...match, ceki: { ...match.ceki, [seat]: isCeki } };
}

export function startMatch(
  state: GameState,
  event: Extract<GameEvent, { type: 'match_started' }>,
  rules: Readonly<Rules> = DEFAULT_RULES,
): EngineResult<GameState> {
  const result = createMatch(state, event, rules);
  if (!result.ok) return result;
  return { ok: true, value: { ...state, currentMatch: result.value } };
}

export type RankingUpdate = Pick<
  GameState,
  'status' | 'totals' | 'reachedAt' | 'totalsPrev' | 'overtaken' | 'winnerSeat'
>;

export function applyMatchScores(
  state: GameState,
  matchIndex: number,
  scores: readonly MatchScore[],
  rules: Readonly<Rules> = DEFAULT_RULES,
): RankingUpdate {
  const deltas = Object.fromEntries(scores.map(({ seat, total }) => [seat, total]));
  const totalsWithoutReset = { ...state.totals };
  const reachedAtWithoutReset = { ...state.reachedAt };
  const totalsPrev = { ...state.totals };

  for (const { seat } of state.seats) {
    const delta = deltas[seat] ?? 0;
    totalsWithoutReset[seat] = (state.totals[seat] ?? 0) + delta;
    if (delta !== 0) reachedAtWithoutReset[seat] = matchIndex;
  }

  const rankingWithoutReset = {
    totals: totalsWithoutReset,
    reachedAt: reachedAtWithoutReset,
    totalsPrev,
  };
  const overtaken = state.seats
    .map(({ seat }) => seat)
    .filter((loser) => {
      if ((totalsWithoutReset[loser] ?? 0) <= 0) return false;
      return state.seats.some(({ seat: winner }) =>
        winner !== loser &&
        above(state, loser, winner) &&
        above(rankingWithoutReset, winner, loser) &&
        (deltas[winner] ?? 0) > 0);
    });

  const totals = { ...totalsWithoutReset };
  const reachedAt = { ...reachedAtWithoutReset };
  for (const seat of overtaken) {
    totals[seat] = 0;
    reachedAt[seat] = matchIndex;
  }

  const rankedState = { ...state, totals, reachedAt, totalsPrev };
  const highestTotal = Math.max(...state.seats.map(({ seat }) => totals[seat] ?? 0));
  const winnerSeat = highestTotal >= rules.targetScore ? (rankedSeats(rankedState)[0] ?? null) : null;
  return {
    status: winnerSeat === null ? 'active' : 'finished',
    totals,
    reachedAt,
    totalsPrev,
    overtaken,
    winnerSeat,
  };
}

export function finishMatch(
  state: GameState,
  match: MatchState,
  rules: Readonly<Rules> = DEFAULT_RULES,
): GameState {
  const scores = scoreMatch(match, state.seats, rules);
  const ranking = applyMatchScores(state, match.matchIndex, scores, rules);
  const result: MatchResult = {
    matchIndex: match.matchIndex,
    endReason: match.endReason ?? 'deck_empty',
    endSeat: match.endSeat ?? 0,
    finisher: match.finisher,
    scores,
    overtaken: ranking.overtaken,
  };

  return {
    ...state,
    ...ranking,
    currentMatch: match,
    matches: [...state.matches, result],
  };
}

export function updateSeat(state: GameState, seat: number, update: Partial<SeatState>): EngineResult<GameState> {
  if (!state.seats.some((candidate) => candidate.seat === seat)) return { ok: false, error: 'invalid_event' };
  return {
    ok: true,
    value: {
      ...state,
      seats: state.seats.map((candidate) => candidate.seat === seat ? { ...candidate, ...update } : candidate),
    },
  };
}
