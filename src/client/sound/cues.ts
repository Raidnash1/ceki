import type { GameView, ServerView } from '../../shared/types.js';

export type SoundCue = 'your_turn' | 'ceki' | 'idle' | 'pass' | 'banting' | 'bomb';

// Setelah sekian lama giliran tidak ada tindakan, pemain diingatkan dengan suara.
export const IDLE_REMINDER_MS = 30_000;

// Decides which sounds to play for the change from one server view to the next.
// A first view (page load, refresh, reconnect with no earlier view) never plays a sound.
export function soundCues(previous: ServerView | null, next: ServerView): SoundCue[] {
  if (previous === null || previous.phase !== 'in_game' || next.phase !== 'in_game') return [];
  // Capsa Banting belum punya suara sendiri.
  if ('variant' in previous || 'variant' in next) return [];
  const cues: SoundCue[] = [];
  const nextMatch = next.match;
  const seat = next.viewer.seat;

  if (nextMatch !== null && nextMatch.status === 'running' && seat !== null && nextMatch.turn.seat === seat) {
    const previousMatch = previous.match;
    const turnChanged = previousMatch === null
      || previousMatch.matchIndex !== nextMatch.matchIndex
      || previousMatch.turn.number !== nextMatch.turn.number
      || previousMatch.turn.seat !== nextMatch.turn.seat;
    if (turnChanged) cues.push('your_turn');
  }

  if (nextMatch !== null && previous.match !== null && previous.match.matchIndex === nextMatch.matchIndex) {
    const newlyCeki = next.players.some((player) => {
      const before = previousSeat(previous, player.seat);
      return player.ceki && before !== undefined && !before.ceki;
    });
    if (newlyCeki) cues.push('ceki');
  }

  return cues;
}

function previousSeat(view: GameView, seat: number) {
  return view.players.find((player) => player.seat === seat);
}
