'use client';

import Image from 'next/image';
import {useCallback, useEffect, useRef, useState} from 'react';
import {NaviContent} from '../ai-navi/NaviContent';

export function PlazaAiNavi({openOnLoad = false}: {openOnLoad?: boolean}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(openOnLoad);
  const [hasOpened, setHasOpened] = useState(openOnLoad);

  const openPanel = useCallback(() => {
    const panel = dialog.current;
    if (!panel) return;
    if (!panel.open) panel.showModal();
    setOpen(true);
    setHasOpened(true);
  }, []);

  useEffect(() => {
    const panel = dialog.current;
    if (!panel) return;
    if (openOnLoad && !panel.open) panel.showModal();
  }, [openOnLoad]);

  return <>
    <button ref={trigger} className="world-navi-trigger" type="button" aria-haspopup="dialog"
      aria-controls="world-navi-panel" aria-expanded={open} onClick={openPanel}>
      <Image className="world-navi-mascot" src="/images/plaza-navi-pet.webp" alt="" width={299} height={351} unoptimized draggable={false} />
      <span className="world-navi-label">未来ナビ</span>
    </button>
    <dialog ref={dialog} id="world-navi-panel" className="world-navi-panel" aria-labelledby="world-navi-title"
      onClose={event => {
        if (event.currentTarget.open) return;
        setOpen(false);
        trigger.current?.focus();
      }}>
      <header>
        <h2 id="world-navi-title">AI未来ナビ</h2>
        <button type="button" autoFocus onClick={() => dialog.current?.close()}>閉じる</button>
      </header>
      {hasOpened && <NaviContent loginDestination="plaza-navi" />}
    </dialog>
  </>;
}
