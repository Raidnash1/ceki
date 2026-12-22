import { useEffect } from 'react';
import type { CardId } from '../../engine/cards.js';
import { id } from '../i18n/id.js';
import { cardLabel, PlayingCard } from './PlayingCard.js';
import type { GameActionKey } from './GameActions.js';

interface CardMenuProps {
  card: CardId;
  selected: boolean;
  canDiscard: boolean;
  canClose: boolean;
  canLayDown: boolean;
  busy: boolean;
  onToggle: () => void;
  onAction: (action: GameActionKey) => void;
  onClose: () => void;
}

// Popup aksi saat satu kartu di tangan diklik. Aksi memakai aturan yang sama dengan panel aksi.
export function CardMenu({ card, selected, canDiscard, canClose, canLayDown, busy, onToggle, onAction, onClose }: CardMenuProps) {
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
      <div className="card-menu" role="dialog" aria-modal="true" aria-label={id.game.cardMenuLabel}>
        <div className="card-menu-card">
          <PlayingCard card={card} size="hand" />
          <p className="card-menu-name">{cardLabel(card)}</p>
        </div>
        <div className="card-menu-actions">
          <button className="button button--secondary" type="button" disabled={busy} onClick={onToggle}>
            {selected ? id.game.cardMenuDeselect : id.game.cardMenuSelect}
          </button>
          <button className="button button--quiet" type="button" disabled={!canDiscard || busy} onClick={() => onAction('discard')}>
            {id.game.cardMenuDiscard}
          </button>
          <button className="button button--primary" type="button" disabled={!canClose || busy} onClick={() => onAction('close')}>
            {id.game.cardMenuClose}
          </button>
          <button className="button button--secondary" type="button" disabled={!canLayDown || busy} onClick={() => onAction('lay-down')}>
            {id.game.cardMenuLayDown}
          </button>
          <button className="button button--quiet" type="button" onClick={onClose}>
            {id.game.cardMenuCancel}
          </button>
        </div>
      </div>
    </>
  );
}
