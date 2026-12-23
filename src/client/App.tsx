import { useEffect, useRef, useState } from 'react';
import { CapsaTable } from './components/CapsaTable.js';
import { GameTable } from './components/GameTable.js';
import { ChatPanel } from './components/ChatPanel.js';
import { Home } from './components/Home.js';
import { Lobby } from './components/Lobby.js';
import { RoomBar } from './components/RoomBar.js';
import { roomExists, setActiveRoom } from './api.js';
import { rememberRoom } from './recent-rooms.js';
import { useServerView } from './hooks/useServerView.js';
import { id } from './i18n/id.js';
import type { ServerView } from '../shared/types.js';
import { soundCues } from './sound/cues.js';
import { installAudioUnlock, playCue } from './sound/player.js';

const ROOM_PATH = /^\/r\/([A-Za-z0-9]{1,12})\/?$/;

export function roomCodeFromPath(pathname: string): string | null {
  const match = ROOM_PATH.exec(pathname);
  return match === null ? null : match[1]!.toUpperCase();
}

export function App() {
  const roomCode = roomCodeFromPath(window.location.pathname);
  useEffect(() => installAudioUnlock(), []);
  // Room renders its own shell, because its header depends on the connection state.
  return roomCode === null ? <Shell><Home /></Shell> : <Room roomCode={roomCode} />;
}

function Shell({ children, connection, inGame }: {
  children: React.ReactNode;
  connection?: 'connecting' | 'connected' | 'reconnecting';
  inGame?: boolean;
}) {
  const connectionText = connection === undefined
    ? null
    : connection === 'connected'
      ? id.connection.connected
      : connection === 'reconnecting' ? id.connection.reconnecting : id.connection.connecting;
  return (
    <div className="app-shell">
      <a className="skip-link" href="#main">{id.app.skipToContent}</a>
      <header className={`app-header${inGame ? ' app-header--game' : ''}`}>
        <div className="header-inner">
          <a className="brand" href="/" aria-label={id.app.brand}>
            <span className="brand-mark" aria-hidden="true">C</span>
            <span className="brand-name">{id.app.brand}</span>
            <span className="brand-tagline">{id.app.tagline}</span>
          </a>
          {connectionText !== null && connection !== undefined && (
            <div className={`connection-indicator connection-indicator--${connection}`} role="status">
              <span className="connection-dot" aria-hidden="true" />
              <span>{connectionText}</span>
            </div>
          )}
        </div>
      </header>
      <main className={`page-wrap${inGame ? ' page-wrap--game' : ''}`} id="main" tabIndex={-1}>
        {children}
      </main>
    </div>
  );
}

function Room({ roomCode }: { roomCode: string }) {
  const [exists, setExists] = useState<boolean | null>(null);
  const { view, connection, deleted } = useServerView(roomCode);
  const previousView = useRef<ServerView | null>(null);

  // Play the cues for this change only; the first view and repeated views stay silent.
  useEffect(() => {
    if (view === null) return;
    const previous = previousView.current;
    previousView.current = view;
    for (const cue of soundCues(previous, view)) playCue(cue);
  }, [view]);

  useEffect(() => {
    setActiveRoom(roomCode);
    return () => setActiveRoom(null);
  }, [roomCode]);

  // Room dicatat di daftar room terakhir begitu kita punya kursi atau tempat di ruang tunggu.
  const member = view !== null && (view.viewer.seat !== null || view.viewer.playerId !== null);
  const isHost = view?.viewer.isHost === true;
  useEffect(() => {
    if (!member) return;
    try {
      rememberRoom(window.localStorage, roomCode, isHost ? 'host' : 'player');
    } catch {
      // Penyimpanan tidak tersedia: room tetap berjalan tanpa daftar.
    }
  }, [roomCode, member, isHost]);

  useEffect(() => {
    let cancelled = false;
    roomExists(roomCode).then(
      (found) => { if (!cancelled) setExists(found); },
      () => { if (!cancelled) setExists(false); },
    );
    return () => { cancelled = true; };
  }, [roomCode]);

  if (deleted || exists === false) {
    return (
      <Shell>
        <section className="loading-panel panel" role="status">
          <h1>{deleted ? id.room.deletedTitle : id.room.notFoundTitle}</h1>
          <p>{deleted ? id.room.deletedDescription : id.room.notFoundDescription}</p>
          <a className="button button--primary" href="/">{id.room.backHome}</a>
        </section>
      </Shell>
    );
  }

  if (view === null) {
    return (
      <Shell connection={connection}>
        <section className="loading-panel panel" role="status">
          <span className="loading-mark" aria-hidden="true">♣</span>
          <p>{id.room.loading}</p>
        </section>
      </Shell>
    );
  }

  return <RoomContent view={view} roomCode={roomCode} connection={connection} />;
}

type RoomConnection = ReturnType<typeof useServerView>['connection'];

// Layar room. Di HP, chat dibuka dari gelembung mengambang di atas meja tanpa berpindah layar; di layar lebar chat selalu tampil di samping.
function RoomContent({ view, roomCode, connection }: { view: ServerView; roomCode: string; connection: RoomConnection }) {
  const [chatOpen, setChatOpen] = useState(false);
  const chatCount = view.social.chat.length;
  const [seenCount, setSeenCount] = useState<number | null>(null);

  useEffect(() => {
    if (chatOpen || seenCount === null) setSeenCount(chatCount);
  }, [chatOpen, chatCount, seenCount]);

  const unread = !chatOpen && seenCount !== null ? Math.max(0, chatCount - seenCount) : 0;
  const inGame = view.phase === 'in_game';
  return (
    <Shell connection={connection} inGame={inGame}>
      {connection === 'reconnecting' && (
        <div className="reconnect-banner" role="status" aria-live="polite">
          {id.connection.reconnecting}
        </div>
      )}
      <div className="room-pane room-pane--table">
        <RoomBar roomCode={roomCode} isHost={view.viewer.isHost} mode={view.mode} />
        {view.phase === 'lobby' ? (
          <>
            <section className="welcome-panel">
              <div className="welcome-copy">
                <p className="section-kicker">{id.app.eyebrow}</p>
                <h1>{id.app.title}</h1>
                <p>{id.app.description}</p>
                {view.viewer.isHost && <span className="host-badge">{id.app.hostBadge}</span>}
              </div>
              <div className="card-stack" aria-hidden="true">
                <span className="decorative-card decorative-card--back" />
                <span className="decorative-card decorative-card--middle" />
                <span className="decorative-card decorative-card--front"><span>C</span></span>
                <span className="decorative-spark decorative-spark--one">✦</span>
                <span className="decorative-spark decorative-spark--two">✦</span>
              </div>
            </section>
            <a className="button button--quiet lobby-back" href="/">{id.lobby.backToRooms}</a>
            <Lobby view={view} gameKind={view.gameKind} />
          </>
        ) : (
          <>
            {view.viewer.seat === null && (
              <section className="panel spectator-notice" role="status">
                <p className="section-kicker">{id.room.spectatorTitle}</p>
                <p className="field-help">{id.room.spectatorDescription}</p>
              </section>
            )}
            {'variant' in view
              ? <CapsaTable view={view} />
              : <GameTable view={view} jokerMode={view.mode === 'hard'} />}
          </>
        )}
      </div>
      <div id="room-chat" className={`room-pane room-pane--chat${chatOpen ? ' chat-sheet--open' : ''}`}>
        <ChatPanel social={view.social} onClose={() => setChatOpen(false)} />
      </div>
      <button
        className="chat-bubble"
        type="button"
        aria-label={id.chat.bubbleLabel}
        aria-expanded={chatOpen}
        aria-controls="room-chat"
        onClick={() => setChatOpen((open) => !open)}
      >
        <span aria-hidden="true">💬</span>
        {unread > 0 && <span className="chat-bubble-badge" aria-label={id.chat.newMessages(unread)}>{unread}</span>}
      </button>
    </Shell>
  );
}
