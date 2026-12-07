'use client';

import Image from 'next/image';
import {useEffect, useRef, useState} from 'react';
import {NaviContent} from '../ai-navi/NaviContent';

export function PlazaAiNavi({openOnLoad = false}: {openOnLoad?: boolean}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(openOnLoad);
  const [hasOpened, setHasOpened] = useState(openOnLoad);

  useEffect(() => {
    const panel = dialog.current;
    if (!panel) return;
    function syncOpen(event: Event) {
      const isOpen = (event.currentTarget as HTMLDialogElement).open;
      setOpen(isOpen);
      if (isOpen) setHasOpened(true);
    }
    panel.addEventListener('toggle', syncOpen);
    if (openOnLoad && !panel.open) panel.showModal();
    return () => panel.removeEventListener('toggle', syncOpen);
  }, [openOnLoad]);

  return <>
    <button ref={trigger} className="world-navi-trigger" type="button" aria-haspopup="dialog"
      aria-controls="world-navi-panel" aria-expanded={open} onClick={() => dialog.current?.showModal()}>
      <Image className="world-navi-mascot" src="/images/plaza-navi-pet.webp" alt="" width={299} height={351} unoptimized draggable={false} />
      <span className="world-navi-label">未来ナビ</span>
    </button>
    <dialog ref={dialog} id="world-navi-panel" className="world-navi-panel" aria-labelledby="world-navi-title"
      onClose={event => {
        if (event.currentTarget.open) return;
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
