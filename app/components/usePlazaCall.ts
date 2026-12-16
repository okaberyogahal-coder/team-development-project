'use client';

import {useCallback, useEffect, useRef, useState} from 'react';
import type {Participant, RemoteTrack, Room} from 'livekit-client';
import type {PlazaRoomId} from '../../shared/plaza-rooms';
import type {PlazaCallCredentials} from '../../shared/plaza-world';
import type {PlazaCallUnavailable} from './usePlazaWorld';

export type PlazaCallStatus =
  | 'idle'
  | 'connecting'
  | 'connected'
  | 'reconnecting'
  | 'unavailable'
  | 'error';

export type PlazaCallParticipant = {
  identity: string;
  name: string;
  isLocal: boolean;
  isMicOn: boolean;
  isSpeaking: boolean;
};

export type PlazaCallState = {
  status: PlazaCallStatus;
  statusMessage: string;
  micEnabled: boolean;
  micBusy: boolean;
  micError: string;
  speakerMuted: boolean;
  audioPlaybackBlocked: boolean;
  participants: PlazaCallParticipant[];
  toggleMic: () => Promise<void>;
  toggleSpeakerMuted: () => void;
  unlockAudio: () => Promise<void>;
  dismissMicError: () => void;
  retry: () => void;
};

type LiveSessionState = {
  key: string;
  status: PlazaCallStatus;
  statusMessage: string;
  micEnabled: boolean;
  micBusy: boolean;
  micError: string;
  audioPlaybackBlocked: boolean;
  participants: PlazaCallParticipant[];
};

const AUDIO_CAPTURE_OPTIONS = {
  echoCancellation: true,
  noiseSuppression: true,
  autoGainControl: true,
};

function friendlyMicError(error: unknown): string {
  const name = error instanceof Error ? error.name : '';
  const msg = error instanceof Error ? error.message : '';
  if (name === 'NotAllowedError' || name === 'PermissionDeniedError' || /permission|denied/i.test(msg)) {
    return 'マイクの許可がオフになっています。ブラウザのアドレスバー付近からマイクを許可してください。';
  }
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError' || /not found|no device/i.test(msg)) {
    return 'マイクが見つかりません。機器がなくても、このまま相手の音声を聞けます。';
  }
  if (name === 'NotReadableError' || name === 'TrackStartError') {
    return 'マイクが他のアプリで使用中です。使用中のアプリを閉じてからお試しください。';
  }
  if (typeof navigator !== 'undefined' && !navigator.mediaDevices) {
    return 'この環境ではマイクを利用できません（HTTPS または localhost で開いてください）。';
  }
  return 'マイクをオンにできませんでした。機器の接続を確認してください。';
}

function readParticipantSnapshot(room: Room, activeSpeakers: ReadonlySet<string>): PlazaCallParticipant[] {
  const list: PlazaCallParticipant[] = [];
  const local = room.localParticipant;
  if (local && local.identity) {
    list.push({
      identity: local.identity,
      name: local.name || 'あなた',
      isLocal: true,
      isMicOn: local.isMicrophoneEnabled,
      isSpeaking: local.isSpeaking || activeSpeakers.has(local.identity),
    });
  }
  for (const remote of room.remoteParticipants.values()) {
    list.push({
      identity: remote.identity,
      name: remote.name || '参加者',
      isLocal: false,
      isMicOn: remote.isMicrophoneEnabled,
      isSpeaking: remote.isSpeaking || activeSpeakers.has(remote.identity),
    });
  }
  return list;
}

function setSinkMuted(sink: HTMLDivElement | null, muted: boolean) {
  if (!sink) return;
  const elements = sink.querySelectorAll('audio');
  for (let i = 0; i < elements.length; i++) {
    elements[i].muted = muted;
  }
}

function clearSinkAudio(sink: HTMLDivElement | null) {
  if (!sink) return;
  const elements = sink.querySelectorAll('audio');
  for (let i = 0; i < elements.length; i++) {
    const el = elements[i];
    try {
      el.pause();
      el.srcObject = null;
      el.remove();
    } catch {
      /* ignore detached element */
    }
  }
}

export function usePlazaCall({
  roomId,
  credentials,
  unavailable,
  onRetryToken,
  onSpeakersChange,
}: {
  roomId: PlazaRoomId | null;
  credentials: PlazaCallCredentials | null;
  unavailable: PlazaCallUnavailable | null;
  onRetryToken: () => void;
  onSpeakersChange?: (speakerIds: string[]) => void;
}): PlazaCallState {
  const sessionKey =
    roomId && !unavailable && credentials && credentials.roomId === roomId
      ? `${roomId}:${credentials.token}`
      : '';

  const [liveState, setLiveState] = useState<LiveSessionState | null>(null);
  const [speakerMuted, setSpeakerMuted] = useState(false);

  const roomRef = useRef<Room | null>(null);
  const generationRef = useRef(0);
  const audioSinkRef = useRef<HTMLDivElement | null>(null);
  const speakerMutedRef = useRef(false);
  const speakersCallbackRef = useRef(onSpeakersChange);
  const activeSpeakersRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    speakersCallbackRef.current = onSpeakersChange;
  }, [onSpeakersChange]);

  useEffect(() => {
    speakerMutedRef.current = speakerMuted;
    setSinkMuted(audioSinkRef.current, speakerMuted);
  }, [speakerMuted]);

  const ensureAudioSink = useCallback(() => {
    if (audioSinkRef.current && audioSinkRef.current.isConnected) return audioSinkRef.current;
    const sink = document.createElement('div');
    sink.dataset.melifeCallAudio = 'true';
    sink.style.display = 'none';
    document.body.appendChild(sink);
    audioSinkRef.current = sink;
    return sink;
  }, []);

  const teardownRoom = useCallback(async () => {
    const active = roomRef.current;
    roomRef.current = null;
    activeSpeakersRef.current.clear();
    speakersCallbackRef.current?.([]);
    clearSinkAudio(audioSinkRef.current);
    if (active) {
      try {
        await active.disconnect(true);
      } catch {
        /* ignore disconnect error */
      }
    }
  }, []);

  // Ensure audio elements and LiveKit room are cleaned up on unmount / page unload.
  useEffect(() => {
    const onUnload = () => {
      generationRef.current++;
      const active = roomRef.current;
      roomRef.current = null;
      clearSinkAudio(audioSinkRef.current);
      if (active) {
        void active.disconnect(true).catch(() => {});
      }
    };
    window.addEventListener('pagehide', onUnload);
    window.addEventListener('beforeunload', onUnload);
    return () => {
      window.removeEventListener('pagehide', onUnload);
      window.removeEventListener('beforeunload', onUnload);
      onUnload();
      if (audioSinkRef.current) {
        audioSinkRef.current.remove();
        audioSinkRef.current = null;
      }
    };
  }, []);

  // Synchronize LiveKit room lifecycle with server-issued credentials.
  useEffect(() => {
    const gen = ++generationRef.current;

    if (!sessionKey || !credentials) {
      void teardownRoom();
      return;
    }

    let intentionalDisconnect = false;

    const patchState = (updater: (prev: LiveSessionState) => LiveSessionState) => {
      if (gen !== generationRef.current) return;
      setLiveState(prev => {
        const base: LiveSessionState =
          prev && prev.key === sessionKey
            ? prev
            : {
                key: sessionKey,
                status: 'connecting',
                statusMessage: '音声通話に接続しています…',
                micEnabled: false,
                micBusy: false,
                micError: '',
                audioPlaybackBlocked: false,
                participants: [],
              };
        return updater(base);
      });
    };

    void (async () => {
      await teardownRoom();
      if (gen !== generationRef.current) return;

      try {
        const livekit = await import('livekit-client');
        if (gen !== generationRef.current) return;

        const {Room: LiveKitRoom, RoomEvent, Track, DisconnectReason} = livekit;
        const room = new LiveKitRoom({
          adaptiveStream: false,
          dynacast: false,
          audioCaptureDefaults: AUDIO_CAPTURE_OPTIONS,
        });

        const refreshParticipants = () => {
          if (gen !== generationRef.current || roomRef.current !== room) return;
          const snapshot = readParticipantSnapshot(room, activeSpeakersRef.current);
          const micOn = room.localParticipant.isMicrophoneEnabled;
          patchState(prev => ({...prev, participants: snapshot, micEnabled: micOn}));
        };

        const attachAudioTrack = (track: RemoteTrack) => {
          if (track.kind !== Track.Kind.Audio) return;
          const sink = ensureAudioSink();
          const element = track.attach();
          element.muted = speakerMutedRef.current;
          element.autoplay = true;
          sink.appendChild(element);
        };

        const detachAudioTrack = (track: RemoteTrack) => {
          if (track.kind !== Track.Kind.Audio) return;
          for (const el of track.detach()) el.remove();
        };

        room.on(RoomEvent.TrackSubscribed, track => {
          if (gen !== generationRef.current) return;
          attachAudioTrack(track);
          refreshParticipants();
        });
        room.on(RoomEvent.TrackUnsubscribed, track => {
          detachAudioTrack(track);
          refreshParticipants();
        });
        room.on(RoomEvent.ParticipantConnected, refreshParticipants);
        room.on(RoomEvent.ParticipantDisconnected, refreshParticipants);
        room.on(RoomEvent.TrackMuted, refreshParticipants);
        room.on(RoomEvent.TrackUnmuted, refreshParticipants);
        room.on(RoomEvent.LocalTrackPublished, refreshParticipants);
        room.on(RoomEvent.LocalTrackUnpublished, refreshParticipants);
        room.on(RoomEvent.ActiveSpeakersChanged, (speakers: Participant[]) => {
          if (gen !== generationRef.current || roomRef.current !== room) return;
          const next = new Set(speakers.map(p => p.identity).filter(Boolean));
          activeSpeakersRef.current = next;
          speakersCallbackRef.current?.(Array.from(next));
          refreshParticipants();
        });
        room.on(RoomEvent.AudioPlaybackStatusChanged, () => {
          if (gen !== generationRef.current || roomRef.current !== room) return;
          patchState(prev => ({...prev, audioPlaybackBlocked: !room.canPlaybackAudio}));
        });
        room.on(RoomEvent.Reconnecting, () => {
          patchState(prev => ({...prev, status: 'reconnecting', statusMessage: '音声通話に再接続しています…'}));
        });
        room.on(RoomEvent.Reconnected, () => {
          if (gen !== generationRef.current || roomRef.current !== room) return;
          patchState(prev => ({
            ...prev,
            status: 'connected',
            statusMessage: '',
            audioPlaybackBlocked: !room.canPlaybackAudio,
            participants: readParticipantSnapshot(room, activeSpeakersRef.current),
            micEnabled: room.localParticipant.isMicrophoneEnabled,
          }));
        });
        room.on(RoomEvent.Disconnected, reason => {
          if (roomRef.current === room) roomRef.current = null;
          clearSinkAudio(audioSinkRef.current);
          activeSpeakersRef.current.clear();
          speakersCallbackRef.current?.([]);
          if (gen !== generationRef.current || intentionalDisconnect) return;
          const message =
            reason === DisconnectReason.DUPLICATE_IDENTITY
              ? '別の画面から同じ部屋に接続されたため、通話を終了しました。'
              : reason === DisconnectReason.PARTICIPANT_REMOVED
                ? '通話接続が終了しました。もう一度接続する場合は「再接続」を押してください。'
                : '音声通話が切断されました。「再接続」をお試しください。';
          patchState(prev => ({
            ...prev,
            status: 'error',
            statusMessage: message,
            micEnabled: false,
            micBusy: false,
            participants: [],
          }));
        });

        roomRef.current = room;
        await room.connect(credentials.url, credentials.token);

        if (gen !== generationRef.current) {
          intentionalDisconnect = true;
          await room.disconnect(true);
          return;
        }

        // Attach any remote audio tracks already present at connect time.
        for (const remote of room.remoteParticipants.values()) {
          for (const pub of remote.audioTrackPublications.values()) {
            if (pub.track) attachAudioTrack(pub.track);
          }
        }

        // BR-05: Always start with microphone OFF on entry.
        patchState(prev => ({
          ...prev,
          status: 'connected',
          statusMessage: '',
          micEnabled: false,
          micBusy: false,
          micError: '',
          audioPlaybackBlocked: !room.canPlaybackAudio,
          participants: readParticipantSnapshot(room, activeSpeakersRef.current),
        }));
      } catch (error) {
        if (gen !== generationRef.current) return;
        console.warn('[plaza-call] connect failed:', error instanceof Error ? error.message : 'unknown');
        await teardownRoom();
        patchState(prev => ({
          ...prev,
          status: 'error',
          statusMessage: '音声通話に接続できませんでした。通信状態を確認して「再接続」をお試しください。',
          micEnabled: false,
          micBusy: false,
          participants: [],
        }));
      }
    })();

    return () => {
      intentionalDisconnect = true;
    };
  }, [sessionKey, credentials, teardownRoom, ensureAudioSink]);

  const activeLive = sessionKey && liveState?.key === sessionKey ? liveState : null;

  let status: PlazaCallStatus;
  let statusMessage: string;
  if (!roomId) {
    status = 'idle';
    statusMessage = '';
  } else if (unavailable) {
    status = unavailable.reason === 'not_configured' ? 'unavailable' : 'error';
    statusMessage = unavailable.message;
  } else if (!sessionKey) {
    status = 'connecting';
    statusMessage = '音声通話の準備をしています…';
  } else if (activeLive) {
    status = activeLive.status;
    statusMessage = activeLive.statusMessage;
  } else {
    status = 'connecting';
    statusMessage = '音声通話に接続しています…';
  }

  const micEnabled = activeLive?.micEnabled ?? false;
  const micBusy = activeLive?.micBusy ?? false;
  const micError = activeLive?.micError ?? '';
  const audioPlaybackBlocked = activeLive?.audioPlaybackBlocked ?? false;
  const participants = activeLive?.participants ?? [];

  const toggleMic = useCallback(async () => {
    const room = roomRef.current;
    if (!room || !sessionKey || status !== 'connected' || micBusy) return;
    setLiveState(prev => (prev && prev.key === sessionKey ? {...prev, micBusy: true, micError: ''} : prev));
    try {
      if (!room.canPlaybackAudio) {
        await room.startAudio().catch(() => {});
      }
      const nextEnabled = !room.localParticipant.isMicrophoneEnabled;
      await room.localParticipant.setMicrophoneEnabled(nextEnabled, AUDIO_CAPTURE_OPTIONS);
      const snapshot = readParticipantSnapshot(room, activeSpeakersRef.current);
      setLiveState(prev =>
        prev && prev.key === sessionKey
          ? {
              ...prev,
              micBusy: false,
              micError: '',
              micEnabled: room.localParticipant.isMicrophoneEnabled,
              audioPlaybackBlocked: !room.canPlaybackAudio,
              participants: snapshot,
            }
          : prev,
      );
    } catch (error) {
      const message = friendlyMicError(error);
      setLiveState(prev =>
        prev && prev.key === sessionKey
          ? {
              ...prev,
              micBusy: false,
              micError: message,
              micEnabled: room.localParticipant.isMicrophoneEnabled,
            }
          : prev,
      );
    }
  }, [sessionKey, status, micBusy]);

  const toggleSpeakerMuted = useCallback(() => {
    setSpeakerMuted(prev => !prev);
  }, []);

  const unlockAudio = useCallback(async () => {
    const room = roomRef.current;
    if (!room || !sessionKey) return;
    try {
      await room.startAudio();
      setLiveState(prev =>
        prev && prev.key === sessionKey ? {...prev, audioPlaybackBlocked: !room.canPlaybackAudio} : prev,
      );
    } catch {
      setLiveState(prev => (prev && prev.key === sessionKey ? {...prev, audioPlaybackBlocked: true} : prev));
    }
  }, [sessionKey]);

  const dismissMicError = useCallback(() => {
    setLiveState(prev => (prev ? {...prev, micError: ''} : prev));
  }, []);

  const retry = useCallback(() => {
    if (!roomId) return;
    setLiveState(null);
    onRetryToken();
  }, [roomId, onRetryToken]);

  return {
    status,
    statusMessage,
    micEnabled,
    micBusy,
    micError,
    speakerMuted,
    audioPlaybackBlocked,
    participants,
    toggleMic,
    toggleSpeakerMuted,
    unlockAudio,
    dismissMicError,
    retry,
  };
}
