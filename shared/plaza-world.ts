import type {AvatarAppearance} from './demo-profile';
import {isPlazaRoomId, type PlazaRoomCounts, type PlazaRoomId} from './plaza-rooms';

export const plazaWorldPath = '/api/plaza/world';
export const PLAZA_SPEECH_MAX_LENGTH = 60;
export const PLAZA_SPEECH_DURATION_MS = 6500;

export const PLAZA_EMOTES = ['wave', 'clap', 'cheer', 'bow'] as const;
export type PlazaEmoteId = (typeof PLAZA_EMOTES)[number];

const EMOTE_SET = new Set<string>(PLAZA_EMOTES);

export function isPlazaEmoteId(value: unknown): value is PlazaEmoteId {
  return typeof value === 'string' && EMOTE_SET.has(value);
}

export type WorldPose = {
  x: number;
  y: number;
  z: number;
  yaw: number;
  speed: number;
  /** Optional motion state: 0 = grounded/walk, 1 = jump, 2 = sit */
  action?: 0 | 1 | 2;
};

export type WorldPeer = {
  id: string;
  nickname?: string;
  gender: string;
  avatarId: string;
  appearance: AvatarAppearance | null;
  pose: WorldPose;
  roomId?: PlazaRoomId | null;
};

export type WorldPoseUpdate = {
  id: string;
  pose: WorldPose;
};

export type PlazaRoomErrorCode =
  | 'full'
  | 'invalid'
  | 'busy'
  | 'leave_failed'
  | 'not_in_room';

export type PlazaCallCredentials = {
  roomId: PlazaRoomId;
  url: string;
  token: string;
  livekitRoom: string;
  expiresAt: number;
};

export type PlazaCallUnavailableReason = 'not_configured' | 'token_error';

export type HighFiveCommand =
  | {type: 'high-five-invite'; targetId: string}
  | {type: 'high-five-reply'; inviteId: string; accept: boolean};

export type HighFiveNotice =
  | {type: 'high-five-pending'; inviteId: string; incoming: boolean; nickname: string}
  | {type: 'high-five-end'; reason: 'unavailable' | 'busy' | 'distance' | 'moving' | 'expired' | 'cancelled'};

export type ClientWorldMessage =
  | {type: 'pose'; pose: WorldPose}
  | {type: 'enterRoom'; roomId: PlazaRoomId; requestId: string}
  | {type: 'leaveRoom'; requestId: string}
  | {type: 'requestCallToken'; requestId: string}
  | {type: 'speech'; text: string}
  | {type: 'emote'; emote: PlazaEmoteId};

export type WorldMessage =
  | HighFiveNotice
  | {type: 'high-five'; fromId: string; toId: string}
  | {type: 'speech'; id: string; text: string; nickname?: string; sentAt: number}
  | {type: 'emote'; id: string; emote: PlazaEmoteId; sentAt: number}
  | {type: 'snapshot'; peers: WorldPeer[]; roomCounts?: PlazaRoomCounts; currentRoomId?: PlazaRoomId | null}
  | {type: 'joined'; peer: WorldPeer}
  | {type: 'pose'; id: string; pose: WorldPose}
  | {type: 'poses'; updates: WorldPoseUpdate[]}
  | {type: 'left'; id: string}
  | {type: 'peerRoom'; id: string; roomId: PlazaRoomId | null}
  | {type: 'roomCounts'; counts: PlazaRoomCounts}
  | {type: 'roomChanged'; requestId: string; roomId: PlazaRoomId | null; counts: PlazaRoomCounts}
  | {type: 'roomError'; requestId: string; code: PlazaRoomErrorCode; message: string; roomId: PlazaRoomId | null; counts: PlazaRoomCounts}
  | ({type: 'callCredentials'; requestId: string} & PlazaCallCredentials)
  | {type: 'callUnavailable'; requestId: string; roomId: PlazaRoomId; reason: PlazaCallUnavailableReason; message: string};

export function highFiveObstacle(a: WorldPose, b: WorldPose) {
  if (a.action || b.action || a.speed > 0.05 || b.speed > 0.05) return 'moving';
  const distance = Math.hypot(a.x - b.x, a.z - b.z);
  if (distance < 0.5 || distance > 1.6 || Math.abs(a.y - b.y) > 0.2) return 'distance';
  return null;
}

export function readHighFiveCommand(value: unknown): HighFiveCommand | null {
  if (!value || typeof value !== 'object') return null;
  const {type, targetId, inviteId, accept} = value as Record<string, unknown>;
  if (type === 'high-five-invite' && typeof targetId === 'string' && targetId.length > 0 && targetId.length <= 128)
    return {type, targetId};
  if (type === 'high-five-reply' && typeof inviteId === 'string' && typeof accept === 'boolean')
    return {type, inviteId, accept};
  return null;
}

export function readWorldPose(value: unknown): WorldPose | null {
  if (!value || typeof value !== 'object') return null;
  const {x, y, z, yaw, speed, action} = value as Partial<WorldPose>;
  if (typeof x !== 'number' || typeof y !== 'number' || typeof z !== 'number' ||
      typeof yaw !== 'number' || typeof speed !== 'number' ||
      ![x, y, z, yaw, speed].every(Number.isFinite)) return null;
  if (Math.abs(x) > 2000 || Math.abs(z) > 2000 || y < -25 || y > 500 ||
      yaw < 0 || yaw >= 360 || speed < 0 || speed > 12) return null;
  if (action !== undefined && action !== 0 && action !== 1 && action !== 2) return null;
  return action !== undefined ? {x, y, z, yaw, speed, action} : {x, y, z, yaw, speed};
}

function validRequestId(value: unknown): value is string {
  return typeof value === 'string' && value.length >= 1 && value.length <= 64 && /^[a-zA-Z0-9._-]+$/.test(value);
}

export function sanitizePlazaSpeech(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const cleaned = value
    .replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return null;
  const chars = Array.from(cleaned);
  if (chars.length > PLAZA_SPEECH_MAX_LENGTH) return null;
  return cleaned;
}

export function readClientWorldMessage(value: unknown): ClientWorldMessage | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;
  if (!('type' in record)) {
    const pose = readWorldPose(record);
    return pose ? {type: 'pose', pose} : null;
  }
  switch (record.type) {
    case 'pose': {
      const pose = readWorldPose(record.pose);
      return pose ? {type: 'pose', pose} : null;
    }
    case 'enterRoom': {
      if (!isPlazaRoomId(record.roomId) || !validRequestId(record.requestId)) return null;
      return {type: 'enterRoom', roomId: record.roomId, requestId: record.requestId};
    }
    case 'leaveRoom': {
      if (!validRequestId(record.requestId)) return null;
      return {type: 'leaveRoom', requestId: record.requestId};
    }
    case 'requestCallToken': {
      if (!validRequestId(record.requestId)) return null;
      return {type: 'requestCallToken', requestId: record.requestId};
    }
    case 'speech': {
      const text = sanitizePlazaSpeech(record.text);
      return text ? {type: 'speech', text} : null;
    }
    case 'emote': {
      return isPlazaEmoteId(record.emote) ? {type: 'emote', emote: record.emote} : null;
    }
    default:
      return null;
  }
}
