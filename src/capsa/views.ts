import type { CardId } from '../engine/cards.js';
import type { CapsaView } from '../shared/types.js';
import type { CapsaState } from './types.js';

export interface CapsaViewInput {
  state: CapsaState;
  sessionId: string;
  hostSessionId: string | null;
  connectedSessionIds?: ReadonlySet<string>;
}

// Tampilan untuk satu pemain. Tangan hanya dikirim ke pemiliknya; tangan pemain lain cukup jumlahnya.
export function buildCapsaView({ state, sessionId, hostSessionId, connectedSessionIds = new Set<string>() }: CapsaViewInput): CapsaView {
  const own = state.seats.find((seat) => seat.sessionId === sessionId) ?? null;
  const match = state.match;
  const finishedRank = (seat: number): number | null => {
    if (match === null) return null;
    const index = match.finished.indexOf(seat);
    return index === -1 ? null : index + 1;
  };

  return {
    phase: 'in_game',
    variant: 'capsa',
    viewer: { seat: own?.seat ?? null, playerId: own?.playerId ?? null, isHost: sessionId === hostSessionId },
    status: state.status,
    players: state.seats.map((seat) => ({
      seat: seat.seat,
      playerId: seat.playerId,
      name: seat.name,
      connected: connectedSessionIds.has(seat.sessionId),
      handCount: match?.hands[seat.seat]?.length ?? 0,
      finishedRank: finishedRank(seat.seat),
      total: state.totals[seat.seat] ?? 0,
      skipNext: match?.skip.includes(seat.seat) ?? false,
      isTurn: match !== null && match.status === 'running' && match.turn === seat.seat,
    })),
    hand: own !== null && match !== null ? [...(match.hands[own.seat] ?? [])] as CardId[] : [],
    match: match === null ? null : {
      index: match.index,
      status: match.status,
      endReason: match.endReason,
      bomb: match.bomb,
      starter: match.starter,
      turn: match.turn,
      table: match.table === null ? null : {
        seat: match.table.seat,
        cards: [...match.table.play.cards],
        kind: match.table.play.kind,
        banting: match.table.banting,
      },
      counter: match.counter,
      log: match.log.slice(-40),
    },
    matches: state.matches.map((result) => ({ ...result, order: [...result.order], points: { ...result.points } })),
  };
}
