import { describe, expect, it } from 'vitest';
import {
  APP_NAME,
  BODY_LIMIT_BYTES,
  COMBO_POINTS,
  DEFAULT_RULES,
  DEFAULT_PORT,
  EASY_RULES,
  EXPLOSION_PENALTY,
  FINISHER_POINTS,
  HARD_RULES,
  JOKER_FINISHER_POINTS,
  JOKER_PENALTY,
  rulesForMode,
  HAND_LIMIT,
  LOBBY_DISCONNECT_MS,
  MAX_PLAYERS,
  MIN_PLAYERS,
  NAME_MAX,
  SESSION_COOKIE,
  SESSION_MAX_AGE_DAYS,
  SSE_HEARTBEAT_MS,
  TARGET_SCORE,
  TRAP_POINTS,
  UNMATCHED_POINTS,
} from './constants.js';

describe('M0 constants scaffold', () => {
  it('exposes a rules object built from the shared rule constants', () => {
    expect(DEFAULT_RULES).toEqual({
      targetScore: TARGET_SCORE,
      minPlayers: MIN_PLAYERS,
      maxPlayers: MAX_PLAYERS,
      handLimit: HAND_LIMIT,
      comboPoints: COMBO_POINTS,
      finisherPoints: FINISHER_POINTS,
      unmatchedPoints: UNMATCHED_POINTS,
      trapPoints: TRAP_POINTS,
      explosionPenalty: EXPLOSION_PENALTY,
      jokers: false,
      discardPickupLimit: null,
      jokerPenalty: JOKER_PENALTY,
      jokerFinisherPoints: JOKER_FINISHER_POINTS,
      udaraRule: false,
      explosionAccumulates: false,
    });
  });

  it('keeps easy as the default rules and turns on the hard-mode rules only for hard', () => {
    expect(EASY_RULES).toEqual(DEFAULT_RULES);
    expect(rulesForMode('easy')).toEqual(DEFAULT_RULES);
    expect(rulesForMode('hard')).toEqual(HARD_RULES);
    expect(HARD_RULES).toMatchObject({ jokers: true, discardPickupLimit: { 3: 9, 4: 7 }, udaraRule: true });
  });

  it('defines the complete server and identity constants', () => {
    expect(APP_NAME).toBe('Ceki');
    const serverConstants = [NAME_MAX, LOBBY_DISCONNECT_MS, SSE_HEARTBEAT_MS, SESSION_MAX_AGE_DAYS, DEFAULT_PORT, BODY_LIMIT_BYTES];
    expect(serverConstants.every((value) => Number.isSafeInteger(value) && value > 0)).toBe(true);
    expect(SESSION_COOKIE).toBe('ceki_sid');
  });
});
