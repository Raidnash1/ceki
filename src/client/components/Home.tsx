import { useState, type FormEvent } from 'react';
import { GAME_MODES, type GameMode } from '../../shared/constants.js';
import { ApiError, createRoom, roomExists } from '../api.js';
import { saveHostUrl } from '../hostUrl.js';
import { messageForErrorCode, id } from '../i18n/id.js';

const CODE_PATTERN = /^[A-Z0-9]{1,12}$/;

export function Home() {
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState<'create' | 'join' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [mode, setMode] = useState<GameMode>('easy');

  async function create(): Promise<void> {
    setBusy('create');
    setError(null);
    try {
      const room = await createRoom(mode);
      saveHostUrl(room.roomCode, `${window.location.origin}/r/${room.roomCode}?host=${room.hostKey}`);
      window.location.assign(`/r/${room.roomCode}`);
    } catch (caught) {
      setError(messageForErrorCode(caught instanceof ApiError ? caught.code : 'unknown'));
      setBusy(null);
    }
  }

  async function join(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    const normalized = code.trim().toUpperCase();
    if (!CODE_PATTERN.test(normalized)) {
      setError(messageForErrorCode('room_not_found'));
      return;
    }
    setBusy('join');
    setError(null);
    try {
      if (!(await roomExists(normalized))) {
        setError(messageForErrorCode('room_not_found'));
        setBusy(null);
        return;
      }
      window.location.assign(`/r/${normalized}`);
    } catch (caught) {
      setError(messageForErrorCode(caught instanceof ApiError ? caught.code : 'unknown'));
      setBusy(null);
    }
  }

  return (
    <>
      <section className="welcome-panel">
        <div className="welcome-copy">
          <p className="section-kicker">{id.app.eyebrow}</p>
          <h1>{id.home.title}</h1>
          <p>{id.home.description}</p>
        </div>
        <div className="card-stack" aria-hidden="true">
          <span className="decorative-card decorative-card--back" />
          <span className="decorative-card decorative-card--middle" />
          <span className="decorative-card decorative-card--front"><span>C</span></span>
          <span className="decorative-spark decorative-spark--one">✦</span>
          <span className="decorative-spark decorative-spark--two">✦</span>
        </div>
      </section>

      {error !== null && <p className="inline-error" role="alert">{error}</p>}

      <section className="panel how-to" aria-label={id.home.stepsTitle}>
        <p className="section-kicker">{id.home.stepsTitle}</p>
        <ol>
          {id.home.stepsList.map((step) => <li key={step}>{step}</li>)}
        </ol>
      </section>

      <div className="home-grid">
        <section className="panel action-panel">
          <p className="section-kicker">{id.home.createTitle}</p>
          <p className="panel-description">{id.home.createDescription}</p>
          <fieldset className="mode-choice" disabled={busy !== null}>
            <legend>{id.home.modeLegend}</legend>
            {GAME_MODES.map((option) => (
              <label key={option} className="mode-option">
                <input
                  type="radio"
                  name="game-mode"
                  value={option}
                  checked={mode === option}
                  onChange={() => setMode(option)}
                />
                <span><strong>{id.home.modeNames[option]}</strong> {id.home.modeHelp[option]}</span>
              </label>
            ))}
          </fieldset>
          <button
            className="button button--primary"
            type="button"
            disabled={busy !== null}
            onClick={() => void create()}
          >
            {busy === 'create' ? id.home.creating : id.home.createButton}
          </button>
        </section>

        <section className="panel action-panel">
          <p className="section-kicker">{id.home.joinTitle}</p>
          <p className="panel-description">{id.home.joinDescription}</p>
          <form className="join-form" onSubmit={(event) => void join(event)}>
            <label htmlFor="room-code">{id.home.codeLabel}</label>
            <input
              id="room-code"
              autoComplete="off"
              autoCapitalize="characters"
              placeholder={id.home.codePlaceholder}
              value={code}
              onChange={(event) => setCode(event.target.value)}
            />
            <button className="button button--secondary" type="submit" disabled={busy !== null}>
              {busy === 'join' ? id.home.checking : id.home.joinButton}
            </button>
          </form>
        </section>
      </div>
    </>
  );
}
