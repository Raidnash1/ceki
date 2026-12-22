import { useEffect } from 'react';
import type { CardId } from '../../engine/cards.js';
import { id } from '../i18n/id.js';
import { cardLabel, PlayingCard } from './PlayingCard.js';

export interface ChoiceItem {
  label: string;
  disabled: boolean;
  onSelect: () => void;
}

interface ChoiceSheetProps {
  title: string;
  card: CardId | null;
  items: readonly ChoiceItem[];
  onClose: () => void;
}

// Popup pilihan bawah untuk ketukan dua kali pada kartu di meja, buangan, atau deck.
export function ChoiceSheet({ title, card, items, onClose }: ChoiceSheetProps) {
  useEffect(() => {
    function handleKey(event: KeyboardEvent): void {
      if (event.key === 'Escape') onClose();
    }
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [onClose]);

  return (
    <>
      <div className="card-menu-backdrop" aria-hidden="true" onClick={onClose} />
      <div className="card-menu" role="dialog" aria-modal="true" aria-label={title}>
        {card !== null && (
          <div className="card-menu-card">
            <PlayingCard card={card} size="hand" />
            <p className="card-menu-name">{cardLabel(card)}</p>
          </div>
        )}
        {card === null && <p className="card-menu-name">{title}</p>}
        <div className="card-menu-actions">
          {items.map((item) => (
            <button
              key={item.label}
              className="button button--primary"
              type="button"
              disabled={item.disabled}
              onClick={item.onSelect}
            >
              {item.label}
            </button>
          ))}
          <button className="button button--quiet" type="button" onClick={onClose}>
            {id.game.cardMenuCancel}
          </button>
        </div>
      </div>
    </>
  );
}
