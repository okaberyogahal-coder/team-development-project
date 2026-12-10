'use client';

import {useEffect, useRef, useState, type RefObject} from 'react';
import {plazaWorldPath, readWorldPose, type WorldMessage, type WorldPose} from '../../shared/plaza-world';

type WorldState = {
  ownerId: string;
  ids: ReadonlySet<string> | null;
  selection: {id: string} | null;
  status: string;
  statusTone: 'info' | 'warning' | 'error';
  kicked: boolean;
  canReconnect: boolean;
  reconnectLabel: string;
  reconnect: () => void;
};

function normalizeUnityPose(raw: unknown): WorldPose | null {
  if (raw && typeof raw === 'object' && !Array.isArray(raw) && 'yaw' in raw) {
    const yaw = (raw as {yaw: unknown}).yaw;
    if (typeof yaw === 'number' && Number.isFinite(yaw) && yaw >= 360 && yaw < 360.001) {
      return readWorldPose({...raw, yaw: 0});
    }
  }
  return readWorldPose(raw);
}

export function usePlazaWorld(ownerId: string | null, viewer: RefObject<HTMLDivElement | null>) {
  const [state, setState] = useState<WorldState | null>(null);
  const lastPoseRef = useRef<WorldPose | null>(null);
  const reconnectRef = useRef<() => void>(() => {});

  // Always capture Unity's latest pose (even before ownerId resolves or across account switches)
  // so stationary players connect to WebSocket immediately when authenticated.
  useEffect(() => {
    const root = viewer.current;
    if (!root) return;
    let cachedFrame: HTMLIFrameElement | null = null;
    const frame = () => {
      if (cachedFrame && cachedFrame.isConnected) return cachedFrame;
      cachedFrame = root.querySelector('iframe');
      return cachedFrame;
    };
    const capturePose = (event: MessageEvent) => {
      if (event.origin !== window.location.origin || event.source !== frame()?.contentWindow) return;
      if (event.data?.type === 'melife:plaza-pose') {
        const nextPose = normalizeUnityPose(event.data.pose);
        if (nextPose) lastPoseRef.current = nextPose;
      }
    };
    window.addEventListener('message', capturePose);
    return () => window.removeEventListener('message', capturePose);
  }, [viewer]);

  useEffect(() => {
    if (!ownerId) return;
    const root = viewer.current;
    if (!root) return;
    const ids = new Set<string>();
    let rosterReady = false;
    let selection: WorldState['selection'] = null;
    let status = '';
    let statusTone: WorldState['statusTone'] = 'info';
    let socket: WebSocket | null = null;
    let retry: number | undefined;
    let bufferedRetry: number | undefined;
    let delay = 500;
    let consecutiveFailedUpgrades = 0;
    let pose: WorldPose | null = lastPoseRef.current;
    let sent = '';
    let blockedReason: null | 'auth' | 'kicked' = null;

    let cachedFrame: HTMLIFrameElement | null = null;
    const frame = () => {
      if (cachedFrame && cachedFrame.isConnected) return cachedFrame;
      cachedFrame = root.querySelector('iframe');
      return cachedFrame;
    };
    function reconnectNow() {
      if (socket) return;
      blockedReason = null;
      consecutiveFailedUpgrades = 0;
      status = '';
      statusTone = 'info';
      delay = 500;
      window.clearTimeout(retry);
      retry = undefined;
      pose = pose ?? lastPoseRef.current;
      publish();
      connect();
    }
    reconnectRef.current = reconnectNow;
    function publish() {
      setState({
        ownerId: ownerId!,
        ids: rosterReady ? new Set(ids) : null,
        selection,
        status,
        statusTone,
        kicked: blockedReason === 'kicked',
        canReconnect: blockedReason !== null || (Boolean(status) && retry !== undefined),
        reconnectLabel: blockedReason === 'kicked' ? 'こちらで再接続' : '今すぐ再接続',
        reconnect: () => reconnectRef.current(),
      });
    }
    function render(message: WorldMessage) {
      frame()?.contentWindow?.postMessage({type: 'melife:plaza-world', message}, window.location.origin);
    }
    function notifyWsConnected(connected: boolean, kicked = false) {
      frame()?.contentWindow?.postMessage({type: 'melife:ws-connected', connected, kicked}, window.location.origin);
    }
    function sendPose() {
      if (!pose || socket?.readyState !== WebSocket.OPEN) return;
      if (socket.bufferedAmount > 8192) {
        if (bufferedRetry === undefined) {
          bufferedRetry = window.setTimeout(() => { bufferedRetry = undefined; sendPose(); }, 100);
        }
        return;
      }
      const rounded = (value: number) => Math.round(value * 100) / 100;
      const roundedYaw = rounded(pose.yaw);
      const safeYaw = roundedYaw >= 360 || roundedYaw < 0 ? 0 : roundedYaw;
      const payload: WorldPose = {
        x: rounded(pose.x), y: rounded(pose.y), z: rounded(pose.z),
        yaw: safeYaw, speed: rounded(pose.speed),
        ...(pose.action !== undefined ? {action: pose.action} : {}),
      };
      const data = JSON.stringify(payload);
      if (sent !== data) { socket.send(data); sent = data; }
    }
    function connect() {
      if (!pose || socket || blockedReason !== null || retry !== undefined) return;
      const url = new URL(plazaWorldPath, window.location.href);
      url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
      const current = new WebSocket(url);
      let opened = false;
      socket = current;
      current.addEventListener('open', () => {
        if (socket !== current) return;
        opened = true;
        consecutiveFailedUpgrades = 0;
        sendPose();
      });
      current.addEventListener('message', event => {
        if (socket !== current || typeof event.data !== 'string') return;
        let message: WorldMessage;
        try {
          message = JSON.parse(event.data) as WorldMessage;
        } catch {
          return;
        }
        switch (message.type) {
          case 'snapshot':
            ids.clear();
            for (const peer of message.peers) ids.add(peer.id);
            delay = 500;
            status = '';
            statusTone = 'info';
            rosterReady = true;
            notifyWsConnected(true, false);
            break;
          case 'joined': ids.add(message.peer.id); break;
          case 'left': ids.delete(message.id); break;
          case 'pose':
          case 'poses': break;
        }
        render(message);
        if (message.type !== 'pose' && message.type !== 'poses') publish();
      });
      current.addEventListener('close', ({code}) => {
        if (socket !== current) return;
        socket = null;
        sent = '';
        window.clearTimeout(bufferedRetry);
        bufferedRetry = undefined;
        ids.clear();
        rosterReady = false;
        selection = null;
        if (!opened && code === 1006) {
          consecutiveFailedUpgrades++;
          if (consecutiveFailedUpgrades >= 3) {
            frame()?.contentWindow?.postMessage({type: 'melife:host-session-command', action: 'refresh'}, window.location.origin);
          }
        } else {
          consecutiveFailedUpgrades = 0;
        }
        if (code === 4401) {
          frame()?.contentWindow?.postMessage({type: 'melife:host-session-command', action: 'refresh'}, window.location.origin);
        }
        blockedReason = code === 4409 ? 'kicked' : code === 4401 ? 'auth' : null;
        notifyWsConnected(false, blockedReason === 'kicked');
        render({type: 'snapshot', peers: []});
        if (code === 4409) {
          status = '別の画面で広場に参加しています。';
          statusTone = 'warning';
        } else if (code === 4401) {
          status = 'ログイン状態を確認してください。';
          statusTone = 'error';
        } else {
          status = '広場の同期に再接続しています…';
          statusTone = 'info';
        }
        if (blockedReason !== null) {
          publish();
          return;
        }
        const jittered = Math.round(delay * (0.5 + Math.random()));
        retry = window.setTimeout(() => { retry = undefined; connect(); }, jittered);
        delay = Math.min(delay * 2, 8000);
        publish();
      });
    }
    function receive(event: MessageEvent) {
      if (event.origin !== window.location.origin || event.source !== frame()?.contentWindow) return;
      if (event.data?.type === 'melife:plaza-pose') {
        const nextPose = normalizeUnityPose(event.data.pose);
        if (!nextPose) return;
        pose = nextPose;
        lastPoseRef.current = nextPose;
        connect();
        sendPose();
      }
      if (event.data?.type === 'melife:plaza-select' && typeof event.data.id === 'string' && ids.has(event.data.id)) {
        selection = {id: event.data.id};
        publish();
      }
      if (event.data?.type === 'melife:session-header' && event.data.authenticated === true && event.data.ownerId === ownerId && blockedReason === 'auth') {
        reconnectNow();
      }
    }
    function disconnect(clearCachedPose = false) {
      window.clearTimeout(retry);
      retry = undefined;
      window.clearTimeout(bufferedRetry);
      bufferedRetry = undefined;
      const current = socket;
      socket = null;
      current?.close();
      if (clearCachedPose) {
        pose = null;
        lastPoseRef.current = null;
      }
      sent = '';
      ids.clear();
      selection = null;
      notifyWsConnected(false, false);
      render({type: 'snapshot', peers: []});
    }
    function reloaded(event: Event) {
      if (event.target !== frame()) return;
      cachedFrame = event.target as HTMLIFrameElement;
      const unityState = cachedFrame.contentDocument?.body?.dataset?.unityState;
      // Ignore delayed initial load events firing after Unity has already booted and connected.
      if (unityState === 'ready' && (socket || lastPoseRef.current)) return;
      disconnect(true);
      rosterReady = false;
      blockedReason = null;
      consecutiveFailedUpgrades = 0;
      status = '';
      statusTone = 'info';
      publish();
    }
    function onPageHide() {
      disconnect(false);
    }
    function onPageShow(event: PageTransitionEvent) {
      if (event.persisted && blockedReason === null) {
        pose = pose ?? lastPoseRef.current;
        connect();
      }
    }
    function onOnline() {
      if (blockedReason === null && !socket) reconnectNow();
    }
    let authChannel: BroadcastChannel | null = null;
    try {
      authChannel = new BroadcastChannel('melife-auth');
      authChannel.addEventListener('message', event => {
        if (event.data === 'changed' && blockedReason === 'auth') {
          reconnectNow();
        }
      });
    } catch { /* BroadcastChannel optional */ }
    let avatarChannel: BroadcastChannel | null = null;
    try {
      avatarChannel = new BroadcastChannel('melife-avatar');
      avatarChannel.addEventListener('message', event => {
        // Reconnect WS cleanly when the user saves a new avatar in another tab so remote peers see it immediately.
        if (event.data?.ownerId === ownerId && socket && blockedReason === null) {
          disconnect(false);
          connect();
        }
      });
    } catch { /* BroadcastChannel optional */ }

    root.addEventListener('load', reloaded, true);
    window.addEventListener('message', receive);
    window.addEventListener('pagehide', onPageHide);
    window.addEventListener('pageshow', onPageShow);
    window.addEventListener('online', onOnline);
    if (pose) connect();
    return () => {
      root.removeEventListener('load', reloaded, true);
      window.removeEventListener('message', receive);
      window.removeEventListener('pagehide', onPageHide);
      window.removeEventListener('pageshow', onPageShow);
      window.removeEventListener('online', onOnline);
      authChannel?.close();
      avatarChannel?.close();
      disconnect(false);
    };
  }, [ownerId, viewer]);

  return ownerId && state?.ownerId === ownerId ? state : null;
}
