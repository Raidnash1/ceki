import { useEffect, useRef, useState } from 'react';
import type { CSSProperties, KeyboardEvent } from 'react';
import type { CardId } from '../../engine/cards.js';
import { id } from '../i18n/id.js';
import { moveHandCard } from '../hand-order.js';
import { COMBO_COLORS } from '../combo-colors.js';
import { cardLabel, PlayingCard } from './PlayingCard.js';

// Ketuk sekali = pilih, ketuk dua kali = menu aksi, tahan = pindahkan kartu.
const LONG_PRESS_MS = 450;
const DOUBLE_TAP_MS = 300;

interface HandPanelProps {
  cards: readonly CardId[];
  selectedCards: readonly CardId[];
  autoSort: boolean;
  onToggleCard: (card: CardId) => void;
  onOpenCardMenu: (card: CardId) => void;
  onReorder: (cards: CardId[]) => void;
  onToggleAutoSort: (enabled: boolean) => void;
  // Nomor combo tiap kartu yang sudah jadi combo (lihat combo-colors.ts).
  comboColors: ReadonlyMap<CardId, number>;
  canLayDown: boolean;
  onLayDown: () => void;
}

export function HandPanel({
  cards,
  selectedCards,
  autoSort,
  onToggleCard,
  onOpenCardMenu,
  onReorder,
  onToggleAutoSort,
  comboColors,
  canLayDown,
  onLayDown,
}: HandPanelProps) {
  const draggedCard = useRef<CardId | null>(null);
  const suppressClick = useRef(false);
  const pressTimer = useRef<number | null>(null);
  const pendingTap = useRef<{ card: CardId; timer: number } | null>(null);
  // Kartu yang sedang dipindah (setelah tahan); ketuk kartu lain untuk menaruhnya di sana.
  const [movingCard, setMovingCard] = useState<CardId | null>(null);

  useEffect(() => () => {
    if (pressTimer.current !== null) window.clearTimeout(pressTimer.current);
    if (pendingTap.current !== null) window.clearTimeout(pendingTap.current.timer);
  }, []);

  function handleKeyDown(event: KeyboardEvent<HTMLButtonElement>, card: CardId): void {
    if (autoSort) return;
    if (!event.altKey || (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight')) return;
    const index = cards.indexOf(card);
    const target = cards[index + (event.key === 'ArrowLeft' ? -1 : 1)];
    if (target === undefined) return;
    event.preventDefault();
    onReorder(moveHandCard(cards, card, target, event.key === 'ArrowRight' ? 'after' : 'before'));
  }

  function startPress(card: CardId): void {
    suppressClick.current = false;
    if (autoSort) return;
    if (pressTimer.current !== null) window.clearTimeout(pressTimer.current);
    pressTimer.current = window.setTimeout(() => {
      pressTimer.current = null;
      suppressClick.current = true;
      setMovingCard(card);
    }, LONG_PRESS_MS);
  }

  function endPress(): void {
    if (pressTimer.current !== null) {
      window.clearTimeout(pressTimer.current);
      pressTimer.current = null;
    }
  }

  function handleTap(card: CardId): void {
    if (movingCard !== null) {
      if (movingCard !== card) onReorder(moveHandCard(cards, movingCard, card, 'before'));
      setMovingCard(null);
      return;
    }
    const pending = pendingTap.current;
    if (pending !== null) {
      window.clearTimeout(pending.timer);
      pendingTap.current = null;
      if (pending.card === card) {
        onOpenCardMenu(card);
        return;
      }
    }
    // Tunggu sebentar: jika ada ketukan kedua pada kartu yang sama, yang dibuka adalah menunya.
    const timer = window.setTimeout(() => {
      pendingTap.current = null;
      onToggleCard(card);
    }, DOUBLE_TAP_MS);
    pendingTap.current = { card, timer };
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
            const combo = comboColors.get(card);
            const comboStyle = combo === undefined
              ? undefined
              : ({ '--combo-color': COMBO_COLORS[combo % COMBO_COLORS.length] } as CSSProperties);
            const classes = ['game-hand-card'];
            if (combo !== undefined) classes.push('game-hand-card--combo');
            if (movingCard === card) classes.push('game-hand-card--moving');
            return (
              <li key={card}>
                <button
                  className={classes.join(' ')}
                  style={comboStyle}
                  type="button"
                  draggable={!autoSort}
                  aria-label={cardLabel(card)}
                  aria-describedby="game-hand-help"
                  aria-keyshortcuts="Alt+ArrowLeft Alt+ArrowRight"
                  aria-pressed={selected}
                  onPointerDown={() => startPress(card)}
                  onPointerUp={endPress}
                  onPointerLeave={endPress}
                  onPointerCancel={endPress}
                  onContextMenu={(event) => event.preventDefault()}
                  onClick={() => {
                    if (suppressClick.current) {
                      suppressClick.current = false;
                      return;
                    }
                    handleTap(card);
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
      {selectedCards.length > 1 && (
        <div className="game-hand-laydown">
          <button className="button button--secondary" type="button" disabled={!canLayDown} onClick={onLayDown}>
            {id.game.layDownButton}
          </button>
        </div>
      )}
      <p className="game-hand-help" id="game-hand-help">
        {movingCard !== null ? id.game.moveCardHint : autoSort ? id.game.handHelpAuto : id.game.handHelp}
      </p>
      <p className="game-hand-gesture">{id.game.handGestureHint}</p>
    </section>
  );
}
