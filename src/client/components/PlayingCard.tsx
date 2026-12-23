import { useContext } from 'react';
import { getCardDetails, isJokerCard, type CardId, type CardSuit } from '../../engine/cards.js';
import { JokerLiteralsContext } from '../joker-literals.js';
import { id } from '../i18n/id.js';

const suitSymbols: Record<CardSuit, string> = {
  s: '♠',
  h: '♥',
  d: '♦',
  c: '♣',
};

export function cardLabel(card: CardId): string {
  if (isJokerCard(card)) return id.game.jokerLabel;
  const details = getCardDetails(card);
  if (details === null) throw new TypeError('Card id must be canonical.');
  return id.game.cardLabel(details.rank, id.game.suitNames[details.suit]);
}

interface PlayingCardProps {
  card: CardId;
  size: 'hand' | 'table' | 'discard';
}

export function PlayingCard({ card, size }: PlayingCardProps) {
  // Joker tampil persis seperti kartu angka yang digantikannya (tidak ada kartu asli angka itu di deck).
  const jokerLiterals = useContext(JokerLiteralsContext);
  const details = getCardDetails(isJokerCard(card) ? jokerLiterals[card] : card);
  if (details === null) throw new TypeError('Card id must be canonical.');
  const symbol = suitSymbols[details.suit];
  const color = details.suit === 'h' || details.suit === 'd' ? 'red' : 'black';

  return (
    <span className={`playing-card-face playing-card-face--${size} playing-card-face--${color}`} aria-hidden="true">
      <span className="playing-card-corner">
        <span className="playing-card-rank">{details.rank}</span>
        <span className="playing-card-suit">{symbol}</span>
      </span>
      <span className="playing-card-center">{symbol}</span>
    </span>
  );
}
