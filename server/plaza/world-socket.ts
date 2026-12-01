import type {IncomingMessage} from 'node:http';
import type {Duplex} from 'node:stream';
import {WebSocket, WebSocketServer} from 'ws';
import {AUTH_AVATARS} from '../../shared/auth/validation';
import {validAppearance} from '../../shared/demo-profile';
import {readWorldPose, type WorldMessage, type WorldPeer} from '../../shared/plaza-world';
import {worldProfileReady} from '../../shared/profile-demographics';
import {authOrigins} from '../auth/config';
import {readAccountSession} from '../auth/session';
import {createDatabase} from '../db/connection';

const heartbeatMs = 10_000;
const maxConnections = 50;
const maxPending = 20;

type Connection = {
  ws: WebSocket;
  id: string;
  peer: WorldPeer | null;
  pongAt: number;
};

function reject(socket: Duplex, status: string) {
  if (!socket.destroyed) socket.end(`HTTP/1.1 ${status}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`);
}

export function createWorldSocket() {
  const wss = new WebSocketServer({noServer: true, maxPayload: 1024});
  const connections = new Map<string, Connection>();
  let database: ReturnType<typeof createDatabase> | undefined;
  let pending = 0;
  const getDatabase = () => database ??= createDatabase(process.env.DATABASE_URL || '');

  function send(ws: WebSocket, message: WorldMessage) {
    if (ws.readyState !== WebSocket.OPEN) return;
    if (ws.bufferedAmount > 128_000) { ws.terminate(); return; }
    ws.send(JSON.stringify(message));
  }

  function broadcast(sender: Connection, message: WorldMessage) {
    for (const other of connections.values()) {
      if (other !== sender && other.peer) send(other.ws, message);
    }
  }

  function remove(connection: Connection) {
    if (connections.get(connection.id) !== connection) return;
    connections.delete(connection.id);
    if (connection.peer) broadcast(connection, {type: 'left', id: connection.id});
  }

  async function upgrade(request: IncomingMessage, socket: Duplex, head: Buffer) {
    const origin = request.headers.origin;
    if (!origin || !authOrigins().origins.includes(origin)) return reject(socket, '403 Forbidden');
    if (pending >= maxPending) return reject(socket, '503 Service Unavailable');
    pending++;
    const ignoreSocketError = () => socket.destroy();
    socket.on('error', ignoreSocketError);
    try {
      const headers = new Headers({cookie: request.headers.cookie || ''});
      const account = await readAccountSession(headers, getDatabase);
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
        const connection: Connection = {ws, id, peer: null, pongAt: Date.now()};
        connections.set(id, connection);
        let lastPoseAt = 0;
        let validating = false;
        let stopping = false;
        const stop = (code: number) => {
          stopping = true;
          remove(connection);
          ws.close(code);
        };
        const heartbeat = setInterval(async () => {
          if (Date.now() - connection.pongAt > 2 * heartbeatMs || !connection.peer) {
            remove(connection);
            ws.terminate();
            return;
          }
          if (ws.readyState === WebSocket.OPEN) ws.ping();
          if (validating || stopping) return;
          validating = true;
          try {
            const session = await getDatabase().authSession.findFirst({where: {
              id: account.sessionId, userId: id, expiresAt: {gt: new Date()},
              user: {deletedAt: null, status: {not: 'SUSPENDED'}},
            }, select: {id: true}});
            if (!session) stop(4401);
          } catch {
            stop(1011);
          } finally {
            validating = false;
          }
        }, heartbeatMs);
        ws.on('pong', () => { connection.pongAt = Date.now(); });
        ws.on('close', () => { clearInterval(heartbeat); remove(connection); });
        ws.on('message', (data, binary) => {
          if (stopping || ws.readyState !== WebSocket.OPEN) return;
          const now = Date.now();
          if (now - lastPoseAt < 60) return;
          lastPoseAt = now;
          try {
            if (binary) { stop(1003); return; }
            const pose = readWorldPose(JSON.parse(data.toString()));
            if (!pose) { stop(1008); return; }
            if (connection.peer) {
              connection.peer.pose = pose;
              broadcast(connection, {type: 'pose', id, pose});
              return;
            }
            const peer: WorldPeer = {
              id, gender: profile.gender!,
              avatarId: AUTH_AVATARS.find(avatar => avatar === profile.avatarId) || 'sprout',
              appearance: validAppearance(profile.avatarAppearance) ? profile.avatarAppearance : null,
              pose,
            };
            const peers = Array.from(connections.values()).flatMap(other => other.peer ? [other.peer] : []);
            connection.peer = peer;
            send(ws, {type: 'snapshot', peers});
            broadcast(connection, {type: 'joined', peer});
          } catch {
            stop(1008);
          }
        });
      });
    } catch {
      reject(socket, '503 Service Unavailable');
    } finally {
      pending--;
    }
  }

  return upgrade;
}
