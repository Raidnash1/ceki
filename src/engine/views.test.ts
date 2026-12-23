import { describe, expect, it } from 'vitest';
import fixture from '../../fixtures/matches/01-ceki-trap.json' with { type: 'json' };
import { buildView } from './views.js';
import type { FixtureAction } from './test-helpers.js';
import { completeDeck, playFixtureAction, startTestGame } from './test-helpers.js';

function finishFixture(): ReturnType<typeof startTestGame> {
  const deck = completeDeck(fixture.deckPrefix);
  let state = startTestGame(3, deck);
  for (const action of fixture.actions as FixtureAction[]) state = playFixtureAction(state, action);
  return state;
}

describe('buildView', () => {
  it('shows only the viewer Hand while the match is running', () => {
    const state = startTestGame(3, completeDeck(fixture.deckPrefix));
    const view = buildView({
      state,
      sessionId: 'session-0',
      hostSessionId: 'host-secret-session',
      connectedSessionIds: new Set(['session-0', 'session-1']),
    });
    const serialized = JSON.stringify(view);

    expect(view.viewer).toEqual({ seat: 0, playerId: 'player-0', isHost: false });
    expect(view.players[0]?.hand).toHaveLength(9);
    expect(view.players[1]?.hand).toBeUndefined();
    expect(view.players[1]?.handCount).toBe(9);
    expect(view.players[1]?.connected).toBe(true);
    expect(view.players[2]?.connected).toBe(false);
    expect(serialized).not.toContain('session-0');
    expect(serialized).not.toContain('session-1');
    expect(serialized).not.toContain('host-secret-session');
    expect(serialized).not.toContain('pendingTrap');
    expect(serialized).not.toContain('pairs');
    expect(view.match).not.toHaveProperty('deck');
  });

  it('shows all Hands only after the match ends and exposes no session identities', () => {
    const state = finishFixture();
    const view = buildView({
      state,
      sessionId: 'session-0',
      hostSessionId: 'session-0',
      connectedSessionIds: new Set(['session-0', 'session-1', 'session-2']),
    });
    const serialized = JSON.stringify(view);

    expect(view.match?.status).toBe('ended');
    expect(view.players.every(({ hand }) => Array.isArray(hand))).toBe(true);
    expect(view.viewer.isHost).toBe(true);
    expect(serialized).not.toContain('session-0');
    expect(serialized).not.toContain('session-1');
    expect(serialized).not.toContain('session-2');
    expect(serialized).not.toContain('pendingTrap');
    expect(serialized).not.toContain('pairs');
  });

  it('supports a host session without a seat without disclosing its id', () => {
    const state = startTestGame(3, completeDeck(fixture.deckPrefix));
    const view = buildView({ state, sessionId: 'host-secret-session', hostSessionId: 'host-secret-session' });

    expect(view.viewer).toEqual({ seat: null, playerId: null, isHost: true });
    expect(JSON.stringify(view)).not.toContain('host-secret-session');
  });

  it('sends the viewer Hand in the order the engine keeps for it', () => {
    const deck = completeDeck(['Kc', 'As', '2s', '10h', '3d', '5c', 'Ah', '2c', '10s']);
    const state = startTestGame(3, deck);
    const hand = state.currentMatch?.hands[0] ?? [];
    const view = buildView({ state, sessionId: 'session-0', hostSessionId: null });

    expect(view.players[0]?.hand).toEqual(hand);
  });

  it('builds a lobby view without exposing session ids or disconnect timestamps', () => {
    const view = buildView({
      lobbyPlayers: [{
        playerId: 'a1b2c3d4',
        sessionId: 'secret-session-id-123456789012',
        name: '<b>x</b>',
        ready: true,
        connected: false,
        disconnectedAt: 12345,
      }],
      sessionId: 'secret-session-id-123456789012',
      hostSessionId: 'host-secret-session',
      notice: 'kicked',
    });

    expect(view).toEqual({
      phase: 'lobby',
      viewer: { seat: null, playerId: 'a1b2c3d4', isHost: false },
      players: [{ playerId: 'a1b2c3d4', name: '<b>x</b>', ready: true, connected: false }],
      notice: 'kicked',
    });
    expect(JSON.stringify(view)).not.toContain('secret-session-id-123456789012');
    expect(JSON.stringify(view)).not.toContain('host-secret-session');
    expect(JSON.stringify(view)).not.toContain('12345');
  });
});
