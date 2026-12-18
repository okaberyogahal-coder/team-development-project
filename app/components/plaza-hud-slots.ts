const listeners = new Set<() => void>();
let skySlotEl: HTMLElement | null = null;
let topCenterNoticeSlotEl: HTMLElement | null = null;

function emit() {
  for (const listener of listeners) listener();
}

export function subscribePlazaHudSlots(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function setPlazaSkySlot(el: HTMLElement | null) {
  if (skySlotEl === el) return;
  skySlotEl = el;
  emit();
}

export function getPlazaSkySlot(): HTMLElement | null {
  return skySlotEl;
}

export function setPlazaTopCenterNoticeSlot(el: HTMLElement | null) {
  if (topCenterNoticeSlotEl === el) return;
  topCenterNoticeSlotEl = el;
  emit();
}

export function getPlazaTopCenterNoticeSlot(): HTMLElement | null {
  return topCenterNoticeSlotEl;
}

export function getNullPlazaSlot(): HTMLElement | null {
  return null;
}
