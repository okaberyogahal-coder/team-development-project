'use client';

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import {
  isSkyMode,
  resolveJstSkyMode,
  SKY_STORAGE_KEY,
  SOUND_MUTE_STORAGE_KEY,
  type SkyMode,
} from '../../../shared/sky-theme';
import { melifeSound, type SoundCue } from './MelifeSound';

type SkyContextValue = {
  sky: SkyMode;
  isAuto: boolean;
  setSky: (next: SkyMode) => void;
  resetAutoSky: () => void;
  muted: boolean;
  toggleMuted: () => void;
  playSound: (cue: SoundCue, skyOverride?: SkyMode) => void;
};

const SkyContext = createContext<SkyContextValue | null>(null);

function broadcastSkyToIframes(sky: SkyMode) {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent('melife-sky-change', { detail: { sky } }));
  const frames = document.querySelectorAll<HTMLIFrameElement>('iframe');
  frames.forEach(frame => {
    try {
      const win = frame.contentWindow;
      if (!win) return;
      win.postMessage({ type: 'melife:sky', sky }, window.location.origin);
      win.postMessage({ type: 'miraifu:sky', sky }, window.location.origin);
    } catch {
      /* ignore cross-origin or detached frames */
    }
  });
}

export function SkyProvider({ children, initialSky }: { children: ReactNode; initialSky: SkyMode }) {
  const [sky, setSkyState] = useState<SkyMode>(initialSky);
  const [isAuto, setIsAuto] = useState<boolean>(true);
  const [muted, setMuted] = useState<boolean>(false);

  // Hydrate persisted sky override and sound mute flag cleanly after mount.
  useEffect(() => {
    /* eslint-disable react-hooks/set-state-in-effect */
    try {
      const savedSky = window.localStorage.getItem(SKY_STORAGE_KEY);
      if (isSkyMode(savedSky)) {
        setSkyState(savedSky);
        setIsAuto(false);
        document.documentElement.dataset.sky = savedSky;
      } else {
        const current = resolveJstSkyMode();
        setSkyState(current);
        setIsAuto(true);
        document.documentElement.dataset.sky = current;
      }
      const savedMuted = window.localStorage.getItem(SOUND_MUTE_STORAGE_KEY) === '1';
      setMuted(savedMuted);
      melifeSound.setMuted(savedMuted);
    } catch {
      document.documentElement.dataset.sky = initialSky;
    }
    /* eslint-enable react-hooks/set-state-in-effect */
  }, [initialSky]);

  // Apply data-sky & notify Unity iframes whenever sky changes.
  useEffect(() => {
    document.documentElement.dataset.sky = sky;
    broadcastSkyToIframes(sky);
  }, [sky]);

  // Auto-refresh JST sky mode every 5 minutes when in auto mode.
  useEffect(() => {
    if (!isAuto) return;
    const timer = window.setInterval(() => {
      const next = resolveJstSkyMode();
      setSkyState(prev => (prev === next ? prev : next));
    }, 5 * 60 * 1000);
    return () => window.clearInterval(timer);
  }, [isAuto]);

  // Sync sky mode across browser tabs.
  useEffect(() => {
    let channel: BroadcastChannel | undefined;
    try {
      channel = new BroadcastChannel('melife-sky');
      channel.onmessage = event => {
        if (event.data?.type === 'set' && isSkyMode(event.data.sky)) {
          setSkyState(event.data.sky);
          setIsAuto(Boolean(event.data.isAuto));
        }
      };
    } catch {
      /* BroadcastChannel optional */
    }
    return () => channel?.close();
  }, []);

  // Unlock Web Audio on first user gesture and provide gentle tactile click audio on buttons/links.
  useEffect(() => {
    const unlock = () => melifeSound.unlock();
    const onClick = (event: MouseEvent) => {
      melifeSound.unlock();
      const target = event.target as HTMLElement | null;
      if (!target) return;
      if (target.closest('[data-silent-click="true"]')) return;
      const interactive = target.closest(
        'button:not(:disabled), a.home-button, a.primary-button, a.secondary-button, a.account-stamp, a.materials-button, .materials-card, .navi-question',
      );
      if (interactive) melifeSound.playTap();
    };
    window.addEventListener('pointerdown', unlock, { passive: true, once: true });
    window.addEventListener('keydown', unlock, { passive: true, once: true });
    document.addEventListener('click', onClick, true);
    return () => {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
      document.removeEventListener('click', onClick, true);
    };
  }, []);

  const setSky = useCallback((next: SkyMode) => {
    setSkyState(next);
    setIsAuto(false);
    melifeSound.unlock();
    melifeSound.playSkyShift(next);
    try {
      window.localStorage.setItem(SKY_STORAGE_KEY, next);
      const ch = new BroadcastChannel('melife-sky');
      ch.postMessage({ type: 'set', sky: next, isAuto: false });
      ch.close();
    } catch {
      /* ignore storage errors */
    }
  }, []);

  const resetAutoSky = useCallback(() => {
    const next = resolveJstSkyMode();
    setSkyState(next);
    setIsAuto(true);
    melifeSound.unlock();
    melifeSound.playSkyShift(next);
    try {
      window.localStorage.removeItem(SKY_STORAGE_KEY);
      const ch = new BroadcastChannel('melife-sky');
      ch.postMessage({ type: 'set', sky: next, isAuto: true });
      ch.close();
    } catch {
      /* ignore */
    }
  }, []);

  const toggleMuted = useCallback(() => {
    setMuted(prev => {
      const next = !prev;
      melifeSound.setMuted(next);
      try {
        window.localStorage.setItem(SOUND_MUTE_STORAGE_KEY, next ? '1' : '0');
      } catch {
        /* ignore */
      }
      if (!next) {
        melifeSound.unlock();
        melifeSound.playStamp();
      }
      return next;
    });
  }, []);

  const playSound = useCallback((cue: SoundCue, skyOverride?: SkyMode) => {
    if (cue === 'tap') melifeSound.playTap();
    else if (cue === 'stamp') melifeSound.playStamp();
    else if (cue === 'celebrate') melifeSound.playCelebrate();
    else if (cue === 'transition') melifeSound.playTransition();
    else if (cue === 'sky') melifeSound.playSkyShift(skyOverride ?? sky);
  }, [sky]);

  return (
    <SkyContext.Provider value={{ sky, isAuto, setSky, resetAutoSky, muted, toggleMuted, playSound }}>
      {children}
    </SkyContext.Provider>
  );
}

export function useSky() {
  const ctx = useContext(SkyContext);
  if (!ctx) throw new Error('useSky must be used within SkyProvider');
  return ctx;
}
