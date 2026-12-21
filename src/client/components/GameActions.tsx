import type { CardId } from '../../engine/cards.js';
import { id } from '../i18n/id.js';
import { cardLabel } from './PlayingCard.js';

export type GameActionKey = 'draw-deck' | 'draw-discard' | 'lay-down' | 'take-back' | 'discard' | 'close' | 'ceki';

export interface GameActionError {
  action: GameActionKey;
  message: string;
}

interface GameActionsProps {
  canDraw: boolean;
  canDrawDiscard: boolean;
  canLayDown: boolean;
  canTakeBack: boolean;
  canDiscard: boolean;
  canClose: boolean;
  canCeki: boolean;
  busy: boolean;
  discardTarget: CardId | null;
  actionError: GameActionError | null;
  onAction: (action: GameActionKey) => void;
}

export function GameActions({
  canDraw,
  canDrawDiscard,
  canLayDown,
  canTakeBack,
  canDiscard,
  canClose,
  canCeki,
  busy,
  discardTarget,
  actionError,
  onAction,
}: GameActionsProps) {
  function actionMessage(action: GameActionKey) {
    if (actionError?.action !== action) return null;
    return <p className="inline-error" role="alert">{actionError.message}</p>;
  }

  return (
    <section className="game-actions-panel panel" aria-labelledby="game-actions-title">
      <header className="game-panel-heading">
        <div>
          <p className="section-kicker">{id.game.actionsEyebrow}</p>
          <h2 id="game-actions-title">{id.game.actionsTitle}</h2>
        </div>
      </header>
      <div className="game-action-grid">
        <div className="game-action-cell">
          <button className="button button--primary" type="button" disabled={!canDraw || busy} onClick={() => onAction('draw-deck')}>
            {id.game.drawDeckButton}
          </button>
          {actionMessage('draw-deck')}
        </div>
        <div className="game-action-cell">
          <button className="button button--primary" type="button" disabled={!canDrawDiscard || busy} onClick={() => onAction('draw-discard')}>
            {id.game.drawDiscardButton}
          </button>
          <p className="game-action-hint">{discardTarget === null ? id.game.chooseDiscardTarget : id.game.selectedDiscardTarget(cardLabel(discardTarget))}</p>
          {actionMessage('draw-discard')}
        </div>
        <div className="game-action-cell">
          <button className="button button--secondary" type="button" disabled={!canLayDown || busy} onClick={() => onAction('lay-down')}>
            {id.game.layDownButton}
          </button>
          {actionMessage('lay-down')}
        </div>
        <div className="game-action-cell">
          <button className="button button--quiet" type="button" disabled={!canTakeBack || busy} onClick={() => onAction('take-back')}>
            {id.game.takeBackButton}
          </button>
          {actionMessage('take-back')}
        </div>
        <div className="game-action-cell">
          <button className="button button--quiet" type="button" disabled={!canDiscard || busy} onClick={() => onAction('discard')}>
            {id.game.discardButton}
          </button>
          {actionMessage('discard')}
        </div>
        <div className="game-action-cell">
          <button className="button button--primary" type="button" disabled={!canClose || busy} onClick={() => onAction('close')}>
            {id.game.closeButton}
          </button>
          {actionMessage('close')}
        </div>
        <div className="game-action-cell">
          <button className="button button--secondary" type="button" disabled={!canCeki || busy} onClick={() => onAction('ceki')}>
            {id.game.cekiButton}
          </button>
          {actionMessage('ceki')}
        </div>
      </div>
    </section>
  );
}
