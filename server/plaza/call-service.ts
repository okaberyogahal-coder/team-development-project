import {AccessToken, RoomServiceClient, TrackSource, TwirpError} from 'livekit-server-sdk';
import type {PlazaRoomId} from '../../shared/plaza-rooms';
import type {PlazaCallCredentials} from '../../shared/plaza-world';

const DEFAULT_ROOM_PREFIX = 'milife-plaza';
const TOKEN_TTL_SECONDS = 10 * 60;
const REMOVE_TIMEOUT_MS = 5_000;

export type IssueAudioTokenInput = {
  roomId: PlazaRoomId;
  userId: string;
  nickname: string;
};

export type RemoveParticipantResult =
  | {ok: true; alreadyAbsent?: boolean}
  | {ok: false; reason: string};

export type PlazaCallService = {
  isConfigured(): boolean;
  livekitRoomName(roomId: PlazaRoomId): string;
  issueAudioToken(input: IssueAudioTokenInput): Promise<PlazaCallCredentials>;
  removeParticipant(roomId: PlazaRoomId, userId: string): Promise<RemoveParticipantResult>;
};

export type LiveKitConfig = {
  wsUrl: string;
  httpUrl: string;
  apiKey: string;
  apiSecret: string;
  roomPrefix: string;
};

function sanitizeRoomPrefix(raw: string | undefined): string {
  const trimmed = (raw || '').trim();
  if (/^[a-zA-Z0-9_-]{1,40}$/.test(trimmed)) return trimmed;
  return DEFAULT_ROOM_PREFIX;
}

export function normalizeLiveKitUrls(rawUrl: string): {wsUrl: string; httpUrl: string} | null {
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }
  const protocol = parsed.protocol.toLowerCase();
  if (protocol !== 'wss:' && protocol !== 'ws:' && protocol !== 'https:' && protocol !== 'http:') {
    return null;
  }
  if (!parsed.hostname) return null;

  const wsUrlObj = new URL(parsed.toString());
  const httpUrlObj = new URL(parsed.toString());
  if (protocol === 'https:' || protocol === 'wss:') {
    wsUrlObj.protocol = 'wss:';
    httpUrlObj.protocol = 'https:';
  } else {
    wsUrlObj.protocol = 'ws:';
    httpUrlObj.protocol = 'http:';
  }
  // Remove trailing slash for clean client/SDK URLs
  const strip = (value: string) => value.replace(/\/+$/, '');
  return {
    wsUrl: strip(wsUrlObj.toString()),
    httpUrl: strip(httpUrlObj.toString()),
  };
}

export function readLiveKitConfig(env: Record<string, string | undefined> = process.env): LiveKitConfig | null {
  const apiKey = (env.LIVEKIT_API_KEY || '').trim();
  const apiSecret = (env.LIVEKIT_API_SECRET || '').trim();
  const urls = normalizeLiveKitUrls(env.LIVEKIT_URL || '');
  if (!urls || !apiKey || !apiSecret) return null;
  return {
    wsUrl: urls.wsUrl,
    httpUrl: urls.httpUrl,
    apiKey,
    apiSecret,
    roomPrefix: sanitizeRoomPrefix(env.LIVEKIT_ROOM_PREFIX),
  };
}

function isNotFoundError(error: unknown): boolean {
  if (error instanceof TwirpError) {
    if (error.status === 404 || error.code === 'not_found') return true;
  }
  if (error && typeof error === 'object') {
    const status = (error as {status?: unknown}).status;
    const code = (error as {code?: unknown}).code;
    if (status === 404 || code === 'not_found') return true;
  }
  const message = error instanceof Error ? error.message : String(error ?? '');
  return /not[\s_-]?found|does not exist|no such/i.test(message);
}

function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`${label} timed out after ${ms}ms`)), ms);
    timer.unref?.();
    promise.then(
      value => { clearTimeout(timer); resolve(value); },
      error => { clearTimeout(timer); reject(error); },
    );
  });
}

export function createPlazaCallService(env: Record<string, string | undefined> = process.env): PlazaCallService {
  let cachedSignature = '';
  let cachedConfig: LiveKitConfig | null = null;
  let cachedRoomService: RoomServiceClient | null = null;

  function resolveConfig(): LiveKitConfig | null {
    const sig = `${env.LIVEKIT_URL || ''}|${env.LIVEKIT_API_KEY || ''}|${env.LIVEKIT_API_SECRET || ''}|${env.LIVEKIT_ROOM_PREFIX || ''}`;
    if (sig !== cachedSignature) {
      cachedSignature = sig;
      cachedConfig = readLiveKitConfig(env);
      cachedRoomService = cachedConfig
        ? new RoomServiceClient(cachedConfig.httpUrl, cachedConfig.apiKey, cachedConfig.apiSecret)
        : null;
    }
    return cachedConfig;
  }

  function livekitRoomName(roomId: PlazaRoomId): string {
    const prefix = resolveConfig()?.roomPrefix ?? sanitizeRoomPrefix(env.LIVEKIT_ROOM_PREFIX);
    return `${prefix}-${roomId}`;
  }

  return {
    isConfigured() {
      return resolveConfig() !== null;
    },

    livekitRoomName,

    async issueAudioToken({roomId, userId, nickname}: IssueAudioTokenInput): Promise<PlazaCallCredentials> {
      const config = resolveConfig();
      if (!config) {
        throw new Error('LiveKit is not configured.');
      }
      const livekitRoom = `${config.roomPrefix}-${roomId}`;
      const safeName = (nickname || '参加者').slice(0, 32);
      const token = new AccessToken(config.apiKey, config.apiSecret, {
        identity: userId,
        name: safeName,
        ttl: TOKEN_TTL_SECONDS,
      });
      token.addGrant({
        roomJoin: true,
        room: livekitRoom,
        canPublish: true,
        canSubscribe: true,
        canPublishData: false,
        canPublishSources: [TrackSource.MICROPHONE],
      });
      const jwt = await token.toJwt();
      return {
        roomId,
        url: config.wsUrl,
        token: jwt,
        livekitRoom,
        expiresAt: Date.now() + TOKEN_TTL_SECONDS * 1000,
      };
    },

    async removeParticipant(roomId: PlazaRoomId, userId: string): Promise<RemoveParticipantResult> {
      const config = resolveConfig();
      if (!config || !cachedRoomService) {
        return {ok: true, alreadyAbsent: true};
      }
      const livekitRoom = `${config.roomPrefix}-${roomId}`;
      const revokeTokenTs = BigInt(Math.floor(Date.now() / 1000));
      try {
        await withTimeout(
          cachedRoomService.removeParticipant(livekitRoom, userId, {revokeTokenTs}),
          REMOVE_TIMEOUT_MS,
          'LiveKit removeParticipant',
        );
        return {ok: true};
      } catch (error) {
        if (isNotFoundError(error)) {
          return {ok: true, alreadyAbsent: true};
        }
        const reason = error instanceof Error ? error.message : 'unknown error';
        console.warn(`[plaza-call] removeParticipant failed for room=${roomId}:`, reason);
        return {ok: false, reason};
      }
    },
  };
}
