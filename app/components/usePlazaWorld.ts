'use client';

import {useEffect, useState, type RefObject} from 'react';
import {plazaWorldPath, readWorldPose, type WorldMessage, type WorldPose} from '../../shared/plaza-world';

type WorldState = {
  ownerId: string;
  ids: ReadonlySet<string> | null;
  selection: {id: string} | null;
  status: string;
};

export function usePlazaWorld(ownerId: string | null, viewer: RefObject<HTMLDivElement | null>) {
  const [state, setState] = useState<WorldState | null>(null);
  useEffect(() => {
    if (!ownerId) return;
    const root = viewer.current;
    if (!root) return;
    const ids = new Set<string>();
    let rosterReady = false;
    let selection: WorldState['selection'] = null;
    let status = '';
    let socket: WebSocket | null = null;
    let retry: number | undefined;
    let delay = 500;
    let pose: WorldPose | null = null;
    let sent = '';
    let blocked = false;

    let cachedFrame: HTMLIFrameElement | null = null;
    const frame = () => {
      if (cachedFrame && cachedFrame.isConnected) return cachedFrame;
      cachedFrame = root.querySelector('iframe');
      return cachedFrame;
    };
    function publish() {
      setState({ownerId: ownerId!, ids: rosterReady ? new Set(ids) : null, selection, status});
    }
    function render(message: WorldMessage) {
      frame()?.contentWindow?.postMessage({type: 'melife:plaza-world', message}, window.location.origin);
    }
    function notifyWsConnected(connected: boolean) {
      frame()?.contentWindow?.postMessage({type: 'melife:ws-connected', connected}, window.location.origin);
    }
    function sendPose() {
      if (!pose || socket?.readyState !== WebSocket.OPEN || socket.bufferedAmount > 8192) return;
      const rounded = (value: number) => Math.round(value * 100) / 100;
      const data = JSON.stringify({
        x: rounded(pose.x), y: rounded(pose.y), z: rounded(pose.z),
        yaw: rounded(pose.yaw) % 360, speed: rounded(pose.speed),
      });
      if (sent !== data) { socket.send(data); sent = data; }
    }
    function connect() {
      if (!pose || socket || blocked || retry !== undefined) return;
      const url = new URL(plazaWorldPath, window.location.href);
      url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
      const current = new WebSocket(url);
      socket = current;
      current.addEventListener('open', () => { if (socket === current) sendPose(); });
      current.addEventListener('message', event => {
        if (socket !== current || typeof event.data !== 'string') return;
        const message = JSON.parse(event.data) as WorldMessage;
        switch (message.type) {
          case 'snapshot':
            ids.clear();
            for (const peer of message.peers) ids.add(peer.id);
            delay = 500;
            status = '';
            rosterReady = true;
            notifyWsConnected(true);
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
        ids.clear();
        rosterReady = false;
        selection = null;
        notifyWsConnected(false);
        render({type: 'snapshot', peers: []});
        if (code === 4401) {
          frame()?.contentWindow?.postMessage({type: 'melife:host-session-command', action: 'refresh'}, window.location.origin);
        }
        blocked = code === 4401 || code === 4409;
        status = code === 4409 ? '別の画面で広場に参加しています。' : code === 4401
          ? 'ログイン状態を確認してください。' : '広場の同期に再接続しています。';
        publish();
        if (blocked) return;
        const jittered = Math.round(delay * (0.5 + Math.random()));
        retry = window.setTimeout(() => { retry = undefined; connect(); }, jittered);
        delay = Math.min(delay * 2, 8000);
      });
    }
    function receive(event: MessageEvent) {
      if (event.origin !== window.location.origin || event.source !== frame()?.contentWindow) return;
      if (event.data?.type === 'melife:plaza-pose') {
        const nextPose = readWorldPose(event.data.pose);
        if (!nextPose) return;
        pose = nextPose;
        connect();
        sendPose();
      }
      if (event.data?.type === 'melife:plaza-select' && typeof event.data.id === 'string' && ids.has(event.data.id)) {
        selection = {id: event.data.id};
        publish();
      }
    }
    function disconnect() {
      window.clearTimeout(retry);
      retry = undefined;
      const current = socket;
      socket = null;
      current?.close();
      pose = null;
      sent = '';
      ids.clear();
      selection = null;
      notifyWsConnected(false);
      render({type: 'snapshot', peers: []});
    }
    function reloaded(event: Event) {
      if (event.target !== frame()) return;
      cachedFrame = event.target as HTMLIFrameElement;
      disconnect();
      rosterReady = false;
      blocked = false;
      status = '';
      publish();
    }

    root.addEventListener('load', reloaded, true);
    window.addEventListener('message', receive);
    window.addEventListener('pagehide', disconnect);
    return () => {
      root.removeEventListener('load', reloaded, true);
      window.removeEventListener('message', receive);
      window.removeEventListener('pagehide', disconnect);
      disconnect();
    };
  }, [ownerId, viewer]);

  return ownerId && state?.ownerId === ownerId ? state : null;
}
