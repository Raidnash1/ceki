import type {
  GameState,
  GameView,
  LobbyPlayerState,
  LobbyView,
  PublicLobbyPlayerView,
  PublicSeatView,
} from '../shared/types.js';
import { buildDeck, type CardId } from './cards.js';
import { closeOptions } from './match.js';
import type { MatchState } from '../shared/types.js';

export interface GameViewInput {
  state: GameState;
  sessionId: string;
  hostSessionId: string | null;
  connectedSessionIds?: ReadonlySet<string>;
}

export interface LobbyViewInput {
  lobbyPlayers: readonly LobbyPlayerState[];
  sessionId: string;
  hostSessionId: string | null;
  notice?: 'kicked' | null;
}

function closeFields(match: MatchState, seat: number): { closeFinishers: CardId[] } {
  return { closeFinishers: closeOptions(match, seat) };
}

const CARD_ORDER = new Map(buildDeck(true).map((card, index) => [card, index]));

export function buildView(input: GameViewInput): GameView;
export function buildView(input: LobbyViewInput): LobbyView;
export function buildView(input: GameViewInput | LobbyViewInput): GameView | LobbyView {
  if (!('state' in input)) {
    const players: PublicLobbyPlayerView[] = input.lobbyPlayers.map(({ playerId, name, ready, connected }) => ({
      playerId,
      name,
      ready,
      connected,
    }));
    const ownPlayer = input.lobbyPlayers.find(({ sessionId }) => sessionId === input.sessionId);
    return {
      phase: 'lobby',
      viewer: {
        seat: null,
        playerId: ownPlayer?.playerId ?? null,
        isHost: input.sessionId === input.hostSessionId,
      },
      players,
      notice: input.notice ?? null,
    };
  }

  const { state, sessionId, hostSessionId, connectedSessionIds = new Set<string>() } = input;
  const ownSeat = state.seats.find((seat) => seat.sessionId === sessionId && !seat.released) ?? null;
  const match = state.currentMatch;
  const publicPlayers: PublicSeatView[] = state.seats.map((seat) => {
    const showHand = match !== null && (match.status === 'ended' || seat.seat === ownSeat?.seat);
    const pending = match?.pending?.seat === seat.seat ? match.pending.groups : [];
    const hand = match?.hands[seat.seat] ?? [];

    return {
      seat: seat.seat,
      playerId: seat.playerId,
      name: seat.name,
      released: seat.released,
      connected: !seat.released && connectedSessionIds.has(seat.sessionId),
      handCount: hand.length,
      ...(showHand ? { hand: [...hand].sort((left, right) => CARD_ORDER.get(left)! - CARD_ORDER.get(right)!) } : {}),
      table: match?.table[seat.seat]?.map((group) => [...group]) ?? [],
      pending: pending.map((group) => [...group]),
      ceki: match?.ceki[seat.seat] ?? false,
      ...(match !== null && showHand && seat.seat === ownSeat?.seat ? closeFields(match, seat.seat) : {}),
    };
  });

  const currentResult = match === null
    ? null
    : state.matches.find((result) => result.matchIndex === match.matchIndex) ?? null;

  return {
    phase: 'in_game',
    viewer: {
      seat: ownSeat?.seat ?? null,
      playerId: ownSeat?.playerId ?? null,
      isHost: sessionId === hostSessionId,
    },
    status: state.status,
    players: publicPlayers,
    match: match === null ? null : {
      matchIndex: match.matchIndex,
      status: match.status,
      endReason: match.endReason,
      endSeat: match.endSeat,
      finisher: match.finisher,
      deckCount: match.deck.length,
      discard: [...match.discard],
      jokerLiterals: match.jokerLiterals,
      turn: {
        number: match.turn.number,
        seat: match.turn.seat,
        phase: match.turn.phase,
      },
      scores: currentResult?.scores ?? null,
    },
    totals: { ...state.totals },
    reachedAt: { ...state.reachedAt },
    totalsPrev: { ...state.totalsPrev },
    overtaken: [...state.overtaken],
    winnerSeat: state.winnerSeat,
  };
}
