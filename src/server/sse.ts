import type { ServerResponse } from 'node:http';
import { MAX_SSE_CONNECTIONS, SSE_HEARTBEAT_MS } from '../shared/constants.js';
import type { ServerView } from '../shared/types.js';

interface Stream {
  sessionId: string;
  response: ServerResponse;
  heartbeat: ReturnType<typeof setInterval>;
  close: () => void;
}

interface SseOptions {
  getView: (sessionId: string) => ServerView;
  onConnectionChange: (sessionId: string, connected: boolean) => void;
  heartbeatMs?: number;
  maxConnections?: number;
}

export class SseHub {
  private readonly streams = new Set<Stream>();
  private readonly bySession = new Map<string, Set<Stream>>();
  private readonly getView: SseOptions['getView'];
  private readonly onConnectionChange: SseOptions['onConnectionChange'];
  private readonly heartbeatMs: number;
  private readonly maxConnections: number;

  constructor(options: SseOptions) {
    this.getView = options.getView;
    this.onConnectionChange = options.onConnectionChange;
    this.heartbeatMs = options.heartbeatMs ?? SSE_HEARTBEAT_MS;
    this.maxConnections = options.maxConnections ?? MAX_SSE_CONNECTIONS;
  }

  get connectionCount(): number {
    return this.streams.size;
  }

  get canOpen(): boolean {
    return this.streams.size < this.maxConnections;
  }

  connectedSessionIds(): ReadonlySet<string> {
    return new Set(this.bySession.keys());
  }

  open(sessionId: string, response: ServerResponse): boolean {
    if (this.streams.size >= this.maxConnections) return false;
    response.writeHead(200, {
      'Cache-Control': 'no-cache, no-transform',
      'Content-Type': 'text/event-stream; charset=utf-8',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
      'Content-Security-Policy': "default-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'",
    });
    response.flushHeaders();

    const sessionStreams = this.bySession.get(sessionId) ?? new Set<Stream>();
    const wasConnected = sessionStreams.size > 0;
    const stream = {} as Stream;
    const close = (): void => {
      if (!this.streams.has(stream)) return;
      clearInterval(stream.heartbeat);
      this.streams.delete(stream);
      const current = this.bySession.get(sessionId);
      current?.delete(stream);
      if (current?.size === 0) {
        this.bySession.delete(sessionId);
        this.onConnectionChange(sessionId, false);
      }
    };
    Object.assign(stream, {
      sessionId,
      response,
      heartbeat: setInterval(() => {
        if (!response.destroyed && !response.writableEnded) response.write(': heartbeat\n\n');
      }, this.heartbeatMs),
      close,
    });
    this.streams.add(stream);
    sessionStreams.add(stream);
    this.bySession.set(sessionId, sessionStreams);
    response.on('close', close);
    response.on('error', close);

    this.send(stream);
    if (!wasConnected) this.onConnectionChange(sessionId, true);
    return true;
  }

  broadcast(): void {
    for (const stream of this.streams) this.send(stream);
  }

  close(): void {
    for (const stream of this.streams) {
      clearInterval(stream.heartbeat);
      if (!stream.response.writableEnded) stream.response.end();
    }
    this.streams.clear();
    this.bySession.clear();
  }

  // Sends one last message to every open stream, then ends them (used when a room is deleted).
  closeWith(payload: unknown): void {
    for (const stream of this.streams) {
      clearInterval(stream.heartbeat);
      if (!stream.response.writableEnded) {
        stream.response.write(`data: ${JSON.stringify(payload)}\n\n`);
        stream.response.end();
      }
    }
    this.streams.clear();
    this.bySession.clear();
  }

  private send(stream: Stream): void {
    if (stream.response.destroyed || stream.response.writableEnded) {
      stream.close();
      return;
    }
    stream.response.write(`data: ${JSON.stringify(this.getView(stream.sessionId))}\n\n`);
  }
}
