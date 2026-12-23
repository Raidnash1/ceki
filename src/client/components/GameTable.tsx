import { useEffect, useMemo, useState } from 'react';
import { DEFAULT_JOKER_LITERALS, type CardId } from '../../engine/cards.js';
import type { GameView } from '../../shared/types.js';
import { ApiError, post } from '../api.js';
import { IDLE_REMINDER_MS } from '../sound/cues.js';
import { playCue } from '../sound/player.js';
import {
  loadAutoSort,
  reconcileHandOrder,
  saveAutoSort,
  sortHandAutomatically,
} from '../hand-order.js';
import { id, messageForErrorCode } from '../i18n/id.js';
import { appendTableGroup } from '../table-groups.js';
import { DeckPanel } from './DeckPanel.js';
import { DiscardPanel } from './DiscardPanel.js';
import { GameActions, type GameActionError, type GameActionKey } from './GameActions.js';
import { CardMenu } from './CardMenu.js';
import { JokerLiteralsContext } from '../joker-literals.js';
import { ChoiceSheet } from './ChoiceSheet.js';
import { JokerNotice } from './JokerNotice.js';
import { GameControls } from './GameControls.js';
import { GameResults } from './GameResults.js';
import { GameSeat } from './GameSeat.js';
import { HandPanel } from './HandPanel.js';
import { comboColorIndexes } from '../combo-colors.js';

interface GameTableProps {
  view: GameView;
  // Mode sulit: kartu 8 diganti joker, ditampilkan pemberitahuan tiap awal match.
  jokerMode?: boolean;
}

export function GameTable({ view, jokerMode = false }: GameTableProps) {
  const [autoSort, setAutoSort] = useState<boolean>(() => {
    try {
      return loadAutoSort(window.localStorage);
    } catch {
      return false;
    }
  });
  const [selectedCards, setSelectedCards] = useState<CardId[]>([]);
  const [discardTarget, setDiscardTarget] = useState<CardId | null>(null);
  const [pendingAction, setPendingAction] = useState<GameActionKey | null>(null);
  const [actionError, setActionError] = useState<GameActionError | null>(null);
  const [cardMenu, setCardMenu] = useState<CardId | null>(null);
  const [discardMenu, setDiscardMenu] = useState<CardId | null>(null);
  const [jokerSeenMatch, setJokerSeenMatch] = useState<number | null>(null);
  // Di layar sempit daftar pemain mulai tertutup agar meja lebih lega.
  const [seatsOpen, setSeatsOpen] = useState(() => !window.matchMedia('(max-width: 45rem)').matches);
  const match = view.match;
  const ownSeat = view.players.find((player) => player.seat === view.viewer.seat);
  const ownHand = useMemo(() => ownSeat?.hand ?? [], [ownSeat?.hand]);
  // Urutan Hand disimpan di server (combo dan poin mengikutinya). Selama menunggu konfirmasi server,
  // tampilan memakai urutan yang baru diatur pemain.
  const [pendingOrder, setPendingOrder] = useState<CardId[] | null>(null);
  const handKey = ownHand.join(',');
  const orderedHand = useMemo(() => {
    if (autoSort) return sortHandAutomatically(ownHand);
    return pendingOrder === null ? ownHand : reconcileHandOrder(pendingOrder, ownHand);
  }, [autoSort, pendingOrder, ownHand]);
  const isOwnTurn = match !== null && view.viewer.seat === match.turn.seat;
  const matchRunning = match?.status === 'running' && view.status === 'active';
  const canDraw = matchRunning && isOwnTurn && match?.turn.phase === 'draw';
  const canArrange = matchRunning && isOwnTurn && match?.turn.phase === 'arrange';
  // Seri boleh diturunkan atau ditarik kembali sebelum Draw dan sesudahnya. Buang hanya setelah Draw.
  const canSetTable = matchRunning && isOwnTurn;
  const pendingGroups = ownSeat?.pending ?? [];
  const comboColors = useMemo(
    () => comboColorIndexes(orderedHand, [...(ownSeat?.table ?? []), ...pendingGroups]),
    [orderedHand, ownSeat?.table, pendingGroups],
  );
  // Tutup: harus memilih satu kartu di Hand sebagai Finisher, dan sisa Hand bisa dibagi menjadi combo.
  const ownCeki = ownSeat?.ceki === true;
  const canClose = canArrange && selectedCards.length === 1 && (ownSeat?.closeFinishers ?? []).includes(selectedCards[0]!);
  // Tombol Ceki: memutar suara Ceki di semua pemain. Hanya saat status Ceki.
  const canCeki = matchRunning && ownCeki;
  const discardStillAvailable = discardTarget !== null && (match?.discard.includes(discardTarget) ?? false);

  // Begitu server membalas dengan Hand yang berubah, urutan sementara tidak dipakai lagi.
  useEffect(() => {
    setPendingOrder(null);
  }, [handKey]);

  // Urutan otomatis: setiap kali isi Hand berubah, urutan yang terurut dikirim ke server.
  useEffect(() => {
    if (!autoSort || !matchRunning || ownHand.length === 0) return;
    const sorted = sortHandAutomatically(ownHand);
    if (sorted.join(',') === handKey) return;
    void sendHandOrder(sorted);
    // handKey sudah mewakili ownHand; ownHand tidak ditambahkan agar tidak mengirim ulang tiap render.
  }, [autoSort, matchRunning, handKey]);

  // Pengingat saat giliran sendiri diam: setiap tindakan mengubah kunci ini dan mengatur ulang timer.
  const idleKey = match !== null && isOwnTurn && matchRunning
    ? `${match.matchIndex}:${match.turn.number}:${match.turn.phase}:${match.turn.take?.target ?? ''}:${ownHand.length}:${pendingGroups.flat().length}`
    : null;
  useEffect(() => {
    if (idleKey === null) return;
    const timer = window.setTimeout(() => playCue('idle'), IDLE_REMINDER_MS);
    return () => window.clearTimeout(timer);
  }, [idleKey]);

  useEffect(() => {
    const available = new Set(ownHand);
    setSelectedCards((selected) => selected.filter((card) => available.has(card)));
  }, [ownHand]);

  useEffect(() => {
    setSelectedCards([]);
    setDiscardTarget(null);
  }, [match?.turn.number, match?.turn.phase]);

  useEffect(() => {
    if (!discardStillAvailable) setDiscardTarget(null);
  }, [discardStillAvailable]);

  async function runAction(action: GameActionKey, payload: object): Promise<boolean> {
    setPendingAction(action);
    setActionError(null);
    try {
      await post('/api/game/action', payload);
      return true;
    } catch (error) {
      const code = error instanceof ApiError ? error.code : 'unknown';
      setActionError({ action, message: messageForErrorCode(code) });
      return false;
    } finally {
      setPendingAction(null);
    }
  }

  async function runTaunt(): Promise<boolean> {
    setPendingAction('ceki');
    setActionError(null);
    try {
      await post('/api/game/ceki', {});
      return true;
    } catch (error) {
      const code = error instanceof ApiError ? error.code : 'unknown';
      setActionError({ action: 'ceki', message: messageForErrorCode(code) });
      return false;
    } finally {
      setPendingAction(null);
    }
  }

  async function handleAction(action: GameActionKey, cardOverride?: CardId): Promise<void> {
    if (match === null || ownSeat === undefined) return;
    let succeeded = false;
    switch (action) {
      case 'draw-deck':
        succeeded = await runAction(action, { type: 'draw_deck' });
        break;
      case 'draw-discard':
        if (discardTarget === null) return;
        succeeded = await runAction(action, { type: 'draw_discard', target: discardTarget });
        break;
      case 'lay-down':
        succeeded = await runAction(action, {
          type: 'table_set',
          groups: appendTableGroup(pendingGroups, selectedCards),
        });
        break;
      case 'take-back':
        succeeded = await runAction(action, { type: 'table_set', groups: [] });
        break;
      case 'close': {
        const finisher = cardOverride ?? (selectedCards.length === 1 ? selectedCards[0] : undefined);
        if (finisher === undefined) return;
        succeeded = await runAction(action, { type: 'close', finisher });
        break;
      }
      case 'ceki':
        succeeded = await runTaunt();
        break;
      case 'discard': {
        const card = cardOverride ?? (selectedCards.length === 1 ? selectedCards[0] : undefined);
        if (card === undefined) return;
        succeeded = await runAction(action, { type: 'discard', card });
        break;
      }
    }
    if (succeeded) {
      setSelectedCards([]);
      if (action === 'draw-deck' || action === 'draw-discard') setDiscardTarget(null);
    }
  }

  function changeAutoSort(enabled: boolean): void {
    setAutoSort(enabled);
    try {
      saveAutoSort(window.localStorage, enabled);
    } catch {
      // Storage may be unavailable; the setting then lasts until reload.
    }
  }

  async function sendHandOrder(order: CardId[]): Promise<void> {
    try {
      await post('/api/game/action', { type: 'reorder_hand', order });
    } catch {
      // Urutan gagal disimpan: kembali ke urutan dari server.
      setPendingOrder(null);
    }
  }

  // Saat urutan otomatis aktif, seret-atur dimatikan supaya tidak berebut dengan urutan otomatis.
  function reorderHand(cards: CardId[]): void {
    if (autoSort || !matchRunning) return;
    setPendingOrder(cards);
    void sendHandOrder(cards);
  }

  function toggleSelectedCard(card: CardId): void {
    setSelectedCards((selected) => selected.includes(card)
      ? selected.filter((candidate) => candidate !== card)
      : [...selected, card]);
  }

  if (view.status === 'cancelled') {
    return (
      <div className="game-board">
        <header className="game-heading">
          <div>
            <p className="game-heading-kicker">{id.game.gameCancelled}</p>
            <h1>{id.game.gameCancelled}</h1>
          </div>
        </header>
        <GameControls view={view} />
      </div>
    );
  }

  if (match === null) {
    return (
      <section className="game-board panel" aria-labelledby="game-table-title">
        <h1 id="game-table-title">{id.game.tableTitle}</h1>
        <p>{id.game.matchUnavailable}</p>
      </section>
    );
  }

  if (match.status === 'ended') {
    return (
      <JokerLiteralsContext.Provider value={match.jokerLiterals ?? DEFAULT_JOKER_LITERALS}>
        <GameResults view={view} match={match} />
      </JokerLiteralsContext.Provider>
    );
  }

  const currentPlayer = view.players.find((player) => player.seat === match.turn.seat);
  const phaseText = match.turn.phase === 'draw' ? id.game.drawPhase : id.game.arrangePhase;

  return (
    <JokerLiteralsContext.Provider value={match.jokerLiterals ?? DEFAULT_JOKER_LITERALS}>
    <>
      <header className="game-heading">
        <div>
          <p className="game-heading-kicker">{id.game.matchNumber(match.matchIndex)}</p>
          <h1>{id.game.tableTitle}</h1>
        </div>
        <div className="game-turn-summary" role="status" aria-live="polite">
          <span className="game-turn-label">{id.game.currentTurnLabel}</span>
          <strong>{currentPlayer?.name ?? id.game.unknownPlayer}</strong>
          <span>{phaseText}</span>
        </div>
      </header>
      {isOwnTurn && matchRunning && (
        <p className="turn-banner" role="status">
          {match.turn.phase === 'draw' ? id.game.turnBannerDraw : id.game.turnBannerArrange}
        </p>
      )}

      <details
        className="game-seat-collapse collapsible"
        open={seatsOpen}
        onToggle={(event) => setSeatsOpen(event.currentTarget.open)}
      >
        <summary className="collapsible-summary">
          <span className="section-kicker">{id.game.seatsLabel}</span>
          <span className="collapsible-chevron" aria-hidden="true" />
        </summary>
        <section className="game-seat-grid" aria-label={id.game.seatsLabel}>
          {view.players.map((player) => (
            <GameSeat
              key={player.playerId}
              player={player}
              total={view.totals[player.seat] ?? 0}
              isTurn={match.status === 'running' && match.turn.seat === player.seat}
            />
          ))}
        </section>
      </details>
      {!seatsOpen && matchRunning && currentPlayer !== undefined && (
        <section className="game-seat-grid game-seat-grid--turn-only" aria-label={id.game.seatsLabel}>
          <GameSeat
            player={currentPlayer}
            total={view.totals[currentPlayer.seat] ?? 0}
            isTurn
          />
        </section>
      )}
      <div className="game-board">
        <div className="game-piles">
        <DiscardPanel
          cards={match.discard}
          selectedCard={discardTarget}
          onSelectCard={(card) => {
            setDiscardTarget(card);
            setDiscardMenu(card);
          }}
        />
        <DeckPanel
          count={match.deckCount}
          canDraw={canDraw}
          onDraw={() => void handleAction('draw-deck')}
        />
        </div>
      </div>

      <div className="game-bottom">
        <HandPanel
          onOpenCardMenu={setCardMenu}
          cards={orderedHand}
          selectedCards={selectedCards}
          autoSort={autoSort}
          onReorder={reorderHand}
          onToggleAutoSort={changeAutoSort}
          comboColors={comboColors}
          onToggleCard={toggleSelectedCard}
          canLayDown={canSetTable && selectedCards.length !== 0}
          onLayDown={() => void handleAction('lay-down')}
        />
        <div className="game-controls-column">
          {!ownSeat && <p className="game-no-seat" role="status">{id.game.noSeat}</p>}
          <GameActions
            canDraw={canDraw}
            canDrawDiscard={canDraw && discardStillAvailable}
            canLayDown={canSetTable && selectedCards.length !== 0}
            canTakeBack={canSetTable && pendingGroups.length > 0}
            canDiscard={canArrange && selectedCards.length === 1}
            canClose={canClose}
            canCeki={canCeki}
            busy={pendingAction !== null}
            discardTarget={discardStillAvailable ? discardTarget : null}
            actionError={actionError}
            onAction={(action) => void handleAction(action)}
          />
        </div>
      </div>
      {discardMenu !== null && (
        <ChoiceSheet
          title={id.game.discardMenuTitle}
          card={discardMenu}
          items={[
            {
              label: id.game.drawDiscardButton,
              disabled: !(canDraw && discardStillAvailable),
              onSelect: () => {
                setDiscardMenu(null);
                void handleAction('draw-discard');
              },
            },
          ]}
          onClose={() => setDiscardMenu(null)}
        />
      )}
      {jokerMode && matchRunning && jokerSeenMatch !== match.matchIndex && (
        <JokerNotice
          literals={match.jokerLiterals ?? DEFAULT_JOKER_LITERALS}
          onClose={() => setJokerSeenMatch(match.matchIndex)}
        />
      )}
      {cardMenu !== null && orderedHand.includes(cardMenu) && (
        <CardMenu
          card={cardMenu}
          selected={selectedCards.includes(cardMenu)}
          canDiscard={canArrange}
          canClose={canArrange && (ownSeat?.closeFinishers ?? []).includes(cardMenu)}
          canLayDown={canSetTable && selectedCards.length !== 0}
          busy={pendingAction !== null}
          onToggle={() => toggleSelectedCard(cardMenu)}
          onAction={(action) => {
            setCardMenu(null);
            void handleAction(action, cardMenu);
          }}
          onClose={() => setCardMenu(null)}
        />
      )}
      <GameControls view={view} />
    </>
    </JokerLiteralsContext.Provider>
  );
}
