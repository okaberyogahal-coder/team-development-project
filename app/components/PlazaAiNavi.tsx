'use client';

import Image from 'next/image';
import {useCallback, useEffect, useRef, useState} from 'react';
import {NaviContent} from '../ai-navi/NaviContent';

export function PlazaAiNavi({openOnLoad = false}: {openOnLoad?: boolean}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const closeToCanvas = useRef(false);
  const [open, setOpen] = useState(openOnLoad);
  const [hasOpened, setHasOpened] = useState(openOnLoad);

  const openPanel = useCallback(() => {
    const panel = dialog.current;
    if (!panel) return;
    if (!panel.open) panel.showModal();
    setOpen(true);
    setHasOpened(true);
    closeButton.current?.focus();
  }, []);

  useEffect(() => {
    const panel = dialog.current;
    if (!panel) return;
    if (openOnLoad && !panel.open) {
      panel.showModal();
      closeButton.current?.focus();
    }
  }, [openOnLoad]);

  useEffect(() => {
    const receive = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      if (event.data?.type === 'melife:open-navi') openPanel();
    };
    window.addEventListener('message', receive);
    return () => window.removeEventListener('message', receive);
  }, [openPanel]);

  return <>
    <button ref={trigger} className="world-navi-trigger" type="button" aria-haspopup="dialog"
      aria-controls="world-navi-panel" aria-expanded={open} onClick={openPanel}>
      <Image className="world-navi-mascot" src="/images/plaza-navi-pet.webp" alt="" width={299} height={351} unoptimized draggable={false} />
      <span className="world-navi-label">未来ナビ</span>
    </button>
    <dialog ref={dialog} id="world-navi-panel" className="world-navi-panel" aria-labelledby="world-navi-title"
      onClick={event => {
        if (event.target === dialog.current) {
          closeToCanvas.current = true;
          dialog.current?.close();
        }
      }}
      onClose={event => {
        if (event.currentTarget.open) return;
        const returnToWorld = closeToCanvas.current;
        closeToCanvas.current = false;
        setOpen(false);
        if (returnToWorld) {
          window.dispatchEvent(new Event('melife:focus-plaza-canvas'));
        } else {
          trigger.current?.focus();
        }
      }}>
      <header>
        <div className="world-navi-header-title">
          <span className="world-navi-pill" aria-hidden="true">AI NAVI</span>
          <h2 id="world-navi-title">AI未来ナビ</h2>
        </div>
        <button
          ref={closeButton}
          type="button"
          autoFocus
          onClick={event => {
            if (event.detail > 0) closeToCanvas.current = true;
            dialog.current?.close();
          }}
        >
          閉じる
        </button>
      </header>
      <div className="world-navi-body">
        {hasOpened && <NaviContent loginDestination="plaza-navi" layout="panel" />}
      </div>
    </dialog>
  </>;
}
