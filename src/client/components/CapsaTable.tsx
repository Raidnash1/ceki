import { useMemo, useState, type CSSProperties } from 'react';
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
import { id, messageForErrorCode } from '../i18n/id.js';
import { PlayingCard, cardLabel } from './PlayingCard.js';

interface CapsaTableProps {
  view: CapsaView;
}

type Selection = CardId[];

// Urutan kartu untuk tampilan "Urutkan": berdasarkan peringkat Capsa, lalu kode kartu.
function sortByCapsaRank(cards: readonly CardId[]): CardId[] {
  return [...cards].sort((left, right) => capsaRankIndex(left) - capsaRankIndex(right) || left.localeCompare(right));
}

// Nilai combo yang akan dimainkan dari pilihan kartu, dan label tombol yang sesuai.
function describeSelection(selection: Selection, tableCards: CapsaTableView | null): {
  play: CapsaPlay | null;
  label: 'play' | 'banting' | 'bom';
} {
  const direct = classifyCapsa(selection);
  if (!direct) return { play: null, label: 'play' };
  const tablePlay = tableCards ? classifyCapsa(tableCards.cards) : null;
  const onTwo = tablePlay !== null && isTwoTable(tablePlay);
  if (onTwo && isBomb(direct)) return { play: direct, label: 'bom' };
  if (onTwo && direct.kind === 'fullhouse') return { play: direct, label: 'banting' };
  return { play: direct, label: 'play' };
}

export function CapsaTable({ view }: CapsaTableProps) {
  const [selectionRaw, setSelection] = useState<Selection>([]);
  const [sorted, setSorted] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const match = view.match;
  const viewerSeat = view.viewer.seat;
  const isHost = view.viewer.isHost;
  // Pilihan hanya berisi kartu yang masih ada di tangan.
  const selection = selectionRaw.filter((card) => view.hand.includes(card));

  const handCards = useMemo(() => (sorted ? sortByCapsaRank(view.hand) : view.hand), [sorted, view.hand]);

  const seatName = (seat: number): string => view.players.find((player) => player.seat === seat)?.name ?? `#${seat + 1}`;

  const myTurn = match !== null && match.status === 'running' && viewerSeat !== null && match.turn === viewerSeat;
  const isCounterVictim = match?.counter !== null && match?.counter !== undefined && viewerSeat === match.counter.victim;
  const canAct = myTurn || (isCounterVictim && match !== null && match.status === 'running');
  const hasTable = match?.table !== null && match?.table !== undefined;

  const { play, label } = describeSelection(selection, match?.table ?? null);
  const playEnabled = canAct && play !== null && !pending;
  const passEnabled = canAct && hasTable && !pending;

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
    setSelection((current) => (current.includes(card) ? current.filter((item) => item !== card) : [...current, card]));
  }

  async function send(path: string, payload?: object): Promise<void> {
    setPending(true);
    setError(null);
    try {
      await post(path, payload);
      setSelection([]);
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
      case 'pass': return t.pass(name);
      case 'banting': return t.banting(name, seatName(entry.target));
      case 'counter': return t.counter(name);
      case 'skip': return t.skip(name);
      case 'bomb': return t.bomb(name, seatName(entry.target));
      case 'reset': return t.reset(name);
      case 'finish': return t.finish(name);
    }
  }

  const lastResult = view.matches.length > 0 ? view.matches[view.matches.length - 1] : null;
  const matchEnded = match?.status === 'ended';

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
        {view.status === 'cancelled' && <p className="capsa-status">{id.capsa.cancelGame}</p>}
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

      {view.status === 'cancelled' && isHost && (
        <div className="capsa-result__actions">
          <button type="button" className="btn btn-outline-secondary" disabled={pending} onClick={() => void send('/api/game/back-to-lobby')}>
            {id.capsa.backToLobby}
          </button>
        </div>
      )}

      {view.viewer.seat !== null && view.status === 'active' && !matchEnded && (
        <div className="capsa-hand">
          <div className="capsa-hand__head">
            <h3>{id.capsa.handTitle}</h3>
            <button type="button" className="btn btn-sm btn-outline-secondary" onClick={() => setSorted((value) => !value)}>
              {sorted ? id.capsa.actionUnsort : id.capsa.actionSort}
            </button>
          </div>
          {view.hand.length === 0 ? (
            <p>{id.capsa.handEmpty}</p>
          ) : (
            <div className="capsa-hand__cards">
              {handCards.map((card) => {
                const picked = selection.includes(card);
                return (
                  <button
                    key={card}
                    type="button"
                    className={`capsa-card${picked ? ' capsa-card--picked' : ''}`}
                    aria-pressed={picked}
                    aria-label={cardLabel(card)}
                    disabled={!canAct && !picked}
                    onClick={() => toggleCard(card)}
                  >
                    <PlayingCard card={card} size="hand" />
                  </button>
                );
              })}
            </div>
          )}
          <p className="capsa-hint">{id.capsa.selectHint}</p>
          <div className="capsa-actions">
            <button type="button" className="btn btn-primary" disabled={!playEnabled} onClick={playSelection}>
              {label === 'bom' ? id.capsa.actionBom : label === 'banting' ? id.capsa.actionBanting : id.capsa.actionPlay}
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
