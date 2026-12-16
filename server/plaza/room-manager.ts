import {
  emptyRoomCounts,
  findPlazaRoom,
  PLAZA_ROOM_CAPACITY,
  type PlazaRoomCounts,
  type PlazaRoomId,
} from '../../shared/plaza-rooms';
import type {WorldMessage} from '../../shared/plaza-world';
import type {PlazaCallService} from './call-service';

type MemberState = {
  id: string;
  nickname: string;
  roomId: PlazaRoomId | null;
  reservedRoomId: PlazaRoomId | null;
  transitioning: boolean;
  generation: number;
};

export type RoomCoordinatorEvents = {
  sendToMember: (memberId: string, message: WorldMessage) => void;
  broadcastAll: (message: WorldMessage) => void;
  broadcastOthers: (excludeMemberId: string, message: WorldMessage) => void;
};

export function createPlazaRoomCoordinator(
  callService: PlazaCallService,
  events: RoomCoordinatorEvents,
) {
  const members = new Map<string, MemberState>();

  function getRoomCounts(): PlazaRoomCounts {
    const counts = emptyRoomCounts();
    for (const member of members.values()) {
      if (member.roomId) counts[member.roomId]++;
      if (member.reservedRoomId && member.reservedRoomId !== member.roomId) {
        counts[member.reservedRoomId]++;
      }
    }
    return counts;
  }

  function getRoomId(memberId: string): PlazaRoomId | null {
    return members.get(memberId)?.roomId ?? null;
  }

  function registerMember(memberId: string, nickname: string) {
    const existing = members.get(memberId);
    if (existing) removeMember(memberId);
    members.set(memberId, {
      id: memberId,
      nickname,
      roomId: null,
      reservedRoomId: null,
      transitioning: false,
      generation: 0,
    });
  }

  function removeMember(memberId: string): boolean {
    const member = members.get(memberId);
    if (!member) return false;
    const prevRoom = member.roomId;
    const prevReserved = member.reservedRoomId;
    member.generation++;
    member.roomId = null;
    member.reservedRoomId = null;
    member.transitioning = false;
    members.delete(memberId);

    if (prevRoom && callService.isConfigured()) {
      void callService.removeParticipant(prevRoom, memberId);
    }
    if (prevReserved && prevReserved !== prevRoom && callService.isConfigured()) {
      void callService.removeParticipant(prevReserved, memberId);
    }
    if (prevRoom || prevReserved) {
      events.broadcastAll({type: 'roomCounts', counts: getRoomCounts()});
      return true;
    }
    return false;
  }

  async function issueCredentialsForCurrentRoom(
    member: MemberState,
    roomId: PlazaRoomId,
    requestId: string,
    expectedGen: number,
  ) {
    if (!callService.isConfigured()) {
      if (members.get(member.id) !== member || member.generation !== expectedGen || member.roomId !== roomId) return;
      events.sendToMember(member.id, {
        type: 'callUnavailable',
        requestId,
        roomId,
        reason: 'not_configured',
        message: '音声通話サーバー（LiveKit）が未設定のため、現在はお題を見ながら交流できます。',
      });
      return;
    }
    try {
      const credentials = await callService.issueAudioToken({
        roomId,
        userId: member.id,
        nickname: member.nickname,
      });
      if (members.get(member.id) !== member || member.generation !== expectedGen || member.roomId !== roomId) return;
      events.sendToMember(member.id, {
        type: 'callCredentials',
        requestId,
        ...credentials,
      });
    } catch (error) {
      console.warn('[plaza-call] failed to issue audio token:', error instanceof Error ? error.message : 'unknown');
      if (members.get(member.id) !== member || member.generation !== expectedGen || member.roomId !== roomId) return;
      events.sendToMember(member.id, {
        type: 'callUnavailable',
        requestId,
        roomId,
        reason: 'token_error',
        message: '音声通話の接続準備に失敗しました。「再接続」をお試しください。',
      });
    }
  }

  async function enterRoom(memberId: string, targetRoomId: PlazaRoomId, requestId: string) {
    const member = members.get(memberId);
    const targetRoom = findPlazaRoom(targetRoomId);
    if (!member || !targetRoom) {
      if (member) {
        events.sendToMember(memberId, {
          type: 'roomError',
          requestId,
          code: 'invalid',
          message: '指定された交流室が見つかりません。',
          roomId: member.roomId,
          counts: getRoomCounts(),
        });
      }
      return;
    }

    if (member.transitioning) {
      events.sendToMember(memberId, {
        type: 'roomError',
        requestId,
        code: 'busy',
        message: '部屋を移動中です。少しお待ちください。',
        roomId: member.roomId,
        counts: getRoomCounts(),
      });
      return;
    }

    if (member.roomId === targetRoomId) {
      const gen = member.generation;
      events.sendToMember(memberId, {
        type: 'roomChanged',
        requestId,
        roomId: targetRoomId,
        counts: getRoomCounts(),
      });
      await issueCredentialsForCurrentRoom(member, targetRoomId, requestId, gen);
      return;
    }

    const currentCounts = getRoomCounts();
    if (currentCounts[targetRoomId] >= PLAZA_ROOM_CAPACITY) {
      events.sendToMember(memberId, {
        type: 'roomError',
        requestId,
        code: 'full',
        message: `${targetRoom.name}は満員です（${PLAZA_ROOM_CAPACITY}/${PLAZA_ROOM_CAPACITY}人）。空きが出るまでお待ちください。`,
        roomId: member.roomId,
        counts: currentCounts,
      });
      return;
    }

    // Reserve destination synchronously before any await (BR-03).
    const previousRoomId = member.roomId;
    member.reservedRoomId = targetRoomId;
    member.transitioning = true;
    const gen = ++member.generation;

    if (previousRoomId && callService.isConfigured()) {
      const removal = await callService.removeParticipant(previousRoomId, memberId);
      if (members.get(memberId) !== member || member.generation !== gen) return;
      if (!removal.ok) {
        member.reservedRoomId = null;
        member.transitioning = false;
        events.sendToMember(memberId, {
          type: 'roomError',
          requestId,
          code: 'leave_failed',
          message: '前の部屋の通話切断を確認できませんでした。ロビーへ戻ってから入り直してください。',
          roomId: member.roomId,
          counts: getRoomCounts(),
        });
        return;
      }
    }

    if (members.get(memberId) !== member || member.generation !== gen) return;

    member.roomId = targetRoomId;
    member.reservedRoomId = null;
    member.transitioning = false;

    const committedCounts = getRoomCounts();
    events.sendToMember(memberId, {
      type: 'roomChanged',
      requestId,
      roomId: targetRoomId,
      counts: committedCounts,
    });
    events.broadcastOthers(memberId, {type: 'peerRoom', id: memberId, roomId: targetRoomId});
    events.broadcastAll({type: 'roomCounts', counts: committedCounts});

    await issueCredentialsForCurrentRoom(member, targetRoomId, requestId, gen);
  }

  async function leaveRoom(memberId: string, requestId: string) {
    const member = members.get(memberId);
    if (!member) return;

    const previousRoomId = member.roomId;
    const previousReserved = member.reservedRoomId;
    const gen = ++member.generation;
    member.roomId = null;
    member.reservedRoomId = null;
    member.transitioning = false;

    if (previousRoomId && callService.isConfigured()) {
      await callService.removeParticipant(previousRoomId, memberId);
    }
    if (previousReserved && previousReserved !== previousRoomId && callService.isConfigured()) {
      void callService.removeParticipant(previousReserved, memberId);
    }

    if (members.get(memberId) !== member || member.generation !== gen) return;

    const counts = getRoomCounts();
    events.sendToMember(memberId, {
      type: 'roomChanged',
      requestId,
      roomId: null,
      counts,
    });
    if (previousRoomId !== null) {
      events.broadcastOthers(memberId, {type: 'peerRoom', id: memberId, roomId: null});
    }
    events.broadcastAll({type: 'roomCounts', counts});
  }

  async function requestCallToken(memberId: string, requestId: string) {
    const member = members.get(memberId);
    if (!member) return;
    if (member.transitioning) {
      events.sendToMember(memberId, {
        type: 'roomError',
        requestId,
        code: 'busy',
        message: '部屋を移動中です。少しお待ちください。',
        roomId: member.roomId,
        counts: getRoomCounts(),
      });
      return;
    }
    if (!member.roomId) {
      events.sendToMember(memberId, {
        type: 'roomError',
        requestId,
        code: 'not_in_room',
        message: '交流室に入室していないため通話に接続できません。',
        roomId: null,
        counts: getRoomCounts(),
      });
      return;
    }
    await issueCredentialsForCurrentRoom(member, member.roomId, requestId, member.generation);
  }

  function clearAll() {
    for (const member of Array.from(members.values())) {
      removeMember(member.id);
    }
  }

  return {
    registerMember,
    removeMember,
    getRoomId,
    getRoomCounts,
    enterRoom,
    leaveRoom,
    requestCallToken,
    clearAll,
  };
}
