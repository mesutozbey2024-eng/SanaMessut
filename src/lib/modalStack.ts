const openModals: { id: symbol; onClose: () => void }[] = [];
let savedBodyOverflow = '';

export function openModal(onClose: () => void): symbol {
  const id = Symbol('modal');
  if (openModals.length === 0) {
    savedBodyOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
  }
  openModals.push({ id, onClose });
  return id;
}

export function closeModal(id: symbol): void {
  const index = openModals.findIndex((modal) => modal.id === id);
  if (index === -1) return;
  openModals.splice(index, 1);
  if (openModals.length === 0) {
    document.body.style.overflow = savedBodyOverflow;
  }
}

export function isTopModal(id: symbol): boolean {
  return openModals[openModals.length - 1]?.id === id;
}

export function closeTopModal(): boolean {
  const top = openModals[openModals.length - 1];
  if (!top) return false;
  top.onClose();
  return true;
}
