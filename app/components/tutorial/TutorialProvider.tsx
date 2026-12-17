'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react';
import {usePathname, useRouter} from 'next/navigation';
import {notifyAuthChanged} from '../../../shared/auth/events';
import {
  INITIAL_TUTORIAL_STATE,
  isOnTutorialChapterRoute,
  isPublicMaterialDetailPath,
  normalizeTutorialState,
  routeAutoCompletesStep,
  TUTORIAL_CHAPTERS,
  TUTORIAL_STORAGE_KEY,
  type PersistedTutorialState,
  type TutorialChapter,
  type TutorialStepId,
} from '../../../shared/tutorial-story';

let cachedState: PersistedTutorialState = INITIAL_TUTORIAL_STATE;
let hydrated = false;
const listeners = new Set<() => void>();

function loadFromSession(): PersistedTutorialState {
  if (typeof window === 'undefined') return INITIAL_TUTORIAL_STATE;
  if (hydrated) return cachedState;
  hydrated = true;
  try {
    const raw = window.sessionStorage.getItem(TUTORIAL_STORAGE_KEY);
    if (raw) cachedState = normalizeTutorialState(JSON.parse(raw));
  } catch {
    cachedState = INITIAL_TUTORIAL_STATE;
  }
  return cachedState;
}

function updateStore(updater: (prev: PersistedTutorialState) => PersistedTutorialState) {
  const prev = loadFromSession();
  const next = updater(prev);
  if (
    next.phase === prev.phase &&
    next.stepIndex === prev.stepIndex &&
    next.minimized === prev.minimized &&
    next.completedSteps.length === prev.completedSteps.length &&
    next.completedSteps.every((id, idx) => prev.completedSteps[idx] === id)
  ) {
    return;
  }
  cachedState = next;
  hydrated = true;
  try {
    if (next.phase === 'idle') {
      window.sessionStorage.removeItem(TUTORIAL_STORAGE_KEY);
    } else {
      window.sessionStorage.setItem(TUTORIAL_STORAGE_KEY, JSON.stringify(next));
    }
  } catch {
    /* ignore storage failures */
  }
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function getClientSnapshot() {
  return loadFromSession();
}

function getServerSnapshot() {
  return INITIAL_TUTORIAL_STATE;
}

export type TutorialContextValue = {
  state: PersistedTutorialState;
  isActive: boolean;
  isRunning: boolean;
  currentChapter: TutorialChapter;
  currentStepCompleted: boolean;
  onTargetRoute: boolean;
  demoLoginAvailable: boolean | null;
  demoLoginBusy: boolean;
  demoLoginError: string;
  openIntro: () => void;
  startWithDemoLogin: () => Promise<void>;
  startCurrentAccount: () => void;
  goToStep: (index: number) => void;
  nextStep: () => void;
  prevStep: () => void;
  reportEvent: (stepId: TutorialStepId) => void;
  toggleMinimized: () => void;
  restartTutorial: () => void;
  exitTutorial: () => void;
};

const TutorialContext = createContext<TutorialContextValue | null>(null);

export function TutorialProvider({children}: {children: ReactNode}) {
  const state = useSyncExternalStore(subscribe, getClientSnapshot, getServerSnapshot);
  const pathname = usePathname();
  const router = useRouter();
  const [demoLoginAvailable, setDemoLoginAvailable] = useState<boolean | null>(null);
  const [demoLoginBusy, setDemoLoginBusy] = useState(false);
  const [demoLoginError, setDemoLoginError] = useState('');

  const currentChapter = TUTORIAL_CHAPTERS[state.stepIndex] ?? TUTORIAL_CHAPTERS[0];
  const isRunning = state.phase === 'running';
  const isActive = state.phase !== 'idle';
  const currentStepCompleted = state.completedSteps.includes(currentChapter.id);
  const onTargetRoute = currentChapter.id === 'birdwatch'
    ? pathname === '/ai-navi' || (currentStepCompleted && isPublicMaterialDetailPath(pathname))
    : isOnTutorialChapterRoute(currentChapter, pathname);

  // Support bookmarkable ?tutorial=1 query trigger on any page.
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const url = new URL(window.location.href);
    if (url.searchParams.get('tutorial') !== '1') return;
    url.searchParams.delete('tutorial');
    window.history.replaceState({}, '', url.pathname + url.search + url.hash);
    updateStore(prev => (prev.phase === 'running' ? prev : {...INITIAL_TUTORIAL_STATE, phase: 'intro'}));
  }, [pathname]);

  // Check whether server-side one-click demo login is configured when intro is open.
  useEffect(() => {
    if (state.phase !== 'intro' || demoLoginAvailable !== null) return;
    let cancelled = false;
    fetch('/api/tutorial/demo-login', {cache: 'no-store'})
      .then(res => (res.ok ? res.json() : {available: false}))
      .then((data: {available?: boolean}) => {
        if (!cancelled) setDemoLoginAvailable(Boolean(data.available));
      })
      .catch(() => {
        if (!cancelled) setDemoLoginAvailable(false);
      });
    return () => {
      cancelled = true;
    };
  }, [state.phase, demoLoginAvailable]);

  // Auto-complete route-driven steps (Ch.1 /account, Ch.2 /materials/[id], Ch.3 /materials/manage/[id|new], Ch.5 /materials/[id]?from=navi).
  useEffect(() => {
    if (state.phase !== 'running') return;
    const search = typeof window !== 'undefined' ? window.location.search : '';

    // If user clicked the recommended birdwatching material directly after finishing STEP 4 (navi),
    // seamlessly advance into STEP 5 (birdwatch) and mark it completed.
    if (
      currentChapter.id === 'navi'
      && state.completedSteps.includes('navi')
      && routeAutoCompletesStep('birdwatch', pathname, search)
    ) {
      const birdwatchIndex = TUTORIAL_CHAPTERS.findIndex(ch => ch.id === 'birdwatch');
      if (birdwatchIndex >= 0) {
        updateStore(prev => {
          if (prev.phase !== 'running') return prev;
          const nextCompleted: TutorialStepId[] = prev.completedSteps.includes('birdwatch')
            ? prev.completedSteps
            : [...prev.completedSteps, 'birdwatch'];
          return {...prev, stepIndex: birdwatchIndex, completedSteps: nextCompleted};
        });
      }
      return;
    }

    if (!routeAutoCompletesStep(currentChapter.id, pathname, search)) return;
    if (state.completedSteps.includes(currentChapter.id)) return;
    updateStore(prev => {
      if (prev.phase !== 'running' || prev.completedSteps.includes(currentChapter.id)) return prev;
      return {...prev, completedSteps: [...prev.completedSteps, currentChapter.id]};
    });
  }, [state.phase, state.completedSteps, currentChapter.id, pathname]);

  // Reflect active target highlight cleanly on documentElement so CSS can spotlight target elements.
  useEffect(() => {
    if (typeof document === 'undefined') return;
    if (state.phase === 'running' && !state.minimized && onTargetRoute && !currentStepCompleted) {
      document.documentElement.dataset.tutorialTarget = currentChapter.targetKey;
    } else {
      delete document.documentElement.dataset.tutorialTarget;
    }
    return () => {
      delete document.documentElement.dataset.tutorialTarget;
    };
  }, [state.phase, state.minimized, onTargetRoute, currentStepCompleted, currentChapter.targetKey]);

  const openIntro = useCallback(() => {
    setDemoLoginError('');
    updateStore(() => ({...INITIAL_TUTORIAL_STATE, phase: 'intro'}));
  }, []);

  const startWithDemoLogin = useCallback(async () => {
    if (demoLoginBusy) return;
    setDemoLoginBusy(true);
    setDemoLoginError('');
    try {
      const response = await fetch('/api/tutorial/demo-login', {method: 'POST'});
      const data = await response.json().catch(() => ({})) as {ok?: boolean; message?: string};
      if (!response.ok || !data.ok) {
        setDemoLoginError(data.message || '体験ログインに失敗しました。');
        setDemoLoginBusy(false);
        return;
      }
      notifyAuthChanged();
      updateStore(() => ({
        phase: 'running',
        stepIndex: 0,
        completedSteps: [],
        minimized: false,
      }));
      setDemoLoginBusy(false);
      router.push('/account');
      router.refresh();
    } catch {
      setDemoLoginError('通信に失敗しました。もう一度お試しください。');
      setDemoLoginBusy(false);
    }
  }, [demoLoginBusy, router]);

  const startCurrentAccount = useCallback(() => {
    setDemoLoginError('');
    updateStore(() => ({
      phase: 'running',
      stepIndex: 0,
      completedSteps: [],
      minimized: false,
    }));
    router.push('/account');
  }, [router]);

  const goToStep = useCallback((index: number) => {
    const safeIndex = Math.min(TUTORIAL_CHAPTERS.length - 1, Math.max(0, index));
    const target = TUTORIAL_CHAPTERS[safeIndex];
    const prev = loadFromSession();
    updateStore(cur => ({
      ...cur,
      phase: 'running',
      stepIndex: safeIndex,
      minimized: false,
    }));
    const needsAiNavi = target.id === 'birdwatch'
      && !prev.completedSteps.includes('birdwatch')
      && pathname !== '/ai-navi';
    if (needsAiNavi || !isOnTutorialChapterRoute(target, pathname)) {
      router.push(target.route);
    }
  }, [pathname, router]);

  const nextStep = useCallback(() => {
    const prev = loadFromSession();
    if (prev.stepIndex >= TUTORIAL_CHAPTERS.length - 1) {
      updateStore(cur => ({
        ...cur,
        phase: 'completed',
        completedSteps: cur.completedSteps.includes('plaza-connect')
          ? cur.completedSteps
          : [...cur.completedSteps, 'plaza-connect'],
        minimized: false,
      }));
      return;
    }
    goToStep(prev.stepIndex + 1);
  }, [goToStep]);

  const prevStep = useCallback(() => {
    const prev = loadFromSession();
    if (prev.stepIndex > 0) goToStep(prev.stepIndex - 1);
  }, [goToStep]);

  const reportEvent = useCallback((stepId: TutorialStepId) => {
    updateStore(prev => {
      if (prev.phase !== 'running') return prev;
      const activeChapter = TUTORIAL_CHAPTERS[prev.stepIndex];
      if (!activeChapter || activeChapter.id !== stepId) return prev;
      if (prev.completedSteps.includes(stepId)) return prev;
      return {...prev, completedSteps: [...prev.completedSteps, stepId]};
    });
  }, []);

  const toggleMinimized = useCallback(() => {
    updateStore(prev => ({...prev, minimized: !prev.minimized}));
  }, []);

  const restartTutorial = useCallback(() => {
    setDemoLoginError('');
    updateStore(() => ({
      phase: 'running',
      stepIndex: 0,
      completedSteps: [],
      minimized: false,
    }));
    router.push('/account');
  }, [router]);

  const exitTutorial = useCallback(() => {
    setDemoLoginError('');
    updateStore(() => INITIAL_TUTORIAL_STATE);
  }, []);

  const value = useMemo<TutorialContextValue>(() => ({
    state,
    isActive,
    isRunning,
    currentChapter,
    currentStepCompleted,
    onTargetRoute,
    demoLoginAvailable,
    demoLoginBusy,
    demoLoginError,
    openIntro,
    startWithDemoLogin,
    startCurrentAccount,
    goToStep,
    nextStep,
    prevStep,
    reportEvent,
    toggleMinimized,
    restartTutorial,
    exitTutorial,
  }), [
    state,
    isActive,
    isRunning,
    currentChapter,
    currentStepCompleted,
    onTargetRoute,
    demoLoginAvailable,
    demoLoginBusy,
    demoLoginError,
    openIntro,
    startWithDemoLogin,
    startCurrentAccount,
    goToStep,
    nextStep,
    prevStep,
    reportEvent,
    toggleMinimized,
    restartTutorial,
    exitTutorial,
  ]);

  return <TutorialContext.Provider value={value}>{children}</TutorialContext.Provider>;
}

export function useTutorial(): TutorialContextValue {
  const ctx = useContext(TutorialContext);
  if (!ctx) {
    throw new Error('useTutorial must be used inside TutorialProvider');
  }
  return ctx;
}

export function useOptionalTutorial(): TutorialContextValue | null {
  return useContext(TutorialContext);
}
