'use client';

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from 'react';

export interface VirtualControlState {
  moveX: number;
  moveY: number;
  turn: number;
  sprint: boolean;
}

const STORAGE_KEY = 'melife_plaza_easy_pad_open';
const MAX_STICK_RADIUS = 44;
const STICK_DEADZONE = 0.14;
const DRAG_SWITCH_PX = 10;
const ZERO_CONTROL: VirtualControlState = {moveX: 0, moveY: 0, turn: 0, sprint: false};

type CardinalDir = 'up' | 'down' | 'left' | 'right';

const CARDINAL_VECTORS: Record<CardinalDir, {x: number; y: number}> = {
  up: {x: 0, y: 1},
  down: {x: 0, y: -1},
  left: {x: -1, y: 0},
  right: {x: 1, y: 0},
};

function clampAxis(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(-1, Math.min(1, value));
}

function roundAxis(value: number): number {
  return Math.round(clampAxis(value) * 100) / 100;
}

function readSavedOpen(): boolean {
  if (typeof window === 'undefined') return true;
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    if (saved === '0') return false;
    if (saved === '1') return true;
  } catch {}
  return true;
}

function CompassIcon() {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="9.5" />
      <path d="M12 5.5v3" />
      <path d="M12 15.5v3" />
      <path d="M5.5 12h3" />
      <path d="M15.5 12h3" />
      <circle cx="12" cy="12" r="2" fill="currentColor" stroke="none" />
    </svg>
  );
}

function TurnLeftIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M9 14 4 9l5-5" />
      <path d="M20 20v-7a4 4 0 0 0-4-4H4" />
    </svg>
  );
}

function TurnRightIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="m15 14 5-5-5-5" />
      <path d="M4 20v-7a4 4 0 0 1 4-4h12" />
    </svg>
  );
}

function ResetViewIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
      <path d="M3 3v5h5" />
    </svg>
  );
}

function JumpIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 19V5" />
      <path d="m6 11 6-6 6 6" />
    </svg>
  );
}

function PlazaEasyPadPanel({
  scaleTier,
  onCollapse,
  onControl,
  onJump,
  onResetView,
  onFocusCanvas,
}: {
  scaleTier: 'normal' | 'large' | 'xlarge';
  onCollapse: (focusAfter: boolean) => void;
  onControl: (control: VirtualControlState) => void;
  onJump: () => void;
  onResetView: () => void;
  onFocusCanvas: () => void;
}) {
  const [knob, setKnob] = useState<{x: number; y: number}>({x: 0, y: 0});
  const [activeDir, setActiveDir] = useState<CardinalDir | null>(null);
  const [stickDragging, setStickDragging] = useState(false);
  const [activeTurn, setActiveTurn] = useState<-1 | 0 | 1>(0);

  const padRef = useRef<HTMLDivElement>(null);
  const stickPointerRef = useRef<{
    id: number;
    mode: 'cardinal' | 'analog';
    dir: CardinalDir | null;
    startX: number;
    startY: number;
  } | null>(null);
  const turnPointerRef = useRef<{id: number; dir: -1 | 1} | null>(null);
  const moveRef = useRef<{x: number; y: number}>({x: 0, y: 0});
  const turnRef = useRef<-1 | 0 | 1>(0);
  const lastSentRef = useRef<VirtualControlState>(ZERO_CONTROL);

  const emitControl = useCallback(
    (force = false) => {
      const next: VirtualControlState = {
        moveX: roundAxis(moveRef.current.x),
        moveY: roundAxis(moveRef.current.y),
        turn: turnRef.current,
        sprint: false,
      };
      const prev = lastSentRef.current;
      if (
        !force &&
        prev.moveX === next.moveX &&
        prev.moveY === next.moveY &&
        prev.turn === next.turn &&
        prev.sprint === next.sprint
      ) {
        return;
      }
      lastSentRef.current = next;
      onControl(next);
    },
    [onControl],
  );

  const stopAll = useCallback(
    (forceEmit = false) => {
      stickPointerRef.current = null;
      turnPointerRef.current = null;
      moveRef.current = {x: 0, y: 0};
      turnRef.current = 0;
      setKnob({x: 0, y: 0});
      setActiveDir(null);
      setStickDragging(false);
      setActiveTurn(0);
      emitControl(forceEmit);
    },
    [emitControl],
  );

  useEffect(() => {
    const onBlur = () => stopAll(true);
    const onVisibility = () => {
      if (document.hidden) stopAll(true);
    };
    window.addEventListener('blur', onBlur);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('blur', onBlur);
      document.removeEventListener('visibilitychange', onVisibility);
      stickPointerRef.current = null;
      turnPointerRef.current = null;
      moveRef.current = {x: 0, y: 0};
      turnRef.current = 0;
      lastSentRef.current = ZERO_CONTROL;
      onControl(ZERO_CONTROL);
    };
  }, [onControl, stopAll]);

  function computeAnalogVector(clientX: number, clientY: number): {x: number; y: number; dir: CardinalDir | null} {
    const el = padRef.current;
    if (!el) return {x: 0, y: 0, dir: null};
    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const rawX = (clientX - cx) / MAX_STICK_RADIUS;
    const rawY = -(clientY - cy) / MAX_STICK_RADIUS;
    const mag = Math.hypot(rawX, rawY);
    if (mag < STICK_DEADZONE) {
      return {x: 0, y: 0, dir: null};
    }
    const clampedMag = Math.min(1, mag);
    const normX = (rawX / mag) * clampedMag;
    const normY = (rawY / mag) * clampedMag;

    // Gentle axis assist so slight hand tremor still walks straight along cardinal directions
    let x = normX;
    let y = normY;
    if (Math.abs(x) < 0.24 && Math.abs(y) > 0.45) x = 0;
    else if (Math.abs(y) < 0.24 && Math.abs(x) > 0.45) y = 0;

    let dir: CardinalDir | null = null;
    if (Math.abs(y) >= Math.abs(x)) {
      dir = y >= 0 ? 'up' : 'down';
    } else {
      dir = x >= 0 ? 'right' : 'left';
    }
    return {x, y, dir};
  }

  function applyStickVector(x: number, y: number, dir: CardinalDir | null) {
    moveRef.current = {x, y};
    setKnob({x: x * MAX_STICK_RADIUS, y: -y * MAX_STICK_RADIUS});
    setActiveDir(dir);
    emitControl(false);
  }

  function handlePadPointerDown(event: ReactPointerEvent<HTMLDivElement>) {
    if (event.button > 0) return;
    event.preventDefault();
    const target = event.target as HTMLElement | null;
    const dirBtn = target?.closest<HTMLElement>('[data-dir]');
    const dirAttr = dirBtn?.dataset.dir as CardinalDir | undefined;

    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {}

    setStickDragging(true);
    if (dirAttr && dirAttr in CARDINAL_VECTORS) {
      stickPointerRef.current = {
        id: event.pointerId,
        mode: 'cardinal',
        dir: dirAttr,
        startX: event.clientX,
        startY: event.clientY,
      };
      const vec = CARDINAL_VECTORS[dirAttr];
      applyStickVector(vec.x, vec.y, dirAttr);
    } else {
      stickPointerRef.current = {
        id: event.pointerId,
        mode: 'analog',
        dir: null,
        startX: event.clientX,
        startY: event.clientY,
      };
      const vec = computeAnalogVector(event.clientX, event.clientY);
      applyStickVector(vec.x, vec.y, vec.dir);
    }
  }

  function handlePadPointerMove(event: ReactPointerEvent<HTMLDivElement>) {
    const active = stickPointerRef.current;
    if (!active || active.id !== event.pointerId) return;
    event.preventDefault();
    if (active.mode === 'cardinal') {
      const moved = Math.hypot(event.clientX - active.startX, event.clientY - active.startY);
      if (moved < DRAG_SWITCH_PX) return;
      active.mode = 'analog';
    }
    const vec = computeAnalogVector(event.clientX, event.clientY);
    applyStickVector(vec.x, vec.y, vec.dir);
  }

  function handlePadPointerEnd(event: ReactPointerEvent<HTMLDivElement>) {
    const active = stickPointerRef.current;
    if (!active || active.id !== event.pointerId) return;
    stickPointerRef.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      try {
        event.currentTarget.releasePointerCapture(event.pointerId);
      } catch {}
    }
    moveRef.current = {x: 0, y: 0};
    setKnob({x: 0, y: 0});
    setActiveDir(null);
    setStickDragging(false);
    emitControl(true);
    onFocusCanvas();
  }

  function handleTurnDown(dir: -1 | 1, event: ReactPointerEvent<HTMLButtonElement>) {
    if (event.button > 0) return;
    event.preventDefault();
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {}
    turnPointerRef.current = {id: event.pointerId, dir};
    turnRef.current = dir;
    setActiveTurn(dir);
    emitControl(true);
  }

  function handleTurnEnd(event: ReactPointerEvent<HTMLButtonElement>) {
    const active = turnPointerRef.current;
    if (!active || active.id !== event.pointerId) return;
    turnPointerRef.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      try {
        event.currentTarget.releasePointerCapture(event.pointerId);
      } catch {}
    }
    turnRef.current = 0;
    setActiveTurn(0);
    emitControl(true);
    onFocusCanvas();
  }

  return (
    <section
      className="plaza-easy-pad"
      data-hud-scale={scaleTier}
      aria-label="かんたん操作パッド"
      onContextMenu={event => event.preventDefault()}
    >
      <header className="plaza-easy-pad-head">
        <span className="plaza-easy-pad-title">
          <CompassIcon />
          <span>かんたん操作</span>
        </span>
        <button
          type="button"
          className="plaza-easy-pad-close"
          onClick={event => {
            stopAll(true);
            onCollapse(event.detail > 0);
          }}
          aria-expanded={true}
          title="かんたん操作パッドをしまう"
        >
          しまう
        </button>
      </header>

      <div
        ref={padRef}
        className={`plaza-easy-stick${stickDragging ? ' is-active' : ''}`}
        role="group"
        aria-label="移動パッド（ボタンを押しているあいだ進みます。ドラッグでも動かせます）"
        onPointerDown={handlePadPointerDown}
        onPointerMove={handlePadPointerMove}
        onPointerUp={handlePadPointerEnd}
        onPointerCancel={handlePadPointerEnd}
        onLostPointerCapture={handlePadPointerEnd}
      >
        <div className="plaza-easy-stick-ring" aria-hidden="true" />
        <button
          type="button"
          tabIndex={-1}
          data-dir="up"
          aria-label="まえに進む"
          aria-pressed={activeDir === 'up'}
          className={`plaza-easy-dir is-up${activeDir === 'up' ? ' is-pressed' : ''}`}
        >
          <span className="plaza-easy-arrow" aria-hidden="true">▲</span>
          <span>まえ</span>
        </button>
        <button
          type="button"
          tabIndex={-1}
          data-dir="down"
          aria-label="うしろに進む"
          aria-pressed={activeDir === 'down'}
          className={`plaza-easy-dir is-down${activeDir === 'down' ? ' is-pressed' : ''}`}
        >
          <span>うしろ</span>
          <span className="plaza-easy-arrow" aria-hidden="true">▼</span>
        </button>
        <button
          type="button"
          tabIndex={-1}
          data-dir="left"
          aria-label="左に進む"
          aria-pressed={activeDir === 'left'}
          className={`plaza-easy-dir is-left${activeDir === 'left' ? ' is-pressed' : ''}`}
        >
          <span className="plaza-easy-arrow" aria-hidden="true">◀</span>
          <span>左</span>
        </button>
        <button
          type="button"
          tabIndex={-1}
          data-dir="right"
          aria-label="右に進む"
          aria-pressed={activeDir === 'right'}
          className={`plaza-easy-dir is-right${activeDir === 'right' ? ' is-pressed' : ''}`}
        >
          <span>右</span>
          <span className="plaza-easy-arrow" aria-hidden="true">▶</span>
        </button>

        <div
          className={`plaza-easy-knob${stickDragging ? ' is-active' : ''}`}
          style={{transform: `translate3d(${knob.x}px, ${knob.y}px, 0)`}}
          aria-hidden="true"
        >
          <span className="plaza-easy-knob-dot" />
        </div>
      </div>

      <div className="plaza-easy-turn-row" role="group" aria-label="向きを変える">
        <button
          type="button"
          className={`plaza-easy-btn plaza-easy-turn-btn${activeTurn === -1 ? ' is-pressed' : ''}`}
          aria-label="左を見る（押しているあいだ回転）"
          aria-pressed={activeTurn === -1}
          onPointerDown={event => handleTurnDown(-1, event)}
          onPointerUp={handleTurnEnd}
          onPointerCancel={handleTurnEnd}
          onLostPointerCapture={handleTurnEnd}
        >
          <TurnLeftIcon />
          <span>左を見る</span>
        </button>
        <button
          type="button"
          className={`plaza-easy-btn plaza-easy-turn-btn${activeTurn === 1 ? ' is-pressed' : ''}`}
          aria-label="右を見る（押しているあいだ回転）"
          aria-pressed={activeTurn === 1}
          onPointerDown={event => handleTurnDown(1, event)}
          onPointerUp={handleTurnEnd}
          onPointerCancel={handleTurnEnd}
          onLostPointerCapture={handleTurnEnd}
        >
          <span>右を見る</span>
          <TurnRightIcon />
        </button>
      </div>

      <div className="plaza-easy-util-row" role="group" aria-label="便利な操作">
        <button
          type="button"
          className="plaza-easy-btn plaza-easy-util-btn"
          onClick={event => {
            onResetView();
            if (event.detail > 0) onFocusCanvas();
          }}
          title="視点を自分の後ろ（正面）にもどします"
        >
          <ResetViewIcon />
          <span>正面にもどす</span>
        </button>
        <button
          type="button"
          className="plaza-easy-btn plaza-easy-util-btn"
          onClick={event => {
            onJump();
            if (event.detail > 0) onFocusCanvas();
          }}
          title="その場でジャンプします"
        >
          <JumpIcon />
          <span>ジャンプ</span>
        </button>
      </div>

      <p className="plaza-easy-hint">押しているあいだ動きます</p>
    </section>
  );
}

export function PlazaEasyPad({
  disabled,
  hudScale,
  onControl,
  onJump,
  onResetView,
  onFocusCanvas,
}: {
  disabled: boolean;
  hudScale?: number;
  onControl: (control: VirtualControlState) => void;
  onJump: () => void;
  onResetView: () => void;
  onFocusCanvas: () => void;
}) {
  const [open, setOpen] = useState<boolean>(() => readSavedOpen());

  function toggleOpen(nextOpen: boolean, focusAfter: boolean) {
    setOpen(nextOpen);
    try {
      window.localStorage.setItem(STORAGE_KEY, nextOpen ? '1' : '0');
    } catch {}
    if (focusAfter) onFocusCanvas();
  }

  const scaleTier =
    hudScale && hudScale >= 1.24 ? 'xlarge' : hudScale && hudScale >= 1.08 ? 'large' : 'normal';

  if (disabled) return null;

  if (!open) {
    return (
      <div className="plaza-easy-pad is-collapsed" data-hud-scale={scaleTier}>
        <button
          type="button"
          className="plaza-easy-pad-reopen"
          onClick={event => toggleOpen(true, event.detail > 0)}
          aria-expanded={false}
          title="画面上の大きなボタンで歩いたり見回したりできます"
        >
          <CompassIcon />
          <span>かんたん操作</span>
        </button>
      </div>
    );
  }

  return (
    <PlazaEasyPadPanel
      scaleTier={scaleTier}
      onCollapse={focusAfter => toggleOpen(false, focusAfter)}
      onControl={onControl}
      onJump={onJump}
      onResetView={onResetView}
      onFocusCanvas={onFocusCanvas}
    />
  );
}
