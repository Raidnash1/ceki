import { id } from '../i18n/id.js';

export function DeckPanel({ count }: { count: number }) {
  return (
    <section className="game-deck-panel panel" aria-label={id.game.deckLabel}>
      <p className="section-kicker">{id.game.deckEyebrow}</p>
      <div key={`back-${count}`} className="game-deck-back game-deck-back--bump" aria-hidden="true"><span>C</span></div>
      <p key={`count-${count}`} className="game-deck-count">{id.game.deckCount(count)}</p>
    </section>
  );
}
