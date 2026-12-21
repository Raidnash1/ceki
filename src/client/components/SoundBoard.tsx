import { useEffect, useRef, useState } from 'react';
import { SOUND_BOARD_CLIPS, TAUNT_CLIP } from '../../shared/constants.js';
import type { BoardSound } from '../../shared/types.js';
import { ApiError, post } from '../api.js';
import { id, messageForErrorCode } from '../i18n/id.js';
import { playBoardClip, playCue } from '../sound/player.js';

interface SoundBoardProps {
  sounds: BoardSound[];
}

// Papan suara: tombol mengirim satu klip ke server, lalu semua pemain (termasuk pengirim) memutarnya
// saat klip baru masuk. Klip yang sudah ada saat komponen pertama kali tampil tidak diputar ulang.
export function SoundBoard({ sounds }: SoundBoardProps) {
  const [error, setError] = useState<string | null>(null);
  const lastPlayedId = useRef<number | null>(null);

  useEffect(() => {
    const newest = sounds.at(-1);
    if (newest === undefined) return;
    if (lastPlayedId.current === null) {
      lastPlayedId.current = newest.id;
      return;
    }
    const fresh = sounds.filter((sound) => sound.id > lastPlayedId.current!);
    if (fresh.length === 0) return;
    lastPlayedId.current = newest.id;
    const clip = fresh[fresh.length - 1]!.clip;
    if (clip === TAUNT_CLIP) playCue('ceki');
    else playBoardClip(clip);
  }, [sounds]);

  async function sendClip(clip: string): Promise<void> {
    setError(null);
    try {
      await post('/api/sound', { clip });
    } catch (failure) {
      setError(failure instanceof ApiError ? messageForErrorCode(failure.code) : id.errors.unknown);
    }
  }

  return (
    <>
      <div className="reaction-row" role="group" aria-label={id.chat.soundBoardLabel}>
        {SOUND_BOARD_CLIPS.map((clip, index) => (
          <button
            key={clip}
            className="reaction-button"
            type="button"
            aria-label={id.chat.soundClip(index + 1)}
            onClick={() => void sendClip(clip)}
          >
            🔊 {index + 1}
          </button>
        ))}
      </div>
      {error !== null && <p className="field-help" role="status">{error}</p>}
    </>
  );
}
