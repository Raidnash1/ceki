import type { SoundCue } from './cues.js';

// Browsers only allow audio after the user has interacted with the page.
// Until then, cues are skipped silently.
let context: AudioContext | null = null;
let output: AudioNode | null = null;
let unlocked = false;

// Pengingat giliran diam memakai berkas audio. Jika gagal dimuat, nada cadangan dipakai.
const IDLE_CLIP_URL = '/sfx/idle.mp3';
let idleClip: AudioBuffer | null = null;
let idleClipLoading: Promise<void> | null = null;

interface Note {
  frequency: number;
  start: number;
  length: number;
}

// Giliran: dua nada naik yang cepat dan terang. Ceki: empat nada naik yang lebih panjang, supaya terdengar berbeda.
const NOTES: Readonly<Record<SoundCue, readonly Note[]>> = {
  your_turn: [
    { frequency: 784, start: 0, length: 0.18 },
    { frequency: 1047, start: 0.16, length: 0.32 },
  ],
  // Tiga ketukan pendek: "tempek tempek tempek".
  idle: [
    { frequency: 220, start: 0, length: 0.07 },
    { frequency: 220, start: 0.14, length: 0.07 },
    { frequency: 220, start: 0.28, length: 0.07 },
  ],
  // Capsa: pass turun pelan, banting naik cepat dengan nada tajam, bom berat dan panjang.
  pass: [
    { frequency: 392, start: 0, length: 0.14 },
    { frequency: 294, start: 0.12, length: 0.18 },
  ],
  banting: [
    { frequency: 659, start: 0, length: 0.09 },
    { frequency: 880, start: 0.08, length: 0.09 },
    { frequency: 1319, start: 0.16, length: 0.22 },
  ],
  bomb: [
    { frequency: 110, start: 0, length: 0.55 },
    { frequency: 82, start: 0.08, length: 0.6 },
    { frequency: 55, start: 0.2, length: 0.7 },
  ],
  ceki: [
    { frequency: 523, start: 0, length: 0.2 },
    { frequency: 659, start: 0.18, length: 0.2 },
    { frequency: 784, start: 0.36, length: 0.2 },
    { frequency: 1047, start: 0.54, length: 0.5 },
  ],
};

// Gelombang segitiga lebih terdengar di speaker HP dibanding sine. Puncak dibatasi kompresor agar tidak pecah.
const PEAK_GAIN = 0.6;
const FLOOR_GAIN = 0.0001;
const ATTACK_SECONDS = 0.01;

function ensureOutput(audio: AudioContext): AudioNode {
  if (output !== null) return output;
  const compressor = audio.createDynamicsCompressor();
  compressor.threshold.value = -12;
  compressor.knee.value = 6;
  compressor.ratio.value = 6;
  compressor.connect(audio.destination);
  output = compressor;
  return compressor;
}

function loadIdleClip(audio: AudioContext): Promise<void> {
  if (idleClip !== null) return Promise.resolve();
  idleClipLoading ??= fetch(IDLE_CLIP_URL)
    .then((response) => response.arrayBuffer())
    .then((data) => audio.decodeAudioData(data))
    .then((buffer) => {
      idleClip = buffer;
    })
    .catch(() => {
      idleClipLoading = null;
    });
  return idleClipLoading;
}

export function installAudioUnlock(target: Document = document): () => void {
  const unlock = (): void => {
    try {
      const AudioContextClass = window.AudioContext
        ?? (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (AudioContextClass === undefined) return;
      context ??= new AudioContextClass();
      void context.resume();
      unlocked = true;
      void loadIdleClip(context);
    } catch {
      unlocked = false;
    }
    remove();
  };
  const events = ['pointerdown', 'keydown', 'touchstart'] as const;
  const remove = (): void => {
    for (const event of events) target.removeEventListener(event, unlock);
  };
  for (const event of events) target.addEventListener(event, unlock, { passive: true });
  return remove;
}

// Papan suara: berkas di public/sfx/board/<id>.mp3, diputar apa adanya (tanpa penguat pengingat).
const boardClips = new Map<string, AudioBuffer>();
const boardLoading = new Map<string, Promise<void>>();

export function playBoardClip(clip: string): void {
  if (!unlocked || context === null || context.state !== 'running') return;
  const audio = context;
  const url = `/sfx/board/${clip}.mp3`;
  const play = (buffer: AudioBuffer): void => {
    try {
      const source = audio.createBufferSource();
      source.buffer = buffer;
      source.connect(ensureOutput(audio));
      source.start();
    } catch {
      // Suara papan opsional; kegagalan tidak boleh merusak meja.
    }
  };
  const cached = boardClips.get(url);
  if (cached !== undefined) {
    play(cached);
    return;
  }
  boardLoading.set(url, boardLoading.get(url) ?? fetch(url)
    .then((response) => response.arrayBuffer())
    .then((data) => audio.decodeAudioData(data))
    .then((buffer) => {
      boardClips.set(url, buffer);
    })
    .catch(() => {
      boardLoading.delete(url);
    }));
  void boardLoading.get(url)!.then(() => {
    const buffer = boardClips.get(url);
    if (buffer !== undefined) play(buffer);
  });
}

export function playCue(cue: SoundCue): void {
  if (!unlocked || context === null || context.state !== 'running') return;
  if (cue === 'idle') {
    const audio = context;
    if (idleClip !== null) {
      playClip(audio, idleClip);
    } else {
      void loadIdleClip(audio).then(() => {
        if (idleClip !== null) playClip(audio, idleClip);
        else playTones(audio, cue);
      });
    }
    return;
  }
  playTones(context, cue);
}

// Pengingat dibuat sangat keras: penguat khusus untuk klip, lalu kompresor agar puncaknya tidak pecah.
const CLIP_GAIN = 4;
let clipOutput: AudioNode | null = null;

function ensureClipOutput(audio: AudioContext): AudioNode {
  if (clipOutput !== null) return clipOutput;
  const limiter = audio.createDynamicsCompressor();
  limiter.threshold.value = -6;
  limiter.knee.value = 0;
  limiter.ratio.value = 20;
  limiter.attack.value = 0.002;
  limiter.release.value = 0.1;
  limiter.connect(ensureOutput(audio));
  const gain = audio.createGain();
  gain.gain.value = CLIP_GAIN;
  gain.connect(limiter);
  clipOutput = gain;
  return gain;
}

function playClip(audio: AudioContext, buffer: AudioBuffer): void {
  try {
    const source = audio.createBufferSource();
    source.buffer = buffer;
    source.connect(ensureClipOutput(audio));
    source.start();
  } catch {
    // Audio is optional; a failed cue must not break the table.
  }
}

function playTones(audio: AudioContext, cue: SoundCue): void {
  try {
    const destination = ensureOutput(audio);
    const now = audio.currentTime;
    for (const note of NOTES[cue]) {
      const oscillator = audio.createOscillator();
      const gain = audio.createGain();
      const start = now + note.start;
      const end = start + note.length;
      oscillator.type = 'triangle';
      oscillator.frequency.value = note.frequency;
      gain.gain.setValueAtTime(FLOOR_GAIN, start);
      gain.gain.exponentialRampToValueAtTime(PEAK_GAIN, start + ATTACK_SECONDS);
      gain.gain.exponentialRampToValueAtTime(FLOOR_GAIN, end);
      oscillator.connect(gain).connect(destination);
      oscillator.start(start);
      oscillator.stop(end);
    }
  } catch {
    // Audio is optional; a failed cue must not break the table.
  }
}
