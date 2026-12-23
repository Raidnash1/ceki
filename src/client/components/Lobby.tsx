import { useState, type FormEvent } from 'react';
import { MAX_PLAYERS, MIN_PLAYERS, NAME_MAX } from '../../shared/constants.js';
import { CAPSA_MAX_PLAYERS, CAPSA_MIN_PLAYERS } from '../../capsa/engine.js';
import type { GameKind, LobbyView, PublicLobbyPlayerView } from '../../shared/types.js';
import { ApiError, post } from '../api.js';
import { id, messageForErrorCode } from '../i18n/id.js';

interface LobbyProps {
  view: LobbyView;
  gameKind?: GameKind;
}

interface ActionError {
  action: string;
  message: string;
}

function playerInitial(name: string): string {
  return Array.from(name.trim())[0]?.toLocaleUpperCase('id-ID') ?? '?';
}

export function Lobby({ view, gameKind = 'ceki' }: LobbyProps) {
  const minPlayers = gameKind === 'capsa' ? CAPSA_MIN_PLAYERS : MIN_PLAYERS;
  const maxPlayers = gameKind === 'capsa' ? CAPSA_MAX_PLAYERS : MAX_PLAYERS;
  const [name, setName] = useState('');
  const [pendingAction, setPendingAction] = useState<string | null>(null);
  const [actionError, setActionError] = useState<ActionError | null>(null);
  const ownPlayer = view.players.find((player) => player.playerId === view.viewer.playerId);
  const isHost = view.viewer.isHost;
  const allReady = view.players.length > 0 && view.players.every((player) => player.ready);
  const canStart = view.players.length >= minPlayers && view.players.length <= maxPlayers && allReady;
  const startHint = view.players.length < minPlayers
    ? (gameKind === 'capsa' ? id.lobby.capsaPlayers : id.lobby.morePlayers)
    : allReady ? id.lobby.everyoneReady : id.lobby.waitForReady;
  const hostControls = isHost ? (
    <div className="host-controls">
      <div className="host-controls-heading">
        <p className="section-kicker">{id.lobby.hostTitle}</p>
        <h3>{id.lobby.hostTitle}</h3>
      </div>
      <p className="panel-description">{id.lobby.hostDescription}</p>
      <p className="start-hint" role="status">{startHint}</p>
      <button
        className="button button--start"
        type="button"
        disabled={!canStart || pendingAction !== null}
        onClick={() => void startGame()}
      >
        {id.lobby.startButton}
      </button>
      {actionMessage('start')}
    </div>
  ) : null;

  async function runAction(action: string, path: string, payload?: object): Promise<void> {
    setPendingAction(action);
    setActionError(null);
    try {
      await post(path, payload);
    } catch (error) {
      const code = error instanceof ApiError ? error.code : 'unknown';
      setActionError({ action, message: messageForErrorCode(code) });
    } finally {
      setPendingAction(null);
    }
  }

  function actionMessage(action: string) {
    if (actionError?.action !== action) return null;
    return <p className="inline-error" role="alert">{actionError.message}</p>;
  }

  async function join(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    await runAction('join', '/api/lobby/join', { name });
  }

  async function toggleReady(): Promise<void> {
    if (ownPlayer === undefined) return;
    await runAction('ready', '/api/lobby/ready', { ready: !ownPlayer.ready });
  }

  async function startGame(): Promise<void> {
    await runAction('start', '/api/game/start');
  }

  async function kick(player: PublicLobbyPlayerView): Promise<void> {
    await runAction(`kick:${player.playerId}`, '/api/lobby/kick', { playerId: player.playerId });
  }

  return (
    <section className="lobby-layout" aria-label={id.app.eyebrow}>
      <section className="players-panel panel">
        <div className="panel-heading">
          <div>
            <p className="section-kicker">{id.lobby.playersTitle}</p>
            <h2>{id.lobby.playersTitle}</h2>
          </div>
          <span className="player-count" aria-live="polite">
            {id.lobby.playerCount(view.players.length, maxPlayers)}
          </span>
        </div>
        {view.players.length === 0 ? (
          <div className="empty-state">
            <span className="empty-mark" aria-hidden="true">♣</span>
            <h3>{id.lobby.emptyTitle}</h3>
            <p>{id.lobby.emptyDescription}</p>
          </div>
        ) : (
          <ul className="player-list" aria-label={id.lobby.playersListLabel}>
            {view.players.map((player) => {
              const kickAction = `kick:${player.playerId}`;
              return (
                <li className="player-row" key={player.playerId}>
                  <span className="player-initial" aria-hidden="true">{playerInitial(player.name)}</span>
                  <div className="player-details">
                    <p className="player-name">{player.name}</p>
                    <div className="player-badges">
                      <span className={`status-chip ${player.ready ? 'status-chip--ready' : 'status-chip--waiting'}`}>
                        {player.ready ? id.playerStatus.ready : id.playerStatus.waiting}
                      </span>
                      <span className={`status-chip ${player.connected ? 'status-chip--connected' : 'status-chip--disconnected'}`}>
                        {player.connected ? id.playerStatus.connected : id.playerStatus.disconnected}
                      </span>
                    </div>
                    {actionMessage(kickAction)}
                  </div>
                  {isHost && (
                    <button
                      className="button button--quiet kick-button"
                      type="button"
                      disabled={pendingAction !== null}
                      onClick={() => void kick(player)}
                    >
                      {id.lobby.kickButton(player.name)}
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <aside className="lobby-actions">
        {!ownPlayer ? (
          <section className="panel action-panel">
            <p className="section-kicker">{id.lobby.joinTitle}</p>
            <h2>{id.lobby.joinTitle}</h2>
            <p className="panel-description">{id.lobby.joinDescription}</p>
            {view.notice === 'kicked' && <p className="notice-message" role="status">{id.lobby.kickedNotice}</p>}
            {isHost && <p className="host-note">{id.lobby.hostWithoutSeat}</p>}
            <form className="join-form" onSubmit={(event) => void join(event)}>
              <label htmlFor="player-name">{id.lobby.nameLabel}</label>
              <input
                id="player-name"
                name="name"
                type="text"
                autoComplete="nickname"
                placeholder={id.lobby.namePlaceholder}
                value={name}
                onChange={(event) => setName(event.target.value)}
                required
              />
              <p className="field-help">{id.lobby.nameHelp(NAME_MAX)}</p>
              {actionMessage('join')}
              <button className="button button--primary" type="submit" disabled={pendingAction !== null}>
                {id.lobby.joinButton}
              </button>
            </form>
            {hostControls}
          </section>
        ) : (
          <section className="panel action-panel">
            <p className="section-kicker">{id.lobby.readyTitle}</p>
            <h2>{id.lobby.readyTitle}</h2>
            <p className="panel-description">{id.lobby.readyDescription}</p>
            <button
              className={`button ${ownPlayer.ready ? 'button--secondary' : 'button--primary'}`}
              type="button"
              aria-pressed={ownPlayer.ready}
              disabled={pendingAction !== null}
              onClick={() => void toggleReady()}
            >
              {ownPlayer.ready ? id.lobby.cancelReadyButton : id.lobby.readyButton}
            </button>
            {actionMessage('ready')}
            {hostControls}
          </section>
        )}
      </aside>
    </section>
  );
}
