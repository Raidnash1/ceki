import { useEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from 'react';
import type { CardId } from '../../engine/cards.js';
import {
  capsaRankIndex,
  classifyCapsa,
  isBomb,
  isTwoTable,
  type CapsaPlay,
} from '../../capsa/combos.js';
import type { CapsaLogEntry } from '../../capsa/types.js';
import type { CapsaTableView, CapsaView } from '../../shared/types.js';
import { ApiError, post } from '../api.js';
import { moveHandCard, reconcileHandOrder } from '../hand-order.js';
import { id, messageForErrorCode } from '../i18n/id.js';
import type { SoundCue } from '../sound/cues.js';
import { playCue } from '../sound/player.js';
import { PlayingCard, cardLabel } from './PlayingCard.js';

interface CapsaTableProps {
  view: CapsaView;
}

// Urutan kartu untuk tombol "Urutkan": berdasarkan peringkat Capsa, lalu kode kartu.
function sortByCapsaRank(cards: readonly CardId[]): CardId[] {
  return [...cards].sort((left, right) => capsaRankIndex(left) - capsaRankIndex(right) || left.localeCompare(right));
}

// Combo dari pilihan kartu dan jenis aksi yang sesuai dengan kartu di meja.
function describeSelection(selection: readonly CardId[], table: CapsaTableView | null): {
  play: CapsaPlay | null;
  label: 'play' | 'banting' | 'bom';
} {
  const direct = classifyCapsa(selection);
  if (!direct) return { play: null, label: 'play' };
  const tablePlay = table ? classifyCapsa(table.cards) : null;
  const onTwo = tablePlay !== null && isTwoTable(tablePlay);
  if (onTwo && isBomb(direct)) return { play: direct, label: 'bom' };
  if (onTwo && direct.kind === 'fullhouse') return { play: direct, label: 'banting' };
  return { play: direct, label: 'play' };
}

// Satu bunyi per perubahan: bom mengalahkan banting, banting mengalahkan pass.
function soundFor(entries: readonly CapsaLogEntry[]): SoundCue | null {
  let best: SoundCue | null = null;
  for (const entry of entries) {
    if (entry.type === 'bomb') return 'bomb';
    if (entry.type === 'banting') best = 'banting';
    else if (entry.type === 'pass' && best === null) best = 'pass';
  }
  return best;
}

export function CapsaTable({ view }: CapsaTableProps) {
  const [selected, setSelected] = useState<CardId[]>([]);
  const [order, setOrder] = useState<CardId[]>([]);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const drag = useRef<{ card: CardId; x: number; pointer: number; moved: boolean; lastTarget: CardId | null } | null>(null);
  const suppressTap = useRef(false);
  const lastSeen = useRef<{ index: number; length: number } | null>(null);

  const match = view.match;
  const viewerSeat = view.viewer.seat;
  const isHost = view.viewer.isHost;

  // Pilihan hanya berisi kartu yang masih ada di tangan. Urutan manual tetap dijaga saat kartu berubah.
  const selection = selected.filter((card) => view.hand.includes(card));
  const orderedHand = useMemo(() => reconcileHandOrder(order, view.hand), [order, view.hand]);

  // Bunyi pass, banting, dan bom untuk catatan baru di match yang sedang berjalan. Saat pertama dibuka tidak berbunyi.
  const matchIndex = match?.index ?? null;
  const logLength = match?.log.length ?? 0;
  useEffect(() => {
    if (matchIndex === null || match === null) return;
    const previous = lastSeen.current;
    lastSeen.current = { index: matchIndex, length: logLength };
    if (previous === null || previous.index !== matchIndex || logLength < previous.length) return;
    const cue = soundFor(match.log.slice(previous.length));
    if (cue !== null) playCue(cue);
  }, [matchIndex, logLength]);

  const seatName = (seat: number): string => view.players.find((player) => player.seat === seat)?.name ?? `#${seat + 1}`;

  const myTurn = match !== null && match.status === 'running' && viewerSeat !== null && match.turn === viewerSeat;
  const isCounterVictim = match?.counter !== null && match?.counter !== undefined && viewerSeat === match.counter.victim;
  const canAct = (myTurn || isCounterVictim) && match?.status === 'running';
  const hasTable = match?.table !== null && match?.table !== undefined;
  const matchEnded = match?.status === 'ended';

  const { play, label } = describeSelection(selection, match?.table ?? null);
  const playEnabled = Boolean(canAct) && play !== null && !pending;
  const passEnabled = Boolean(canAct) && hasTable && !pending;

  // Posisi kursi relatif terhadap pemain: slot 0 = kamu (bawah), lalu searah jarum jam mengelilingi meja.
  const base = viewerSeat ?? 0;
  const seatCount = view.players.length;
  const seatSlot = (seat: number): number => (seat - base + seatCount) % seatCount;
  const seatPosition = (slot: number): CSSProperties => {
    const angle = Math.PI / 2 + (2 * Math.PI * slot) / seatCount;
    return {
      left: `${50 + 42 * Math.cos(angle)}%`,
      top: `${50 + 36 * Math.sin(angle)}%`,
    };
  };

  function toggleCard(card: CardId): void {
    setSelected((current) => (current.includes(card) ? current.filter((item) => item !== card) : [...current, card]));
  }

  function handlePointerDown(event: PointerEvent<HTMLButtonElement>, card: CardId): void {
    drag.current = { card, x: event.clientX, pointer: event.pointerId, moved: false, lastTarget: null };
    suppressTap.current = false;
  }

  function handlePointerMove(event: PointerEvent<HTMLButtonElement>): void {
    const current = drag.current;
    if (current === null || current.pointer !== event.pointerId) return;
    if (!current.moved && Math.abs(event.clientX - current.x) < 6) return;
    current.moved = true;
    const element = document.elementFromPoint(event.clientX, event.clientY);
    const target = element?.closest<HTMLElement>('[data-card]')?.dataset.card as CardId | undefined;
    if (target === undefined || target === current.card || target === current.lastTarget) return;
    current.lastTarget = target;
    const dragged = current.card;
    setOrder((previous) => {
      const next = reconcileHandOrder(previous, view.hand);
      const from = next.indexOf(dragged);
      const to = next.indexOf(target);
      return moveHandCard(next, dragged, target, from < to ? 'after' : 'before');
    });
  }

  function handlePointerEnd(): void {
    const current = drag.current;
    drag.current = null;
    // Setelah digeser, klik yang menyusul tidak dihitung sebagai memilih kartu.
    if (current?.moved) suppressTap.current = true;
  }

  function handleTap(card: CardId): void {
    if (suppressTap.current) {
      suppressTap.current = false;
      return;
    }
    toggleCard(card);
  }

  function handleKeyDown(event: KeyboardEvent<HTMLButtonElement>, card: CardId): void {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    const index = orderedHand.indexOf(card);
    const neighbor = orderedHand[event.key === 'ArrowLeft' ? index - 1 : index + 1];
    if (neighbor === undefined) return;
    setOrder(moveHandCard(orderedHand, card, neighbor, event.key === 'ArrowRight' ? 'after' : 'before'));
  }

  async function send(path: string, payload?: object): Promise<void> {
    setPending(true);
    setError(null);
    try {
      await post(path, payload);
      setSelected([]);
    } catch (caught) {
      const code = caught instanceof ApiError ? caught.code : 'unknown';
      setError(messageForErrorCode(code));
    } finally {
      setPending(false);
    }
  }

  function playSelection(): void {
    if (!play) return;
    void send('/api/game/action', { type: 'play', cards: selection });
  }

  function formatLog(entry: CapsaLogEntry): string {
    const name = seatName(entry.seat);
    const t = id.capsa.logText;
    switch (entry.type) {
      case 'start': return t.start(name);
      case 'play': return t.play(name, entry.cards.map(cardLabel).join(' '));
      case 'pass': return entry.auto === true ? t.autoPass(name) : t.pass(name);
      case 'banting': return t.banting(name, seatName(entry.target));
      case 'counter': return t.counter(name);
      case 'skip': return t.skip(name);
      case 'bomb': return t.bomb(name, seatName(entry.target));
      case 'reset': return t.reset(name);
      case 'finish': return t.finish(name);
      case 'stuck': return t.stuck(name);
    }
  }

  const lastResult = view.matches.length > 0 ? view.matches[view.matches.length - 1] : null;
  const actionLabel = label === 'bom' ? id.capsa.actionBom : label === 'banting' ? id.capsa.actionBanting : id.capsa.actionPlay;
  const summary = selection.length === 0
    ? id.capsa.noSelection
    : play === null
      ? id.capsa.invalidSelection
      : id.capsa.selectedSummary(selection.length, id.capsa.kinds[play.kind]);

  return (
    <section className="capsa-board" aria-labelledby="capsa-title">
      <header className="capsa-header">
        <h2 id="capsa-title">{id.capsa.title}</h2>
        {match && (
          <p className="capsa-status">
            {id.capsa.matchLabel(match.index)}
            {match.status === 'running' && (
              <> · {myTurn ? id.capsa.yourTurn : id.capsa.turnOf(seatName(match.turn))}</>
            )}
          </p>
        )}
      </header>

      <div className="capsa-table-area">
        {view.players.map((player) => (
          <div
            key={player.seat}
            className={`capsa-seat${player.isTurn ? ' capsa-seat--turn' : ''}`}
            style={seatPosition(seatSlot(player.seat))}
          >
            <p className="capsa-seat__name">
              {player.name}
              {viewerSeat === player.seat ? ' (kamu)' : ''}
            </p>
            <p className="capsa-seat__meta">
              {player.connected ? id.capsa.connected : id.capsa.disconnected} · {player.handCount} kartu · {id.capsa.points(player.total)}
            </p>
            {player.finishedRank !== null && <p className="capsa-seat__meta">{id.capsa.rankLabel(player.finishedRank)}</p>}
            {player.skipNext && <p className="capsa-seat__meta">{id.capsa.skipped}</p>}
          </div>
        ))}

        <div className="capsa-center" aria-live="polite">
          {match?.table ? (
            <>
              <p className="capsa-center__by">{id.capsa.tableBy(seatName(match.table.seat))}</p>
              <div className="capsa-center__cards">
                {match.table.cards.map((card) => (
                  <PlayingCard key={card} card={card} size="table" />
                ))}
              </div>
              <p className="capsa-center__kind">{id.capsa.kinds[match.table.kind]}</p>
            </>
          ) : match && match.status === 'running' ? (
            <p className="capsa-center__by">{id.capsa.tableEmpty(seatName(match.turn))}</p>
          ) : null}
          {match?.counter && (
            <p className="capsa-center__counter">{id.capsa.counterHint(seatName(match.counter.victim))}</p>
          )}
        </div>
      </div>

      {match && matchEnded && (
        <div className="capsa-result" role="status">
          <h3>{id.capsa.matchEnded(match.index)}</h3>
          <p>{match.endReason === 'bomb' && match.bomb
            ? id.capsa.bombEnded(seatName(match.bomb.bomber), seatName(match.bomb.victim))
            : id.capsa.finishedEnded}</p>
          {lastResult && (
            <ol className="capsa-result__order">
              {lastResult.order.map((seat, index) => (
                <li key={seat}>
                  {id.capsa.rankLabel(index + 1)}: {seatName(seat)} ({id.capsa.points(lastResult.points[seat] ?? 0)})
                </li>
              ))}
            </ol>
          )}
          {isHost && view.status === 'active' && (
            <div className="capsa-result__actions">
              <button type="button" className="btn btn-success" disabled={pending} onClick={() => void send('/api/game/next-match')}>
                {id.capsa.nextMatch}
              </button>
              <button type="button" className="btn btn-outline-secondary" disabled={pending} onClick={() => void send('/api/game/back-to-lobby')}>
                {id.capsa.backToLobby}
              </button>
              <button type="button" className="btn btn-outline-danger" disabled={pending} onClick={() => void send('/api/host/cancel')}>
                {id.capsa.cancelGame}
              </button>
            </div>
          )}
        </div>
      )}

      {view.status === 'cancelled' && (
        <div className="capsa-result" role="status">
          <h3>{id.capsa.cancelGame}</h3>
          {isHost && (
            <div className="capsa-result__actions">
              <button type="button" className="btn btn-outline-secondary" disabled={pending} onClick={() => void send('/api/game/back-to-lobby')}>
                {id.capsa.backToLobby}
              </button>
            </div>
          )}
        </div>
      )}

      {viewerSeat !== null && view.status === 'active' && !matchEnded && (
        <div className="capsa-hand">
          <div className="capsa-hand__head">
            <h3>{id.capsa.handTitle}</h3>
            <button type="button" className="btn btn-sm btn-outline-secondary" onClick={() => setOrder(sortByCapsaRank(view.hand))}>
              {id.capsa.actionSort}
            </button>
          </div>
          {view.hand.length === 0 ? (
            <p>{id.capsa.handEmpty}</p>
          ) : (
            <ul className="capsa-hand__cards" aria-label={id.capsa.handTitle}>
              {orderedHand.map((card) => {
                const picked = selection.includes(card);
                return (
                  <li key={card} className="capsa-hand__item">
                    <button
                      type="button"
                      data-card={card}
                      className={`capsa-card${picked ? ' capsa-card--picked' : ''}`}
                      aria-pressed={picked}
                      aria-label={cardLabel(card)}
                      onPointerDown={(event) => handlePointerDown(event, card)}
                      onPointerMove={handlePointerMove}
                      onPointerUp={handlePointerEnd}
                      onPointerCancel={handlePointerEnd}
                      onClick={() => handleTap(card)}
                      onKeyDown={(event) => handleKeyDown(event, card)}
                    >
                      <PlayingCard card={card} size="hand" />
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
          <p className="capsa-hint">{id.capsa.dragHint}</p>
          <p className="capsa-hint">{id.capsa.selectHint}</p>

          <div className="capsa-actionbar" role="group" aria-label={id.capsa.actionBar}>
            <p className={`capsa-actionbar__summary${play === null && selection.length > 0 ? ' capsa-actionbar__summary--invalid' : ''}`}>
              {summary}
            </p>
            <div className="capsa-actionbar__buttons">
              <button
                type="button"
                className={`btn ${label === 'bom' ? 'btn-danger' : 'btn-primary'}`}
                disabled={!playEnabled}
                onClick={playSelection}
              >
                {actionLabel}
              </button>
              <button
                type="button"
                className="btn btn-outline-secondary"
                disabled={!passEnabled}
                onClick={() => void send('/api/game/action', { type: 'pass' })}
              >
                {id.capsa.actionPass}
              </button>
            </div>
          </div>
          {error && <p className="capsa-error" role="alert">{error}</p>}
          {!canAct && match?.status === 'running' && (
            <p className="capsa-hint">{id.capsa.turnOf(seatName(match.turn))}</p>
          )}
        </div>
      )}

      {match && match.log.length > 0 && (
        <details className="capsa-log">
          <summary>{id.capsa.logTitle}</summary>
          <ul>
            {match.log.slice(-40).map((entry, index) => (
              <li key={`${index}-${entry.type}`}>{formatLog(entry)}</li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}
