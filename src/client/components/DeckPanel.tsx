import { id } from '../i18n/id.js';

interface DeckPanelProps {
  count: number;
  canDraw: boolean;
  onDraw: () => void;
}

// Deck bisa diketuk untuk mengambil kartu dari atasnya saat giliran draw.
export function DeckPanel({ count, canDraw, onDraw }: DeckPanelProps) {
  return (
    <section className="game-deck-panel panel" aria-label={id.game.deckLabel}>
      <p className="section-kicker">{id.game.deckEyebrow}</p>
      {canDraw ? (
        <button
          key={`back-${count}`}
          className="game-deck-back game-deck-back--bump game-deck-back--active"
          type="button"
          onClick={onDraw}
          aria-label={id.game.drawDeckButton}
        >
          <span>C</span>
        </button>
      ) : (
        <div key={`back-${count}`} className="game-deck-back game-deck-back--bump" aria-hidden="true"><span>C</span></div>
      )}
      <p key={`count-${count}`} className="game-deck-count">{id.game.deckCount(count)}</p>
    </section>
  );
}
