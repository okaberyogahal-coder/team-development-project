import type {IncomingMessage} from 'node:http';
import type {Duplex} from 'node:stream';
import {WebSocket, WebSocketServer} from 'ws';
import {AUTH_AVATARS} from '../../shared/auth/validation';
import {validAppearance} from '../../shared/demo-profile';
import {readClientWorldMessage, readHighFiveCommand, type WorldMessage, type WorldPeer, type WorldPose} from '../../shared/plaza-world';
import {worldProfileReady} from '../../shared/profile-demographics';
import {authOrigins} from '../auth/config';
import {readAccountWorldSession} from '../auth/session';
import {getSharedDatabase} from '../db/connection';
import {createPlazaCallService, type PlazaCallService} from './call-service';
import {createHighFives} from './high-five';
import {createPlazaRoomCoordinator} from './room-manager';

const heartbeatMs = 10_000;
const presenceTouchMs = 15_000;
const poseFlushMs = 50;
const minPoseIntervalMs = 25;
const maxConnections = 50;
const maxPending = 20;
const maxHeartbeatErrors = 3;
const roomControlWindowMs = 5_000;
const maxRoomControlsPerWindow = 12;
const speechCooldownMs = 1_000;
const emoteCooldownMs = 800;

type Connection = {
  ws: WebSocket;
  id: string;
  sessionId: string;
  peer: WorldPeer | null;
  connectedAt: number;
  pongAt: number;
  stopping: boolean;
  stop: (code: number) => void;
};

function reject(socket: Duplex, status: string) {
  if (!socket.destroyed) socket.end(`HTTP/1.1 ${status}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`);
}

export function createWorldSocket(options?: {callService?: PlazaCallService}) {
  const wss = new WebSocketServer({noServer: true, maxPayload: 2048});
  const callService = options?.callService ?? createPlazaCallService();
  const connections = new Map<string, Connection>();
  const pendingPoses = new Map<string, WorldPose>();
  let pending = 0;
  let heartbeat: ReturnType<typeof setInterval> | null = null;
  let poseFlusher: ReturnType<typeof setInterval> | null = null;
  let validating = false;
  let heartbeatFailures = 0;
  let lastPresenceTouchAt = 0;
  const getDatabase = () => getSharedDatabase();
  const highFives = createHighFives(
    connections,
    async (a, b) => Boolean(await getDatabase().friendConnection.findFirst({
      where: {
        status: 'ACCEPTED',
        userAId: a < b ? a : b,
        userBId: a < b ? b : a,
        userA: {deletedAt: null, status: {not: 'SUSPENDED'}},
        userB: {deletedAt: null, status: {not: 'SUSPENDED'}},
      },
      select: {userAId: true},
    })),
    (player, notice) => send(player.ws, notice),
    (fromId, toId) => {
      flushPendingPoses();
      const payload = JSON.stringify({type: 'high-five', fromId, toId} satisfies WorldMessage);
      for (const player of connections.values()) if (player.peer) sendSerialized(player.ws, payload);
    },
  );

  function sendSerialized(ws: WebSocket, payload: string) {
    if (ws.readyState !== WebSocket.OPEN) return;
    if (ws.bufferedAmount > 128_000) { ws.terminate(); return; }
    ws.send(payload);
  }

  function send(ws: WebSocket, message: WorldMessage) {
    sendSerialized(ws, JSON.stringify(message));
  }

  function broadcast(sender: Connection, message: WorldMessage) {
    const payload = JSON.stringify(message);
    for (const other of connections.values()) {
      if (other !== sender && other.peer) sendSerialized(other.ws, payload);
    }
  }

  function broadcastAll(message: WorldMessage) {
    const payload = JSON.stringify(message);
    for (const other of connections.values()) {
      if (other.peer) sendSerialized(other.ws, payload);
    }
  }

  const roomCoordinator = createPlazaRoomCoordinator(callService, {
    sendToMember(memberId, message) {
      const target = connections.get(memberId);
      if (target && !target.stopping) send(target.ws, message);
    },
    broadcastAll(message) {
      broadcastAll(message);
    },
    broadcastOthers(excludeMemberId, message) {
      const payload = JSON.stringify(message);
      for (const other of connections.values()) {
        if (other.id !== excludeMemberId && other.peer) {
          if (message.type === 'peerRoom' && other.peer.id === message.id) continue;
          sendSerialized(other.ws, payload);
        }
      }
      if (message.type === 'peerRoom') {
        const subject = connections.get(message.id);
        if (subject?.peer) subject.peer.roomId = message.roomId;
      }
    },
  });

  function flushPendingPoses() {
    highFives.tick();
    if (pendingPoses.size === 0) return;
    const entries = Array.from(pendingPoses.entries());
    pendingPoses.clear();
    if (connections.size <= 1) return;
    if (entries.length === 1) {
      const [senderId, pose] = entries[0];
      const payload = JSON.stringify({type: 'poses', updates: [{id: senderId, pose}]} satisfies WorldMessage);
      for (const other of connections.values()) {
        if (other.id !== senderId && other.peer) sendSerialized(other.ws, payload);
      }
      return;
    }
    const allUpdates = entries.map(([id, pose]) => ({id, pose}));
    const allPayload = JSON.stringify({type: 'poses', updates: allUpdates} satisfies WorldMessage);
    for (const other of connections.values()) {
      if (!other.peer) continue;
      if (!entries.some(([id]) => id === other.id)) {
        sendSerialized(other.ws, allPayload);
      } else {
        const filtered = allUpdates.filter(item => item.id !== other.id);
        if (filtered.length > 0) sendSerialized(other.ws, JSON.stringify({type: 'poses', updates: filtered} satisfies WorldMessage));
      }
    }
  }

  function stopHeartbeatIfIdle() {
    if (connections.size === 0) {
      if (heartbeat) {
        clearInterval(heartbeat);
        heartbeat = null;
      }
      if (poseFlusher) {
        clearInterval(poseFlusher);
        poseFlusher = null;
      }
      pendingPoses.clear();
    }
  }

  function remove(connection: Connection) {
    if (connections.get(connection.id) !== connection) return;
    connections.delete(connection.id);
    highFives.remove(connection);
    pendingPoses.delete(connection.id);
    roomCoordinator.removeMember(connection.id);
    if (connection.peer) broadcast(connection, {type: 'left', id: connection.id});
    stopHeartbeatIfIdle();
  }

  async function runHeartbeat() {
    const now = Date.now();
    const active: Connection[] = [];
    for (const connection of Array.from(connections.values())) {
      if (now - connection.pongAt > 2 * heartbeatMs || (!connection.peer && now - connection.connectedAt > heartbeatMs)) {
        remove(connection);
        connection.ws.terminate();
        continue;
      }
      if (connection.ws.readyState === WebSocket.OPEN) connection.ws.ping();
      if (!connection.stopping && connection.peer) active.push(connection);
    }
    if (!active.length || validating) return;
    validating = true;
    try {
      const nowDate = new Date();
      const sessionIds = active.map(connection => connection.sessionId);
      const valid = await getDatabase().authSession.findMany({
        where: {
          id: {in: sessionIds},
          expiresAt: {gt: nowDate},
          user: {deletedAt: null, status: {not: 'SUSPENDED'}},
        },
        select: {id: true, userId: true},
      });
      const validBySession = new Map(valid.map(row => [row.id, row.userId]));
      const validSessionIds: string[] = [];
      for (const connection of active) {
        if (connections.get(connection.id) !== connection || connection.stopping) continue;
        if (validBySession.get(connection.sessionId) !== connection.id) {
          connection.stop(4401);
        } else {
          validSessionIds.push(connection.sessionId);
        }
      }
      if (validSessionIds.length > 0 && now - lastPresenceTouchAt >= presenceTouchMs) {
        await getDatabase().plazaPresence.updateMany({
          where: {sessionId: {in: validSessionIds}},
          data: {lastSeenAt: nowDate},
        });
        lastPresenceTouchAt = now;
      }
      heartbeatFailures = 0;
    } catch {
      heartbeatFailures++;
      if (heartbeatFailures >= maxHeartbeatErrors) {
        heartbeatFailures = 0;
        for (const connection of active) {
          if (connections.get(connection.id) === connection && !connection.stopping) connection.stop(1011);
        }
      }
    } finally {
      validating = false;
    }
  }

  function ensureHeartbeat() {
    if (!heartbeat) {
      heartbeat = setInterval(() => { void runHeartbeat(); }, heartbeatMs);
      heartbeat.unref();
    }
    if (!poseFlusher) {
      poseFlusher = setInterval(flushPendingPoses, poseFlushMs);
      poseFlusher.unref();
    }
  }

  async function upgrade(request: IncomingMessage, socket: Duplex, head: Buffer) {
    const ignoreSocketError = () => socket.destroy();
    socket.on('error', ignoreSocketError);
    const origin = request.headers.origin;
    if (!origin || !authOrigins().origins.includes(origin)) return reject(socket, '403 Forbidden');
    if (pending >= maxPending) return reject(socket, '503 Service Unavailable');
    pending++;
    try {
      const headers = new Headers({cookie: request.headers.cookie || ''});
      const account = await readAccountWorldSession(headers, getDatabase);
      const profile = account?.user.profile;
      if (!account) return reject(socket, '401 Unauthorized');
      if (!profile || !worldProfileReady(profile)) return reject(socket, '403 Forbidden');
      if (socket.destroyed || socket.writableEnded) return;
      const id = account.user.id;
      if (!connections.has(id) && connections.size >= maxConnections) return reject(socket, '503 Service Unavailable');
      const seenAt = new Date();
      await getDatabase().plazaPresence.upsert({
        where: {sessionId: account.sessionId},
        create: {sessionId: account.sessionId, lastSeenAt: seenAt},
        update: {lastSeenAt: seenAt},
      });
      if (socket.destroyed || socket.writableEnded) return;
      socket.off('error', ignoreSocketError);
      wss.handleUpgrade(request, socket, head, ws => {
        ws.on('error', () => ws.terminate());
        const previous = connections.get(id);
        if (previous) {
          remove(previous);
          previous.ws.close(4409, 'Replaced by another connection');
        }
        if (connections.size >= maxConnections) { ws.close(1013); return; }
        const connectedAt = Date.now();
        const connection: Connection = {
          ws,
          id,
          sessionId: account.sessionId,
          peer: null,
          connectedAt,
          pongAt: connectedAt,
          stopping: false,
          stop(code: number) {
            connection.stopping = true;
            remove(connection);
            ws.close(code);
          },
        };
        connections.set(id, connection);
        ensureHeartbeat();
        let lastPoseAt = 0;
        let lastSpeechAt = 0;
        let lastEmoteAt = 0;
        let stationarySettled = false;
        let controlWindowStart = 0;
        let controlCount = 0;
        ws.on('pong', () => { connection.pongAt = Date.now(); });
        ws.on('close', () => { remove(connection); });
        ws.on('message', (data, binary) => {
          if (connection.stopping || ws.readyState !== WebSocket.OPEN) return;
          const now = Date.now();
          try {
            if (binary) { connection.stop(1003); return; }
            const value: unknown = JSON.parse(data.toString());
            const command = readHighFiveCommand(value);
            if (command) {
              void highFives.handle(connection, command).catch(() => connection.stop(1011));
              return;
            }
            const parsed = readClientWorldMessage(value);
            if (!parsed) { connection.stop(1008); return; }

            if (parsed.type === 'speech') {
              if (!connection.peer) return;
              if (now - lastSpeechAt < speechCooldownMs) return;
              lastSpeechAt = now;
              const senderRoomId = roomCoordinator.getRoomId(id);
              const payload = JSON.stringify({
                type: 'speech',
                id,
                text: parsed.text,
                nickname: connection.peer.nickname || '',
                sentAt: now,
              } satisfies WorldMessage);
              for (const other of connections.values()) {
                if (!other.peer || other.stopping) continue;
                if (roomCoordinator.getRoomId(other.id) !== senderRoomId) continue;
                sendSerialized(other.ws, payload);
              }
              return;
            }

            if (parsed.type === 'emote') {
              if (!connection.peer) return;
              if (now - lastEmoteAt < emoteCooldownMs) return;
              lastEmoteAt = now;
              broadcast(connection, {
                type: 'emote',
                id,
                emote: parsed.emote,
                sentAt: now,
              });
              return;
            }

            if (parsed.type !== 'pose') {
              if (!connection.peer) return;
              if (now - controlWindowStart > roomControlWindowMs) {
                controlWindowStart = now;
                controlCount = 0;
              }
              if (++controlCount > maxRoomControlsPerWindow) return;
              if (parsed.type === 'enterRoom') {
                void roomCoordinator.enterRoom(id, parsed.roomId, parsed.requestId);
              } else if (parsed.type === 'leaveRoom') {
                void roomCoordinator.leaveRoom(id, parsed.requestId);
              } else if (parsed.type === 'requestCallToken') {
                void roomCoordinator.requestCallToken(id, parsed.requestId);
              }
              return;
            }

            const pose = parsed.pose;
            if (connection.peer) {
              const isStop = pose.speed === 0 && connection.peer.pose.speed > 0;
              const isFirstSettle = pose.speed === 0 && connection.peer.pose.speed === 0 && !stationarySettled;
              if (!isStop && !isFirstSettle && now - lastPoseAt < minPoseIntervalMs) return;
              if (pose.speed > 0) stationarySettled = false;
              else if (isFirstSettle) stationarySettled = true;
              lastPoseAt = now;
              connection.peer.pose = pose;
              pendingPoses.set(id, pose);
              return;
            }
            lastPoseAt = now;
            const peer: WorldPeer = {
              id,
              nickname: profile.nickname || '',
              gender: profile.gender!,
              avatarId: AUTH_AVATARS.find(avatar => avatar === profile.avatarId) || 'sprout',
              appearance: validAppearance(profile.avatarAppearance) ? profile.avatarAppearance : null,
              pose,
              roomId: null,
            };
            roomCoordinator.registerMember(id, peer.nickname || '参加者');
            const peers = Array.from(connections.values()).flatMap(other =>
              other.peer ? [{...other.peer, roomId: roomCoordinator.getRoomId(other.id)}] : [],
            );
            connection.peer = peer;
            send(ws, {
              type: 'snapshot',
              peers,
              roomCounts: roomCoordinator.getRoomCounts(),
              currentRoomId: null,
            });
            broadcast(connection, {type: 'joined', peer});
          } catch {
            connection.stop(1008);
          }
        });
      });
    } catch {
      reject(socket, '503 Service Unavailable');
    } finally {
      pending--;
    }
  }

  function close(): Promise<void> {
    if (heartbeat) {
      clearInterval(heartbeat);
      heartbeat = null;
    }
    if (poseFlusher) {
      clearInterval(poseFlusher);
      poseFlusher = null;
    }
    pendingPoses.clear();
    roomCoordinator.clearAll();
    for (const connection of Array.from(connections.values())) {
      connection.stopping = true;
      connections.delete(connection.id);
      highFives.remove(connection);
      if (connection.ws.readyState === WebSocket.OPEN || connection.ws.readyState === WebSocket.CONNECTING) {
        connection.ws.close(1001, 'Server shutting down');
      }
    }
    return new Promise(resolve => {
      const forceTerminate = setTimeout(() => {
        for (const client of wss.clients) client.terminate();
      }, 2_500);
      forceTerminate.unref();
      wss.close(() => {
        clearTimeout(forceTerminate);
        resolve();
      });
    });
  }

  return {upgrade, close};
}
