'use client';

import { useEffect, useState, useSyncExternalStore, type MouseEvent } from 'react';
import { createPortal } from 'react-dom';
import { usePathname } from 'next/navigation';
import { SKY_META, SKY_MODES, type SkyMode } from '../../../shared/sky-theme';
import {
  getNullPlazaSlot,
  getPlazaSkySlot,
  subscribePlazaHudSlots,
} from '../plaza-hud-slots';
import { useSky } from './SkyProvider';

const DOCK_COLLAPSED_KEY = 'melife_sky_dock_collapsed';

function isCompactDefaultRoute(pathname: string | null): boolean {
  if (!pathname) return false;
  return (
    pathname.startsWith('/avatar') ||
    pathname.startsWith('/account/edit') ||
    pathname.startsWith('/materials/manage')
  );
}

function SkyIcon({ mode, size = 15 }: { mode: SkyMode; size?: number }) {
  if (mode === 'morning') {
    return (
      <svg viewBox="0 0 20 20" width={size} height={size} fill="none" aria-hidden="true">
        <path d="M3 14.5h14" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
        <path d="M6 14.5a4 4 0 0 1 8 0" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
        <path d="M10 4.5v2.2M5.2 7.2l1.5 1.5M14.8 7.2l-1.5 1.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
      </svg>
    );
  }
  if (mode === 'day') {
    return (
      <svg viewBox="0 0 20 20" width={size} height={size} fill="none" aria-hidden="true">
        <circle cx="10" cy="10" r="3.6" stroke="currentColor" strokeWidth="1.7" />
        <path
          d="M10 2.8v2M10 15.2v2M2.8 10h2M15.2 10h2M4.9 4.9l1.4 1.4M13.7 13.7l1.4 1.4M15.1 4.9l-1.4 1.4M6.3 13.7l-1.4 1.4"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinecap="round"
        />
      </svg>
    );
  }
  if (mode === 'sunset') {
    return (
      <svg viewBox="0 0 20 20" width={size} height={size} fill="none" aria-hidden="true">
        <path d="M3 13.5h14M5 16.5h10" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
        <path d="M5.8 13.5a4.2 4.2 0 0 1 8.4 0" fill="currentColor" fillOpacity="0.22" stroke="currentColor" strokeWidth="1.6" />
        <path d="M10 4.5v3.2M7.8 5.8L10 8l2.2-2.2" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 20 20" width={size} height={size} fill="none" aria-hidden="true">
      <path
        d="M14.6 12.6A5.6 5.6 0 0 1 7.4 5.4a5.6 5.6 0 1 0 7.2 7.2Z"
        fill="currentColor"
        fillOpacity="0.2"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      <path d="M14.8 4.2l.4 1.2 1.2.4-1.2.4-.4 1.2-.4-1.2-1.2-.4 1.2-.4.4-1.2Z" fill="currentColor" />
    </svg>
  );
}

function SoundIcon({ muted }: { muted: boolean }) {
  if (muted) {
    return (
      <svg viewBox="0 0 20 20" width="14" height="14" fill="none" aria-hidden="true">
        <path d="M4.2 8.2h2.9l3.7-3.1v9.8l-3.7-3.1H4.2a1 1 0 0 1-1-1V9.2a1 1 0 0 1 1-1Z" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
        <path d="M13.6 7.8l3.6 4.4M17.2 7.8l-3.6 4.4" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 20 20" width="14" height="14" fill="none" aria-hidden="true">
      <path d="M4.2 8.2h2.9l3.7-3.1v9.8l-3.7-3.1H4.2a1 1 0 0 1-1-1V9.2a1 1 0 0 1 1-1Z" fill="currentColor" fillOpacity="0.16" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
      <path d="M13.5 7.6a3.4 3.4 0 0 1 0 4.8M15.6 5.5a6.2 6.2 0 0 1 0 9" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}

function CollapseIcon({ vertical }: { vertical: boolean }) {
  return (
    <svg viewBox="0 0 20 20" width="14" height="14" fill="none" aria-hidden="true">
      {vertical ? (
        <path d="M6 8l4 4 4-4" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
      ) : (
        <path d="M8 6l4 4-4 4" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
      )}
    </svg>
  );
}

export function FloatingSkyDock() {
  const { sky, isAuto, setSky, resetAutoSky, muted, toggleMuted } = useSky();
  const pathname = usePathname();
  const isPlaza = pathname?.startsWith('/plaza') ?? false;
  const isCompactRoute = isCompactDefaultRoute(pathname);
  const isRail = isCompactRoute;
  const plazaSkySlot = useSyncExternalStore(
    subscribePlazaHudSlots,
    getPlazaSkySlot,
    getNullPlazaSlot,
  );
  const isPortaledPlaza = isPlaza && Boolean(plazaSkySlot);

  const [collapsed, setCollapsed] = useState<boolean>(isCompactRoute);

  // Sync collapsed state cleanly on route navigation:
  // Dense form/editor routes auto-tuck so bottom Save buttons are never covered;
  // other routes respect the user's persisted preference.
  useEffect(() => {
    /* eslint-disable react-hooks/set-state-in-effect */
    if (isCompactRoute) {
      setCollapsed(true);
      return;
    }
    try {
      const saved = window.localStorage.getItem(DOCK_COLLAPSED_KEY);
      setCollapsed(saved === '1');
    } catch {
      setCollapsed(false);
    }
    /* eslint-enable react-hooks/set-state-in-effect */
  }, [isCompactRoute]);

  const toggleCollapsed = () => {
    setCollapsed(prev => {
      const next = !prev;
      if (!isCompactRoute) {
        try {
          window.localStorage.setItem(DOCK_COLLAPSED_KEY, next ? '1' : '0');
        } catch {
          /* ignore */
        }
      }
      return next;
    });
  };

  // Presentation hotkey: Alt+1/2/3/4 switches sky live, Alt+0 restores JST auto-sync.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (!event.altKey || event.ctrlKey || event.metaKey) return;
      const target = event.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) {
        return;
      }
      if (event.key === '1') { event.preventDefault(); setSky('morning'); }
      else if (event.key === '2') { event.preventDefault(); setSky('day'); }
      else if (event.key === '3') { event.preventDefault(); setSky('sunset'); }
      else if (event.key === '4') { event.preventDefault(); setSky('night'); }
      else if (event.key === '0') { event.preventDefault(); resetAutoSky(); }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [setSky, resetAutoSky]);

  const activeMeta = SKY_META[sky];

  const returnPlazaFocus = (event: MouseEvent<HTMLElement>) => {
    if (isPlaza && event.detail > 0 && event.target instanceof HTMLElement && event.target.closest('button')) {
      window.dispatchEvent(new Event('melife:focus-plaza-canvas'));
    }
  };

  const dockNode = collapsed ? (
    <aside
      className={`melife-sky-dock is-collapsed${isPlaza ? ' is-plaza' : ''}${isPortaledPlaza ? ' is-portaled' : ''}`}
      aria-label="空の時間帯と効果音の設定"
      onClick={returnPlazaFocus}
    >
      <button
        type="button"
        className={`melife-sky-orb-btn is-${sky}`}
        aria-expanded="false"
        aria-label={`空と音の設定を開く（現在: ${activeMeta.label}）`}
        title={`${activeMeta.title} · クリックで切替バーを開く（Alt+1〜4）`}
        onClick={toggleCollapsed}
      >
        <SkyIcon mode={sky} size={17} />
        {muted && <span className="melife-sky-orb-muted" aria-hidden="true" />}
      </button>
    </aside>
  ) : (
    <aside
      className={`melife-sky-dock${isPlaza ? ' is-plaza' : ''}${isPortaledPlaza ? ' is-portaled' : ''}${isRail ? ' is-rail' : ''}`}
      aria-label="空の時間帯と効果音の設定"
      onClick={returnPlazaFocus}
    >
      <div className="melife-sky-dock-group" role="group" aria-label="空の時間帯を切り替え">
        {SKY_MODES.map((mode, idx) => {
          const active = sky === mode;
          const meta = SKY_META[mode];
          return (
            <button
              key={mode}
              type="button"
              className={`melife-sky-btn is-${mode}${active ? ' is-active' : ''}`}
              aria-pressed={active}
              data-silent-click="true"
              title={`${meta.title}（${meta.timeRange} / Alt+${idx + 1}）`}
              onClick={() => setSky(mode)}
            >
              <SkyIcon mode={mode} size={14} />
              <span>{meta.label}</span>
            </button>
          );
        })}
      </div>

      {!isAuto && (
        <button
          type="button"
          className="melife-sky-auto-btn"
          data-silent-click="true"
          title="現在時刻（JST）の空に自動同期（Alt+0）"
          onClick={resetAutoSky}
        >
          自動
        </button>
      )}

      <span className="melife-sky-dock-divider" aria-hidden="true" />

      <button
        type="button"
        className={`melife-sky-sound-btn${muted ? ' is-muted' : ''}`}
        aria-pressed={!muted}
        aria-label={muted ? '効果音をオンにする' : '効果音をミュートにする'}
        title={muted ? '効果音: OFF（クリックでON）' : '効果音: ON（クリックでミュート）'}
        data-silent-click="true"
        onClick={toggleMuted}
      >
        <SoundIcon muted={muted} />
      </button>

      <button
        type="button"
        className="melife-sky-collapse-btn"
        aria-expanded="true"
        aria-label="空スイッチャーを小さく折りたたむ"
        title="小さく折りたたむ"
        onClick={toggleCollapsed}
      >
        <CollapseIcon vertical={isRail} />
      </button>
    </aside>
  );

  if (isPortaledPlaza && plazaSkySlot) {
    return createPortal(dockNode, plazaSkySlot);
  }
  return dockNode;
}
