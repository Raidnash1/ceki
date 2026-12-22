import { id } from '../i18n/id.js';
import { PlayingCard } from './PlayingCard.js';
import { JOKER_IDS, type JokerLiterals } from '../../engine/cards.js';
import { JokerLiteralsContext } from '../joker-literals.js';

// Pemberitahuan di awal tiap match mode sulit: joker mewakili kartu acak, dan kartu itu ditampilkan.
export function JokerNotice({ literals, onClose }: { literals: JokerLiterals; onClose: () => void }) {
  return (
    <div className="joker-notice-backdrop" role="presentation">
      <section className="joker-notice panel" role="dialog" aria-modal="true" aria-labelledby="joker-notice-title">
        <p className="section-kicker">{id.game.jokerLabel}</p>
        <h2 id="joker-notice-title">{id.game.jokerNoticeTitle}</h2>
        <p>{id.game.jokerNoticeBody}</p>
        <JokerLiteralsContext.Provider value={literals}>
          <div className="joker-notice-cards">
            {JOKER_IDS.map((joker) => (
              <PlayingCard key={joker} card={joker} size="hand" />
            ))}
          </div>
        </JokerLiteralsContext.Provider>
        <button className="button button--primary" type="button" onClick={onClose}>
          {id.game.jokerNoticeAck}
        </button>
      </section>
    </div>
  );
}
