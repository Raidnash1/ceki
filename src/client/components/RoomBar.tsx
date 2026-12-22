import { useState } from 'react';
import { ApiError, deleteActiveRoom } from '../api.js';
import { clearHostUrl, readHostUrl } from '../hostUrl.js';
import { messageForErrorCode, id } from '../i18n/id.js';
import type { GameMode } from '../../shared/constants.js';

interface RoomBarProps {
  roomCode: string;
  isHost: boolean;
  mode: GameMode;
}

// Room code, invite link, the host URL (creator only, shown until dismissed), and host-only delete.
export function RoomBar({ roomCode, isHost, mode }: RoomBarProps) {
  const [hostUrl, setHostUrl] = useState<string | null>(() => (isHost ? readHostUrl(roomCode) : null));
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inviteUrl = `${window.location.origin}/r/${roomCode}`;
  const [copyState, setCopyState] = useState<'idle' | 'copied' | 'failed'>('idle');
  // Di layar sempit kode room mulai tertutup agar tidak memakan ruang.
  const [startOpen] = useState(() => !window.matchMedia('(max-width: 45rem)').matches);

  async function copyInvite(): Promise<void> {
    try {
      await navigator.clipboard.writeText(inviteUrl);
      setCopyState('copied');
    } catch {
      setCopyState('failed');
    }
  }

  // Di HP, tombol Bagikan membuka menu bagikan bawaan. Di tempat lain, link disalin.
  async function shareInvite(): Promise<void> {
    try {
      await navigator.share({ text: id.room.shareText(roomCode), url: inviteUrl });
    } catch (caught) {
      if (!(caught instanceof DOMException && caught.name === 'AbortError')) await copyInvite();
    }
  }

  function dismissHostUrl(): void {
    clearHostUrl(roomCode);
    setHostUrl(null);
  }

  async function deleteRoom(): Promise<void> {
    setBusy(true);
    setError(null);
    try {
      await deleteActiveRoom();
    } catch (caught) {
      setError(messageForErrorCode(caught instanceof ApiError ? caught.code : 'unknown'));
      setBusy(false);
    }
  }

  return (
    <details className="room-bar panel collapsible" open={startOpen} aria-label={id.room.codeLabel}>
      <summary className="collapsible-summary">
        <span className="section-kicker">{id.room.codeLabel}</span>
        <span className="collapsible-code">{roomCode}</span>
        <span className="collapsible-chevron" aria-hidden="true" />
      </summary>
      <div className="room-bar-row">
        <div>
          <p className="section-kicker">{id.room.codeLabel}</p>
          <p className="room-code" aria-label={`${id.room.codeLabel} ${roomCode}`}>{roomCode}</p>
          <p className="panel-description">{id.room.modeLabel}: {id.home.modeNames[mode]}</p>
        </div>
        <div className="room-invite">
          <p className="section-kicker">{id.room.inviteLabel}</p>
          <code className="mono">{inviteUrl}</code>
          <div className="room-invite-actions">
            {typeof navigator.share === 'function' && (
              <button className="button button--primary" type="button" onClick={() => void shareInvite()}>
                {id.room.share}
              </button>
            )}
            <button className="button button--secondary" type="button" onClick={() => void copyInvite()}>
              {copyState === 'copied' ? id.room.copied : id.room.copy}
            </button>
            {copyState === 'failed' && <span className="field-help">{id.room.copyFailed}</span>}
          </div>
        </div>
        {isHost && (
          <div className="room-host-actions">
            {!confirming ? (
              <button className="button button--danger" type="button" onClick={() => setConfirming(true)}>
                {id.room.deleteButton}
              </button>
            ) : (
              <div className="room-delete-confirm" role="alert">
                <p>{id.room.deleteConfirm}</p>
                <button className="button button--danger" type="button" disabled={busy} onClick={() => void deleteRoom()}>
                  {id.room.deleteConfirmButton}
                </button>
                <button className="button button--quiet" type="button" disabled={busy} onClick={() => setConfirming(false)}>
                  {id.room.deleteCancel}
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {hostUrl !== null && (
        <div className="host-url" role="status">
          <p className="section-kicker">{id.room.hostUrlTitle}</p>
          <p className="field-help">{id.room.hostUrlDescription}</p>
          <code className="mono host-url-value">{hostUrl}</code>
          <button className="button button--quiet" type="button" onClick={dismissHostUrl}>
            {id.room.hostUrlDismiss}
          </button>
        </div>
      )}
      {error !== null && <p className="inline-error" role="alert">{error}</p>}
    </details>
  );
}
