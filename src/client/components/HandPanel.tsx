import { useRef } from 'react';
import type { KeyboardEvent } from 'react';
import type { CardId } from '../../engine/cards.js';
import { id } from '../i18n/id.js';
import { moveHandCard } from '../hand-order.js';
import { cardLabel, PlayingCard } from './PlayingCard.js';

interface HandPanelProps {
  cards: readonly CardId[];
  selectedCards: readonly CardId[];
  autoSort: boolean;
  onToggleCard: (card: CardId) => void;
  onReorder: (cards: CardId[]) => void;
  onToggleAutoSort: (enabled: boolean) => void;
}

export function HandPanel({ cards, selectedCards, autoSort, onToggleCard, onReorder, onToggleAutoSort }: HandPanelProps) {
  const draggedCard = useRef<CardId | null>(null);
  const suppressClick = useRef(false);

  function handleKeyDown(event: KeyboardEvent<HTMLButtonElement>, card: CardId): void {
    if (autoSort) return;
    if (!event.altKey || (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight')) return;
    const index = cards.indexOf(card);
    const target = cards[index + (event.key === 'ArrowLeft' ? -1 : 1)];
    if (target === undefined) return;
    event.preventDefault();
    onReorder(moveHandCard(cards, card, target, event.key === 'ArrowRight' ? 'after' : 'before'));
  }

  return (
    <section className="game-hand-panel panel" aria-labelledby="game-hand-title">
      <header className="game-panel-heading">
        <div>
          <p className="section-kicker">{id.game.handEyebrow}</p>
          <h2 id="game-hand-title">{id.game.handTitle}</h2>
        </div>
        <div className="game-hand-tools">
          <span className="game-count-badge" aria-live="polite">{id.game.selectedCount(selectedCards.length)}</span>
          <button
            className="game-auto-sort"
            type="button"
            aria-pressed={autoSort}
            onClick={() => onToggleAutoSort(!autoSort)}
          >
            {id.game.autoSortLabel}: {autoSort ? id.game.autoSortOn : id.game.autoSortOff}
          </button>
        </div>
      </header>
      {cards.length === 0 ? (
        <p className="game-empty-hand">{id.game.emptyHand}</p>
      ) : (
        <ol className="game-hand-cards" aria-label={id.game.handLabel}>
          {cards.map((card) => {
            const selected = selectedCards.includes(card);
            return (
              <li key={card}>
                <button
                  className="game-hand-card"
                  type="button"
                  draggable={!autoSort}
                  aria-label={cardLabel(card)}
                  aria-describedby="game-hand-help"
                  aria-keyshortcuts="Alt+ArrowLeft Alt+ArrowRight"
                  aria-pressed={selected}
                  onClick={() => {
                    if (suppressClick.current) {
                      suppressClick.current = false;
                      return;
                    }
                    onToggleCard(card);
                  }}
                  onKeyDown={(event) => handleKeyDown(event, card)}
                  onDragStart={(event) => {
                    draggedCard.current = card;
                    event.dataTransfer.effectAllowed = 'move';
                    event.dataTransfer.setData('text/plain', card);
                  }}
                  onDragOver={(event) => event.preventDefault()}
                  onDrop={(event) => {
                    event.preventDefault();
                    const source = draggedCard.current;
                    if (source === null) return;
                    const bounds = event.currentTarget.getBoundingClientRect();
                    const after = event.clientX > bounds.left + bounds.width / 2;
                    onReorder(moveHandCard(cards, source, card, after ? 'after' : 'before'));
                    suppressClick.current = true;
                    window.setTimeout(() => { suppressClick.current = false; }, 0);
                  }}
                  onDragEnd={() => { draggedCard.current = null; }}
                >
                  <PlayingCard card={card} size="hand" />
                </button>
              </li>
            );
          })}
        </ol>
      )}
      <p className="game-hand-help" id="game-hand-help">{autoSort ? id.game.handHelpAuto : id.game.handHelp}</p>
    </section>
  );
}
