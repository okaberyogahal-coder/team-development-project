import type {AvatarAppearance} from './demo-profile';

export const plazaWorldPath = '/api/plaza/world';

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
};

export type WorldPoseUpdate = {
  id: string;
  pose: WorldPose;
};

export type WorldMessage =
  | {type: 'snapshot'; peers: WorldPeer[]}
  | {type: 'joined'; peer: WorldPeer}
  | {type: 'pose'; id: string; pose: WorldPose}
  | {type: 'poses'; updates: WorldPoseUpdate[]}
  | {type: 'left'; id: string};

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
